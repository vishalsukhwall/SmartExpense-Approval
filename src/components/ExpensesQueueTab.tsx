'use client';

import React, { useState, useRef } from 'react';
import {
  Upload,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Edit3,
  Send,
  Eye,
  ThumbsUp,
  ThumbsDown,
  IndianRupee,
  Camera,
  UserCheck,
  UserX,
  Users,
  FileText,
  Lock,
  X,
  ShieldAlert,
  MapPin,
  ClipboardList,
} from 'lucide-react';
import type {
  IExpense,
  IUser,
  IDepartmentBudget,
  ExpenseCategory,
  PolicyFlag,
  IAuditEntry,
} from '../types/spendGuard';

interface ExpensesQueueTabProps {
  activePersona: IUser | null;
  expenses: IExpense[];
  allUsers: IUser[];
  budgets?: IDepartmentBudget[];
  onRefresh: () => void;
}

type ManagerSubTab = 'team_queue' | 'submit_mine' | 'team_accounts';

const CATEGORIES: ExpenseCategory[] = [
  'Travel',
  'Meals',
  'Software',
  'Lodging',
  'Client Entertainment',
];

const CATEGORY_CAPS: Record<ExpenseCategory, number> = {
  Meals: 1500,
  Travel: 8000,
  Software: 5000,
  Lodging: 10000,
  'Client Entertainment': 4000,
};

