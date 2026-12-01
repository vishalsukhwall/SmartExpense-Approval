'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import {
  Upload,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Edit3,
  Send,
  FileText,
  Camera,
  Lock,
  X,
  Eye,
  Tag,
  IndianRupee,
  Calendar,
  Store,
  MapPin,
  Briefcase,
  ChevronDown,
  ChevronUp,
  CloudUpload,
} from 'lucide-react';
import PortalNavbar from '../../components/PortalNavbar';
import type {
  ExpenseCategory,
  IAuditEntry,
  IExpense,
  PolicyFlag,
} from '../../types/spendGuard';
import {
  getRoleDashboardPath,
  getServerSessionSnapshot,
  getSessionSnapshot,
  parseStoredUser,
  subscribeSession,
  writeStoredSession,
} from '../../lib/sessionClient';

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

export default function EmployeeWorkspacePage() {
  const router = useRouter();
  const rawSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const authChecked = rawSession !== undefined;
  const currentUser = useMemo(() => parseStoredUser(rawSession), [rawSession]);

  const [expenses, setExpenses] = useState<IExpense[]>([]);
  const [mongoConnected, setMongoConnected] = useState(false);
  const [groqReady, setGroqReady] = useState(false);

  // Submission state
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
  const [ocrData, setOcrData] = useState<IExpense['receiptExtractedData'] | null>(
    null,
  );
  const [ocrError, setOcrError] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [showRawReceiptText, setShowRawReceiptText] = useState(false);
  const [isDraggingReceipt, setIsDraggingReceipt] = useState(false);

  // Resubmit drawer state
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

  const fileRef = useRef<HTMLInputElement>(null);
  const resubmitFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!authChecked) return;
    if (!currentUser) {
      router.replace('/');
    } else if (currentUser.role !== 'USER') {
      router.replace(getRoleDashboardPath(currentUser.role));
    }
  }, [authChecked, currentUser, router]);

  const loadData = useCallback(async () => {
    try {
      const [expRes, ocrRes] = await Promise.all([
        fetch('/api/expenses'),
        fetch('/api/ocr-receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ receiptText: 'test', claimedAmount: 100 }),
        }),
      ]);
      const [expJson, ocrJson] = await Promise.all([
        expRes.json(),
        ocrRes.json(),
      ]);
      if (expJson.success) {
        setExpenses(expJson.expenses);
        setMongoConnected(expJson.meta?.mongoConnected ?? false);
      }
      setGroqReady(ocrJson.success && ocrJson.data?.source === 'groq-live');
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'USER') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser, loadData]);

  const handleSignOut = async () => {
    writeStoredSession(null);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await nextAuthSignOut({ redirect: false }).catch(() => {});
    router.push('/');
  };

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
        typeof json.data.extractedAmount === 'number'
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
      // CRITICAL: Only auto-fill claimedAmount if empty or 0 — never overwrite manual entry
      if (detected !== null && (!form.amount || Number(form.amount) === 0)) {
        setForm((f) =>
          !f.amount || Number(f.amount) === 0
            ? { ...f, amount: String(detected) }
            : f,
        );
      }
      if (
        json.data.extractedMerchant &&
        json.data.extractedMerchant !== 'Unknown Merchant'
      ) {
        setForm((f) => ({ ...f, merchant: json.data.extractedMerchant }));
      }
      if (json.data.extractedDate) {
        setForm((f) => ({ ...f, expenseDate: json.data.extractedDate }));
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR failed');
    } finally {
      setOcrLoading(false);
    }
  };

  const processReceiptFile = async (file: File) => {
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
        runOCR(
          { receiptText: pdfHint },
          parseFloat(form.amount) || undefined,
          dataUrl,
          file.name,
          clientHash,
        );
      } else {
        setReceiptImageBase64(dataUrl);
        runOCR(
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

  const handleBillFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processReceiptFile(file);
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

  const clearReceipt = () => {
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
    if (!currentUser) return;
    if (!form.amount || Number(form.amount) < 1) {
      setSubmitError('Expense amount must be at least ₹1.');
      return;
    }
    if (!receiptUrl.trim()) {
      setSubmitError(
        'Receipt bill upload is mandatory before submitting an expense request.',
      );
      return;
    }
    if (hasAmountMismatch && ocrExtractedAmount !== null) {
      setSubmitError(
        `Submission Blocked: Entered amount (₹${Number(form.amount).toLocaleString('en-IN')}) does not match the uploaded receipt amount (₹${ocrExtractedAmount.toLocaleString('en-IN')}). Please correct the amount to match the bill.`,
      );
      return;
    }
    if (!form.amount || !form.merchant || !form.expenseDate) {
      setSubmitError('Fill in category, amount, merchant, and date.');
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
          userId: currentUser._id,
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
        `Expense submitted (${json.expense.status}). ${
          json.expense.policyFlags.length > 0
            ? 'Policy flags detected — routed for review.'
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
      clearReceipt();
      await loadData();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitLoading(false);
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

  const handleResubmitFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setResubmitForm((prev) => ({
        ...prev,
        receiptUrl: reader.result as string,
        receiptFileName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleResubmit = async () => {
    if (!resubmitExpense || !currentUser) return;
    if (!resubmitForm.amount || Number(resubmitForm.amount) < 1) {
      setResubmitError('Expense amount must be at least ₹1.');
      return;
    }
    if (!resubmitForm.receiptUrl.trim()) {
      setResubmitError('Receipt bill upload is mandatory.');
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
          actorId: currentUser._id,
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
      if (!json.success) throw new Error(json.error || 'Resubmission failed');
      setResubmitExpense(null);
      await loadData();
    } catch (err) {
      setResubmitError(
        err instanceof Error ? err.message : 'Resubmission failed',
      );
    } finally {
      setResubmitLoading(false);
    }
  };

  if (!authChecked || !currentUser || currentUser.role !== 'USER') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  const myExpenses = expenses.filter((e) => e.userId === currentUser._id);
  const parsedAmount = parseFloat(form.amount) || 0;
  const activeCap = CATEGORY_CAPS[form.category];
  const exceedsCapPreview = parsedAmount > activeCap;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <PortalNavbar
        currentUser={currentUser}
        portalLabel="Employee Workspace"
        roleSubtitle={`${currentUser.name} • ${currentUser.department}`}
        mongoConnected={mongoConnected}
        groqReady={groqReady}
        onSignOut={handleSignOut}
      />

      <main className="max-w-6xl mx-auto p-8 space-y-6">
        {/* Section 1: Submit New Expense Claim */}
        <section className="bg-white border border-slate-200/80 rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-100">
            <div>
              <h1 className="font-heading text-lg font-bold text-slate-900 flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
                  <Send className="w-4 h-4" />
                </span>
                Submit New Expense Claim
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Upload a receipt bill for instant OCR verification, track your live policy cap, and submit in INR (₹).
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80">
              <Lock className="w-3 h-3" /> Receipt Bill Mandatory
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Panel: Slate Input Groups & Live Policy Cap Meter */}
            <div className="lg:col-span-6 bg-slate-50/60 border border-slate-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-blue-600" />
                  Expense Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      category: e.target.value as ExpenseCategory,
                    }))
                  }
                  className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c} (Policy Cap: {formatINR(CATEGORY_CAPS[c])})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-blue-600" />
                    Amount (₹ INR) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.amount}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 1) return;
                      setForm((f) => ({ ...f, amount: val }));
                    }}
                    placeholder="e.g., 1250"
                    className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 tabular-nums shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    value={form.expenseDate}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, expenseDate: e.target.value }))
                    }
                    className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>

              {/* Live Policy-Cap Progress Indicator */}
              {(() => {
                const capRatio = activeCap > 0 ? (parsedAmount / activeCap) * 100 : 0;
                const clampedPct = Math.min(Math.round(capRatio), 100);
                const nearCap = capRatio >= 80 && !exceedsCapPreview;
                return (
                  <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-600 flex items-center gap-1.5">
                        {exceedsCapPreview ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                        ) : (
                          <CheckCircle2
                            className={`w-3.5 h-3.5 ${
                              nearCap ? 'text-amber-600' : 'text-emerald-600'
                            }`}
                          />
                        )}
                        {form.category} Cap Utilization
                      </span>
                      <span
                        className={`font-bold tabular-nums ${
                          exceedsCapPreview
                            ? 'text-rose-600'
                            : nearCap
                              ? 'text-amber-600'
                              : 'text-emerald-600'
                        }`}
                      >
                        {formatINR(parsedAmount)} / {formatINR(activeCap)} (
                        {Math.round(capRatio)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          exceedsCapPreview
                            ? 'bg-rose-600'
                            : nearCap
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>
                    {parsedAmount > 0 && (
                      <p className="text-[11px] text-slate-500">
                        {exceedsCapPreview
                          ? `Exceeds single-claim ${form.category} limit — claim will be flagged for review.`
                          : `Within ${form.category} limit.`}
                        {parsedAmount > 15000 &&
                          ' Amounts above ₹15,000 auto-escalate to Admin.'}
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <Store className="w-3.5 h-3.5 text-blue-600" />
                    Merchant *
                  </label>
                  <input
                    value={form.merchant}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, merchant: e.target.value }))
                    }
                    placeholder="e.g., Akasa Air"
                    className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    Location
                  </label>
                  <input
                    value={form.location}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, location: e.target.value }))
                    }
                    placeholder="e.g., Mumbai, India"
                    className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-blue-600" />
                  Business Justification
                </label>
                <input
                  value={form.description}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Client meeting, travel, or software renewal..."
                  className="w-full bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 shadow-xs focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            </div>

            {/* Right Panel: Dashed Drag-and-Drop Receipt Upload Zone */}
            <div className="lg:col-span-6 space-y-4">
              <div
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingReceipt(true);
                }}
                onDragLeave={() => setIsDraggingReceipt(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingReceipt(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) void processReceiptFile(dropped);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileRef.current?.click();
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                  isDraggingReceipt
                    ? 'border-blue-600 bg-blue-50/70'
                    : receiptUrl
                      ? 'border-emerald-300 bg-emerald-50/40 hover:border-emerald-400'
                      : 'border-slate-300 bg-slate-50/60 hover:border-blue-500 hover:bg-blue-50/30'
                }`}
              >
                <div className="mx-auto w-11 h-11 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center justify-center mb-3">
                  {ocrLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  ) : (
                    <CloudUpload className="w-5 h-5 text-blue-600" />
                  )}
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {ocrLoading
                    ? 'Scanning receipt with Groq Vision AI...'
                    : receiptUrl
                      ? 'Replace uploaded receipt bill'
                      : 'Drag & drop receipt image or PDF'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  or{' '}
                  <span className="text-blue-600 font-semibold">
                    browse files
                  </span>{' '}
                  from your device · Auto-scans merchant, date &amp; total
                </p>
              </div>

              {receiptUrl ? (
                <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold truncate">
                    <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    Attached: {receiptFileName || 'Receipt Bill'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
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
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:text-blue-800 bg-white border border-blue-200 px-2.5 py-1 rounded-lg transition disabled:opacity-50"
                    >
                      <Camera className="w-3 h-3" />
                      Re-Scan
                    </button>
                    <button
                      type="button"
                      onClick={clearReceipt}
                      className="text-slate-500 hover:text-rose-700"
                      title="Remove receipt"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-amber-50/80 border border-amber-200/80 rounded-xl px-3.5 py-2.5 text-xs text-amber-800">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Attach a bill image/PDF above or paste raw receipt text below to unlock submission.
                </div>
              )}

              {ocrError && (
                <p className="text-rose-600 text-xs font-medium bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {ocrError}
                </p>
              )}

              {receiptUrl && (
                <div className="grid grid-cols-2 gap-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 text-xs">
                  <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/80">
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
                  className={`rounded-xl border p-3.5 text-xs ${
                    hasAmountMismatch
                      ? 'bg-rose-50 border-rose-200'
                      : ocrExtractedAmount === null
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <p
                    className={`font-bold mb-1.5 flex items-center gap-1.5 ${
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
                      ? 'Receipt Amount Mismatch — Submission Blocked'
                      : ocrExtractedAmount === null
                        ? 'Receipt Attached — Manual Review Mode'
                        : 'Receipt Verified by OCR'}
                  </p>
                  <div className="grid grid-cols-2 gap-1 text-slate-600">
                    <span>Merchant:</span>
                    <span className="text-slate-900 font-medium">
                      {ocrData.extractedMerchant || 'Not detected'}
                    </span>
                    <span>Extracted Total:</span>
                    <span className="font-bold tabular-nums text-slate-900">
                      {ocrData.extractedAmount !== null
                        ? formatINR(ocrData.extractedAmount)
                        : 'Unreadable / Not Detected'}
                    </span>
                  </div>
                </div>
              )}

              {/* Compact Collapsible Raw Receipt Text Toggle */}
              <div className="border border-slate-200/80 rounded-xl bg-slate-50/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowRawReceiptText((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-100/70 transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-slate-500" />
                    Or paste raw receipt text
                  </span>
                  {showRawReceiptText ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>
                {showRawReceiptText && (
                  <div className="p-3.5 pt-2 border-t border-slate-200/80 bg-white space-y-2.5">
                    <textarea
                      rows={4}
                      value={receiptText}
                      onChange={(e) => setReceiptText(e.target.value)}
                      placeholder="Paste plain receipt text here..."
                      className="w-full bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 text-xs text-slate-800 font-mono focus:outline-none focus:border-blue-600 resize-none"
                    />
                    <div className="flex flex-wrap gap-2">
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
                        disabled={
                          ocrLoading || (!receiptText && !receiptImageBase64)
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 border border-blue-200 text-blue-700 text-xs font-semibold py-2 px-3 rounded-lg transition"
                      >
                        {ocrLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        {ocrLoading ? 'Scanning...' : 'Scan Text via Groq OCR'}
                      </button>
                      <button
                        type="button"
                        onClick={loadCleanSample}
                        className="inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-semibold py-2 px-3 rounded-lg transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Sample Text (₹1,250)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {hasAmountMismatch && ocrExtractedAmount !== null && (
            <div className="mt-5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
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
            <div className="mt-5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="font-medium">{submitError}</span>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              {submitSuccess && (
                <p className="text-emerald-700 text-xs font-semibold">
                  {submitSuccess}
                </p>
              )}
            </div>
            <button
              onClick={handleSubmit}
              disabled={
                submitLoading ||
                !receiptUrl.trim() ||
                hasAmountMismatch ||
                Number(form.amount) < 1
              }
              className="inline-flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-500 disabled:shadow-none disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold px-6 py-2.5 rounded-xl transition shadow-md shadow-blue-600/20"
            >
              {submitLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {submitLoading ? 'Submitting...' : 'Submit Expense'}
            </button>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf"
            onChange={handleBillFileUpload}
            className="hidden"
          />
        </section>

        {/* Section 2: My Claims & Resubmissions */}
        <section className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-5">
            <h2 className="font-heading text-lg font-bold text-slate-900 flex items-center gap-2">
              <Eye className="w-4 h-4 text-slate-500" />
              My Claims &amp; Resubmissions ({myExpenses.length})
            </h2>
          </div>

          {myExpenses.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              No expense claims submitted yet.
            </p>
          ) : (
            <div className="space-y-3">
              {myExpenses.map((e) => (
                <div
                  key={e._id}
                  className="bg-slate-50/70 border border-slate-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {e.merchant}
                      </span>
                      {e.location && (
                        <span className="text-xs text-slate-500 inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {e.location}
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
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
                    <p className="text-xs text-slate-500 mt-1">
                      {e.expenseDate.slice(0, 10)} · Version v{e.version}
                      {e.receiptFileName ? ` · ${e.receiptFileName}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatINR(e.amount)}
                    </span>
                    <span
                      className={`text-[11px] px-2.5 py-1 rounded-full border font-semibold ${STATUS_STYLES[e.status]}`}
                    >
                      {e.status.replace(/_/g, ' ')}
                    </span>
                    {e.status === 'REJECTED' && (
                      <button
                        onClick={() => openResubmit(e)}
                        className="inline-flex items-center gap-1.5 text-xs bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 rounded-lg font-semibold transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Revise &amp; Resubmit v2
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Revise & Resubmit v2 Drawer */}
      {resubmitExpense && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setResubmitExpense(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-heading text-lg font-bold text-slate-900">
              Revise &amp; Resubmit — v{resubmitExpense.version + 1}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-3">
              {resubmitExpense.merchant} · {formatINR(resubmitExpense.amount)}
            </p>
            {resubmitExpense.auditTrail
              .filter(
                (a: IAuditEntry) =>
                  a.action === 'MANAGER_REJECTED' ||
                  a.action === 'ADMIN_REJECTED',
              )
              .map((a: IAuditEntry, idx: number) => (
                <div
                  key={idx}
                  className="bg-rose-50 border border-rose-200 rounded-xl p-3 mb-3 text-xs"
                >
                  <p className="font-semibold text-rose-700">
                    Rejection Remark ({a.actorName}):
                  </p>
                  <p className="text-rose-600 mt-0.5">{a.remark}</p>
                </div>
              ))}

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Updated Amount (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  value={resubmitForm.amount}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val !== '' && Number(val) < 1) return;
                    setResubmitForm((f) => ({ ...f, amount: val }));
                  }}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Updated Merchant
                </label>
                <input
                  value={resubmitForm.merchant}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, merchant: e.target.value }))
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Updated Location
                </label>
                <input
                  value={resubmitForm.location}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, location: e.target.value }))
                  }
                  placeholder="e.g., Mumbai, India"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    Receipt Bill *
                  </label>
                  <button
                    type="button"
                    onClick={() => resubmitFileRef.current?.click()}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    Upload New Bill
                  </button>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700">
                  {resubmitForm.receiptUrl
                    ? `Attached: ${resubmitForm.receiptFileName || resubmitForm.receiptUrl}`
                    : 'No receipt attached'}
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
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Correction Notes *
                </label>
                <textarea
                  rows={3}
                  value={resubmitForm.remark}
                  onChange={(e) =>
                    setResubmitForm((f) => ({ ...f, remark: e.target.value }))
                  }
                  placeholder="Describe your corrections..."
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-emerald-600 resize-none"
                />
              </div>
              {resubmitError && (
                <p className="text-xs text-rose-600 font-medium">
                  {resubmitError}
                </p>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleResubmit}
                  disabled={
                    resubmitLoading ||
                    !resubmitForm.receiptUrl.trim() ||
                    Number(resubmitForm.amount) < 1
                  }
                  className="flex-1 inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-sm font-semibold py-2.5 rounded-xl transition"
                >
                  {resubmitLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  Resubmit v2
                </button>
                <button
                  onClick={() => setResubmitExpense(null)}
                  className="px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition"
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