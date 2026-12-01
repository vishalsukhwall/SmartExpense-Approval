'use client';

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import {
  BarChart3,
  AlertOctagon,
  Shield,
  Users,
  Download,
  ThumbsUp,
  ThumbsDown,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  MapPin,
} from 'lucide-react';
import PortalNavbar from '../../components/PortalNavbar';
import AnalyticsOverviewTab from '../../components/AnalyticsOverviewTab';
import AuditPolicyTab from '../../components/AuditPolicyTab';
import AdminGovernanceTab from '../../components/AdminGovernanceTab';
import type {
  IAnalyticsSummary,
  IDepartmentBudget,
  IExpense,
  IUser,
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

type AdminTab = 'analytics' | 'escalations' | 'audit' | 'governance';

const SIDEBAR_TABS: {
  id: AdminTab;
  label: string;
  icon: typeof BarChart3;
}[] = [
  { id: 'escalations', label: 'Escalated Claims (> ₹15,000)', icon: AlertOctagon },
  { id: 'governance', label: 'User & Budget Provisioning', icon: Users },
  { id: 'audit', label: 'Audit Log & Policy Caps', icon: Shield },
  { id: 'analytics', label: 'Executive YoY Analytics', icon: BarChart3 },
];

const FLAG_LABELS: Record<PolicyFlag, string> = {
  CATEGORY_CAP_EXCEEDED: 'Cap Exceeded',
  DUPLICATE_CLAIM_DETECTED: 'Duplicate',
  SPLIT_BILL_EVASION: 'Split-Bill',
  RECEIPT_AMOUNT_MISMATCH: 'Receipt Mismatch',
  MANAGER_SELF_CLAIM_ADMIN_REVIEW: 'Admin Review (Manager)',
};

function formatINR(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

export default function AdminFinanceConsolePage() {
  const router = useRouter();
  const rawSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const authChecked = rawSession !== undefined;
  const currentUser = useMemo(() => parseStoredUser(rawSession), [rawSession]);

  const [activeTab, setActiveTab] = useState<AdminTab>('escalations');
  const [expenses, setExpenses] = useState<IExpense[]>([]);
  const [allUsers, setAllUsers] = useState<IUser[]>([]);
  const [budgets, setBudgets] = useState<IDepartmentBudget[]>([]);
  const [analytics, setAnalytics] = useState<IAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [mongoConnected, setMongoConnected] = useState(false);
  const [groqReady, setGroqReady] = useState(false);

  const [remarkMap, setRemarkMap] = useState<Record<string, string>>({});
  const [errMap, setErrMap] = useState<Record<string, string>>({});
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    if (!authChecked) return;
    if (!currentUser) {
      router.replace('/');
    } else if (currentUser.role !== 'ADMIN') {
      router.replace(getRoleDashboardPath(currentUser.role));
    }
  }, [authChecked, currentUser, router]);

  const loadData = useCallback(async () => {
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
    if (!currentUser || currentUser.role !== 'ADMIN') return;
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

  const handleExportPDF = async () => {
    if (!analytics) return;
    const { generateAuditPDF } = await import('../../lib/auditPdfGenerator');
    await generateAuditPDF(expenses, budgets, analytics);
  };

  const handleAdminDecision = async (
    expenseId: string,
    action: 'ADMIN_APPROVE' | 'ADMIN_REJECT',
  ) => {
    if (!currentUser) return;
    const remark = (remarkMap[expenseId] || '').trim();
    if (!remark) {
      setErrMap((prev) => ({
        ...prev,
        [expenseId]: 'Admin sign-off remark is mandatory.',
      }));
      return;
    }

    setErrMap((prev) => {
      const next = { ...prev };
      delete next[expenseId];
      return next;
    });
    setActionLoading(expenseId + action);
    try {
      const res = await fetch(`/api/expenses/${expenseId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          actorId: currentUser._id,
          remark,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Action failed');
      setRemarkMap((prev) => {
        const next = { ...prev };
        delete next[expenseId];
        return next;
      });
      await loadData();
    } catch (err) {
      setErrMap((prev) => ({
        ...prev,
        [expenseId]: err instanceof Error ? err.message : 'Action failed.',
      }));
    } finally {
      setActionLoading(null);
    }
  };

  if (!authChecked || !currentUser || currentUser.role !== 'ADMIN') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
      </div>
    );
  }

  const escalatedClaims = expenses.filter(
    (e) => e.status === 'ESCALATED_ADMIN',
  );
  const pendingAdminUsers = allUsers.filter(
    (u) => u.accountStatus === 'PENDING_ADMIN_APPROVAL',
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <PortalNavbar
        currentUser={currentUser}
        portalLabel="Admin Finance Console"
        roleSubtitle={`${currentUser.name} • Finance Governance`}
        mongoConnected={mongoConnected}
        groqReady={groqReady}
        onExportPDF={handleExportPDF}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col lg:flex-row max-w-screen-2xl w-full mx-auto">
        {/* Clean Left Sidebar Navigation */}
        <aside className="lg:w-72 bg-slate-900 text-slate-100 border-r border-slate-800 p-6 shrink-0">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3 px-2">
            Finance &amp; Governance
          </p>
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto">
            {SIDEBAR_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              const badge =
                tab.id === 'escalations'
                  ? escalatedClaims.length
                  : tab.id === 'governance'
                    ? pendingAdminUsers
                    : 0;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {tab.label}
                  </span>
                  {badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30 tabular-nums">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Admin Workspace */}
        <main className="flex-1 p-8 space-y-6 min-w-0">
          {activeTab === 'analytics' && (
            <AnalyticsOverviewTab
              analytics={analytics}
              loading={analyticsLoading}
              onExportPDF={handleExportPDF}
            />
          )}

          {activeTab === 'escalations' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                  <div>
                    <h1 className="font-heading text-lg font-bold text-slate-900 flex items-center gap-2">
                      <AlertOctagon className="w-5 h-5 text-amber-600" />
                      Escalated Claims (&gt; ₹15,000 &amp; Manager Submissions)
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Final executive sign-off queue requiring Admin authorization.
                    </p>
                  </div>
                  <button
                    onClick={handleExportPDF}
                    className="inline-flex items-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold px-4 py-2 rounded-xl transition"
                  >
                    <Download className="w-3.5 h-3.5" /> Finance Payout PDF
                  </button>
                </div>

                {escalatedClaims.length === 0 ? (
                  <div className="text-center py-10 text-sm text-slate-500 flex flex-col items-center gap-2">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                    No escalated claims pending executive sign-off.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {escalatedClaims.map((e) => (
                      <div
                        key={e._id}
                        className="border border-amber-200 bg-amber-50/30 rounded-xl p-5 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900">
                                {e.userName}
                              </span>
                              <span className="text-xs text-slate-500">
                                ({e.department})
                              </span>
                              <span className="text-sm font-semibold text-slate-800">
                                · {e.merchant}
                              </span>
                              {e.location && (
                                <span className="text-xs text-slate-500 inline-flex items-center gap-0.5">
                                  <MapPin className="w-3 h-3 text-slate-400" />
                                  {e.location}
                                </span>
                              )}
                              {e.policyFlags.map((f) => (
                                <span
                                  key={f}
                                  className="text-[10px] px-2 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200 font-semibold inline-flex items-center gap-1"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  {FLAG_LABELS[f]}
                                </span>
                              ))}
                              {(() => {
                                const detectedAmt =
                                  e.ocrAmount ?? e.receiptExtractedData?.extractedAmount ?? null;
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
                            </div>
                            <p className="text-xs text-slate-500 mt-1">
                              {e.expenseDate.slice(0, 10)} · {e.category} ·{' '}
                              {e.description}
                            </p>
                          </div>
                          <span className="text-lg font-bold text-slate-900 tabular-nums">
                            {formatINR(e.amount)}
                          </span>
                        </div>

                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={remarkMap[e._id] || ''}
                            onChange={(ev) =>
                              setRemarkMap((prev) => ({
                                ...prev,
                                [e._id]: ev.target.value,
                              }))
                            }
                            placeholder="Executive sign-off or rejection remark (mandatory)..."
                            className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-600 resize-none"
                          />
                          {errMap[e._id] && (
                            <p className="text-xs text-rose-600 font-semibold">
                              {errMap[e._id]}
                            </p>
                          )}
                          <div className="flex gap-3">
                            <button
                              onClick={() =>
                                handleAdminDecision(e._id, 'ADMIN_APPROVE')
                              }
                              disabled={
                                actionLoading === e._id + 'ADMIN_APPROVE'
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl transition"
                            >
                              {actionLoading === e._id + 'ADMIN_APPROVE' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ThumbsUp className="w-3.5 h-3.5" />
                              )}
                              Authorize Payout
                            </button>
                            <button
                              onClick={() =>
                                handleAdminDecision(e._id, 'ADMIN_REJECT')
                              }
                              disabled={
                                actionLoading === e._id + 'ADMIN_REJECT'
                              }
                              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold py-2.5 rounded-xl transition"
                            >
                              {actionLoading === e._id + 'ADMIN_REJECT' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ThumbsDown className="w-3.5 h-3.5" />
                              )}
                              Decline Claim
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <AuditPolicyTab expenses={expenses} currentUser={currentUser} />
          )}

          {activeTab === 'governance' && (
            <AdminGovernanceTab
              allUsers={allUsers}
              budgets={budgets}
              onRefresh={loadData}
              activePersona={currentUser}
            />
          )}
        </main>
      </div>
    </div>
  );
}
