import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  dbGetExpenses,
  dbCreateExpense,
  dbFindUserById,
  dbFindDuplicateByReceiptHash,
  dbFindDuplicateByMetadata,
  getStoreStatus,
} from '../../../lib/db';
import { evaluateExpensePolicy } from '../../../lib/policyEngine';
import type {
  IExpense,
  ExpenseCategory,
  Department,
} from '../../../types/spendGuard';

function resolveReceiptHash(params: {
  receiptHash?: string | null;
  receiptImageBase64?: string;
  receiptText?: string;
  receiptUrl?: string;
}): string {
  if (params.receiptHash && params.receiptHash.trim()) {
    return params.receiptHash.trim().toLowerCase();
  }
  const source =
    params.receiptImageBase64?.trim() ||
    params.receiptText?.trim() ||
    params.receiptUrl?.trim() ||
    '';
  return crypto.createHash('sha256').update(source).digest('hex');
}

export async function GET() {
  try {
    const expenses = await dbGetExpenses();
    const status = getStoreStatus();
    return NextResponse.json({
      success: true,
      expenses,
      meta: { mongoConnected: status.mongoConnected },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to fetch expenses.',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId,
      category,
      amount,
      merchant,
      location,
      expenseDate,
      description,
      receiptUrl,
      receiptFileName,
      receiptImageBase64,
      receiptText,
      ocrAmount,
      receiptHash: incomingHash,
      receiptExtractedData,
    } = body as {
      userId: string;
      category: ExpenseCategory;
      amount: number;
      merchant: string;
      location?: string;
      expenseDate: string;
      description: string;
      receiptUrl?: string;
      receiptFileName?: string;
      receiptImageBase64?: string;
      receiptText?: string;
      ocrAmount?: number | null;
      receiptHash?: string | null;
      receiptExtractedData?: IExpense['receiptExtractedData'];
    };

    const claimedAmount = Number(amount);

    if (!Number.isFinite(claimedAmount) || claimedAmount < 1) {
      return NextResponse.json(
        { success: false, error: 'Expense amount must be at least ₹1.' },
        { status: 400 },
      );
    }

    if (!userId || !category || !Number.isFinite(claimedAmount) || claimedAmount < 1 || !merchant || !expenseDate) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields.' },
        { status: 400 },
      );
    }

    // ─── Hard Mandatory Receipt Enforcement ──────────────────
    if (!receiptUrl || typeof receiptUrl !== 'string' || !receiptUrl.trim()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Receipt bill upload is mandatory before submitting an expense request',
        },
        { status: 400 },
      );
    }

    const submitter = await dbFindUserById(userId);
    if (!submitter) {
      return NextResponse.json(
        { success: false, error: 'User not found.' },
        { status: 404 },
      );
    }
    if (submitter.accountStatus !== 'ACTIVE') {
      return NextResponse.json(
        {
          success: false,
          error: 'Only approved active accounts can submit expense claims.',
        },
        { status: 403 },
      );
    }

    const detectedOcrAmount =
      ocrAmount !== undefined &&
      ocrAmount !== null &&
      String(ocrAmount).trim() !== '' &&
      Number.isFinite(Number(ocrAmount))
        ? Number(ocrAmount)
        : receiptExtractedData?.extractedAmount ?? null;

    // ─── Strict Receipt-to-Claim Amount Match Enforcement ────
    if (
      detectedOcrAmount !== null &&
      Number.isFinite(detectedOcrAmount) &&
      Math.abs(claimedAmount - detectedOcrAmount) > 1
    ) {
      return NextResponse.json(
        {
          success: false,
          error: `Submission Blocked: Entered amount (₹${claimedAmount.toLocaleString('en-IN')}) does not match the uploaded receipt amount (₹${detectedOcrAmount.toLocaleString('en-IN')}). Please correct the amount to match the bill.`,
          code: 'RECEIPT_AMOUNT_MISMATCH_BLOCKED',
        },
        { status: 400 },
      );
    }

    const resolvedOcrAmount = detectedOcrAmount;

    const receiptHash = resolveReceiptHash({
      receiptHash: incomingHash || receiptExtractedData?.receiptHash,
      receiptImageBase64,
      receiptText,
      receiptUrl,
    });

    // ─── 1. Strict SHA-256 Duplicate Bill Image Check ────────
    const duplicateHashClaim = await dbFindDuplicateByReceiptHash(receiptHash);
    if (duplicateHashClaim) {
      return NextResponse.json(
        {
          success: false,
          error: `Duplicate Receipt Detected: This exact bill image has already been submitted in Claim #${duplicateHashClaim._id} on ${duplicateHashClaim.expenseDate.slice(0, 10)}. Re-claiming the same bill is blocked.`,
          code: 'DUPLICATE_RECEIPT_HASH',
          existingClaimId: duplicateHashClaim._id,
        },
        { status: 409 },
      );
    }

    // ─── 2. Metadata Duplicate Claim Check ───────────────────
    const duplicateMetaClaim = await dbFindDuplicateByMetadata({
      userId,
      merchant,
      expenseDate,
      amount: claimedAmount,
      ocrAmount: resolvedOcrAmount,
    });
    if (duplicateMetaClaim) {
      return NextResponse.json(
        {
          success: false,
          error: `Duplicate Expense Claim: An identical claim for ${merchant.trim()} of ₹${claimedAmount.toLocaleString('en-IN')} on ${expenseDate.slice(0, 10)} already exists.`,
          code: 'DUPLICATE_CLAIM_METADATA',
          existingClaimId: duplicateMetaClaim._id,
        },
        { status: 409 },
      );
    }

    const existingExpenses = await dbGetExpenses();

    const { flags, mismatchDetected, initialStatus } = evaluateExpensePolicy({
      candidate: {
        userId,
        category,
        amount: claimedAmount,
        merchant,
        expenseDate,
        ocrAmount: resolvedOcrAmount,
        receiptExtractedData,
      },
      existingExpenses,
      submitterRole: submitter.role,
    });

    if (
      submitter.role === 'MANAGER' &&
      !flags.includes('MANAGER_SELF_CLAIM_ADMIN_REVIEW')
    ) {
      flags.push('MANAGER_SELF_CLAIM_ADMIN_REVIEW');
    }
    const finalStatus =
      submitter.role === 'MANAGER' ? 'ESCALATED_ADMIN' : initialStatus;

    const normalizedExtracted = receiptExtractedData
      ? {
          ...receiptExtractedData,
          mismatchDetected: mismatchDetected || receiptExtractedData.mismatchDetected,
          receiptHash,
        }
      : undefined;

    const isFlagged = flags.length > 0;
    const now = new Date().toISOString();

    const initialRemark = flags.includes('RECEIPT_AMOUNT_MISMATCH') && resolvedOcrAmount !== null
      ? `RECEIPT_AMOUNT_MISMATCH: Claimed ₹${claimedAmount.toLocaleString('en-IN')} vs. Receipt ₹${resolvedOcrAmount.toLocaleString('en-IN')}.`
      : undefined;

    const expense: IExpense = {
      _id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId,
      userName: submitter.name,
      department: submitter.department as Department,
      category,
      amount: claimedAmount,
      merchant: merchant.trim(),
      location:
        location && typeof location === 'string' && location.trim()
          ? location.trim()
          : undefined,
      expenseDate,
      description: description || '',
      receiptUrl: receiptUrl.trim(),
      receiptFileName: receiptFileName?.trim() || undefined,
      receiptImageBase64,
      receiptText,
      ocrAmount: resolvedOcrAmount,
      receiptHash,
      isFlagged,
      receiptExtractedData: normalizedExtracted,
      policyFlags: flags,
      status: finalStatus,
      version: 1,
      managerId: submitter.managerId,
      auditTrail: [
        {
          action: 'SUBMITTED_V1',
          actorId: userId,
          actorName: submitter.name,
          actorRole: submitter.role,
          timestamp: now,
          remark: initialRemark,
          version: 1,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    if (submitter.managerId) {
      const manager = await dbFindUserById(submitter.managerId);
      if (manager) expense.managerName = manager.name;
    }

    if (finalStatus === 'ESCALATED_ADMIN') {
      const escalationRemark = flags.includes('RECEIPT_AMOUNT_MISMATCH')
        ? `Auto-escalated: RECEIPT_AMOUNT_MISMATCH detected (Claimed ₹${claimedAmount.toLocaleString('en-IN')} vs. Receipt ₹${(resolvedOcrAmount ?? 0).toLocaleString('en-IN')}).`
        : submitter.role === 'MANAGER'
          ? 'Auto-escalated: Manager self-claims unconditionally escalate to Admin review (Anti-Self-Approval).'
          : 'Auto-escalated: Policy flag or > ₹15,000 threshold requires Admin audit.';

      expense.auditTrail.push({
        action: 'ESCALATED_TO_ADMIN',
        actorId: userId,
        actorName: submitter.name,
        actorRole: submitter.role,
        timestamp: now,
        remark: escalationRemark,
        version: 1,
      });
    }

    const created = await dbCreateExpense(expense);
    return NextResponse.json({ success: true, expense: created }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create expense.',
      },
      { status: 500 },
    );
  }
}
