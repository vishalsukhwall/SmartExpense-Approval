'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  useSession,
  signOut as nextAuthSignOut,
} from 'next-auth/react';
import {
  Receipt,
  Shield,
  Users,
  BarChart3,
  Loader2,
} from 'lucide-react';
import AuthGateway, {
  PENDING_OAUTH_ROLE_KEY,
  type AuthNotice,
  type PendingGoogleProfile,
} from '../components/AuthGateway';
import TopNavHeader from '../components/TopNavHeader';
import ExpensesQueueTab from '../components/ExpensesQueueTab';
import AuditPolicyTab from '../components/AuditPolicyTab';
import AdminGovernanceTab from '../components/AdminGovernanceTab';
import AnalyticsOverviewTab from '../components/AnalyticsOverviewTab';
import type {
  IAnalyticsSummary,
  IDepartmentBudget,
  IExpense,
  IUser,
  UserRole,
} from '../types/spendGuard';
import {
  getServerSessionSnapshot,
  getSessionSnapshot,
  parseStoredUser,
  subscribeSession,
  writeStoredSession,
} from '../lib/sessionClient';

type WorkspaceTabId = 'expenses' | 'governance' | 'audit' | 'analytics';

interface TabDef {
  id: WorkspaceTabId;
  label: string;
  icon: typeof Receipt;
}

const ROLE_TABS: Record<UserRole, TabDef[]> = {
  USER: [
    { id: 'expenses', label: 'My Expenses & New Claim', icon: Receipt },
    { id: 'audit', label: 'Policy Rules & My Audit Log', icon: Shield },
  ],
  MANAGER: [
    { id: 'expenses', label: 'Team Approvals & My Claims', icon: Receipt },
    { id: 'audit', label: 'Audit Trail & Policy', icon: Shield },
    { id: 'analytics', label: 'Analytics & YoY Reports', icon: BarChart3 },
  ],
  ADMIN: [
    { id: 'expenses', label: 'Escalations & All Claims', icon: Receipt },
    { id: 'governance', label: 'Users, Managers & Budgets', icon: Users },
    { id: 'audit', label: 'Audit Trail & Policy', icon: Shield },
    { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
  ],
};

function readInitialUrlError(): AuthNotice | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const err = params.get('error');
  if (!err) return null;
  if (err === 'AccessDenied') {
    return {
      tone: 'error',
      message: 'Google Sign-In was cancelled or access was denied.',
    };
  }
  return {
    tone: 'error',
    message:
      'Google Sign-In failed. Please verify your Google OAuth configuration or sign in with your work email.',
  };
}

