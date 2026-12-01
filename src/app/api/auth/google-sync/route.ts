import { NextRequest, NextResponse } from 'next/server';
import { auth } from '../../../../auth';
import {
  dbFindUserByEmailOrGoogle,
  dbUpdateUserApproval,
} from '../../../../lib/db';
import type { UserRole } from '../../../../types/spendGuard';

const VALID_ROLES: UserRole[] = ['USER', 'MANAGER', 'ADMIN'];

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      email?: string;
      name?: string;
      googleId?: string;
      avatarUrl?: string;
      preferredRole?: UserRole;
    };

    const session = await auth().catch(() => null);
    const rawEmail = session?.user?.email || body.email || '';
    const normalizedEmail = rawEmail.trim().toLowerCase();
    const resolvedName = (
      session?.user?.name ||
      body.name ||
      normalizedEmail.split('@')[0] ||
      'Google User'
    ).trim();
    const resolvedGoogleId = (
      session?.user?.googleId ||
      body.googleId ||
      (normalizedEmail ? `goog_${normalizedEmail}` : '')
    ).trim();
    const resolvedAvatarUrl = (
      session?.user?.image ||
      body.avatarUrl ||
      ''
    ).trim();
    const resolvedRole: UserRole =
      body.preferredRole && VALID_ROLES.includes(body.preferredRole)
        ? body.preferredRole
        : 'USER';

    if (!normalizedEmail) {
      return NextResponse.json(
        {
          success: false,
          status: 'ERROR',
          error: 'Google session email is required.',
        },
        { status: 400 },
      );
    }

    let user = await dbFindUserByEmailOrGoogle(normalizedEmail, resolvedGoogleId);

    if (!user) {
      // ─── New Google user — do NOT auto-create; require onboarding ──────
      // Admin cannot self-register via Google
      if (resolvedRole === 'ADMIN') {
        return NextResponse.json(
          {
            success: false,
            status: 'ERROR',
            error:
              'Admin accounts cannot be created via Google Sign-In. Please contact your Finance Admin for access.',
          },
          { status: 403 },
        );
      }

      // All new Google users must go through onboarding to select role/manager
      return NextResponse.json({
        success: true,
        status: 'NEEDS_ONBOARDING',
        googleProfile: {
          email: normalizedEmail,
          name: resolvedName || normalizedEmail.split('@')[0],
          googleId: resolvedGoogleId || `goog_${normalizedEmail}`,
          avatarUrl: resolvedAvatarUrl || undefined,
        },
      });
    }

    // ─── Existing user — patch Google fields if needed ──────────
    if (
      (resolvedGoogleId && !user.googleId) ||
      (resolvedAvatarUrl && !user.avatarUrl)
    ) {
      const updated = await dbUpdateUserApproval(user._id, {
        googleId: user.googleId || resolvedGoogleId || undefined,
        avatarUrl: user.avatarUrl || resolvedAvatarUrl || undefined,
      });
      if (updated) user = updated;
    }

    // ─── Account Status Gate — NEVER bypass for Google ───────────
    if (user.accountStatus === 'PENDING_MANAGER_APPROVAL') {
      return NextResponse.json(
        {
          success: false,
          status: 'PENDING',
          accountStatus: user.accountStatus,
          error: `Your account is still awaiting approval from Manager ${user.managerName || 'your Reporting Manager'}.`,
        },
        { status: 403 },
      );
    }

    if (user.accountStatus === 'PENDING_ADMIN_APPROVAL') {
      return NextResponse.json(
        {
          success: false,
          status: 'PENDING',
          accountStatus: user.accountStatus,
          error: 'Your Manager account is still awaiting Admin verification.',
        },
        { status: 403 },
      );
    }

    if (user.accountStatus === 'REJECTED') {
      return NextResponse.json(
        {
          success: false,
          status: 'REJECTED',
          accountStatus: user.accountStatus,
          error: 'Your account registration request was declined.',
        },
        { status: 403 },
      );
    }

    const safeUser = { ...user };
    delete (safeUser as { passwordHash?: string }).passwordHash;

    const response = NextResponse.json({
      success: true,
      status: 'AUTHENTICATED',
      user: safeUser,
    });
    response.cookies.set('spendguard_uid', user._id, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        status: 'ERROR',
        error:
          err instanceof Error ? err.message : 'Google session sync failed.',
      },
      { status: 500 },
    );
  }
}
