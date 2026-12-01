'use client';

import React, { useEffect, useState } from 'react';
import { signOut as nextAuthSignOut } from 'next-auth/react';
import {
  Shield,
  Mail,
  Lock,
  User as UserIcon,
  Building2,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  UserCheck,
  Receipt,
  BarChart3,
  Crown,
  LogOut,
  ArrowLeft,
} from 'lucide-react';
import type {
  AccountStatus,
  AuthProvider,
  Department,
  IUser,
  UserRole,
} from '../types/spendGuard';

export const PENDING_OAUTH_ROLE_KEY = 'spendguard_pending_oauth_role';

export interface PendingGoogleProfile {
  email: string;
  name: string;
  googleId: string;
  avatarUrl?: string;
}

export interface AuthNotice {
  tone: 'pending' | 'error';
  message: string;
}

interface AuthGatewayProps {
  onAuthenticated: (user: IUser) => void;
  pendingGoogleProfile?: PendingGoogleProfile | null;
  onClearGoogleOnboarding?: () => void;
  initialAuthError?: AuthNotice | null;
}

type AuthMode = 'signin' | 'register';

interface PendingConfirmationState {
  title: string;
  message: string;
  name: string;
  email: string;
  roleLabel: string;
  department: Department;
  managerName?: string;
  accountStatus: AccountStatus;
}

const ROLE_THEMES: Record<
  UserRole,
  {
    label: string;
    portalTitle: string;
    badge: string;
    headline: string;
    description: string;
    heroBg: string;
    badgeStyle: string;
    accentBtn: string;
    tabActive: string;
    highlights: string[];
  }
> = {
  USER: {
    label: 'Employee',
    portalTitle: 'Employee Portal',
    badge: 'EMPLOYEE PORTAL',
    headline: 'Submit and track your expense claims.',
    description:
      'Upload receipts, check policy limits, and monitor reimbursement status in one place.',
    heroBg: 'bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#1D4ED8]',
    badgeStyle: 'bg-sky-400/20 text-sky-100 border-sky-300/30',
    accentBtn: 'bg-blue-700 hover:bg-blue-800 shadow-blue-700/20',
    tabActive: 'bg-blue-700 text-white shadow-sm',
    highlights: [
      'Digital receipt upload and verification',
      'Automated company policy compliance checks',
      'Requires Reporting Manager approval to activate new accounts',
    ],
  },
  MANAGER: {
    label: 'Manager',
    portalTitle: 'Manager Portal',
    badge: 'MANAGER PORTAL',
    headline: 'Review team claims and onboard direct reports.',
    description:
      'Approve team requests with live department budget visibility and escalate personal claims to Finance Admin.',
    heroBg: 'bg-gradient-to-br from-[#0B1120] via-[#1E1B4B] to-[#1D4ED8]',
    badgeStyle: 'bg-indigo-400/20 text-indigo-100 border-indigo-300/30',
    accentBtn: 'bg-blue-700 hover:bg-blue-800 shadow-blue-700/20',
    tabActive: 'bg-blue-700 text-white shadow-sm',
    highlights: [
      'Streamlined team claim approvals and budget impact checks',
      'Approve or decline assigned Employee onboarding requests',
      'Manager expense claims automatically escalate to Finance Admin',
    ],
  },
  ADMIN: {
    label: 'Admin',
    portalTitle: 'Admin Control Portal',
    badge: 'ADMINISTRATION',
    headline: 'Enterprise spend governance and financial controls.',
    description:
      'Manage escalated claims, manager accounts, department budgets, audit logs, and board reporting.',
    heroBg: 'bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950',
    badgeStyle: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
    accentBtn: 'bg-slate-900 hover:bg-slate-800 shadow-slate-900/25',
    tabActive:
      'bg-slate-900 text-amber-300 border border-amber-400/40 shadow-sm',
    highlights: [
      'Executive authorization for > ₹15,000 and Manager claims',
      'Verify Managers, promote leaders, and manage department caps',
      'Company-wide 12-month analytics and 3-page audit dossiers',
    ],
  },
};

const DEPARTMENTS: Department[] = ['Engineering', 'Sales', 'Operations'];

