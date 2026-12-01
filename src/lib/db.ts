// ============================================================
// SpendGuard AI — Dual-Mode DB Layer (MongoDB + Disk JSON + Memory)
// ============================================================
import fs from 'fs';
import path from 'path';
import type {
  IUser,
  IExpense,
  IDepartmentBudget,
  AccountStatus,
  UserRole,
} from '../types/spendGuard';
import {
  SEED_USERS,
  SEED_EXPENSES,
  SEED_BUDGETS,
  computeCurrentMonthSpent,
} from './seedData';

const BASE_DIR = fs.existsSync(
  path.join(process.cwd(), 'advaiya-starter', 'package.json'),
)
  ? path.join(process.cwd(), 'advaiya-starter')
  : process.cwd();
const DATA_DIR = path.join(BASE_DIR, 'data');
const DB_FILE = path.join(DATA_DIR, 'spendguard-db.json');

interface StoreShape {
  users: IUser[];
  expenses: IExpense[];
  budgets: IDepartmentBudget[];
  mongoConnected: boolean;
  initialized: boolean;
}

declare global {
  var __spendGuardStore: StoreShape | undefined;
}

function writeDiskStore(store: StoreShape): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify(
        {
          users: store.users,
          expenses: store.expenses,
          budgets: store.budgets,
        },
        null,
        2,
      ),
      'utf8',
    );
  } catch (err) {
    console.warn('[SpendGuard] Failed to write local JSON DB:', err);
  }
}

function readDiskStore(): Pick<StoreShape, 'users' | 'expenses' | 'budgets'> | null {
  try {
    if (!fs.existsSync(DB_FILE)) return null;
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    if (
      Array.isArray(parsed.users) &&
      Array.isArray(parsed.expenses) &&
      Array.isArray(parsed.budgets)
    ) {
      return {
        users: parsed.users,
        expenses: parsed.expenses,
        budgets: parsed.budgets,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function initStore(): StoreShape {
  if (!global.__spendGuardStore || !global.__spendGuardStore.initialized) {
    const disk = readDiskStore();
    if (disk) {
      // Ensure core active demo accounts remain intact
      const mergedUsers = [...disk.users];
      for (const seedUser of SEED_USERS.slice(0, 5)) {
        if (
          !mergedUsers.some(
            (u) => u.email.trim().toLowerCase() === seedUser.email.toLowerCase(),
          )
        ) {
          mergedUsers.push(seedUser);
        }
      }
      global.__spendGuardStore = {
        users: mergedUsers,
        expenses: disk.expenses,
        budgets: disk.budgets,
        mongoConnected: false,
        initialized: true,
      };
    } else {
      const currentMonth = '2026-11';
      const spentMap = computeCurrentMonthSpent(SEED_EXPENSES, currentMonth);
      const budgets: IDepartmentBudget[] = SEED_BUDGETS.map((b) => ({
        ...b,
        currentMonthSpent: spentMap[b.department] || 0,
      }));
      const fresh: StoreShape = {
        users: JSON.parse(JSON.stringify(SEED_USERS)),
        expenses: JSON.parse(JSON.stringify(SEED_EXPENSES)),
        budgets,
        mongoConnected: false,
        initialized: true,
      };
      global.__spendGuardStore = fresh;
      writeDiskStore(fresh);
    }
  }
  return global.__spendGuardStore!;
}

import { connectToMongoDB } from './mongodb';

let _mongoSeeded = false;

async function tryMongoConnect(): Promise<boolean> {
  const { connected } = await connectToMongoDB();
  if (!connected) return false;

  if (!_mongoSeeded) {
    _mongoSeeded = true;
    try {
      const { UserModel, ExpenseModel, BudgetModel } = await import('./models');
      const userCount = await UserModel.countDocuments();
      if (userCount === 0) {
        await UserModel.insertMany(SEED_USERS);
        await ExpenseModel.insertMany(SEED_EXPENSES);
        const currentMonth = '2026-11';
        const spentMap = computeCurrentMonthSpent(SEED_EXPENSES, currentMonth);
        const budgets = SEED_BUDGETS.map((b) => ({
          ...b,
          currentMonthSpent: spentMap[b.department] || 0,
        }));
        await BudgetModel.insertMany(budgets);
        console.info('[SpendGuard] Seeded initial users, expenses & budgets into MongoDB Atlas.');
      }
    } catch (seedErr) {
      console.warn('[SpendGuard] MongoDB seed check warning:', seedErr);
    }
  }
  return true;
}

export async function connectOrFallback(): Promise<{
  useMongo: boolean;
  store: StoreShape;
}> {
  const useMongo = await tryMongoConnect();
  const store = initStore();
  store.mongoConnected = useMongo;
  return { useMongo, store };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ─── Unified Repository Helpers ──────────────────────────────

export async function dbGetUsers(): Promise<IUser[]> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    return (await UserModel.find().lean()) as unknown as IUser[];
  }
  return initStore().users;
}

export async function dbGetActiveManagers(): Promise<IUser[]> {
  const users = await dbGetUsers();
  return users.filter(
    (u) => u.role === 'MANAGER' && u.accountStatus === 'ACTIVE',
  );
}

export async function dbFindUserByEmail(email: string): Promise<IUser | null> {
  const normalized = email.trim().toLowerCase();
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    return (await UserModel.findOne({ email: normalized }).lean()) as unknown as IUser | null;
  }
  return (
    initStore().users.find((u) => u.email.trim().toLowerCase() === normalized) ??
    null
  );
}

export async function dbFindUserByEmailOrGoogle(
  email?: string,
  googleId?: string,
): Promise<IUser | null> {
  const normalizedEmail = email?.trim().toLowerCase();
  const cleanGoogleId = googleId?.trim();
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    const conditions: Record<string, string>[] = [];
    if (normalizedEmail) conditions.push({ email: normalizedEmail });
    if (cleanGoogleId) conditions.push({ googleId: cleanGoogleId });
    if (conditions.length === 0) return null;
    return (await UserModel.findOne({ $or: conditions }).lean()) as unknown as IUser | null;
  }
  return (
    initStore().users.find(
      (u) =>
        (normalizedEmail && u.email.trim().toLowerCase() === normalizedEmail) ||
        (cleanGoogleId && u.googleId === cleanGoogleId),
    ) ?? null
  );
}

export async function dbFindDuplicateUser(params: {
  email?: string;
  name?: string;
  googleId?: string;
}): Promise<IUser | null> {
  const normalizedEmail = params.email?.trim().toLowerCase() || '';
  const normalizedName = params.name?.trim().toLowerCase() || '';
  const cleanGoogleId = params.googleId?.trim() || '';

  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    const conditions: Record<string, unknown>[] = [];
    if (normalizedEmail) conditions.push({ email: normalizedEmail });
    if (normalizedName) {
      conditions.push({
        name: { $regex: `^\\s*${escapeRegex(params.name!.trim())}\\s*$`, $options: 'i' },
      });
    }
    if (cleanGoogleId) conditions.push({ googleId: cleanGoogleId });
    if (conditions.length === 0) return null;
    return (await UserModel.findOne({ $or: conditions }).lean()) as unknown as IUser | null;
  }

  return (
    initStore().users.find(
      (u) =>
        (normalizedEmail && u.email.trim().toLowerCase() === normalizedEmail) ||
        (normalizedName && u.name.trim().toLowerCase() === normalizedName) ||
        (cleanGoogleId && u.googleId === cleanGoogleId),
    ) ?? null
  );
}

