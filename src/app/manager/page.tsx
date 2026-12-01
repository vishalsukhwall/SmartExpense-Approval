'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import { useRouter } from 'next/navigation';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import {
  TrendingUp,
  Loader2,
  Receipt,
  Shield,
  BarChart3,
} from 'lucide-react';
import PortalNavbar from '../../components/PortalNavbar';
import ExpensesQueueTab from '../../components/ExpensesQueueTab';
import AuditPolicyTab from '../../components/AuditPolicyTab';
import AnalyticsOverviewTab from '../../components/AnalyticsOverviewTab';
import type {
  IAnalyticsSummary,
  IDepartmentBudget,
  IExpense,
  IUser,
} from '../../types/spendGuard';
import {
  getRoleDashboardPath,
  getServerSessionSnapshot,
  getSessionSnapshot,
  parseStoredUser,
  subscribeSession,
  writeStoredSession,
} from '../../lib/sessionClient';

type ManagerTab = 'expenses' | 'audit' | 'analytics';

function formatINR(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

export default function ManagerApprovalWorkspacePage() {
  const router = useRouter();
  const rawSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const authChecked = rawSession !== undefined;
  const currentUser = useMemo(() => parseStoredUser(rawSession), [rawSession]);

  const [activeTab, setActiveTab] = useState<ManagerTab>('expenses');
  const [expenses, setExpenses] = useState<IExpense[]>([]);
  const [allUsers, setAllUsers] = useState<IUser[]>([]);
  const [budgets, setBudgets] = useState<IDepartmentBudget[]>([]);
  const [analytics, setAnalytics] = useState<IAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [mongoConnected, setMongoConnected] = useState(false);
  const [groqReady, setGroqReady] = useState(false);

  useEffect(() => {
    if (!authChecked) return;
    if (!currentUser) {
      router.replace('/');
    } else if (currentUser.role !== 'MANAGER') {
      router.replace(getRoleDashboardPath(currentUser.role));
    }
  }, [authChecked, currentUser, router]);

  const loadData = useCallback(async () => {
    setAnalyticsLoading(true);
    try {
      const [expRes, usrRes, anaRes, ocrRes] = await Promise.all([
        fetch('/api/expenses'),
        fetch('/api/users'),
        fetch('/api/analytics'),
        fetch('/api/ocr-receipt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ receiptText: 'test', claimedAmount: 100 }),
        }),
      ]);
      const [expJson, usrJson, anaJson, ocrJson] = await Promise.all([
        expRes.json(),
        usrRes.json(),
        anaRes.json(),
        ocrRes.json(),
      ]);
      if (expJson.success) setExpenses(expJson.expenses);
      if (usrJson.success) setAllUsers(usrJson.users);
      if (anaJson.success) {
        setAnalytics(anaJson.data);
        setMongoConnected(anaJson.meta?.mongoConnected ?? false);
        setBudgets(
          anaJson.data.departmentBudgets.map(
            (d: {
              department: string;
              monthlyLimit: number;
              spent: number;
            }) => ({
              _id: `bud_${d.department.toLowerCase()}`,
              department: d.department,
              monthlyLimit: d.monthlyLimit,
              currentMonthSpent: d.spent,
              month: '2026-11',
            }),
          ),
        );
      }
      setGroqReady(ocrJson.success && ocrJson.data?.source === 'groq-live');
    } catch {
      // silent
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'MANAGER') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser, loadData]);

  const handleSignOut = async () => {
    try {
      localStorage.removeItem('spendguard_session_user');
      localStorage.removeItem('spendguard_user_v2');
    } catch {
      // ignore storage errors
    }
    writeStoredSession(null);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await nextAuthSignOut({ redirect: false }).catch(() => {});
    router.push('/');
  };

  const handleExportPDF = async () => {
    if (!analytics) return;
    const { generateAuditPDF } = await import('../../lib/auditPdfGenerator');
    await generateAuditPDF(expenses, budgets, analytics);
  };

  if (!authChecked || !currentUser || currentUser.role !== 'MANAGER') {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
      </div>
    );
  }

  const pendingTeamQueue = expenses.filter(
    (e) => e.status === 'PENDING_MANAGER' && e.userId !== currentUser._id,
  );
  const deptPendingAmount = pendingTeamQueue
    .filter((e) => e.department === currentUser.department)
    .reduce((sum, e) => sum + e.amount, 0);

  const deptBudget = analytics?.departmentBudgets.find(
    (b) => b.department === currentUser.department,
  ) ?? {
    department: currentUser.department,
    monthlyLimit: 250000,
    spent: 0,
    utilization: 0,
  };

  const currentUtil = deptBudget.utilization;
  const projectedSpent = deptBudget.spent + deptPendingAmount;
  const projectedUtil = Math.round(
    (projectedSpent / Math.max(deptBudget.monthlyLimit, 1)) * 100,
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <PortalNavbar
        currentUser={currentUser}
        portalLabel="Manager Approval Portal"
        mongoConnected={mongoConnected}
        groqReady={groqReady}
        onExportPDF={handleExportPDF}
        onSignOut={handleSignOut}
      />

      {/* Role-Gated Tab Strip (Analytics Strictly Last) */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-8 py-2.5 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === 'expenses'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" /> Team Approvals &amp; My Claims
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === 'audit'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" /> Audit Trail &amp; Policy
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
              activeTab === 'analytics'
                ? 'bg-blue-700 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Analytics &amp; YoY Reports
          </button>
        </div>
      </div>

      <main className="max-w-6xl mx-auto p-8 space-y-6">
        {activeTab === 'expenses' && (
          <>
            {/* Live Department Budget Burn Banner */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                <div>
                  <h1 className="font-heading text-base font-bold text-slate-900 flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-blue-700" />
                    Live {currentUser.department} Department Budget Burn
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Current utilized spend vs. projected utilization if pending
                    team claims are approved.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs tabular-nums">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2">
                    <span className="text-slate-500 block text-[10px] uppercase font-semibold">
                      Current Utilized
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {currentUtil}% ({formatINR(deptBudget.spent)})
                    </span>
                  </div>
                  <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2">
                    <span className="text-blue-700 block text-[10px] uppercase font-semibold">
                      Projected After Queue
                    </span>
                    <span className="text-sm font-bold text-blue-700">
                      {projectedUtil}% ({formatINR(projectedSpent)})
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="h-2.5 bg-slate-100 border border-slate-200 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-blue-300/60 absolute left-0 top-0 transition-all duration-500"
                    style={{ width: `${Math.min(projectedUtil, 100)}%` }}
                  />
                  <div
                    className={`h-full relative z-10 transition-all duration-500 ${
                      currentUtil > 90
                        ? 'bg-rose-600'
                        : currentUtil > 75
                          ? 'bg-amber-500'
                          : 'bg-blue-700'
                    }`}
                    style={{ width: `${Math.min(currentUtil, 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>Monthly Cap: {formatINR(deptBudget.monthlyLimit)}</span>
                  <span>
                    Pending {currentUser.department} Queue:{' '}
                    {formatINR(deptPendingAmount)}
                  </span>
                </div>
              </div>
            </section>

            <ExpensesQueueTab
              activePersona={currentUser}
              expenses={expenses}
              allUsers={allUsers}
              budgets={budgets}
              onRefresh={() => void loadData()}
            />
          </>
        )}

        {activeTab === 'audit' && (
          <AuditPolicyTab expenses={expenses} currentUser={currentUser} />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsOverviewTab
            analytics={analytics}
            loading={analyticsLoading}
            onExportPDF={handleExportPDF}
          />
        )}
      </main>
    </div>
  );
}