export default function SpendGuardWorkspacePage() {
  const { data: nextAuthSession, status: nextAuthStatus } = useSession();

  const rawSession = useSyncExternalStore(
    subscribeSession,
    getSessionSnapshot,
    getServerSessionSnapshot,
  );
  const authChecked = rawSession !== undefined;
  const currentUser = useMemo(() => parseStoredUser(rawSession), [rawSession]);

  const [pendingGoogleProfile, setPendingGoogleProfile] =
    useState<PendingGoogleProfile | null>(null);
  const [initialAuthError, setInitialAuthError] = useState<AuthNotice | null>(
    readInitialUrlError,
  );
  const [googleSyncing, setGoogleSyncing] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('expenses');
  const [expenses, setExpenses] = useState<IExpense[]>([]);
  const [allUsers, setAllUsers] = useState<IUser[]>([]);
  const [budgets, setBudgets] = useState<IDepartmentBudget[]>([]);
  const [analytics, setAnalytics] = useState<IAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [mongoConnected, setMongoConnected] = useState(false);

  const syncedEmailRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('spendguard_session_user');
        localStorage.removeItem('spendguard_user_v2');
      } catch {
        // ignore storage errors
      }
      if (window.location.search.includes('error=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }, []);

  // Sync Google OAuth callback session via /api/auth/google-sync
  const sessionEmail = nextAuthSession?.user?.email ?? null;
  const sessionName = nextAuthSession?.user?.name ?? null;
  const sessionImage = nextAuthSession?.user?.image ?? null;
  const sessionGoogleId = nextAuthSession?.user?.googleId ?? null;

  useEffect(() => {
    if (!authChecked || currentUser || pendingGoogleProfile) return;
    if (nextAuthStatus !== 'authenticated' || !sessionEmail) return;
    if (syncedEmailRef.current === sessionEmail) return;

    syncedEmailRef.current = sessionEmail;
    let cancelled = false;

    const syncGoogle = async () => {
      setGoogleSyncing(true);
      let preferredRole: UserRole = 'USER';
      try {
        const storedRole = localStorage.getItem(PENDING_OAUTH_ROLE_KEY);
        if (
          storedRole === 'USER' ||
          storedRole === 'MANAGER' ||
          storedRole === 'ADMIN'
        ) {
          preferredRole = storedRole;
        }
        localStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
      } catch {
        // ignore storage errors
      }

      try {
        const res = await fetch('/api/auth/google-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: sessionEmail,
            name: sessionName || undefined,
            googleId: sessionGoogleId || undefined,
            avatarUrl: sessionImage || undefined,
            preferredRole,
          }),
        });
        const data = await res.json();
        if (cancelled) return;

        if (data.status === 'AUTHENTICATED' && data.user) {
          setInitialAuthError(null);
          setActiveTab('expenses');
          writeStoredSession(data.user);
          return;
        }

        if (data.status === 'NEEDS_ONBOARDING' && data.googleProfile) {
          setInitialAuthError(null);
          setPendingGoogleProfile(data.googleProfile);
          return;
        }

        // Strict HTTP 403 / pending / rejected block: sign out NextAuth session cleanly
        const isPending =
          data.accountStatus === 'PENDING_MANAGER_APPROVAL' ||
          data.accountStatus === 'PENDING_ADMIN_APPROVAL' ||
          data.status === 'PENDING';
        await nextAuthSignOut({ redirect: false }).catch(() => {});
        setInitialAuthError({
          tone: isPending ? 'pending' : 'error',
          message:
            data.error || 'Unable to complete Google sign-in for this portal.',
        });
      } catch {
        if (!cancelled) {
          await nextAuthSignOut({ redirect: false }).catch(() => {});
          setInitialAuthError({
            tone: 'error',
            message: 'Unable to complete Google sign-in. Please try again.',
          });
        }
      } finally {
        if (!cancelled) setGoogleSyncing(false);
      }
    };

    void syncGoogle();
    return () => {
      cancelled = true;
    };
  }, [
    authChecked,
    currentUser,
    pendingGoogleProfile,
    nextAuthStatus,
    sessionEmail,
    sessionName,
    sessionImage,
    sessionGoogleId,
  ]);

  const loadWorkspaceData = useCallback(async () => {
    if (!currentUser) return;
    setAnalyticsLoading(true);
    try {
      const fetchPromises: [
        Promise<Response>,
        Promise<Response>,
        Promise<Response> | null,
      ] = [
        fetch('/api/expenses'),
        fetch('/api/users'),
        currentUser.role === 'MANAGER' || currentUser.role === 'ADMIN'
          ? fetch('/api/analytics')
          : null,
      ];

      const [expRes, usrRes, anaRes] = await Promise.all([
        fetchPromises[0],
        fetchPromises[1],
        fetchPromises[2] ?? Promise.resolve(null),
      ]);

      const [expJson, usrJson, anaJson] = await Promise.all([
        expRes.json(),
        usrRes.json(),
        anaRes ? anaRes.json() : Promise.resolve(null),
      ]);

      if (expJson?.success) {
        setExpenses(expJson.expenses);
        if (typeof expJson.meta?.mongoConnected === 'boolean') {
          setMongoConnected(expJson.meta.mongoConnected);
        }
      }
      if (usrJson?.success) setAllUsers(usrJson.users);
      if (anaJson?.success) {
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
    } catch {
      // silent fallback
    } finally {
      setAnalyticsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || currentUser.accountStatus !== 'ACTIVE') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadWorkspaceData();
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser, loadWorkspaceData]);

  const handleAuthenticated = (user: IUser) => {
    if (user.accountStatus !== 'ACTIVE') return;
    setInitialAuthError(null);
    setPendingGoogleProfile(null);
    setActiveTab('expenses');
    writeStoredSession(user);
  };

  // Atomic Sign Out Handler — clears localStorage, sessionStorage, state & NextAuth session
  const handleLogout = async () => {
    try {
      localStorage.removeItem('spendguard_session_user');
      localStorage.removeItem('spendguard_user_v2');
      localStorage.removeItem(PENDING_OAUTH_ROLE_KEY);
    } catch {
      // ignore storage errors
    }
    syncedEmailRef.current = null;
    setPendingGoogleProfile(null);
    setInitialAuthError(null);
    setExpenses([]);
    setAllUsers([]);
    setAnalytics(null);
    setActiveTab('expenses');
    writeStoredSession(null);
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    await nextAuthSignOut({ redirect: false }).catch(() => {});
  };

  const handleExportPDF = async () => {
    if (!analytics) return;
    const { generateAuditPDF } = await import('../lib/auditPdfGenerator');
    await generateAuditPDF(expenses, budgets, analytics);
  };

  if (!authChecked || googleSyncing) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
        <p className="text-xs font-medium text-slate-500">
          {googleSyncing
            ? 'Verifying workspace access...'
            : 'Initializing SpendGuard AI...'}
        </p>
      </div>
    );
  }

  // Always start unauthenticated on AuthGateway unless explicitly signed in as ACTIVE user
  if (!currentUser || currentUser.accountStatus !== 'ACTIVE') {
    return (
      <AuthGateway
        onAuthenticated={handleAuthenticated}
        pendingGoogleProfile={pendingGoogleProfile}
        onClearGoogleOnboarding={() => {
          syncedEmailRef.current = null;
          setPendingGoogleProfile(null);
        }}
        initialAuthError={initialAuthError}
      />
    );
  }

  const allowedTabs = ROLE_TABS[currentUser.role];
  const resolvedTab: WorkspaceTabId = allowedTabs.some((t) => t.id === activeTab)
    ? activeTab
    : allowedTabs[0].id;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      <TopNavHeader
        currentUser={currentUser}
        mongoConnected={mongoConnected}
        onSignOut={handleLogout}
      />

      {/* Role-Gated Horizontal Tab Bar */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-screen-2xl mx-auto px-6 py-2.5 flex items-center gap-2 overflow-x-auto">
          {allowedTabs.map((tab) => {
            const Icon = tab.icon;
            const active = resolvedTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  active
                    ? 'bg-blue-700 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Role Workspace */}
      <main className="flex-1 max-w-screen-2xl w-full mx-auto p-6 space-y-6">
        {resolvedTab === 'expenses' && (
          <ExpensesQueueTab
            activePersona={currentUser}
            expenses={expenses}
            allUsers={allUsers}
            budgets={budgets}
            onRefresh={() => void loadWorkspaceData()}
          />
        )}

        {resolvedTab === 'governance' && currentUser.role === 'ADMIN' && (
          <AdminGovernanceTab
            allUsers={allUsers}
            budgets={budgets}
            onRefresh={() => void loadWorkspaceData()}
            activePersona={currentUser}
          />
        )}

        {resolvedTab === 'audit' && (
          <AuditPolicyTab expenses={expenses} currentUser={currentUser} />
        )}

        {resolvedTab === 'analytics' &&
          (currentUser.role === 'MANAGER' || currentUser.role === 'ADMIN') && (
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
