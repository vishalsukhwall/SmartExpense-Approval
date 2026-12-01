'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn as nextAuthSignIn } from 'next-auth/react';
import {
  Shield,
  Mail,
  Lock,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Receipt,
  ClipboardCheck,
  Crown,
} from 'lucide-react';
import type { AuthProvider, UserRole } from '../types/spendGuard';
import {
  getRoleDashboardPath,
  writeStoredSession,
} from '../lib/sessionClient';

interface RoleLoginViewProps {
  role: UserRole;
}

const PORTAL_META: Record<
  UserRole,
  {
    title: string;
    subtitle: string;
    badge: string;
    headline: string;
    description: string;
    panelBg: string;
    iconBg: string;
    badgeCls: string;
    checkCls: string;
    btnCls: string;
    bullets: string[];
  }
> = {
  USER: {
    title: 'Employee Expense Portal',
    subtitle: 'Self-service expense claims & AI receipt verification',
    badge: 'EMPLOYEE WORKSPACE',
    headline: 'Submit verified expense claims in seconds.',
    description:
      'Upload receipts with Groq AI OCR auto-fill, preview policy caps upfront, and track every claim lifecycle stage.',
    panelBg: 'bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950',
    iconBg: 'bg-emerald-500/20 border-emerald-400/30 text-emerald-400',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
    checkCls: 'text-emerald-400',
    btnCls: 'bg-emerald-600 hover:bg-emerald-700',
    bullets: [
      'Fast bill upload with Groq Vision AI OCR auto-fill',
      'Instant category cap & duplicate claim pre-checks',
      '1-click Revise & Resubmit v2 for rejected claims',
    ],
  },
  MANAGER: {
    title: 'Manager Approval Portal',
    subtitle: 'Team expense review & live department budget burn',
    badge: 'MANAGER APPROVALS',
    headline: 'Approve team spend with full policy clarity.',
    description:
      'Inspect side-by-side receipt OCR matches, enforce deterministic fraud rules, and monitor projected budget impact.',
    panelBg: 'bg-gradient-to-br from-slate-900 via-slate-900 to-blue-950',
    iconBg: 'bg-blue-500/20 border-blue-400/30 text-blue-400',
    badgeCls: 'bg-blue-500/15 text-blue-300 border-blue-400/30',
    checkCls: 'text-blue-400',
    btnCls: 'bg-blue-600 hover:bg-blue-700',
    bullets: [
      'Live department budget burn vs. projected approval impact',
      'Side-by-side claimed vs. AI-extracted receipt verification',
      'Mandatory remark audit trail on every approval or rejection',
    ],
  },
  ADMIN: {
    title: 'Admin Finance & Governance',
    subtitle: 'Executive YoY analytics, > ₹15K escalations & provisioning',
    badge: 'FINANCE & GOVERNANCE',
    headline: 'Command company-wide spend & compliance.',
    description:
      'Authorize high-value > ₹15,000 escalations, review 12-month YoY analytics, and manage users and monthly caps.',
    panelBg: 'bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/60',
    iconBg: 'bg-amber-500/20 border-amber-400/30 text-amber-400',
    badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    checkCls: 'text-amber-400',
    btnCls: 'bg-amber-600 hover:bg-amber-700',
    bullets: [
      'Executive 12-month YoY Recharts spend analytics & Month-End Email',
      'High-value (> ₹15,000) escalation sign-off & Finance Payout PDF',
      'Immutable audit log, policy limits, and user/budget provisioning',
    ],
  },
};

export default function RoleLoginView({ role }: RoleLoginViewProps) {
  const router = useRouter();
  const meta = PORTAL_META[role];

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password) {
      setErrorMsg('Please enter your corporate email and password.');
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
          expectedRole: role,
          authProvider: 'CREDENTIALS' satisfies AuthProvider,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'Authentication failed.');
        return;
      }

      writeStoredSession(json.user);
      router.push(getRoleDashboardPath(json.user.role));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to connect to auth server.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setGoogleLoading(true);
    try {
      await nextAuthSignIn('google', { callbackUrl: '/' });
    } catch {
      setGoogleLoading(false);
      setErrorMsg('Unable to start Google Workspace SSO.');
    }
  };

  const PortalIcon =
    role === 'USER' ? Receipt : role === 'MANAGER' ? ClipboardCheck : Crown;

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Branding Panel */}
        <div
          className={`lg:col-span-5 p-8 text-white flex flex-col justify-between ${meta.panelBg}`}
        >
          <div>
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl border flex items-center justify-center ${meta.iconBg}`}
              >
                <PortalIcon className="w-5 h-5" />
              </div>
              <div>
                <p className="font-heading font-bold text-base leading-tight">
                  SpendGuard AI
                </p>
                <p className="text-[11px] text-slate-400">
                  Enterprise FinTech Governance
                </p>
              </div>
            </div>

            <div className="mt-8">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border ${meta.badgeCls}`}
              >
                <Shield className="w-3 h-3" />
                {meta.badge}
              </span>
              <h1 className="font-heading text-2xl font-bold mt-4 leading-snug">
                {meta.headline}
              </h1>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                {meta.description}
              </p>
            </div>

            <div className="mt-7 space-y-3">
              {meta.bullets.map((bullet) => (
                <div
                  key={bullet}
                  className="flex items-start gap-2.5 text-xs text-slate-200"
                >
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 mt-0.5 ${meta.checkCls}`}
                  />
                  <span>{bullet}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
            <span>{meta.title}</span>
            <span>INR (₹)</span>
          </div>
        </div>

        {/* Right Clean Login Form */}
        <div className="lg:col-span-7 p-8 flex flex-col justify-between">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition mb-6"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> All Portals
            </Link>

            <h2 className="font-heading text-xl font-bold text-slate-900">
              {meta.title}
            </h2>
            <p className="text-xs text-slate-500 mt-1">{meta.subtitle}</p>

            {errorMsg && (
              <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="mt-6 space-y-4">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={submitting || googleLoading}
                className="w-full flex items-center justify-center gap-2.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold py-2.5 px-4 rounded-xl transition shadow-sm disabled:opacity-60"
              >
                {googleLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    Redirecting to Google Workspace SSO...
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    Continue with Google
                  </>
                )}
              </button>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  or corporate credentials
                </span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Corporate Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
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
                      className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || googleLoading}
                  className={`w-full flex items-center justify-center gap-2 text-white text-sm font-semibold py-2.5 rounded-xl transition shadow-sm disabled:opacity-50 ${meta.btnCls}`}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Signing In...
                    </>
                  ) : (
                    `Sign In to ${meta.title}`
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