export async function dbFindUserById(id: string): Promise<IUser | null> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    return (await UserModel.findById(id).lean()) as unknown as IUser | null;
  }
  return initStore().users.find((u) => u._id === id) ?? null;
}

export async function dbCreateUser(user: IUser): Promise<IUser> {
  const normalizedUser: IUser = {
    ...user,
    name: user.name.trim(),
    email: user.email.trim().toLowerCase(),
  };
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    const created = await UserModel.create(normalizedUser);
    return created.toObject() as unknown as IUser;
  }
  const store = initStore();
  store.users.push(normalizedUser);
  writeDiskStore(store);
  return normalizedUser;
}

export async function dbUpdateUserApproval(
  userId: string,
  updates: Partial<
    Pick<
      IUser,
      | 'accountStatus'
      | 'role'
      | 'managerId'
      | 'managerName'
      | 'googleId'
      | 'avatarUrl'
    >
  >,
): Promise<IUser | null> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { UserModel } = await import('./models');
    const doc = await UserModel.findByIdAndUpdate(userId, updates, {
      new: true,
    }).lean();
    return doc as unknown as IUser | null;
  }
  const store = initStore();
  const idx = store.users.findIndex((u) => u._id === userId);
  if (idx === -1) return null;
  store.users[idx] = { ...store.users[idx], ...updates };
  writeDiskStore(store);
  return store.users[idx];
}

