// ============================================================
// SpendGuard AI — Deterministic Policy & Fraud Engine
// ============================================================
import type {
  IExpense,
  ExpenseCategory,
  PolicyFlag,
  PolicyEvalResult,
  UserRole,
} from '../types/spendGuard';

const CATEGORY_CAPS: Record<ExpenseCategory, number> = {
  Meals: 1500,
  Travel: 8000,
  Software: 5000,
  Lodging: 10000,
  'Client Entertainment': 4000,
};

function normalise(str: string): string {
  return str.toLowerCase().replace(/\s+/g, ' ').trim();
}

export interface PolicyInput {
  candidate: Partial<IExpense> & {
    _id?: string;
    userId: string;
    category: ExpenseCategory;
    amount: number;
    merchant: string;
    expenseDate: string;
    ocrAmount?: number | null;
    receiptExtractedData?: IExpense['receiptExtractedData'];
  };
  existingExpenses: IExpense[];
  submitterRole: UserRole;
}

export function evaluateExpensePolicy({
  candidate,
  existingExpenses,
  submitterRole,
}: PolicyInput): PolicyEvalResult {
  const flags: PolicyFlag[] = [];
  let mismatchDetected = false;
  const claimed = Number(candidate.amount);

  // ─ 1. Category Cap Check ────────────────────────────────
  const cap = CATEGORY_CAPS[candidate.category];
  if (cap !== undefined && claimed > cap) {
    flags.push('CATEGORY_CAP_EXCEEDED');
  }

  // ─ 2. Duplicate Claim Check ─────────────────────────────
  const others = existingExpenses.filter(
    (e) => e.status !== 'REJECTED' && e._id !== candidate._id,
  );
  const isDuplicate = others.some(
    (e) =>
      e.userId === candidate.userId &&
      normalise(e.merchant) === normalise(candidate.merchant) &&
      e.expenseDate.slice(0, 10) === candidate.expenseDate.slice(0, 10) &&
      Math.abs(Number(e.amount) - claimed) < 1,
  );
  if (isDuplicate) {
    flags.push('DUPLICATE_CLAIM_DETECTED');
  }

  // ─ 3. Split-Bill Evasion Check (1-day & 7-day rolling window) ──
  const candidateTime = new Date(candidate.expenseDate.slice(0, 10)).getTime();
  const sevenDayCategory = others.filter((e) => {
    if (e.userId !== candidate.userId || e.category !== candidate.category) {
      return false;
    }
    const existingTime = new Date(e.expenseDate.slice(0, 10)).getTime();
    if (Number.isNaN(candidateTime) || Number.isNaN(existingTime)) {
      return e.expenseDate.slice(0, 10) === candidate.expenseDate.slice(0, 10);
    }
    const diffDays = Math.abs(candidateTime - existingTime) / (1000 * 60 * 60 * 24);
    return diffDays <= 6;
  });
  const combinedTotal =
    sevenDayCategory.reduce((s, e) => s + Number(e.amount), 0) + claimed;
  if (cap !== undefined && combinedTotal > cap && !isDuplicate) {
    flags.push('SPLIT_BILL_EVASION');
  }

  // ─ 4. Strict Receipt Amount Mismatch (₹1 tolerance) ─────
  const detected =
    candidate.ocrAmount ??
    candidate.receiptExtractedData?.extractedAmount ??
    null;
  if (
    detected !== null &&
    Number.isFinite(Number(detected)) &&
    Math.abs(claimed - Number(detected)) > 1
  ) {
    mismatchDetected = true;
    if (!flags.includes('RECEIPT_AMOUNT_MISMATCH')) {
      flags.push('RECEIPT_AMOUNT_MISMATCH');
    }
  }

  // ─ 5. Mandatory Escalation Routing ──────────────────────
  // Manager self-claims ALWAYS escalate to Admin regardless of amount
  if (submitterRole === 'MANAGER') {
    if (!flags.includes('MANAGER_SELF_CLAIM_ADMIN_REVIEW')) {
      flags.push('MANAGER_SELF_CLAIM_ADMIN_REVIEW');
    }
  }

  const initialStatus: IExpense['status'] =
    flags.includes('RECEIPT_AMOUNT_MISMATCH') ||
    flags.includes('SPLIT_BILL_EVASION') ||
    flags.includes('DUPLICATE_CLAIM_DETECTED') ||
    flags.includes('MANAGER_SELF_CLAIM_ADMIN_REVIEW') ||
    claimed > 15000
      ? 'ESCALATED_ADMIN'
      : 'PENDING_MANAGER';

  return { flags, mismatchDetected, initialStatus };
}
