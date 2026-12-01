import { NextRequest, NextResponse } from 'next/server';
import {
  dbGetExpenses,
  dbGetBudgets,
  dbFindUserById,
  getStoreStatus,
} from '../../../lib/db';
import type { IAnalyticsSummary, Department } from '../../../types/spendGuard';

export async function GET(req: NextRequest) {
  try {
    const uid = req.cookies.get('spendguard_uid')?.value;
    if (!uid) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 },
      );
    }
    const caller = await dbFindUserById(uid);
    if (!caller || caller.accountStatus !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Active account required.' },
        { status: 403 },
      );
    }
    if (caller.role === 'USER') {
      return NextResponse.json(
        {
          success: false,
          error: 'Company spend analytics are restricted to Managers and Admins.',
        },
        { status: 403 },
      );
    }

    const [expenses, budgets] = await Promise.all([
      dbGetExpenses(),
      dbGetBudgets(),
    ]);
    const storeStatus = getStoreStatus();

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const currentMonth = now.toISOString().slice(0, 7); // 'YYYY-MM'

    // Previous month
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

    const todaysRequestsCount = expenses.filter(
      (e) => e.createdAt.startsWith(todayStr),
    ).length;

    const totalClaimedINR = expenses
      .filter((e) => e.status !== 'REJECTED')
      .reduce((s, e) => s + e.amount, 0);

    const pendingQueueCount = expenses.filter(
      (e) => e.status === 'PENDING_MANAGER' || e.status === 'ESCALATED_ADMIN',
    ).length;

    const approvedExpenses = expenses.filter((e) => e.status === 'APPROVED');

    const currentMonthSpend = approvedExpenses
      .filter((e) => e.expenseDate.startsWith(currentMonth))
      .reduce((s, e) => s + e.amount, 0);

    const previousMonthSpend = approvedExpenses
      .filter((e) => e.expenseDate.startsWith(prevMonth))
      .reduce((s, e) => s + e.amount, 0);

    const momDeltaPercent =
      previousMonthSpend === 0
        ? 0
        : Math.round(
            ((currentMonthSpend - previousMonthSpend) / previousMonthSpend) * 100,
          );

    // Department budgets
    const departments: Department[] = ['Engineering', 'Sales', 'Operations'];
    const departmentBudgets = departments.map((dept) => {
      const budget = budgets.find((b) => b.department === dept);
      const monthlyLimit = budget?.monthlyLimit ?? 250000;
      const spent = approvedExpenses
        .filter((e) => e.department === dept && e.expenseDate.startsWith(currentMonth))
        .reduce((s, e) => s + e.amount, 0);
      return {
        department: dept,
        monthlyLimit,
        spent,
        utilization: Math.round((spent / monthlyLimit) * 100),
      };
    });

    // YoY Monthly Series — Jan–Nov comparison
    const monthLabels = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const yoyMonthlySeries = monthLabels.map((month, idx) => {
      const m = String(idx + 1).padStart(2, '0');
      const year2025 = approvedExpenses
        .filter((e) => e.expenseDate.startsWith(`2025-${m}`))
        .reduce((s, e) => s + e.amount, 0);
      const year2026 = approvedExpenses
        .filter((e) => e.expenseDate.startsWith(`2026-${m}`))
        .reduce((s, e) => s + e.amount, 0);
      return { month, year2025, year2026 };
    });

    const summary: IAnalyticsSummary = {
      todaysRequestsCount,
      totalClaimedINR,
      pendingQueueCount,
      currentMonthSpend,
      previousMonthSpend,
      momDeltaPercent,
      departmentBudgets,
      yoyMonthlySeries,
    };

    return NextResponse.json({
      success: true,
      data: summary,
      meta: {
        mongoConnected: storeStatus.mongoConnected,
        userCount: storeStatus.userCount,
        expenseCount: storeStatus.expenseCount,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Analytics failed.',
      },
      { status: 500 },
    );
  }
}