export async function dbGetExpenses(): Promise<IExpense[]> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { ExpenseModel } = await import('./models');
    const docs = await ExpenseModel.find().sort({ createdAt: -1 }).lean();
    return docs as unknown as IExpense[];
  }
  return [...initStore().expenses].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export async function dbFindDuplicateByReceiptHash(
  receiptHash: string,
  excludeExpenseId?: string,
): Promise<IExpense | null> {
  const normalizedHash = receiptHash.trim().toLowerCase();
  if (!normalizedHash) return null;

  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { ExpenseModel } = await import('./models');
    const query: Record<string, unknown> = {
      receiptHash: normalizedHash,
      status: { $ne: 'REJECTED' },
    };
    if (excludeExpenseId) {
      query._id = { $ne: excludeExpenseId };
    }
    return (await ExpenseModel.findOne(query).lean()) as unknown as IExpense | null;
  }

  return (
    initStore().expenses.find(
      (e) =>
        e.status !== 'REJECTED' &&
        e._id !== excludeExpenseId &&
        e.receiptHash?.trim().toLowerCase() === normalizedHash,
    ) ?? null
  );
}

export async function dbFindDuplicateByMetadata(params: {
  userId: string;
  merchant: string;
  expenseDate: string;
  amount: number;
  ocrAmount?: number | null;
  excludeExpenseId?: string;
}): Promise<IExpense | null> {
  const normalizedMerchant = params.merchant.trim().toLowerCase().replace(/\s+/g, ' ');
  const datePrefix = params.expenseDate.slice(0, 10);
  const claimed = Number(params.amount);
  const candidateOcr =
    params.ocrAmount !== undefined && params.ocrAmount !== null
      ? Number(params.ocrAmount)
      : null;

  const expenses = await dbGetExpenses();
  return (
    expenses.find((e) => {
      if (e.status === 'REJECTED' || e._id === params.excludeExpenseId) return false;
      if (e.userId !== params.userId) return false;
      if (e.merchant.trim().toLowerCase().replace(/\s+/g, ' ') !== normalizedMerchant) {
        return false;
      }
      if (e.expenseDate.slice(0, 10) !== datePrefix) return false;
      const sameClaimed = Math.abs(Number(e.amount) - claimed) < 1;
      const existingOcr = e.ocrAmount ?? e.receiptExtractedData?.extractedAmount ?? null;
      const sameOcr =
        candidateOcr !== null &&
        existingOcr !== null &&
        Math.abs(Number(existingOcr) - candidateOcr) < 1;
      return sameClaimed || sameOcr;
    }) ?? null
  );
}

export async function dbCreateExpense(expense: IExpense): Promise<IExpense> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { ExpenseModel } = await import('./models');
    const created = await ExpenseModel.create(expense);
    return created.toObject() as unknown as IExpense;
  }
  const store = initStore();
  store.expenses.unshift(expense);
  writeDiskStore(store);
  return expense;
}

export async function dbUpdateExpense(
  id: string,
  updates: Partial<IExpense>,
): Promise<IExpense | null> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { ExpenseModel } = await import('./models');
    const doc = await ExpenseModel.findByIdAndUpdate(id, updates, {
      new: true,
    }).lean();
    return doc as unknown as IExpense | null;
  }
  const store = initStore();
  const idx = store.expenses.findIndex((e) => e._id === id);
  if (idx === -1) return null;
  store.expenses[idx] = { ...store.expenses[idx], ...updates };
  writeDiskStore(store);
  return store.expenses[idx];
}

export async function dbGetBudgets(): Promise<IDepartmentBudget[]> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { BudgetModel } = await import('./models');
    return (await BudgetModel.find().lean()) as unknown as IDepartmentBudget[];
  }
  return initStore().budgets;
}

export async function dbUpdateBudget(
  department: string,
  updates: Partial<IDepartmentBudget>,
): Promise<IDepartmentBudget | null> {
  const { useMongo } = await connectOrFallback();
  if (useMongo) {
    const { BudgetModel } = await import('./models');
    const doc = await BudgetModel.findOneAndUpdate(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { department: department } as any,
      updates,
      { new: true },
    ).lean();
    return doc as unknown as IDepartmentBudget | null;
  }
  const store = initStore();
  const idx = store.budgets.findIndex((b) => b.department === department);
  if (idx === -1) return null;
  store.budgets[idx] = { ...store.budgets[idx], ...updates };
  writeDiskStore(store);
  return store.budgets[idx];
}

export function getStoreStatus(): {
  mongoConnected: boolean;
  userCount: number;
  expenseCount: number;
} {
  const store = initStore();
  return {
    mongoConnected: store.mongoConnected,
    userCount: store.users.length,
    expenseCount: store.expenses.length,
  };
}

export type { AccountStatus, UserRole };
