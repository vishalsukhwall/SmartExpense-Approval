'use client';

import React from 'react';
import { Shield, Database, LogOut } from 'lucide-react';
import type { IUser, UserRole } from '../types/spendGuard';

interface TopNavHeaderProps {
  currentUser: IUser;
  mongoConnected: boolean;
  onSignOut: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  USER: 'Employee',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  USER: 'bg-blue-50 text-blue-700 border-blue-200',
  MANAGER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ADMIN: 'bg-slate-900 text-amber-300 border-slate-800',
};

export default function TopNavHeader({
  currentUser,
  mongoConnected,
  onSignOut,
}: TopNavHeaderProps) {
  return (
    <header className="border-b border-slate-200 bg-white/95 backdrop-blur-sm sticky top-0 z-40">
      <div className="max-w-screen-2xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 bg-blue-700 rounded-xl flex items-center justify-center shadow-sm">
            <Shield className="w-4 h-4 text-white" />
          </div>
          <div>
            <span className="font-heading font-bold text-slate-900 text-base tracking-tight">
              SpendGuard AI
            </span>
            <span className="hidden lg:inline text-slate-500 text-xs ml-2">
              Enterprise Expense Governance
            </span>
          </div>
        </div>

        {/* Live Database Status Pill */}
        <div className="hidden md:flex items-center justify-center">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
              mongoConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <Database className="w-3 h-3" />
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {mongoConnected ? 'MongoDB Live' : 'Local Persistent Store'}
          </span>
        </div>

        {/* Immutable Logged-In Identity Pill + Prominent Sign Out Button */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-1.5">
            {currentUser.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                className="w-7 h-7 rounded-full border border-slate-300 shrink-0 object-cover"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-blue-700 flex items-center justify-center text-[11px] font-bold text-white shrink-0">
                {currentUser.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <span className="max-w-[140px] truncate">{currentUser.name}</span>
              <span className="text-slate-400">•</span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  ROLE_BADGE_STYLES[currentUser.role]
                }`}
              >
                {ROLE_LABELS[currentUser.role]}
              </span>
              <span className="hidden sm:inline text-slate-400">•</span>
              <span className="hidden sm:inline text-slate-600 font-medium">
                {currentUser.department}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            className="inline-flex items-center gap-1.5 bg-rose-600/10 text-rose-600 border border-rose-200 hover:bg-rose-600 hover:text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
