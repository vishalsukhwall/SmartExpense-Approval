// ============================================================
// SpendGuard AI — Shared TypeScript Interfaces (v3 — Executive)
// ============================================================

export type UserRole = 'USER' | 'MANAGER' | 'ADMIN';

export type Department = 'Engineering' | 'Sales' | 'Operations';

export type ExpenseCategory =
  | 'Travel'
  | 'Meals'
  | 'Software'
  | 'Lodging'
  | 'Client Entertainment';

export type ExpenseStatus =
  | 'PENDING_MANAGER'
  | 'ESCALATED_ADMIN'
  | 'APPROVED'
  | 'REJECTED';

export type PolicyFlag =
  | 'CATEGORY_CAP_EXCEEDED'
  | 'DUPLICATE_CLAIM_DETECTED'
  | 'SPLIT_BILL_EVASION'
  | 'RECEIPT_AMOUNT_MISMATCH'
  | 'MANAGER_SELF_CLAIM_ADMIN_REVIEW';

export type AuditAction =
  | 'SUBMITTED_V1'
  | 'RESUBMITTED_V2'
  | 'MANAGER_APPROVED'
  | 'MANAGER_REJECTED'
  | 'ESCALATED_TO_ADMIN'
  | 'ADMIN_APPROVED'
  | 'ADMIN_REJECTED';

export type AccountStatus =
  | 'ACTIVE'
  | 'PENDING_MANAGER_APPROVAL'
  | 'PENDING_ADMIN_APPROVAL'
  | 'REJECTED';

export type AuthProvider = 'CREDENTIALS' | 'GOOGLE';

export interface IUser {
  _id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  department: Department;
  managerId?: string;
  managerName?: string;
  createdAt: string;
  accountStatus: AccountStatus;
  authProvider: AuthProvider;
  googleId?: string;
  avatarUrl?: string;
}

export interface IReceiptExtractedData {
  extractedMerchant: string | null;
  extractedDate: string | null;
  extractedAmount: number | null;
  confidence: number;
  mismatchDetected: boolean;
  receiptHash?: string | null;
  source:
    | 'groq-vision'
    | 'groq-text'
    | 'deterministic-fallback'
    | 'groq-live'
    | 'offline-fallback';
}

export interface IAuditEntry {
  action: AuditAction;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  timestamp: string;
  remark?: string;
  version?: number;
}

export interface IExpense {
  _id: string;
  userId: string;
  userName: string;
  department: Department;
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
  isFlagged?: boolean;
  receiptExtractedData?: IReceiptExtractedData;
  policyFlags: PolicyFlag[];
  status: ExpenseStatus;
  version: number;
  managerId?: string;
  managerName?: string;
  auditTrail: IAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface IDepartmentBudget {
  _id: string;
  department: Department;
  monthlyLimit: number;
  currentMonthSpent: number;
  month: string; // 'YYYY-MM'
}

export interface IAnalyticsSummary {
  todaysRequestsCount: number;
  totalClaimedINR: number;
  pendingQueueCount: number;
  currentMonthSpend: number;
  previousMonthSpend: number;
  momDeltaPercent: number;
  departmentBudgets: {
    department: Department;
    monthlyLimit: number;
    spent: number;
    utilization: number;
  }[];
  yoyMonthlySeries: {
    month: string;
    year2025: number;
    year2026: number;
  }[];
}

export interface IMonthEndReport {
  subject: string;
  htmlPreview: string;
  stats: {
    currentMonthSpend: number;
    momDeltaPercent: number;
    yoyDeltaPercent: number;
    topCategories: { category: string; total: number }[];
    pendingCount: number;
    escalatedCount: number;
  };
  emailSent: boolean;
}

export interface PolicyEvalResult {
  flags: PolicyFlag[];
  mismatchDetected: boolean;
  initialStatus: ExpenseStatus;
}