const FLAG_LABELS: Record<PolicyFlag, { label: string; color: string }> = {
  CATEGORY_CAP_EXCEEDED: {
    label: 'Cap Exceeded',
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  DUPLICATE_CLAIM_DETECTED: {
    label: 'Duplicate',
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  SPLIT_BILL_EVASION: {
    label: 'Split-Bill',
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  RECEIPT_AMOUNT_MISMATCH: {
    label: 'Receipt Mismatch',
    color: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  MANAGER_SELF_CLAIM_ADMIN_REVIEW: {
    label: 'Admin Review (Manager)',
    color: 'bg-amber-50 text-amber-800 border-amber-300',
  },
};

const STATUS_STYLES: Record<string, string> = {
  PENDING_MANAGER: 'bg-amber-50 text-amber-700 border-amber-200',
  ESCALATED_ADMIN: 'bg-amber-50 text-amber-800 border-amber-300',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
};

function getStatusBadgeLabel(expense: IExpense, isOwnClaim: boolean): string {
  if (expense.status === 'ESCALATED_ADMIN') {
    return isOwnClaim ? 'Awaiting Admin Approval' : 'ESCALATED ADMIN';
  }
  if (expense.status === 'PENDING_MANAGER') {
    return 'PENDING MANAGER';
  }
  return expense.status;
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function computeTextSha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text.trim());
  return computeSha256Hex(encoded.buffer);
}

const CLEAN_RECEIPT = `Akasa Air — Corporate Receipt
Date: 28-Nov-2026
Flight: BLR → PNQ | 06:45 AM
Passenger: Aarav Sharma
Total: ₹1,250
GSTIN: 29ABCDE1234F1Z5
Payment: Corporate Card XXXX-4821`;

function formatINR(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

function ImpactMeter({
  expense,
  budgets,
}: {
  expense: IExpense;
  budgets: IDepartmentBudget[];
}) {
  const deptBudget = budgets.find((b) => b.department === expense.department);
  if (!deptBudget || deptBudget.monthlyLimit <= 0) return null;
  const before = Math.round(
    (deptBudget.currentMonthSpent / deptBudget.monthlyLimit) * 100,
  );
  const afterSpent = deptBudget.currentMonthSpent + expense.amount;
  const after = Math.round((afterSpent / deptBudget.monthlyLimit) * 100);
  const color =
    after > 90
      ? 'text-rose-700'
      : after > 75
        ? 'text-amber-700'
        : 'text-emerald-700';
  const barBg =
    after > 90 ? '#DC2626' : after > 75 ? '#D97706' : '#059669';

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
      <p className="text-slate-600 mb-1 font-semibold">
        Live Budget Impact — {expense.department}
      </p>
      <p className={`font-bold tabular-nums ${color}`}>
        Approving {formatINR(expense.amount)} moves budget: {before}% →{' '}
        {Math.min(after, 100)}%
      </p>
      <div className="mt-2 h-2 bg-slate-200 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{
            width: `${Math.min(after, 100)}%`,
            backgroundColor: barBg,
          }}
        />
      </div>
    </div>
  );
}

export default function ExpensesQueueTab({
  activePersona,
  expenses,
  allUsers,
  budgets = [],
  onRefresh,
}: ExpensesQueueTabProps) {
  const [managerSubTab, setManagerSubTab] =
    useState<ManagerSubTab>('team_queue');

  const [form, setForm] = useState({
    category: 'Travel' as ExpenseCategory,
    amount: '',
    merchant: '',
    location: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    description: '',
  });
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [receiptText, setReceiptText] = useState('');
  const [receiptImageBase64, setReceiptImageBase64] = useState<
    string | undefined
  >(undefined);
  const [ocrExtractedAmount, setOcrExtractedAmount] = useState<number | null>(
    null,
  );
  const [receiptHash, setReceiptHash] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrData, setOcrData] = useState<
    IExpense['receiptExtractedData'] | null
  >(null);
  const [ocrError, setOcrError] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  // Resubmit drawer
  const [resubmitExpense, setResubmitExpense] = useState<IExpense | null>(null);
  const [resubmitForm, setResubmitForm] = useState({
    amount: '',
    merchant: '',
    location: '',
    description: '',
    remark: '',
    receiptUrl: '',
    receiptFileName: '',
  });
  const [resubmitLoading, setResubmitLoading] = useState(false);
  const [resubmitError, setResubmitError] = useState('');

  // Approval state
  const [remarkMap, setRemarkMap] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [expandedClaim, setExpandedClaim] = useState<string | null>(null);

  // Team Account Approval state
  const [accountApprovalLoading, setAccountApprovalLoading] = useState<
    string | null
  >(null);
  const [accountApprovalMsg, setAccountApprovalMsg] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const resubmitFileRef = useRef<HTMLInputElement>(null);

  const runOCR = async (
    payload: { receiptText?: string; imageBase64?: string },
    claimed?: number,
    fallbackReceiptUrl?: string,
    fallbackFileName?: string,
    clientHash?: string | null,
  ) => {
    setOcrLoading(true);
    setOcrError('');
    try {
      const res = await fetch('/api/ocr-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiptText: payload.imageBase64 ? undefined : payload.receiptText,
          imageBase64: payload.imageBase64,
          fileName: fallbackFileName || receiptFileName || undefined,
          claimedAmount: claimed,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setOcrData(null);
        setOcrExtractedAmount(null);
        throw new Error(json.error || 'Groq Vision OCR failed');
      }
      setOcrData(json.data);
      const detected =
        typeof json.data.extractedAmount === 'number' &&
        Number.isFinite(json.data.extractedAmount)
          ? json.data.extractedAmount
          : null;
      setOcrExtractedAmount(detected);
      if (clientHash) {
        setReceiptHash(clientHash);
      } else if (json.data.receiptHash) {
        setReceiptHash(json.data.receiptHash);
      }
      if (fallbackReceiptUrl) {
        setReceiptUrl(fallbackReceiptUrl);
      } else if (!receiptUrl && payload.receiptText) {
        setReceiptUrl(`ocr-scanned://receipt-${Date.now()}.txt`);
        setReceiptFileName(fallbackFileName || 'ocr-scanned-receipt.txt');
      }
      // STRICTLY NEVER overwrite user's manually entered form.amount
      if (
        typeof json.data.extractedMerchant === 'string' &&
        json.data.extractedMerchant.trim() &&
        json.data.extractedMerchant.trim().toLowerCase() !== 'unknown merchant'
      ) {
        setForm((f) =>
          f.merchant.trim() ? f : { ...f, merchant: json.data.extractedMerchant },
        );
      }
      if (typeof json.data.extractedDate === 'string' && json.data.extractedDate.trim()) {
        setForm((f) => ({ ...f, expenseDate: json.data.extractedDate }));
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR failed');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleBillFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError('');
    setOcrError('');
    setOcrData(null);
    setOcrExtractedAmount(null);
    setReceiptText('');

    const fileBuffer = await file.arrayBuffer();
    const clientHash = await computeSha256Hex(fileBuffer);
    setReceiptHash(clientHash);

    const isPdf =
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setReceiptUrl(dataUrl);
      setReceiptFileName(file.name);
      if (isPdf) {
        setReceiptImageBase64(undefined);
        const pdfHint = `Uploaded PDF Invoice: ${file.name}`;
        setReceiptText(pdfHint);
        void runOCR(
          { receiptText: pdfHint },
          parseFloat(form.amount) || undefined,
          dataUrl,
          file.name,
          clientHash,
        );
      } else {
        setReceiptImageBase64(dataUrl);
        void runOCR(
          { imageBase64: dataUrl },
          parseFloat(form.amount) || undefined,
          dataUrl,
          file.name,
          clientHash,
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleResubmitFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setResubmitForm((prev) => ({
        ...prev,
        receiptUrl: dataUrl,
        receiptFileName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const loadCleanSample = async () => {
    setSubmitError('');
    setReceiptImageBase64(undefined);
    setReceiptText(CLEAN_RECEIPT);
    setReceiptUrl('receipt://sample-akasa-air-1250.txt');
    setReceiptFileName('akasa-air-clean-1250.txt');
    const hash = await computeTextSha256Hex(CLEAN_RECEIPT);
    setReceiptHash(hash);
    setOcrExtractedAmount(1250);
    setForm((f) => ({
      ...f,
      category: 'Travel',
      merchant: f.merchant.trim() ? f.merchant : 'Akasa Air',
      expenseDate: '2026-11-28',
    }));
    setOcrData({
      extractedMerchant: 'Akasa Air',
      extractedDate: '2026-11-28',
      extractedAmount: 1250,
      confidence: 0.96,
      mismatchDetected:
        form.amount.trim() !== '' && Math.abs(Number(form.amount) - 1250) > 1,
      receiptHash: hash,
      source: 'deterministic-fallback',
    });
  };

  const clearReceiptAttachment = () => {
    setReceiptUrl('');
    setReceiptFileName('');
    setReceiptImageBase64(undefined);
    setOcrData(null);
    setOcrExtractedAmount(null);
    setReceiptHash(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const hasAmountMismatch =
    ocrExtractedAmount !== null &&
    Number.isFinite(ocrExtractedAmount) &&
    form.amount.trim() !== '' &&
    Math.abs(Number(form.amount) - ocrExtractedAmount) > 1;

  const handleSubmit = async () => {
    if (!activePersona) {
      setSubmitError('Authenticated session required to submit an expense.');
      return;
    }
    if (!receiptUrl.trim()) {
      setSubmitError(
        'Receipt bill upload is mandatory before submitting an expense request.',
      );
      return;
    }
    if (!form.amount || !form.merchant || !form.expenseDate) {
      setSubmitError('Fill in category, amount, merchant, and date.');
      return;
    }
    if (hasAmountMismatch && ocrExtractedAmount !== null) {
      setSubmitError(
        `Submission Blocked: Entered amount (₹${Number(form.amount).toLocaleString('en-IN')}) does not match the uploaded receipt amount (₹${ocrExtractedAmount.toLocaleString('en-IN')}). Please correct the amount to match the bill.`,
      );
      return;
    }
    setSubmitLoading(true);
    setSubmitError('');
    setSubmitSuccess('');
    try {
      const claimedNum = parseFloat(form.amount);
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: activePersona._id,
          category: form.category,
          amount: claimedNum,
          merchant: form.merchant,
          location: form.location.trim() || undefined,
          expenseDate: form.expenseDate,
          description: form.description,
          receiptUrl,
          receiptFileName,
          receiptImageBase64,
          receiptText: receiptText || undefined,
          ocrAmount: ocrExtractedAmount,
          receiptHash,
          receiptExtractedData: ocrData
            ? {
                ...ocrData,
                mismatchDetected:
                  ocrExtractedAmount !== null &&
                  Math.abs(claimedNum - ocrExtractedAmount) > 1,
                receiptHash: receiptHash || ocrData.receiptHash,
              }
            : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setSubmitError(json.error || 'Submission failed');
        return;
      }
      setSubmitSuccess(
        activePersona.role === 'MANAGER'
          ? `Manager claim submitted (${json.expense.status}). Automatically routed to Finance Admin (anti-self-approval enforced).`
          : `Expense submitted (${json.expense.status}). ${
              json.expense.policyFlags.length > 0
                ? 'Policy flags detected — flagged for reviewer.'
                : ''
            }`,
      );
      setForm({
        category: 'Travel',
        amount: '',
        merchant: '',
        location: '',
        expenseDate: new Date().toISOString().slice(0, 10),
        description: '',
      });
      setReceiptText('');
      clearReceiptAttachment();
      onRefresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitLoading(false);
    }
  };

  const handleAction = async (expenseId: string, action: string) => {
    const remark = remarkMap[expenseId] || '';
    if (['MANAGER_REJECT', 'ADMIN_REJECT'].includes(action) && !remark.trim()) {
      setRemarkMap((m) => ({
        ...m,
        [`err_${expenseId}`]: 'Rejection remark is mandatory.',
      }));
      return;
    }
    if (
      ['MANAGER_APPROVE', 'ADMIN_APPROVE'].includes(action) &&
      !remark.trim()
    ) {
      setRemarkMap((m) => ({
        ...m,
        [`err_${expenseId}`]: 'Approval remark is required.',
      }));
      return;
    }
    setActionLoading(expenseId + action);
    try {
      const res = await fetch(`/api/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          actorId: activePersona?._id,
          remark,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Action failed');
      }
      setRemarkMap((m) => {
        const n = { ...m };
        delete n[expenseId];
        delete n[`err_${expenseId}`];
        return n;
      });
      onRefresh();
    } catch (err) {
      setRemarkMap((m) => ({
        ...m,
        [`err_${expenseId}`]:
          err instanceof Error ? err.message : 'Action failed',
      }));
    } finally {
      setActionLoading(null);
    }
  };

  const handleUserAccountApproval = async (
    targetUserId: string,
    action: 'APPROVE' | 'REJECT',
  ) => {
    if (!activePersona) return;
    setAccountApprovalLoading(targetUserId + action);
    setAccountApprovalMsg(null);
    try {
      const res = await fetch(`/api/users/${targetUserId}/approval`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          actorId: activePersona._id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Account approval action failed');
      }
      setAccountApprovalMsg({
        tone: 'success',
        text: json.message || `Account ${action.toLowerCase()}d.`,
      });
      onRefresh();
    } catch (err) {
      setAccountApprovalMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Approval update failed.',
      });
    } finally {
      setAccountApprovalLoading(null);
    }
  };

  const openResubmit = (exp: IExpense) => {
    setResubmitExpense(exp);
    setResubmitForm({
      amount: String(exp.amount),
      merchant: exp.merchant,
      location: exp.location || '',
      description: exp.description,
      remark: '',
      receiptUrl: exp.receiptUrl || '',
      receiptFileName: exp.receiptFileName || '',
    });
    setResubmitError('');
  };

  const handleResubmit = async () => {
    if (!resubmitExpense || !activePersona) return;
    if (!resubmitForm.receiptUrl.trim()) {
      setResubmitError(
        'Receipt bill upload is mandatory before submitting an expense request.',
      );
      return;
    }
    if (!resubmitForm.remark.trim()) {
      setResubmitError('Please describe your corrections.');
      return;
    }
    setResubmitLoading(true);
    setResubmitError('');
    try {
      const res = await fetch(`/api/expenses/${resubmitExpense._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RESUBMIT_V2',
          actorId: activePersona._id,
          remark: resubmitForm.remark,
          updates: {
            amount: parseFloat(resubmitForm.amount),
            merchant: resubmitForm.merchant,
            location: resubmitForm.location.trim() || undefined,
            description: resubmitForm.description,
            receiptUrl: resubmitForm.receiptUrl,
            receiptFileName: resubmitForm.receiptFileName,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Resubmission failed');
      }
      setResubmitExpense(null);
      onRefresh();
    } catch (err) {
      setResubmitError(
        err instanceof Error ? err.message : 'Resubmission failed',
      );
    } finally {
      setResubmitLoading(false);
    }
  };

  const isEmployee = activePersona?.role === 'USER';
  const isManager = activePersona?.role === 'MANAGER';
  const isAdmin = activePersona?.role === 'ADMIN';

  const myExpenses = expenses.filter(
    (e) => activePersona && e.userId === activePersona._id,
  );

  // Team queue strictly excludes Manager's own claims (anti-self-approval)
  const queueExpenses = expenses.filter((e) => {
    if (isAdmin) {
      return e.status === 'ESCALATED_ADMIN' || e.status === 'PENDING_MANAGER';
    }
    if (isManager && activePersona) {
      return (
        e.userId !== activePersona._id &&
        (e.status === 'PENDING_MANAGER' || e.status === 'ESCALATED_ADMIN')
      );
    }
    return false;
  });

  const pendingTeamAccounts = isManager
    ? allUsers.filter(
        (u) =>
          u.role === 'USER' &&
          u.accountStatus === 'PENDING_MANAGER_APPROVAL' &&
          u.managerId === activePersona?._id,
      )
    : [];

  const showSubmitAndMine =
    isEmployee || (isManager && managerSubTab === 'submit_mine');
  const showTeamQueue =
    isAdmin || (isManager && managerSubTab === 'team_queue');
  const showTeamAccounts = isManager && managerSubTab === 'team_accounts';

  return (
    <div className="space-y-6">
      {/* ─ Manager Workspace Sub-Navigation ─ */}
      {isManager && (
        <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-sm flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setManagerSubTab('team_queue')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              managerSubTab === 'team_queue'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <IndianRupee className="w-3.5 h-3.5" />
            Team Expense Queue
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                managerSubTab === 'team_queue'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {queueExpenses.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setManagerSubTab('submit_mine')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              managerSubTab === 'submit_mine'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            Submit My Expense
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                managerSubTab === 'submit_mine'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {myExpenses.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setManagerSubTab('team_accounts')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition ${
              managerSubTab === 'team_accounts'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Team Account Requests
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                managerSubTab === 'team_accounts'
                  ? 'bg-white/20 text-white'
                  : pendingTeamAccounts.length > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {pendingTeamAccounts.length}
            </span>
          </button>
        </div>
      )}

      {/* ─ 1. Manager Team Account Approval Queue ─ */}
      {showTeamAccounts && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-heading text-slate-900 font-bold text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-600" />
                Team Account Requests (Assigned Direct Reports)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                New Employee registrations assigned to {activePersona?.name}{' '}
                remain locked until approved here.
              </p>
            </div>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                pendingTeamAccounts.length > 0
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {pendingTeamAccounts.length} Pending
            </span>
          </div>

          {accountApprovalMsg && (
            <div
              className={`mb-4 rounded-lg border px-3 py-2 text-xs font-medium ${
                accountApprovalMsg.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {accountApprovalMsg.text}
            </div>
          )}

          {pendingTeamAccounts.length === 0 ? (
            <p className="text-slate-500 text-xs py-6 text-center">
              No pending Employee onboarding requests assigned to you.
            </p>
          ) : (
            <div className="space-y-2.5">
              {pendingTeamAccounts.map((u) => (
                <div
                  key={u._id}
                  className="bg-amber-50/40 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {u.name}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">
                        {u.department}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                          u.authProvider === 'GOOGLE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {u.authProvider}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {u.email} · Requested {u.createdAt.slice(0, 10)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleUserAccountApproval(u._id, 'APPROVE')}
                      disabled={accountApprovalLoading === u._id + 'APPROVE'}
                      className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg transition"
                    >
                      {accountApprovalLoading === u._id + 'APPROVE' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserCheck className="w-3.5 h-3.5" />
                      )}
                      Approve Account
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUserAccountApproval(u._id, 'REJECT')}
                      disabled={accountApprovalLoading === u._id + 'REJECT'}
                      className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-1.5 rounded-lg transition"
                    >
                      {accountApprovalLoading === u._id + 'REJECT' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UserX className="w-3.5 h-3.5" />
                      )}
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─ 2. Manager & Admin Expense Approval Queue ─ */}
      {showTeamQueue && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-heading text-slate-900 font-bold text-sm flex items-center gap-2">
              <IndianRupee className="w-4 h-4 text-blue-700" />
              {isAdmin
                ? `Escalations & Pending Approval Queue (${queueExpenses.length})`
                : `Team Expense Queue (${queueExpenses.length})`}
            </h2>
            {isManager && (
              <span className="text-[11px] font-medium text-slate-500">
                Own claims are routed to Finance Admin and excluded here
              </span>
            )}
          </div>

          {queueExpenses.length === 0 ? (
            <p className="text-slate-500 text-center py-6 text-sm">
              No pending claims. Approval queue is clear.
            </p>
          ) : (
            <div className="space-y-3">
              {queueExpenses.map((e) => {
                const isOwnClaim =
                  Boolean(activePersona) && e.userId === activePersona?._id;
                const isEscalated = e.status === 'ESCALATED_ADMIN';
                const canAct =
                  !isOwnClaim &&
                  ((isManager && e.status === 'PENDING_MANAGER') ||
                    (isAdmin && e.status === 'ESCALATED_ADMIN'));
                const approveAction = isAdmin
                  ? 'ADMIN_APPROVE'
                  : 'MANAGER_APPROVE';
                const rejectAction = isAdmin
                  ? 'ADMIN_REJECT'
                  : 'MANAGER_REJECT';
                const isExpanded = expandedClaim === e._id;
                const errKey = `err_${e._id}`;

                return (
                  <div
                    key={e._id}
                    className={`border rounded-xl overflow-hidden transition ${
                      isEscalated
                        ? 'border-amber-300 bg-amber-50/30'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div
                      className="flex items-center justify-between gap-3 p-4 cursor-pointer hover:bg-slate-50/80 transition"
                      onClick={() =>
                        setExpandedClaim(isExpanded ? null : e._id)
                      }
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-slate-900 font-semibold text-sm">
                            {e.userName}
                          </span>
                          <span className="text-slate-400 text-xs">→</span>
                          <span className="text-slate-800 text-sm font-medium">
                            {e.merchant}
                          </span>
                          {e.location && (
                            <span className="text-xs text-slate-500 inline-flex items-center gap-0.5">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              {e.location}
                            </span>
                          )}
                          <span className="text-slate-500 text-xs">
                            ({e.category})
                          </span>
                          {isEscalated && (
                            <span className="text-[10px] px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded font-semibold">
                              ESCALATED ADMIN
                            </span>
                          )}
                          {e.policyFlags.map((f) => (
                            <span
                              key={f}
                              className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${FLAG_LABELS[f].color}`}
                            >
                              {FLAG_LABELS[f].label}
                            </span>
                          ))}
                          {(() => {
                            const detectedAmt =
                              e.ocrAmount ??
                              e.receiptExtractedData?.extractedAmount ??
                              null;
                            if (
                              detectedAmt !== null &&
                              Math.abs(e.amount - detectedAmt) > 1
                            ) {
                              return (
                                <span className="text-[10px] px-2 py-0.5 rounded border bg-rose-50 text-rose-800 border-rose-300 font-semibold tabular-nums">
                                  Manual {formatINR(e.amount)} vs. Receipt{' '}
                                  {formatINR(detectedAmt)}
                                </span>
                              );
                            }
                            return null;
                          })()}
                          {e.receiptUrl && (
                            <span className="text-[10px] px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 font-medium">
                              Receipt Verified
                            </span>
                          )}
                        </div>
                        <p className="text-slate-500 text-xs mt-0.5">
                          {e.expenseDate.slice(0, 10)} · {e.department}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-slate-900 font-bold text-base tabular-nums">
                          {formatINR(e.amount)}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-4 border-t border-slate-200 bg-white space-y-3">
                        {e.receiptExtractedData && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div
                              className={`rounded-lg border p-3 text-xs ${
                                e.receiptExtractedData.mismatchDetected
                                  ? 'bg-rose-50 border-rose-200'
                                  : 'bg-emerald-50 border-emerald-200'
                              }`}
                            >
                              <p className="text-slate-600 font-semibold mb-1">
                                AI-Extracted Receipt
                              </p>
                              <p className="text-slate-900 font-medium">
                                {e.receiptExtractedData.extractedMerchant}
                              </p>
                              <p
                                className={`font-bold text-sm mt-1 tabular-nums ${
                                  e.receiptExtractedData.mismatchDetected
                                    ? 'text-rose-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {e.receiptExtractedData.extractedAmount !== null
                                  ? `₹${e.receiptExtractedData.extractedAmount.toLocaleString('en-IN')}`
                                  : 'Not detected'}
                              </p>
                            </div>
                            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                              <p className="text-slate-600 font-semibold mb-1">
                                Claimed Amount
                              </p>
                              <p className="text-slate-900 font-medium">
                                {e.merchant}
                              </p>
                              <p className="font-bold text-sm mt-1 text-blue-700 tabular-nums">
                                {formatINR(e.amount)}
                              </p>
                            </div>
                          </div>
                        )}

                        <ImpactMeter expense={e} budgets={budgets} />

                        {e.receiptText && (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                            <p className="text-slate-500 text-[10px] uppercase font-semibold mb-1">
                              Receipt Proof / OCR Text (
                              {e.receiptFileName || e.receiptUrl})
                            </p>
                            <pre className="text-slate-700 text-xs whitespace-pre-wrap font-mono">
                              {e.receiptText}
                            </pre>
                          </div>
                        )}

                        {canAct ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={remarkMap[e._id] || ''}
                              onChange={(ev) =>
                                setRemarkMap((m) => ({
                                  ...m,
                                  [e._id]: ev.target.value,
                                }))
                              }
                              placeholder="Approval / rejection remark (required) *"
                              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-700 resize-none"
                            />
                            {remarkMap[errKey] && (
                              <p className="text-rose-600 text-xs font-medium">
                                {remarkMap[errKey]}
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(e._id, approveAction)
                                }
                                disabled={
                                  actionLoading === e._id + approveAction
                                }
                                className="flex-1 flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold py-2 rounded-lg transition"
                              >
                                {actionLoading === e._id + approveAction ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ThumbsUp className="w-3.5 h-3.5" />
                                )}
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(e._id, rejectAction)
                                }
                                disabled={
                                  actionLoading === e._id + rejectAction
                                }
                                className="flex-1 flex items-center justify-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold py-2 rounded-lg transition"
                              >
                                {actionLoading === e._id + rejectAction ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ThumbsDown className="w-3.5 h-3.5" />
                                )}
                                Reject
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-slate-500 text-xs text-center py-2">
                            {isOwnClaim
                              ? 'Self-approval blocked: Only Finance Admin can review your claim.'
                              : `This claim requires ${
                                  e.status === 'PENDING_MANAGER'
                                    ? 'Manager'
                                    : 'Admin'
                                } action.`}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─ 3. Expense Submission Form (USER and MANAGER) ─ */}
      {showSubmitAndMine && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h2 className="font-heading text-slate-900 font-bold text-sm flex items-center gap-2">
              <Send className="w-4 h-4 text-blue-700" />
              {isManager
                ? 'Submit My Expense (Auto-Escalated to Finance Admin)'
                : 'Submit New Expense Claim'}
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
              <Lock className="w-3 h-3" /> Receipt Bill Mandatory
            </span>
          </div>

          {isManager && (
            <div className="mb-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Anti-Self-Approval Governance:</strong> Any expense
                submitted by a Manager is unconditionally flagged{' '}
                <code className="font-semibold">
                  MANAGER_SELF_CLAIM_ADMIN_REVIEW
                </code>{' '}
                and routed directly to Finance Admin regardless of amount.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      category: e.target.value as ExpenseCategory,
                    }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c} (cap: {formatINR(CATEGORY_CAPS[c])})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Amount (₹) *
                </label>
                <input
                  type="number"
                  value={form.amount}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, amount: e.target.value }))
                  }
                  placeholder="e.g., 1250"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Merchant *
                </label>
                <input
                  value={form.merchant}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, merchant: e.target.value }))
                  }
                  placeholder="e.g., IndiGo Airlines"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Location
                </label>
                <input
                  value={form.location}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, location: e.target.value }))
                  }
                  placeholder="e.g., Delhi, India"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Expense Date *
                </label>
                <input
                  type="date"
                  value={form.expenseDate}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, expenseDate: e.target.value }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Business Justification
                </label>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Brief business reason"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            {/* Mandatory Receipt Upload & Groq OCR Panel */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-slate-700 text-xs font-medium block">
                  Receipt Bill Upload (Image / PDF) *
                </label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-lg transition"
                >
                  <Upload className="w-3.5 h-3.5" /> Upload Receipt Image / PDF
                </button>
              </div>

              {receiptUrl ? (
                <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold truncate">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    Attached: {receiptFileName || 'Verified Receipt Bill'}
                  </span>
                  <button
                    type="button"
                    onClick={clearReceiptAttachment}
                    className="text-slate-500 hover:text-rose-700 transition shrink-0"
                    title="Remove receipt"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  Upload an Image/PDF bill or run OCR on a receipt below to
                  unlock submission.
                </div>
              )}

              <textarea
                rows={4}
                value={receiptText}
                onChange={(e) => setReceiptText(e.target.value)}
                placeholder="Paste receipt text or upload an Image / PDF bill above..."
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 font-mono focus:outline-none focus:border-blue-700 resize-none"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={loadCleanSample}
                  className="flex-1 text-xs bg-slate-100 border border-slate-300 text-slate-700 rounded-lg py-2 hover:bg-slate-200 transition font-semibold"
                >
                  Load Sample Receipt Text (₹1,250)
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  (receiptImageBase64 || receiptText) &&
                  runOCR(
                    receiptImageBase64
                      ? { imageBase64: receiptImageBase64 }
                      : { receiptText },
                    parseFloat(form.amount) || undefined,
                  )
                }
                disabled={ocrLoading || (!receiptText && !receiptImageBase64)}
                className="w-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 border border-slate-300 text-slate-800 text-xs font-semibold py-2 rounded-lg transition"
              >
                {ocrLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                {ocrLoading
                  ? 'Scanning with Groq Vision AI...'
                  : 'Scan & Verify Receipt via Groq OCR'}
              </button>
              {ocrError && <p className="text-rose-600 text-xs">{ocrError}</p>}

              {/* Side-by-Side Comparison Pill Bar */}
              {receiptUrl && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
                  <div className="px-3 py-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                      Your Entered Amount
                    </span>
                    <span className="text-sm font-bold tabular-nums text-slate-900">
                      ₹{Number(form.amount || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div
                    className={`px-3 py-2 rounded-lg border ${
                      ocrExtractedAmount === null
                        ? 'bg-amber-50 border-amber-200'
                        : hasAmountMismatch
                          ? 'bg-rose-50 border-rose-300'
                          : 'bg-emerald-50 border-emerald-200'
                    }`}
                  >
                    <span className="text-[10px] uppercase tracking-wider text-slate-600 font-semibold block">
                      Bill Detected Amount
                    </span>
                    {ocrExtractedAmount !== null ? (
                      <span
                        className={`text-sm font-bold tabular-nums ${
                          hasAmountMismatch
                            ? 'text-rose-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        ₹{ocrExtractedAmount.toLocaleString('en-IN')}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-800">
                        Not Detected (Manual Review)
                      </span>
                    )}
                  </div>
                </div>
              )}

              {ocrData && (
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    hasAmountMismatch
                      ? 'bg-rose-50 border-rose-200'
                      : ocrExtractedAmount === null
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <p
                    className={`font-bold mb-2 flex items-center gap-1 ${
                      hasAmountMismatch
                        ? 'text-rose-700'
                        : ocrExtractedAmount === null
                          ? 'text-amber-800'
                          : 'text-emerald-700'
                    }`}
                  >
                    {hasAmountMismatch ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {hasAmountMismatch
                      ? 'RECEIPT AMOUNT MISMATCH — SUBMISSION BLOCKED'
                      : ocrExtractedAmount === null
                        ? 'Receipt Attached — Manual Review Mode'
                        : 'Receipt Verified — Amount Matches'}
                  </p>
                  <div className="grid grid-cols-2 gap-1 text-slate-600">
                    <span>Merchant:</span>
                    <span className="text-slate-900 font-medium">
                      {ocrData.extractedMerchant || 'Not detected'}
                    </span>
                    <span>Date:</span>
                    <span className="text-slate-900">
                      {ocrData.extractedDate || 'Not detected'}
                    </span>
                    <span>Extracted Amount:</span>
                    <span
                      className={`tabular-nums font-bold ${
                        hasAmountMismatch
                          ? 'text-rose-700'
                          : ocrExtractedAmount === null
                            ? 'text-amber-800'
                            : 'text-emerald-700'
                      }`}
                    >
                      {ocrData.extractedAmount !== null
                        ? `₹${ocrData.extractedAmount.toLocaleString('en-IN')}`
                        : 'Unreadable / Not Detected'}
                    </span>
                    <span>Your Entered Amount:</span>
                    <span className="text-slate-900 tabular-nums">
                      {form.amount ? formatINR(parseFloat(form.amount)) : '—'}
                    </span>
                    <span>Confidence:</span>
                    <span className="text-slate-900 tabular-nums">
                      {Math.round(ocrData.confidence * 100)}%
                    </span>
                    <span>Engine:</span>
                    <span className="text-slate-500">{ocrData.source}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {hasAmountMismatch && ocrExtractedAmount !== null && (
            <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="font-semibold">
                ⚠️ Submission Blocked: Entered amount (₹
                {Number(form.amount).toLocaleString('en-IN')}) does not match
                the uploaded receipt amount (₹
                {ocrExtractedAmount.toLocaleString('en-IN')}). Please correct
                the amount to match the bill.
              </span>
            </div>
          )}

          {submitError && !hasAmountMismatch && (
            <div className="mt-4 rounded-lg border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="font-medium">{submitError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-200">
            <div>
              {submitSuccess && (
                <p className="text-emerald-700 text-xs font-medium">
                  {submitSuccess}
                </p>
              )}
              {!submitError && !submitSuccess && !receiptUrl && (
                <p className="text-slate-500 text-xs">
                  Submit Expense is locked until a receipt bill is uploaded or
                  OCR-scanned.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={
                submitLoading || !receiptUrl.trim() || hasAmountMismatch
              }
              className="flex items-center gap-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition shadow-sm"
            >
              {submitLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {submitLoading
                ? 'Submitting...'
                : isManager
                  ? 'Submit My Expense to Admin'
                  : 'Submit Expense'}
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf"
            onChange={handleBillFileUpload}
            className="hidden"
          />
        </div>
      )}

      {/* ─ 4. My Submitted Claims (USER and MANAGER) — ZERO self Approve/Reject buttons ─ */}
      {showSubmitAndMine && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h2 className="font-heading text-slate-900 font-bold text-sm mb-4 flex items-center gap-2">
            {isManager ? (
              <ClipboardList className="w-4 h-4 text-blue-700" />
            ) : (
              <Eye className="w-4 h-4 text-slate-500" />
            )}
            My Submitted Claims ({myExpenses.length})
          </h2>
          {myExpenses.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-6">
              No claims found for {activePersona?.name}.
            </p>
          ) : (
            <div className="space-y-2">
              {myExpenses.slice(0, 15).map((e) => (
                <div
                  key={e._id}
                  className="bg-slate-50/70 border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-slate-900 text-sm font-semibold truncate">
                        {e.merchant}
                      </span>
                      {e.location && (
                        <span className="text-slate-500 text-xs inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {e.location}
                        </span>
                      )}
                      <span className="text-slate-500 text-xs">
                        {e.category}
                      </span>
                      {e.policyFlags.map((f) => (
                        <span
                          key={f}
                          className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${FLAG_LABELS[f].color}`}
                        >
                          {FLAG_LABELS[f].label}
                        </span>
                      ))}
                    </div>
                    <p className="text-slate-500 text-xs mt-0.5">
                      {e.expenseDate.slice(0, 10)} · v{e.version}
                      {e.receiptFileName ? ` · Receipt: ${e.receiptFileName}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-slate-900 font-bold text-sm tabular-nums">
                      {formatINR(e.amount)}
                    </span>
                    <span
                      className={`text-[11px] px-2.5 py-0.5 rounded border font-semibold ${STATUS_STYLES[e.status]}`}
                    >
                      {getStatusBadgeLabel(e, true)}
                    </span>
                    {e.status === 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => openResubmit(e)}
                        className="flex items-center gap-1 text-xs bg-blue-700 hover:bg-blue-800 text-white px-2.5 py-1.5 rounded-lg transition font-semibold"
                      >
                        <Edit3 className="w-3 h-3" /> Edit &amp; Resubmit
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─ 5. Admin Company-Wide Ledger Preview ─ */}
      {isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h2 className="font-heading text-slate-900 font-bold text-sm mb-4">
            Company Expense Ledger (Latest 15 Claims)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase text-[10px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Dept</th>
                  <th className="py-2.5 px-3">Merchant</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {expenses.slice(0, 15).map((e) => (
                  <tr
                    key={e._id}
                    className="border-b border-slate-100 hover:bg-slate-50/60"
                  >
                    <td className="py-2.5 px-3 text-slate-500 tabular-nums">
                      {e.expenseDate.slice(0, 10)}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {e.userName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {e.department}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">
                      {e.merchant}
                      {e.location && (
                        <span className="text-[11px] text-slate-500 block truncate">
                          {e.location}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{e.category}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                      {formatINR(e.amount)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${STATUS_STYLES[e.status]}`}
                      >
                        {e.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─ Resubmit Drawer (Mandatory Receipt) ─ */}
      {resubmitExpense && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm flex items-end md:items-center justify-center z-50 p-4"
          onClick={() => setResubmitExpense(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-heading text-slate-900 font-bold text-lg mb-1">
              Edit &amp; Resubmit — v{resubmitExpense.version + 1}
            </h3>
            <p className="text-slate-500 text-xs mb-2">
              Original claim: {resubmitExpense.merchant} ·{' '}
              {formatINR(resubmitExpense.amount)}
            </p>
            {resubmitExpense.auditTrail
              .filter(
                (a: IAuditEntry) =>
                  a.action === 'MANAGER_REJECTED' ||
                  a.action === 'ADMIN_REJECTED',
              )
              .map((a: IAuditEntry, i: number) => (
                <div
                  key={i}
                  className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 mb-3 text-xs"
                >
                  <p className="text-rose-700 font-semibold">
                    Rejection Remark ({a.actorName}):
                  </p>
                  <p className="text-rose-600 mt-0.5">{a.remark}</p>
                </div>
              ))}
            <div className="space-y-3 mt-3">
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Updated Amount (₹)
                </label>
                <input
                  type="number"
                  value={resubmitForm.amount}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, amount: e.target.value }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Updated Merchant
                </label>
                <input
                  value={resubmitForm.merchant}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, merchant: e.target.value }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Updated Location
                </label>
                <input
                  value={resubmitForm.location}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, location: e.target.value }))
                  }
                  placeholder="e.g., Delhi, India"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Updated Description
                </label>
                <input
                  value={resubmitForm.description}
                  onChange={(e) =>
                    setResubmitForm((f) => ({
                      ...f,
                      description: e.target.value,
                    }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-700 text-xs font-medium">
                    Receipt Proof * (Mandatory)
                  </label>
                  <button
                    type="button"
                    onClick={() => resubmitFileRef.current?.click()}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    Replace Receipt Bill
                  </button>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700">
                  {resubmitForm.receiptUrl
                    ? `Attached: ${resubmitForm.receiptFileName || resubmitForm.receiptUrl}`
                    : 'No receipt attached — upload required'}
                </div>
                <input
                  ref={resubmitFileRef}
                  type="file"
                  accept="image/*,.pdf"
                  onChange={handleResubmitFileUpload}
                  className="hidden"
                />
              </div>
              <div>
                <label className="text-slate-700 text-xs font-medium mb-1 block">
                  Correction Notes * (required)
                </label>
                <textarea
                  rows={3}
                  value={resubmitForm.remark}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, remark: e.target.value }))
                  }
                  placeholder="Explain the corrections made..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 resize-none"
                />
              </div>
              {resubmitError && (
                <p className="text-rose-600 text-xs font-medium">
                  {resubmitError}
                </p>
              )}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleResubmit}
                  disabled={
                    resubmitLoading || !resubmitForm.receiptUrl.trim()
                  }
                  className="flex-1 flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 text-white text-sm font-semibold py-2.5 rounded-lg transition"
                >
                  {resubmitLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {resubmitLoading ? 'Resubmitting...' : 'Resubmit v2'}
                </button>
                <button
                  type="button"
                  onClick={() => setResubmitExpense(null)}
                  className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
