import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  dbGetExpenses,
  dbUpdateExpense,
  dbFindUserById,
  dbFindDuplicateByReceiptHash,
  dbFindDuplicateByMetadata,
} from '../../../../lib/db';
import { evaluateExpensePolicy } from '../../../../lib/policyEngine';
import type { IAuditEntry, IExpense } from '../../../../types/spendGuard';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, context: Params) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { action, actorId, remark, updates } = body as {
      action:
        | 'MANAGER_APPROVE'
        | 'MANAGER_REJECT'
        | 'ADMIN_APPROVE'
        | 'ADMIN_REJECT'
        | 'RESUBMIT_V2';
      actorId: string;
      remark?: string;
      updates?: Partial<{
        amount: number;
        merchant: string;
        location: string;
        description: string;
        category: string;
        expenseDate: string;
        receiptUrl: string;
        receiptFileName: string;
        receiptImageBase64: string;
        receiptText: string;
        ocrAmount: number | null;
        receiptHash: string | null;
        receiptExtractedData: IExpense['receiptExtractedData'];
      }>;
    };

    const expenses = await dbGetExpenses();
    const expense = expenses.find((e) => e._id === id);
    if (!expense) {
      return NextResponse.json(
        { success: false, error: 'Expense not found.' },
        { status: 404 },
      );
    }

    const actor = await dbFindUserById(actorId);
    if (!actor) {
      return NextResponse.json(
        { success: false, error: 'Actor not found.' },
        { status: 404 },
      );
    }
    if (actor.accountStatus !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Active account required to perform this action.' },
        { status: 403 },
      );
    }

    const now = new Date().toISOString();
    let newStatus = expense.status;
    const auditEntry: IAuditEntry = {
      action: 'SUBMITTED_V1',
      actorId,
      actorName: actor.name,
      actorRole: actor.role,
      timestamp: now,
      remark,
      version: expense.version,
    };

    switch (action) {
      case 'MANAGER_APPROVE': {
        if (actor.role !== 'MANAGER') {
          return NextResponse.json(
            { success: false, error: 'Only an active Manager can perform Manager approval.' },
            { status: 403 },
          );
        }
        if (String(expense.userId) === String(actor._id)) {
          return NextResponse.json(
            {
              success: false,
              error:
                'Managers cannot approve or reject their own expenses. Only an Admin can review Manager claims.',
            },
            { status: 403 },
          );
        }
        if (expense.status === 'ESCALATED_ADMIN') {
          return NextResponse.json(
            {
              success: false,
              error:
                'Escalated claims require Admin review and cannot be approved by a Manager.',
            },
            { status: 403 },
          );
        }
        if (!remark?.trim()) {
          return NextResponse.json(
            { success: false, error: 'Approval remark is required.' },
            { status: 400 },
          );
        }
        if (expense.amount > 15000) {
          newStatus = 'ESCALATED_ADMIN';
          auditEntry.action = 'ESCALATED_TO_ADMIN';
          auditEntry.remark = `${remark} [Auto-escalated: amount > ₹15,000]`;
        } else {
          newStatus = 'APPROVED';
          auditEntry.action = 'MANAGER_APPROVED';
        }
        break;
      }

      case 'MANAGER_REJECT': {
        if (actor.role !== 'MANAGER') {
          return NextResponse.json(
            { success: false, error: 'Only an active Manager can perform Manager rejection.' },
            { status: 403 },
          );
        }
        if (String(expense.userId) === String(actor._id)) {
          return NextResponse.json(
            {
              success: false,
              error:
                'Managers cannot approve or reject their own expenses. Only an Admin can review Manager claims.',
            },
            { status: 403 },
          );
        }
        if (expense.status === 'ESCALATED_ADMIN') {
          return NextResponse.json(
            {
              success: false,
              error:
                'Escalated claims require Admin review and cannot be rejected by a Manager.',
            },
            { status: 403 },
          );
        }
        if (!remark?.trim()) {
          return NextResponse.json(
            { success: false, error: 'Rejection remark is mandatory.' },
            { status: 400 },
          );
        }
        newStatus = 'REJECTED';
        auditEntry.action = 'MANAGER_REJECTED';
        break;
      }

      case 'ADMIN_APPROVE': {
        if (actor.role !== 'ADMIN') {
          return NextResponse.json(
            { success: false, error: 'Only an active Admin can authorize escalated claims.' },
            { status: 403 },
          );
        }
        if (!remark?.trim()) {
          return NextResponse.json(
            { success: false, error: 'Admin approval remark is required.' },
            { status: 400 },
          );
        }
        newStatus = 'APPROVED';
        auditEntry.action = 'ADMIN_APPROVED';
        break;
      }

      case 'ADMIN_REJECT': {
        if (actor.role !== 'ADMIN') {
          return NextResponse.json(
            { success: false, error: 'Only an active Admin can decline escalated claims.' },
            { status: 403 },
          );
        }
        if (!remark?.trim()) {
          return NextResponse.json(
            { success: false, error: 'Admin rejection remark is mandatory.' },
            { status: 400 },
          );
        }
        newStatus = 'REJECTED';
        auditEntry.action = 'ADMIN_REJECTED';
        break;
      }

      case 'RESUBMIT_V2': {
        if (expense.status !== 'REJECTED') {
          return NextResponse.json(
            { success: false, error: 'Only REJECTED claims can be resubmitted.' },
            { status: 400 },
          );
        }

        const effectiveReceiptUrl =
          updates?.receiptUrl !== undefined ? updates.receiptUrl : expense.receiptUrl;
        if (
          !effectiveReceiptUrl ||
          typeof effectiveReceiptUrl !== 'string' ||
          !effectiveReceiptUrl.trim()
        ) {
          return NextResponse.json(
            {
              success: false,
              error:
                'Receipt bill upload is mandatory before submitting an expense request',
            },
            { status: 400 },
          );
        }

        const newVersion = expense.version + 1;
        const effectiveAmount = Number(updates?.amount ?? expense.amount);
        if (!Number.isFinite(effectiveAmount) || effectiveAmount < 1) {
          return NextResponse.json(
            { success: false, error: 'Expense amount must be at least ₹1.' },
            { status: 400 },
          );
        }

        const effectiveMerchant = (updates?.merchant ?? expense.merchant).trim();
        const effectiveDate = updates?.expenseDate ?? expense.expenseDate;
        const effectiveExtracted =
          updates?.receiptExtractedData ?? expense.receiptExtractedData;
        const effectiveOcrAmount =
          updates?.ocrAmount !== undefined
            ? updates.ocrAmount
            : effectiveExtracted?.extractedAmount ?? expense.ocrAmount ?? null;

        if (
          effectiveOcrAmount !== null &&
          Number.isFinite(Number(effectiveOcrAmount)) &&
          Math.abs(effectiveAmount - Number(effectiveOcrAmount)) > 1
        ) {
          return NextResponse.json(
            {
              success: false,
              error: `Submission Blocked: Entered amount (₹${effectiveAmount.toLocaleString('en-IN')}) does not match the uploaded receipt amount (₹${Number(effectiveOcrAmount).toLocaleString('en-IN')}). Please correct the amount to match the bill.`,
              code: 'RECEIPT_AMOUNT_MISMATCH_BLOCKED',
            },
            { status: 400 },
          );
        }

        const effectiveHash = (
          updates?.receiptHash ||
          effectiveExtracted?.receiptHash ||
          expense.receiptHash ||
          crypto
            .createHash('sha256')
            .update(
              (
                updates?.receiptImageBase64 ||
                updates?.receiptText ||
                effectiveReceiptUrl
              ).trim(),
            )
            .digest('hex')
        ).toLowerCase();

        const duplicateHashClaim = await dbFindDuplicateByReceiptHash(
          effectiveHash,
          id,
        );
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

        const duplicateMetaClaim = await dbFindDuplicateByMetadata({
          userId: expense.userId,
          merchant: effectiveMerchant,
          expenseDate: effectiveDate,
          amount: effectiveAmount,
          ocrAmount: effectiveOcrAmount,
          excludeExpenseId: id,
        });
        if (duplicateMetaClaim) {
          return NextResponse.json(
            {
              success: false,
              error: `Duplicate Expense Claim: An identical claim for ${effectiveMerchant} of ₹${effectiveAmount.toLocaleString('en-IN')} on ${effectiveDate.slice(0, 10)} already exists.`,
              code: 'DUPLICATE_CLAIM_METADATA',
              existingClaimId: duplicateMetaClaim._id,
            },
            { status: 409 },
          );
        }

        const mergedCandidate = {
          ...expense,
          ...updates,
          amount: effectiveAmount,
          merchant: effectiveMerchant,
          location:
            updates?.location !== undefined
              ? updates.location.trim() || undefined
              : expense.location,
          expenseDate: effectiveDate,
          ocrAmount: effectiveOcrAmount,
          receiptExtractedData: effectiveExtracted,
          _id: expense._id,
          userId: expense.userId,
        } as Parameters<typeof evaluateExpensePolicy>[0]['candidate'];

        const owner = await dbFindUserById(expense.userId);
        const submitterRole = owner?.role ?? actor.role;
        const allExpenses = expenses.filter((e) => e._id !== id);
        const { flags, mismatchDetected, initialStatus } = evaluateExpensePolicy({
          candidate: mergedCandidate,
          existingExpenses: allExpenses,
          submitterRole,
        });
        if (
          submitterRole === 'MANAGER' &&
          !flags.includes('MANAGER_SELF_CLAIM_ADMIN_REVIEW')
        ) {
          flags.push('MANAGER_SELF_CLAIM_ADMIN_REVIEW');
        }
        const finalStatus =
          submitterRole === 'MANAGER' ? 'ESCALATED_ADMIN' : initialStatus;

        const updatedExpense: IExpense = {
          ...expense,
          ...(updates as Partial<IExpense>),
          amount: effectiveAmount,
          merchant: effectiveMerchant,
          location:
            updates?.location !== undefined
              ? updates.location.trim() || undefined
              : expense.location,
          expenseDate: effectiveDate,
          ocrAmount: effectiveOcrAmount,
          receiptHash: effectiveHash,
          isFlagged: flags.length > 0,
          receiptUrl: effectiveReceiptUrl.trim(),
          policyFlags: flags,
          status: finalStatus,
          version: newVersion,
          updatedAt: now,
          auditTrail: [
            ...expense.auditTrail,
            {
              action: 'RESUBMITTED_V2' as const,
              actorId,
              actorName: actor.name,
              actorRole: actor.role,
              timestamp: now,
              remark:
                flags.includes('RECEIPT_AMOUNT_MISMATCH') && effectiveOcrAmount !== null
                  ? `${remark || 'Claim resubmitted.'} [RECEIPT_AMOUNT_MISMATCH: Claimed ₹${effectiveAmount.toLocaleString('en-IN')} vs. Receipt ₹${effectiveOcrAmount.toLocaleString('en-IN')}]`
                  : remark || 'Claim resubmitted with corrections.',
              version: newVersion,
            },
          ],
        };

        if (updatedExpense.receiptExtractedData) {
          updatedExpense.receiptExtractedData = {
            ...updatedExpense.receiptExtractedData,
            mismatchDetected:
              mismatchDetected || updatedExpense.receiptExtractedData.mismatchDetected,
            receiptHash: effectiveHash,
          };
        }

        const saved = await dbUpdateExpense(id, updatedExpense);
        return NextResponse.json({ success: true, expense: saved });
      }

      default:
        return NextResponse.json(
          { success: false, error: 'Unknown action.' },
          { status: 400 },
        );
    }

    const saved = await dbUpdateExpense(id, {
      status: newStatus,
      updatedAt: now,
      auditTrail: [...expense.auditTrail, auditEntry],
    });

    return NextResponse.json({ success: true, expense: saved });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Update failed.',
      },
      { status: 500 },
    );
  }
}