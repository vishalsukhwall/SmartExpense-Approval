'use client';
import React, { useState } from 'react';
import {
  UserPlus,
  Settings,
  Loader2,
  CheckCircle2,
  UserCheck,
  UserX,
  ShieldAlert,
  ArrowUpRight,
} from 'lucide-react';
import type {
  IUser,
  IDepartmentBudget,
  UserRole,
  Department,
  AccountStatus,
} from '../types/spendGuard';

interface AdminGovernanceTabProps {
  allUsers: IUser[];
  budgets: IDepartmentBudget[];
  onRefresh: () => void;
  activePersona: IUser | null;
}

const DEPARTMENTS: Department[] = ['Engineering', 'Sales', 'Operations'];
const ROLES: UserRole[] = ['USER', 'MANAGER', 'ADMIN'];

function formatINR(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

export default function AdminGovernanceTab({
  allUsers,
  budgets,
  onRefresh,
  activePersona,
}: AdminGovernanceTabProps) {
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: 'user123',
    role: 'USER' as UserRole,
    department: 'Engineering' as Department,
    managerId: '',
  });
  const [userLoading, setUserLoading] = useState(false);
  const [userError, setUserError] = useState('');
  const [userSuccess, setUserSuccess] = useState('');

  const [approvalActionLoading, setApprovalActionLoading] = useState<
    string | null
  >(null);
  const [approvalFeedback, setApprovalFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const [budgetEdits, setBudgetEdits] = useState<Record<string, string>>({});
  const [budgetLoading, setBudgetLoading] = useState<string | null>(null);
  const [budgetSuccess, setBudgetSuccess] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const isAdmin = activePersona?.role === 'ADMIN';

  const pendingManagerApprovals = allUsers.filter(
    (u) => u.accountStatus === 'PENDING_ADMIN_APPROVAL',
  );

  const handleCreateUser = async () => {
    if (!userForm.name || !userForm.email) {
      setUserError('Full Name and Email are required.');
      return;
    }
    setUserLoading(true);
    setUserError('');
    setUserSuccess('');
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: userForm.name,
          email: userForm.email,
          password: userForm.password,
          role: userForm.role,
          department: userForm.department,
          managerId: userForm.managerId || undefined,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'User creation failed');
      setUserSuccess(
        `${json.user.name} (${json.user.role}) created and activated.`,
      );
      setUserForm({
        name: '',
        email: '',
        password: 'user123',
        role: 'USER',
        department: 'Engineering',
        managerId: '',
      });
      onRefresh();
    } catch (err) {
      setUserError(
        err instanceof Error ? err.message : 'User creation failed',
      );
    } finally {
      setUserLoading(false);
    }
  };

  const handleApprovalOrPromotion = async (
    targetUserId: string,
    action: 'APPROVE' | 'REJECT' | 'PROMOTE_TO_ADMIN',
  ) => {
    if (!activePersona || !isAdmin) return;
    setApprovalActionLoading(targetUserId + action);
    setApprovalFeedback(null);
    try {
      const res = await fetch(`/api/users/${targetUserId}/approval`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          actorId: activePersona._id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Operation failed');
      }
      setApprovalFeedback({
        tone: 'success',
        text: json.message || 'User updated successfully.',
      });
      onRefresh();
    } catch (err) {
      setApprovalFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Operation failed.',
      });
    } finally {
      setApprovalActionLoading(null);
    }
  };

  const handleUpdateBudget = async (dept: string) => {
    const val = parseFloat(budgetEdits[dept] || '0');
    setBudgetSuccess(null);
    setBudgetError(null);
    if (!val || val < 10000) {
      setBudgetError('Budget cap must be at least ₹10,000.');
      return;
    }
    setBudgetLoading(dept);
    try {
      const res = await fetch('/api/budgets', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          department: dept,
          monthlyLimit: val,
          actorId: activePersona?._id,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update budget');
      }
      setBudgetSuccess(
        `Budget cap for ${dept} updated to ${formatINR(val)}.`,
      );
      setBudgetEdits((m) => {
        const n = { ...m };
        delete n[dept];
        return n;
      });
      onRefresh();
    } catch (err) {
      setBudgetError(
        err instanceof Error ? err.message : 'Failed to update budget.',
      );
    } finally {
      setBudgetLoading(null);
    }
  };

  const managers = allUsers.filter(
    (u) =>
      (u.role === 'MANAGER' || u.role === 'ADMIN') &&
      u.accountStatus === 'ACTIVE',
  );

  const roleColor: Record<UserRole, string> = {
    USER: 'text-blue-700',
    MANAGER: 'text-indigo-700',
    ADMIN: 'text-slate-900',
  };

  const statusStyles: Record<AccountStatus, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    PENDING_MANAGER_APPROVAL: 'bg-amber-50 text-amber-700 border-amber-200',
    PENDING_ADMIN_APPROVAL: 'bg-amber-50 text-amber-800 border-amber-300',
    REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  return (
    <div className="space-y-6">
      {!isAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <p className="text-amber-800 text-sm font-medium">
            Admin access required. Sign in as Vikram Mehta (Admin) to approve
            Managers, promote roles, create users, and adjust budgets.
          </p>
        </div>
      )}

      {/* ─ Pending Manager Account Approvals ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-heading text-slate-900 font-bold text-sm flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600" />
            Pending Manager Account Approvals
          </h2>
          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
              pendingManagerApprovals.length > 0
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {pendingManagerApprovals.length} Pending
          </span>
        </div>

        {approvalFeedback && (
          <div
            className={`mb-4 rounded-lg border px-3 py-2 text-xs font-medium ${
              approvalFeedback.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {approvalFeedback.text}
          </div>
        )}

        {pendingManagerApprovals.length === 0 ? (
          <p className="text-slate-500 text-xs py-1">
            No Manager onboarding requests awaiting Admin verification.
          </p>
        ) : (
          <div className="space-y-2.5">
            {pendingManagerApprovals.map((u) => (
              <div
                key={u._id}
                className="bg-amber-50/40 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-900">
                      {u.name}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300">
                      {u.role} · {u.department}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                        u.authProvider === 'GOOGLE'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {u.authProvider}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {u.email} · Requested {u.createdAt.slice(0, 10)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleApprovalOrPromotion(u._id, 'APPROVE')}
                    disabled={
                      !isAdmin || approvalActionLoading === u._id + 'APPROVE'
                    }
                    className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                  >
                    {approvalActionLoading === u._id + 'APPROVE' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserCheck className="w-3.5 h-3.5" />
                    )}
                    Approve
                  </button>
                  <button
                    onClick={() => handleApprovalOrPromotion(u._id, 'REJECT')}
                    disabled={
                      !isAdmin || approvalActionLoading === u._id + 'REJECT'
                    }
                    className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                  >
                    {approvalActionLoading === u._id + 'REJECT' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserX className="w-3.5 h-3.5" />
                    )}
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ─ Create User ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <h2 className="font-heading text-slate-900 font-bold text-sm mb-4 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-blue-700" /> Provision Active User /
          Manager
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-3">
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Full Name * (Unique)
              </label>
              <input
                value={userForm.name}
                onChange={(e) =>
                  setUserForm((f) => ({ ...f, name: e.target.value }))
                }
                placeholder="e.g., Arjun Patel"
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Email * (Unique)
              </label>
              <input
                type="email"
                value={userForm.email}
                onChange={(e) =>
                  setUserForm((f) => ({ ...f, email: e.target.value }))
                }
                placeholder="arjun@spendguard.io"
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Password
              </label>
              <input
                value={userForm.password}
                onChange={(e) =>
                  setUserForm((f) => ({ ...f, password: e.target.value }))
                }
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              />
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Role
              </label>
              <select
                value={userForm.role}
                onChange={(e) =>
                  setUserForm((f) => ({
                    ...f,
                    role: e.target.value as UserRole,
                  }))
                }
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Department
              </label>
              <select
                value={userForm.department}
                onChange={(e) =>
                  setUserForm((f) => ({
                    ...f,
                    department: e.target.value as Department,
                  }))
                }
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-700 text-xs font-medium mb-1 block">
                Reports To (Manager)
              </label>
              <select
                value={userForm.managerId}
                onChange={(e) =>
                  setUserForm((f) => ({ ...f, managerId: e.target.value }))
                }
                disabled={!isAdmin}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
              >
                <option value="">— None / Self —</option>
                {managers.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name} ({m.role} · {m.department})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-200 flex items-center justify-between">
          <div>
            {userError && (
              <p className="text-rose-600 text-xs font-medium">{userError}</p>
            )}
            {userSuccess && (
              <p className="text-emerald-700 text-xs font-medium">
                {userSuccess}
              </p>
            )}
          </div>
          <button
            onClick={handleCreateUser}
            disabled={userLoading || !isAdmin}
            className="flex items-center gap-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-semibold px-5 py-2.5 rounded-lg transition shadow-sm"
          >
            {userLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            {userLoading ? 'Creating...' : 'Create User'}
          </button>
        </div>
      </div>

      {/* ─ User Directory & Role Promotion ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <h2 className="font-heading text-slate-900 font-bold text-sm mb-4">
          User Directory ({allUsers.length})
        </h2>
        <div className="space-y-2">
          {allUsers.map((u) => {
            const manager = allUsers.find((m) => m._id === u.managerId);
            const canPromote =
              isAdmin &&
              u.role === 'MANAGER' &&
              u.accountStatus === 'ACTIVE';
            const statusKey = u.accountStatus || 'ACTIVE';
            return (
              <div
                key={u._id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 border border-slate-200 rounded-lg px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-slate-900 text-sm font-semibold">
                      {u.name}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${roleColor[u.role]}`}
                    >
                      {u.role}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${statusStyles[statusKey]}`}
                    >
                      {statusKey.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] text-slate-600 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                      {u.authProvider || 'CREDENTIALS'}
                    </span>
                  </div>
                  <p className="text-slate-500 text-xs mt-0.5">
                    {u.email} · {u.department}
                    {manager
                      ? ` → ${manager.name}`
                      : u.managerName
                        ? ` → ${u.managerName}`
                        : ''}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {canPromote && (
                    <button
                      onClick={() =>
                        handleApprovalOrPromotion(u._id, 'PROMOTE_TO_ADMIN')
                      }
                      disabled={
                        approvalActionLoading === u._id + 'PROMOTE_TO_ADMIN'
                      }
                      className="flex items-center gap-1 text-[11px] font-semibold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-2.5 py-1 rounded-lg transition disabled:opacity-40"
                    >
                      {approvalActionLoading === u._id + 'PROMOTE_TO_ADMIN' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <ArrowUpRight className="w-3 h-3" />
                      )}
                      Promote to Admin
                    </button>
                  )}
                  <span className="text-slate-400 text-[11px] tabular-nums">
                    {u.createdAt.slice(0, 10)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─ Department Budgets ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <h2 className="font-heading text-slate-900 font-bold text-sm mb-4 flex items-center gap-2">
          <Settings className="w-4 h-4 text-blue-700" /> Monthly Department
          Budget Caps
        </h2>
        {budgetSuccess && (
          <div className="mb-3 flex items-center gap-2 text-emerald-700 text-xs font-medium bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <CheckCircle2 className="w-3.5 h-3.5" /> {budgetSuccess}
          </div>
        )}
        {budgetError && (
          <div className="mb-3 text-rose-700 text-xs font-medium bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {budgetError}
          </div>
        )}
        <div className="space-y-3">
          {DEPARTMENTS.map((dept) => {
            const budget = budgets.find((b) => b.department === dept);
            const currentLimit = budget?.monthlyLimit ?? 0;
            const util =
              budget && budget.monthlyLimit > 0
                ? Math.round(
                    (budget.currentMonthSpent / budget.monthlyLimit) * 100,
                  )
                : 0;
            const utilColor =
              util > 90
                ? 'text-rose-700'
                : util > 75
                  ? 'text-amber-700'
                  : 'text-emerald-700';
            return (
              <div
                key={dept}
                className="bg-slate-50/70 border border-slate-200 rounded-lg p-4"
              >
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-slate-900 font-semibold text-sm">
                        {dept}
                      </span>
                      <span
                        className={`text-xs font-bold tabular-nums ${utilColor}`}
                      >
                        {util}% used
                      </span>
                    </div>
                    <p className="text-slate-500 text-xs tabular-nums">
                      Current cap: {formatINR(currentLimit)} / month
                      {budget
                        ? ` · Spent: ${formatINR(budget.currentMonthSpent)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={budgetEdits[dept] ?? ''}
                      onChange={(e) =>
                        setBudgetEdits((m) => ({
                          ...m,
                          [dept]: e.target.value,
                        }))
                      }
                      placeholder={String(currentLimit)}
                      disabled={!isAdmin}
                      className="w-36 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 tabular-nums focus:outline-none focus:border-blue-700 disabled:bg-slate-100"
                    />
                    <button
                      onClick={() => handleUpdateBudget(dept)}
                      disabled={
                        !isAdmin || !budgetEdits[dept] || budgetLoading === dept
                      }
                      className="text-xs bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white px-3.5 py-1.5 rounded-lg transition font-semibold flex items-center gap-1"
                    >
                      {budgetLoading === dept ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : null}
                      Update
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
