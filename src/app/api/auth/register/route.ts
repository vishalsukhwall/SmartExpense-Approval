import { NextRequest, NextResponse } from 'next/server';
import {
  dbCreateUser,
  dbFindDuplicateUser,
  dbFindUserById,
} from '../../../../lib/db';
import type {
  AccountStatus,
  AuthProvider,
  Department,
  IUser,
  UserRole,
} from '../../../../types/spendGuard';

const VALID_DEPARTMENTS: Department[] = ['Engineering', 'Sales', 'Operations'];
const VALID_ROLES: UserRole[] = ['USER', 'MANAGER', 'ADMIN'];
const ADMIN_INVITE_CODE = 'ADVAIYA-ADMIN-2026';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      name,
      email,
      password,
      role,
      department = 'Engineering',
      managerId,
      adminInviteCode,
      authProvider = 'CREDENTIALS',
      googleId,
      avatarUrl,
    } = body as {
      name?: string;
      email?: string;
      password?: string;
      role?: UserRole;
      department?: Department;
      managerId?: string;
      adminInviteCode?: string;
      authProvider?: AuthProvider;
      googleId?: string;
      avatarUrl?: string;
    };

    const normalizedEmail = email?.trim().toLowerCase() || '';
    const trimmedName = name?.trim() || '';
    const resolvedRole: UserRole =
      role && VALID_ROLES.includes(role) ? role : 'USER';
    const resolvedDepartment: Department = VALID_DEPARTMENTS.includes(department as Department)
      ? (department as Department)
      : 'Engineering';

    if (!trimmedName || !normalizedEmail) {
      return NextResponse.json(
        { success: false, error: 'Full Name and Work Email are required.' },
        { status: 400 },
      );
    }

    if (
      authProvider === 'CREDENTIALS' &&
      resolvedRole !== 'ADMIN' &&
      (!password || password.trim().length < 4)
    ) {
      return NextResponse.json(
        { success: false, error: 'Password must be at least 4 characters.' },
        { status: 400 },
      );
    }

    // ─── Duplicate Check (Case-insensitive email, name, or Google ID) ───
    const existing = await dbFindDuplicateUser({
      email: normalizedEmail,
      name: trimmedName,
      googleId,
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error:
            'An account with this email or full name already exists. Only one account is permitted per user.',
        },
        { status: 409 },
      );
    }

    // ─── Role-Specific Validation ─────────────────────────────
    let resolvedManagerId: string | undefined;
    let resolvedManagerName: string | undefined;
    let accountStatus: AccountStatus;

    if (resolvedRole === 'USER') {
      // Employee: must have an active Reporting Manager
      if (!managerId || !managerId.trim()) {
        return NextResponse.json(
          {
            success: false,
            error:
              'An Employee account cannot be created without selecting an active Reporting Manager.',
          },
          { status: 400 },
        );
      }
      const manager = await dbFindUserById(managerId.trim());
      if (!manager || manager.role !== 'MANAGER' || manager.accountStatus !== 'ACTIVE') {
        return NextResponse.json(
          {
            success: false,
            error:
              'The selected Reporting Manager does not exist or is not currently active. Please select a valid active Manager.',
          },
          { status: 400 },
        );
      }
      resolvedManagerId = manager._id;
      resolvedManagerName = manager.name;
      accountStatus = 'PENDING_MANAGER_APPROVAL'; // NEVER 'ACTIVE'

    } else if (resolvedRole === 'MANAGER') {
      accountStatus = 'PENDING_ADMIN_APPROVAL'; // NEVER 'ACTIVE'

    } else {
      // ADMIN: require exact invite code
      if (!adminInviteCode || adminInviteCode.trim() !== ADMIN_INVITE_CODE) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Invalid or missing Enterprise Admin Invite Key. Admin accounts require authorization.',
          },
          { status: 403 },
        );
      }
      accountStatus = 'ACTIVE';
    }

    const newUser: IUser = {
      _id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmedName,
      email: normalizedEmail,
      passwordHash: authProvider === 'GOOGLE' ? '' : password?.trim() || '',
      role: resolvedRole,
      department: resolvedDepartment,
      managerId: resolvedManagerId,
      managerName: resolvedManagerName,
      createdAt: new Date().toISOString(),
      accountStatus,
      authProvider,
      googleId: googleId?.trim() || undefined,
      avatarUrl: avatarUrl?.trim() || undefined,
    };

    const created = await dbCreateUser(newUser);
    const safeUser = { ...created };
    delete (safeUser as { passwordHash?: string }).passwordHash;

    const requiresApproval = accountStatus !== 'ACTIVE';
    const approvalMessage =
      resolvedRole === 'USER'
        ? `Registration submitted! Your account request has been sent to Manager ${resolvedManagerName || 'your Reporting Manager'} for approval. You can sign in once approved.`
        : resolvedRole === 'MANAGER'
          ? 'Your Manager account request has been submitted. Finance Admin will verify and activate your account.'
          : `Admin account activated. Welcome, ${trimmedName}.`;

    const response = NextResponse.json(
      {
        success: true,
        user: safeUser,
        requiresApproval,
        accountStatus,
        message: approvalMessage,
      },
      { status: 201 },
    );

    if (!requiresApproval) {
      response.cookies.set('spendguard_uid', created._id, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return response;
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Registration failed.',
      },
      { status: 500 },
    );
  }
}
