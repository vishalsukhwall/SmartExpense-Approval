'use client';
import React, { useState } from 'react';
import {
  Search,
  Shield,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import type {
  IExpense,
  IAuditEntry,
  PolicyFlag,
  IUser,
} from '../types/spendGuard';

interface AuditPolicyTabProps {
  expenses: IExpense[];
  currentUser?: IUser | null;
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  SUBMITTED_V1: {
    label: 'Submitted v1',
    color: 'text-blue-700 bg-blue-50 border-blue-200',
  },
  RESUBMITTED_V2: {
    label: 'Resubmitted v2',
    color: 'text-blue-700 bg-blue-50 border-blue-200',
  },
  MANAGER_APPROVED: {
    label: 'Manager Approved',
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  MANAGER_REJECTED: {
    label: 'Manager Rejected',
    color: 'text-rose-700 bg-rose-50 border-rose-200',
  },
  ESCALATED_TO_ADMIN: {
    label: 'Escalated → Admin',
    color: 'text-amber-700 bg-amber-50 border-amber-200',
  },
  ADMIN_APPROVED: {
    label: 'Admin Approved',
    color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  },
  ADMIN_REJECTED: {
    label: 'Admin Rejected',
    color: 'text-rose-700 bg-rose-50 border-rose-200',
  },
};

const FLAG_INFO: Record<PolicyFlag, { label: string; desc: string }> = {
  CATEGORY_CAP_EXCEEDED: {
    label: 'Category Cap Exceeded',
    desc: 'Claim amount exceeds the per-category spending limit for a single claim.',
  },
  DUPLICATE_CLAIM_DETECTED: {
    label: 'Duplicate Claim',
    desc: 'A non-rejected claim with identical user, merchant, date, and amount already exists.',
  },
  SPLIT_BILL_EVASION: {
    label: 'Split-Bill Evasion',
    desc: 'Combined same-day same-category claims by the user exceed the category cap.',
  },
  RECEIPT_AMOUNT_MISMATCH: {
    label: 'Receipt Amount Mismatch',
    desc: 'AI-extracted receipt total differs by more than ₹1 from the claimed amount.',
  },
  MANAGER_SELF_CLAIM_ADMIN_REVIEW: {
    label: 'Manager Claim (Admin Review)',
    desc: 'Claims submitted by a Manager automatically escalate to Admin review (anti-self-approval).',
  },
};

const POLICY_RULES = [
  {
    name: 'Meals Cap',
    rule: '> ₹1,500 per claim',
    flag: 'CATEGORY_CAP_EXCEEDED',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Travel Cap',
    rule: '> ₹8,000 per claim',
    flag: 'CATEGORY_CAP_EXCEEDED',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Software Cap',
    rule: '> ₹5,000 per claim',
    flag: 'CATEGORY_CAP_EXCEEDED',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Lodging Cap',
    rule: '> ₹10,000 per claim',
    flag: 'CATEGORY_CAP_EXCEEDED',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Client Entertainment Cap',
    rule: '> ₹4,000 per claim',
    flag: 'CATEGORY_CAP_EXCEEDED',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Duplicate Claim Block',
    rule: 'Same user + merchant + date + amount',
    flag: 'DUPLICATE_CLAIM_DETECTED',
    color: 'text-rose-700',
    dot: '#DC2626',
  },
  {
    name: 'Split-Bill Evasion',
    rule: 'Combined same-day exceeds cap',
    flag: 'SPLIT_BILL_EVASION',
    color: 'text-rose-700',
    dot: '#DC2626',
  },
  {
    name: 'Receipt Mismatch',
    rule: 'AI receipt ≠ claimed (Δ > ₹1)',
    flag: 'RECEIPT_AMOUNT_MISMATCH',
    color: 'text-rose-700',
    dot: '#DC2626',
  },
  {
    name: 'High-Value Escalation',
    rule: '> ₹15,000 → ESCALATED_ADMIN',
    flag: 'none',
    color: 'text-amber-700',
    dot: '#D97706',
  },
  {
    name: 'Mandatory Receipt & Anti-Self-Approval',
    rule: 'Bill required; Manager claims → ESCALATED_ADMIN',
    flag: 'none',
    color: 'text-blue-700',
    dot: '#1D4ED8',
  },
];

function formatINR(val: number) {
  return `₹${val.toLocaleString('en-IN')}`;
}

export default function AuditPolicyTab({
  expenses,
  currentUser,
}: AuditPolicyTabProps) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const scopedExpenses =
    currentUser?.role === 'USER'
      ? expenses.filter((e) => e.userId === currentUser._id)
      : expenses;

  const filtered = scopedExpenses
    .filter((e) => {
      const q = search.toLowerCase();
      const matchSearch =
        !q ||
        e.userName.toLowerCase().includes(q) ||
        e.merchant.toLowerCase().includes(q) ||
        e._id.includes(q) ||
        e.policyFlags.some((f) => f.toLowerCase().includes(q));
      const matchStatus = filterStatus === 'ALL' || e.status === filterStatus;
      return matchSearch && matchStatus;
    })
    .slice(0, 60);

  return (
    <div className="space-y-6">
      {/* ─ Audit Trail ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center gap-3 mb-5">
          <h2 className="font-heading text-slate-900 font-bold text-sm flex items-center gap-2 mr-auto">
            <Shield className="w-4 h-4 text-blue-700" />
            {currentUser?.role === 'USER'
              ? 'My Audit History'
              : 'Immutable Audit Trail'}
            <span className="text-slate-500 font-normal">
              ({scopedExpenses.length} claims)
            </span>
          </h2>
          <div className="flex gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                className="bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-700 w-48"
                placeholder="Search user, merchant..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-700"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING_MANAGER">Pending Manager</option>
              <option value="ESCALATED_ADMIN">Escalated Admin</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          {filtered.length === 0 && (
            <p className="text-slate-500 text-sm text-center py-8">
              No claims match your search.
            </p>
          )}
          {filtered.map((e) => {
            const isExpanded = expandedId === e._id;
            const hasFlags = e.policyFlags.length > 0;
            const statusIcon =
              e.status === 'APPROVED' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : e.status === 'REJECTED' ? (
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              ) : (
                <Clock className="w-4 h-4 text-amber-600" />
              );

            return (
              <div
                key={e._id}
                className={`border rounded-xl overflow-hidden ${
                  hasFlags ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200 bg-white'
                }`}
              >
                <button
                  onClick={() => setExpandedId(isExpanded ? null : e._id)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {statusIcon}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-slate-900 text-sm font-semibold">
                          {e.userName}
                        </span>
                        <span className="text-slate-400 text-xs">→</span>
                        <span className="text-slate-800 text-xs font-medium">
                          {e.merchant}
                        </span>
                        <span className="text-slate-500 text-xs">
                          ({e.category})
                        </span>
                        {e.policyFlags.map((f) => (
                          <span
                            key={f}
                            className="text-[10px] px-1.5 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded font-semibold"
                          >
                            {FLAG_INFO[f]?.label || f}
                          </span>
                        ))}
                      </div>
                      <p className="text-slate-500 text-[11px] mt-0.5">
                        {e.expenseDate.slice(0, 10)} · v{e.version} ·{' '}
                        {e.auditTrail.length} audit events
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-slate-900 text-sm font-bold tabular-nums">
                      {formatINR(e.amount)}
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 text-slate-400 transition-transform ${
                        isExpanded ? 'rotate-90' : ''
                      }`}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/50 px-4 pb-4 pt-3">
                    <div className="relative pl-4">
                      <div className="absolute left-1.5 top-0 bottom-0 w-px bg-slate-300" />
                      {e.auditTrail.map((entry: IAuditEntry, idx: number) => {
                        const style = ACTION_LABELS[entry.action] || {
                          label: entry.action,
                          color:
                            'text-slate-700 bg-slate-100 border-slate-200',
                        };
                        return (
                          <div key={idx} className="relative mb-3 last:mb-0">
                            <div className="absolute -left-[13px] top-1.5 w-2 h-2 rounded-full bg-blue-700 ring-2 ring-white" />
                            <div className="flex flex-wrap items-start gap-2">
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${style.color}`}
                              >
                                {style.label}
                              </span>
                              {entry.version && (
                                <span className="text-[10px] text-slate-500 font-medium">
                                  v{entry.version}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-500 ml-auto tabular-nums">
                                {entry.actorName} ({entry.actorRole}) ·{' '}
                                {entry.timestamp.slice(0, 16).replace('T', ' ')}
                              </span>
                            </div>
                            {entry.remark && (
                              <p className="text-slate-700 text-xs mt-1 ml-0.5 italic">
                                &ldquo;{entry.remark}&rdquo;
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ─ Policy Rules Reference ─ */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <h2 className="font-heading text-slate-900 font-bold text-sm mb-4 flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-700" /> Active Policy Thresholds
          &amp; Governance Rules
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {POLICY_RULES.map((r, i) => (
            <div
              key={i}
              className="flex items-start gap-3 bg-slate-50 border border-slate-200 rounded-lg px-4 py-3"
            >
              <div
                className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                style={{ backgroundColor: r.dot }}
              />
              <div>
                <p className="text-slate-900 text-sm font-semibold">{r.name}</p>
                <p className={`text-xs font-semibold mt-0.5 ${r.color}`}>
                  {r.rule}
                </p>
                {r.flag !== 'none' && (
                  <p className="text-slate-600 text-[11px] mt-0.5">
                    {FLAG_INFO[r.flag as PolicyFlag]?.desc}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
