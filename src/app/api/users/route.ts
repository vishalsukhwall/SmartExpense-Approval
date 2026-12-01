import { NextRequest, NextResponse } from 'next/server';
import {
  dbGetUsers,
  dbCreateUser,
  dbFindDuplicateUser,
  dbFindUserById,
} from '../../../lib/db';
import type { IUser, UserRole, Department } from '../../../types/spendGuard';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const roleFilter = searchParams.get('role')?.trim().toUpperCase();
    const statusFilter = searchParams.get('status')?.trim().toUpperCase();

    let users = await dbGetUsers();

    if (roleFilter) {
      users = users.filter((u) => u.role === roleFilter);
    }
    if (statusFilter) {
      users = users.filter((u) => u.accountStatus === statusFilter);
    }

    const safe = users.map((u) => {
      const copy = { ...u };
      delete (copy as { passwordHash?: string }).passwordHash;
      return copy;
    });
    return NextResponse.json({ success: true, users: safe });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to fetch users.',
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email, password, role, department, managerId } = body as {
      name: string;
      email: string;
      password: string;
      role: UserRole;
      department: Department;
      managerId?: string;
    };

    const trimmedName = name?.trim() || '';
    const normalizedEmail = email?.trim().toLowerCase() || '';
    if (!trimmedName || !normalizedEmail || !password || !role || !department) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields.' },
        { status: 400 },
      );
    }

    const existing = await dbFindDuplicateUser({
      email: normalizedEmail,
      name: trimmedName,
    });
    if (existing) {
      return NextResponse.json(
        {
          success: false,
          error:
            'An account with this name or email already exists. Duplicate accounts are not permitted.',
        },
        { status: 409 },
      );
    }

    let managerName: string | undefined;
    if (managerId) {
      const mgr = await dbFindUserById(managerId);
      if (mgr) managerName = mgr.name;
    }

    const newUser: IUser = {
      _id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: trimmedName,
      email: normalizedEmail,
      passwordHash: password,
      role,
      department,
      managerId: managerId || undefined,
      managerName,
      createdAt: new Date().toISOString(),
      accountStatus: 'ACTIVE',
      authProvider: 'CREDENTIALS',
    };

    const created = await dbCreateUser(newUser);
    const safe = { ...created };
    delete (safe as { passwordHash?: string }).passwordHash;
    return NextResponse.json({ success: true, user: safe }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create user.',
      },
      { status: 500 },
    );
  }
}