export default function AuthGateway({
  onAuthenticated,
  pendingGoogleProfile = null,
  onClearGoogleOnboarding,
  initialAuthError = null,
}: AuthGatewayProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>('USER');
  const [mode, setMode] = useState<AuthMode>('signin');

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState<Department>('Engineering');
  const [managerId, setManagerId] = useState('');
  const [adminInviteCode, setAdminInviteCode] = useState('');

  // Managers dropdown list
  const [activeManagers, setActiveManagers] = useState<IUser[]>([]);
  const [loadingManagers, setLoadingManagers] = useState(false);

  // Feedback, loading & pending confirmation view
  const [submitting, setSubmitting] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationState | null>(null);
  const [banner, setBanner] = useState<{
    tone: 'error' | 'pending' | 'success';
    title: string;
    message: string;
  } | null>(null);

  const isGoogleOnboarding = Boolean(pendingGoogleProfile);
  const effectiveMode: AuthMode = isGoogleOnboarding ? 'register' : mode;
  const theme = ROLE_THEMES[selectedRole];

  const activeBanner =
    banner ||
    (initialAuthError
      ? {
          tone: initialAuthError.tone,
          title:
            initialAuthError.tone === 'pending'
              ? 'Account Approval Pending'
              : 'Access Blocked',
          message: initialAuthError.message,
        }
      : isGoogleOnboarding && pendingGoogleProfile
        ? {
            tone: 'pending' as const,
            title: 'Complete Google Account Onboarding',
            message: `Google verified ${pendingGoogleProfile.email}. Select your Role, Department, and Reporting Manager below to submit your access request.`,
          }
        : null);

  useEffect(() => {
    let active = true;
    const loadManagers = async () => {
      setLoadingManagers(true);
      try {
        const res = await fetch('/api/users?role=MANAGER&status=ACTIVE');
        const json = await res.json();
        if (active && json.success && Array.isArray(json.users)) {
          const mgrs = (json.users as IUser[]).filter(
            (u) => u.role === 'MANAGER' && u.accountStatus === 'ACTIVE',
          );
          setActiveManagers(mgrs);
          const deptMatch = mgrs.find((m) => m.department === 'Engineering');
          if (deptMatch) setManagerId(deptMatch._id);
          else if (mgrs[0]) setManagerId(mgrs[0]._id);
        }
      } catch {
        // silent
      } finally {
        if (active) setLoadingManagers(false);
      }
    };
    void loadManagers();
    return () => {
      active = false;
    };
  }, []);

  const handleModeSwitch = (nextMode: AuthMode) => {
    if (isGoogleOnboarding) return;
    setMode(nextMode);
    setBanner(null);
    setPendingConfirmation(null);
  };

  const handleDepartmentChange = (nextDept: Department) => {
    setDepartment(nextDept);
    const match = activeManagers.find((m) => m.department === nextDept);
    if (match) setManagerId(match._id);
    else if (activeManagers[0]) setManagerId(activeManagers[0]._id);
  };

  const deptManagers = activeManagers.filter(
    (m) => m.department === department,
  );
  const otherManagers = activeManagers.filter(
    (m) => m.department !== department,
  );
  const effectiveManagerId = activeManagers.some((m) => m._id === managerId)
    ? managerId
    : (deptManagers[0]?._id ?? activeManagers[0]?._id ?? '');

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!email.trim() || !password) {
      setBanner({
        tone: 'error',
        title: 'Missing Credentials',
        message: 'Enter your work email and password to sign in.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          expectedRole: selectedRole,
          authProvider: 'CREDENTIALS' satisfies AuthProvider,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        const status: AccountStatus | undefined = json.accountStatus;
        const isPending =
          status === 'PENDING_MANAGER_APPROVAL' ||
          status === 'PENDING_ADMIN_APPROVAL';
        setBanner({
          tone: isPending ? 'pending' : 'error',
          title: isPending ? 'Approval Pending' : 'Sign-In Denied',
          message: json.error || 'Authentication failed.',
        });
        return;
      }

      onAuthenticated(json.user);
    } catch (err) {
      setBanner({
        tone: 'error',
        title: 'Network Error',
        message:
          err instanceof Error ? err.message : 'Unable to reach auth service.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    const activeProvider: AuthProvider = pendingGoogleProfile
      ? 'GOOGLE'
      : 'CREDENTIALS';
    const finalName = pendingGoogleProfile
      ? pendingGoogleProfile.name
      : name.trim();
    const finalEmail = pendingGoogleProfile
      ? pendingGoogleProfile.email
      : email.trim();

    if (!finalName || !finalEmail) {
      setBanner({
        tone: 'error',
        title: 'Incomplete Form',
        message: 'Full Name and Work Email are required.',
      });
      return;
    }

    if (activeProvider === 'CREDENTIALS' && password.trim().length < 4) {
      setBanner({
        tone: 'error',
        title: 'Weak Password',
        message: 'Password must be at least 4 characters.',
      });
      return;
    }

    if (selectedRole === 'USER' && !effectiveManagerId) {
      setBanner({
        tone: 'error',
        title: 'Reporting Manager Required',
        message:
          'An Employee account cannot be created without selecting an active Reporting Manager.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: finalName,
          email: finalEmail,
          password: activeProvider === 'CREDENTIALS' ? password : '',
          role: selectedRole,
          department,
          managerId: selectedRole === 'USER' ? effectiveManagerId : undefined,
          adminInviteCode:
            selectedRole === 'ADMIN' ? adminInviteCode : undefined,
          authProvider: activeProvider,
          googleId: pendingGoogleProfile?.googleId,
          avatarUrl: pendingGoogleProfile?.avatarUrl,
        }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        setBanner({
          tone: 'error',
          title:
            res.status === 409
              ? 'Duplicate Account Blocked'
              : 'Registration Blocked',
          message: json.error || 'Registration failed.',
        });
        return;
      }

      const createdUser = json.user as IUser | undefined;
      const status: AccountStatus =
        json.accountStatus ||
        createdUser?.accountStatus ||
        (selectedRole === 'USER'
          ? 'PENDING_MANAGER_APPROVAL'
          : selectedRole === 'MANAGER'
            ? 'PENDING_ADMIN_APPROVAL'
            : 'ACTIVE');

      // HARD-LOCK: Never auto-log in or redirect unapproved USER / MANAGER accounts
      if (
        status === 'PENDING_MANAGER_APPROVAL' ||
        status === 'PENDING_ADMIN_APPROVAL' ||
        json.requiresApproval
      ) {
        if (pendingGoogleProfile) {
          await nextAuthSignOut({ redirect: false }).catch(() => {});
          onClearGoogleOnboarding?.();
        }
        const selectedMgr = activeManagers.find(
          (m) => m._id === effectiveManagerId,
        );
        const mgrName =
          createdUser?.managerName || selectedMgr?.name || 'your Reporting Manager';
        const exactMessage =
          status === 'PENDING_MANAGER_APPROVAL'
            ? `Registration submitted! Your account request has been sent to Manager ${mgrName} for approval. You can sign in once approved.`
            : 'Your Manager account request has been sent to Finance Admin for verification.';

        setPendingConfirmation({
          title:
            status === 'PENDING_MANAGER_APPROVAL'
              ? 'Awaiting Reporting Manager Approval'
              : 'Awaiting Finance Admin Verification',
          message: exactMessage,
          name: createdUser?.name || finalName,
          email: createdUser?.email || finalEmail,
          roleLabel: ROLE_THEMES[selectedRole].label,
          department,
          managerName:
            status === 'PENDING_MANAGER_APPROVAL' ? mgrName : undefined,
          accountStatus: status,
        });
        setPassword('');
        setName('');
        return;
      }

      // Only ACTIVE Admin accounts can proceed cleanly
      if (pendingGoogleProfile) {
        onClearGoogleOnboarding?.();
      }
      if (createdUser && createdUser.accountStatus === 'ACTIVE') {
        setBanner({
          tone: 'success',
          title: 'Admin Account Activated',
          message:
            json.message ||
            'Admin account created. You may sign in with your corporate credentials.',
        });
        setMode('signin');
        setEmail(createdUser.email);
        setPassword('');
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        title: 'Network Error',
        message: err instanceof Error ? err.message : 'Unable to register.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelGoogleOnboarding = async () => {
    setBanner(null);
    await nextAuthSignOut({ redirect: false }).catch(() => {});
    onClearGoogleOnboarding?.();
    setMode('signin');
  };

  const handleBackToSignIn = () => {
    setPendingConfirmation(null);
    setBanner(null);
    setMode('signin');
  };

  const createSubmitDisabled =
    submitting ||
    (selectedRole === 'USER' && (loadingManagers || !effectiveManagerId));

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] relative flex flex-col items-center justify-center p-4 sm:p-6">
      {/* Subtle Executive Grid Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          backgroundImage: 'radial-gradient(#CBD5E1 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Split-Screen Executive Auth Card */}
      <div className="relative z-10 w-full max-w-5xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* LEFT HERO PANEL */}
        <div
          className={`lg:col-span-5 p-8 text-white flex flex-col justify-between transition-all duration-300 ${theme.heroBg}`}
        >
          <div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur border border-white/20 flex items-center justify-center">
                {selectedRole === 'ADMIN' ? (
                  <Crown className="w-5 h-5 text-amber-300" />
                ) : selectedRole === 'MANAGER' ? (
                  <BarChart3 className="w-5 h-5 text-white" />
                ) : (
                  <Receipt className="w-5 h-5 text-white" />
                )}
              </div>
              <div>
                <p className="font-heading font-bold text-lg leading-tight">
                  SpendGuard AI
                </p>
                <p className="text-[11px] text-white/75">
                  Enterprise Expense Governance
                </p>
              </div>
            </div>

            <div className="mt-8">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border ${theme.badgeStyle}`}
              >
                <Shield className="w-3 h-3" />
                {theme.badge}
              </span>
              <h2 className="font-heading text-2xl font-bold mt-4 leading-snug">
                {theme.headline}
              </h2>
              <p className="text-sm text-white/80 mt-3 leading-relaxed">
                {theme.description}
              </p>
            </div>

            <div className="mt-7 space-y-3">
              {theme.highlights.map((item) => (
                <div
                  key={item}
                  className="flex items-start gap-2.5 text-xs text-white/90"
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      selectedRole === 'ADMIN'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-white/15 flex items-center justify-between text-[11px] text-white/75">
            <span>{theme.portalTitle}</span>
            <span className="font-semibold">Authorized Personnel Only</span>
          </div>
        </div>

        {/* RIGHT AUTH PANEL */}
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center bg-white">
          {pendingConfirmation ? (
            /* ─── Dedicated Post-Registration Pending Approval Confirmation Card ─── */
            <div className="py-4 space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <Clock className="w-6 h-6 text-amber-600" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    {pendingConfirmation.accountStatus.replace(/_/g, ' ')}
                  </span>
                  <h2 className="font-heading text-xl font-bold text-slate-900 mt-1">
                    {pendingConfirmation.title}
                  </h2>
                </div>
              </div>

              <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 text-sm text-amber-900 leading-relaxed">
                {pendingConfirmation.message}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Applicant</span>
                  <span className="font-semibold text-slate-900">
                    {pendingConfirmation.name}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Work Email</span>
                  <span className="font-medium text-slate-800">
                    {pendingConfirmation.email}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Requested Role</span>
                  <span className="font-semibold text-blue-700">
                    {pendingConfirmation.roleLabel} •{' '}
                    {pendingConfirmation.department}
                  </span>
                </div>
                {pendingConfirmation.managerName && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Assigned Approver</span>
                    <span className="font-semibold text-slate-900">
                      Manager {pendingConfirmation.managerName}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleBackToSignIn}
                className="w-full inline-flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold py-2.5 rounded-xl transition shadow-sm"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Sign In
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 3 Role Portal Selector Tabs */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  {isGoogleOnboarding
                    ? 'Select Your Onboarding Role'
                    : 'Select Portal'}
                </p>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 border border-slate-200 rounded-xl">
                  {(['USER', 'MANAGER', 'ADMIN'] as UserRole[]).map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(role);
                        setBanner(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition ${
                        selectedRole === role
                          ? ROLE_THEMES[role].tabActive
                          : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
                      }`}
                    >
                      {ROLE_THEMES[role].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sign In | Create Account Toggle */}
              {!isGoogleOnboarding ? (
                <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('signin')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                      effectiveMode === 'signin'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeSwitch('register')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                      effectiveMode === 'register'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Create Account
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {pendingGoogleProfile?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pendingGoogleProfile.avatarUrl}
                        alt={pendingGoogleProfile.name}
                        className="w-7 h-7 rounded-full border border-blue-200 shrink-0"
                      />
                    ) : (
                      <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        Complete Google Account Onboarding
                      </p>
                      <p className="text-[11px] text-blue-700 truncate">
                        {pendingGoogleProfile?.email}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelGoogleOnboarding}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-rose-700 bg-white border border-slate-200 px-2.5 py-1 rounded-lg transition shrink-0"
                  >
                    <LogOut className="w-3 h-3" /> Use Different Account
                  </button>
                </div>
              )}

              {/* Status / Error Banner */}
              {activeBanner && (
                <div
                  className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
                    activeBanner.tone === 'pending'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : activeBanner.tone === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {activeBanner.tone === 'pending' ? (
                    <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  ) : activeBanner.tone === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <div>
                    <p className="font-semibold">{activeBanner.title}</p>
                    <p className="mt-0.5 leading-relaxed">
                      {activeBanner.message}
                    </p>
                  </div>
                </div>
              )}

              {effectiveMode === 'signin' ? (
                <form onSubmit={handleSignIn} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Work Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full flex items-center justify-center gap-2 text-white text-sm font-semibold py-2.5 rounded-xl transition shadow-md disabled:opacity-50 ${theme.accentBtn}`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Authenticating...
                      </>
                    ) : (
                      `Sign In to ${theme.label} Portal`
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Full Name *
                      </label>
                      <div className="relative">
                        <UserIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={
                            pendingGoogleProfile
                              ? pendingGoogleProfile.name
                              : name
                          }
                          onChange={(e) => setName(e.target.value)}
                          readOnly={isGoogleOnboarding}
                          placeholder="e.g., Meera Iyer"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 read-only:bg-slate-100 read-only:text-slate-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Work Email *
                      </label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          value={
                            pendingGoogleProfile
                              ? pendingGoogleProfile.email
                              : email
                          }
                          onChange={(e) => setEmail(e.target.value)}
                          readOnly={isGoogleOnboarding}
                          placeholder="meera@company.com"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 read-only:bg-slate-100 read-only:text-slate-600"
                        />
                      </div>
                    </div>
                  </div>

                  {!isGoogleOnboarding && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Password *
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 4 characters"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department *
                    </label>
                    <div className="relative">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <select
                        value={department}
                        onChange={(e) =>
                          handleDepartmentChange(e.target.value as Department)
                        }
                        className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700"
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {selectedRole === 'USER' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Reporting Manager *
                      </label>
                      <select
                        value={effectiveManagerId}
                        onChange={(e) => setManagerId(e.target.value)}
                        disabled={loadingManagers || activeManagers.length === 0}
                        required
                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
                      >
                        {activeManagers.length === 0 && (
                          <option value="">
                            {loadingManagers
                              ? 'Loading active managers...'
                              : 'No active managers available'}
                          </option>
                        )}
                        {deptManagers.map((m) => (
                          <option key={m._id} value={m._id}>
                            {m.name} — {m.department}
                          </option>
                        ))}
                        {otherManagers.map((m) => (
                          <option key={m._id} value={m._id}>
                            {m.name} — {m.department}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500 mt-1">
                        New Employee accounts require your selected Reporting
                        Manager&apos;s approval before login access is granted.
                      </p>
                    </div>
                  )}

                  {selectedRole === 'MANAGER' && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-800">
                      Manager registrations enter{' '}
                      <strong>Admin Verification</strong> and cannot access the
                      portal until approved by Finance Admin.
                    </div>
                  )}

                  {selectedRole === 'ADMIN' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Enterprise Admin Invite Key *
                      </label>
                      <div className="relative">
                        <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          value={adminInviteCode}
                          onChange={(e) => setAdminInviteCode(e.target.value)}
                          placeholder="Enter Enterprise Admin Invite Key"
                          className="w-full bg-white border border-slate-300 rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 font-mono focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={createSubmitDisabled}
                    className={`w-full flex items-center justify-center gap-2 text-white text-sm font-semibold py-2.5 rounded-xl transition shadow-md disabled:opacity-50 ${theme.accentBtn}`}
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" /> Submitting
                        Request...
                      </>
                    ) : isGoogleOnboarding ? (
                      `Submit ${theme.label} Access Request`
                    ) : (
                      `Create ${theme.label} Account`
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
