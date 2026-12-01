'use client';

import React from 'react';
import Link from 'next/link';
import { Shield, Database, Cpu, Download, LogOut } from 'lucide-react';
import type { IUser, UserRole } from '../types/spendGuard';
import { getRoleDashboardPath } from '../lib/sessionClient';

interface PortalNavbarProps {
  currentUser: IUser;
  portalLabel: string;
  roleSubtitle?: string;
  mongoConnected?: boolean;
  groqReady?: boolean;
  onExportPDF?: () => void;
  onSignOut: () => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  USER: 'Employee',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

export default function PortalNavbar({
  currentUser,
  portalLabel,
  mongoConnected = false,
  groqReady = false,
  onExportPDF,
  onSignOut,
}: PortalNavbarProps) {
  const roleBadgeStyles: Record<UserRole, string> = {
    USER: 'bg-blue-50 text-blue-700 border-blue-200',
    MANAGER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    ADMIN: 'bg-slate-900 text-amber-300 border-slate-800',
  };

  return (
    <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200 text-slate-900 sticky top-0 z-40">
      <div className="max-w-screen-2xl mx-auto px-6 py-3 flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href={getRoleDashboardPath(currentUser.role)}
            className="w-9 h-9 bg-blue-700 hover:bg-blue-800 rounded-xl flex items-center justify-center shadow-sm transition"
          >
            <Shield className="w-4 h-4 text-white" />
          </Link>
          <div className="flex items-center gap-2">
            <span className="font-heading font-bold text-slate-900 text-base tracking-tight">
              SpendGuard AI
            </span>
            <span className="hidden sm:inline text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
              {portalLabel}
            </span>
          </div>
        </div>

        {/* Status Pills */}
        <div className="hidden lg:flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border ${
              mongoConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            <Database className="w-3 h-3" />
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {mongoConnected ? 'MongoDB Live' : 'Local Store'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full border ${
              groqReady
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            <Cpu className="w-3 h-3" />
            {groqReady ? 'OCR Engine Active' : 'OCR Fallback Ready'}
          </span>
        </div>

        {/* Immutable User Identity + Sign Out (Zero Role Switcher) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            {currentUser.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                className="w-7 h-7 rounded-full border border-slate-300 object-cover"
              />
            ) : (
              <div className="w-7 h-7 rounded-full bg-blue-700 flex items-center justify-center text-[11px] font-bold text-white">
                {currentUser.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <span>{currentUser.name}</span>
              <span className="text-slate-400">•</span>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                  roleBadgeStyles[currentUser.role]
                }`}
              >
                {ROLE_LABELS[currentUser.role]}
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-600 font-medium">
                {currentUser.department}
              </span>
            </div>
          </div>

          {onExportPDF && (
            <button
              type="button"
              onClick={onExportPDF}
              className="inline-flex items-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold px-3 py-2 rounded-lg transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Export 3-Page PDF</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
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
