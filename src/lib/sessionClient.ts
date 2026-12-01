'use client';

import type { IUser, UserRole } from '../types/spendGuard';

export const SESSION_STORAGE_KEY = 'spendguard_session_user';
export const SESSION_EVENT = 'spendguard-session-change';

export function subscribeSession(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(SESSION_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(SESSION_EVENT, callback);
  };
}

export function getSessionSnapshot(): string | null {
  try {
    return sessionStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getServerSessionSnapshot(): undefined {
  return undefined;
}

export function writeStoredSession(user: IUser | null) {
  try {
    // Always clear any legacy localStorage session so opening localhost:3000 never auto-boots into a stale Admin session
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem('spendguard_user_v2');
    if (user) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      sessionStorage.removeItem('spendguard_user_v2');
    }
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function parseStoredUser(raw: string | null | undefined): IUser | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as IUser;
    if (parsed && parsed._id && parsed.accountStatus === 'ACTIVE') {
      return parsed;
    }
  } catch {
    // invalid JSON
  }
  return null;
}

export function getRoleDashboardPath(role: UserRole): string {
  if (role === 'USER') return '/employee';
  if (role === 'MANAGER') return '/manager';
  return '/admin';
}

export function getRoleLoginPath(_role: UserRole): string {
  void _role;
  return '/';
}

export const DEMO_ACCOUNTS: Record<
  UserRole,
  { email: string; password: string; name: string; label: string }
> = {
  USER: {
    email: 'aarav@spendguard.io',
    password: 'user123',
    name: 'Aarav Sharma',
    label: 'Employee: Aarav',
  },
  MANAGER: {
    email: 'priya@spendguard.io',
    password: 'manager123',
    name: 'Priya Nair',
    label: 'Manager: Priya',
  },
  ADMIN: {
    email: 'vikram@spendguard.io',
    password: 'admin123',
    name: 'Vikram Mehta',
    label: 'Admin: Vikram',
  },
};
