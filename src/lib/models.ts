// ============================================================
// SpendGuard AI — Mongoose Models (v3)
// ============================================================
import mongoose, { Schema } from 'mongoose';
import type { IUser, IExpense, IDepartmentBudget } from '../types/spendGuard';

const UserSchema = new Schema<IUser>(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true },
    email: { type: String, required: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['USER', 'MANAGER', 'ADMIN'], required: true },
    department: {
      type: String,
      enum: ['Engineering', 'Sales', 'Operations'],
      required: true,
    },
    managerId: { type: String },
    managerName: { type: String },
    createdAt: { type: String, required: true },
    accountStatus: {
      type: String,
      enum: ['ACTIVE', 'PENDING_MANAGER_APPROVAL', 'PENDING_ADMIN_APPROVAL', 'REJECTED'],
      required: true,
      default: 'PENDING_MANAGER_APPROVAL',
    },
    authProvider: {
      type: String,
      enum: ['CREDENTIALS', 'GOOGLE'],
      required: true,
      default: 'CREDENTIALS',
    },
    googleId: { type: String, unique: true, sparse: true },
    avatarUrl: { type: String },
  },
  { _id: false },
);

UserSchema.index({ email: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });
UserSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const AuditEntrySchema = new Schema(
  {
    action: { type: String, required: true },
    actorId: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    timestamp: { type: String, required: true },
    remark: { type: String },
    version: { type: Number },
  },
  { _id: false },
);

const ReceiptDataSchema = new Schema(
  {
    extractedMerchant: String,
    extractedDate: String,
    extractedAmount: Number,
    confidence: Number,
    mismatchDetected: Boolean,
    receiptHash: String,
    source: String,
  },
  { _id: false },
);

const ExpenseSchema = new Schema<IExpense>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    department: { type: String, required: true },
    category: { type: String, required: true },
    amount: { type: Number, required: true },
    merchant: { type: String, required: true },
    location: { type: String },
    expenseDate: { type: String, required: true },
    description: { type: String, required: true },
    receiptUrl: { type: String },
    receiptFileName: { type: String },
    receiptImageBase64: { type: String },
    receiptText: { type: String },
    ocrAmount: { type: Number },
    receiptHash: { type: String, index: true },
    isFlagged: { type: Boolean, default: false },
    receiptExtractedData: { type: ReceiptDataSchema },
    policyFlags: [{ type: String }],
    status: { type: String, required: true },
    version: { type: Number, required: true, default: 1 },
    managerId: { type: String },
    managerName: { type: String },
    auditTrail: [AuditEntrySchema],
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
  },
  { _id: false },
);

const BudgetSchema = new Schema<IDepartmentBudget>(
  {
    _id: { type: String, required: true },
    department: { type: String, required: true },
    monthlyLimit: { type: Number, required: true },
    currentMonthSpent: { type: Number, required: true, default: 0 },
    month: { type: String, required: true },
  },
  { _id: false },
);

export const UserModel =
  (mongoose.models.User as mongoose.Model<IUser>) ||
  mongoose.model<IUser>('User', UserSchema);

export const ExpenseModel =
  (mongoose.models.Expense as mongoose.Model<IExpense>) ||
  mongoose.model<IExpense>('Expense', ExpenseSchema);

export const BudgetModel =
  (mongoose.models.DepartmentBudget as mongoose.Model<IDepartmentBudget>) ||
  mongoose.model<IDepartmentBudget>('DepartmentBudget', BudgetSchema);
