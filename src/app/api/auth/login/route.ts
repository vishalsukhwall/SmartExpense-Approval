import { NextRequest, NextResponse } from 'next/server';
import {
  dbFindUserByEmailOrGoogle,
  dbUpdateUserApproval,
} from '../../../../lib/db';
import type { AuthProvider, UserRole } from '../../../../types/spendGuard';

async function verifyGoogleIdToken(idToken: string): Promise<{
  email: string;
  name: string;
  googleId: string;
  avatarUrl?: string;
} | null> {
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      sub?: string;
      picture?: string;
    };
    const configuredClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
    if (configuredClientId && data.aud && data.aud !== configuredClientId) {
      return null;
    }
    if (!data.email || (data.email_verified !== 'true' && data.email_verified !== true)) {
      return null;
    }
    return {
      email: data.email.trim().toLowerCase(),
      name: (data.name || data.email.split('@')[0]).trim(),
      googleId: data.sub || `goog_${data.email.trim().toLowerCase()}`,
      avatarUrl: data.picture,
    };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      email,
      password,
      expectedRole,
      authProvider = 'CREDENTIALS',
      googleId,
      name,
      avatarUrl,
      idToken,
    } = body as {
      email?: string;
      password?: string;
      expectedRole?: UserRole;
      authProvider?: AuthProvider;
      googleId?: string;
      name?: string;
      avatarUrl?: string;
      idToken?: string;
    };

    let resolvedProvider: AuthProvider = authProvider;
    let normalizedEmail = email?.trim().toLowerCase() || '';
    let resolvedGoogleId = googleId?.trim();
    let resolvedName = name?.trim();
    let resolvedAvatarUrl = avatarUrl?.trim();

    if (idToken) {
      const verified = await verifyGoogleIdToken(idToken);
      if (!verified) {
        return NextResponse.json(
          { success: false, error: 'Invalid or expired Google Sign-In token.' },
          { status: 401 },
        );
      }
      resolvedProvider = 'GOOGLE';
      normalizedEmail = verified.email;
      resolvedGoogleId = verified.googleId;
      resolvedName = verified.name;
      resolvedAvatarUrl = verified.avatarUrl;
    }

    if (!normalizedEmail && !resolvedGoogleId) {
      return NextResponse.json(
        { success: false, error: 'Email is required to sign in.' },
        { status: 400 },
      );
    }

    let user = await dbFindUserByEmailOrGoogle(normalizedEmail, resolvedGoogleId);

    // ─── Google OAuth Flow ────────────────────────────────────
    if (resolvedProvider === 'GOOGLE') {
      if (!user) {
        return NextResponse.json({
          success: true,
          needsOnboarding: true,
          googleProfile: {
            email: normalizedEmail,
            name: resolvedName || normalizedEmail.split('@')[0],
            googleId: resolvedGoogleId || `goog_${normalizedEmail}`,
            avatarUrl: resolvedAvatarUrl || undefined,
            idToken: idToken || undefined,
          },
        });
      }

      if (
        (resolvedGoogleId && !user.googleId) ||
        (resolvedAvatarUrl && !user.avatarUrl)
      ) {
        const updated = await dbUpdateUserApproval(user._id, {
          googleId: user.googleId || resolvedGoogleId,
          avatarUrl: user.avatarUrl || resolvedAvatarUrl,
        });
        if (updated) user = updated;
      }
    } else {
      // ─── Credentials Flow ───────────────────────────────────
      if (!password) {
        return NextResponse.json(
          { success: false, error: 'Password is required.' },
          { status: 400 },
        );
      }

      if (!user) {
        return NextResponse.json(
          { success: false, error: 'Invalid email or password.' },
          { status: 401 },
        );
      }

      if (!user.passwordHash || user.passwordHash !== password) {
        return NextResponse.json(
          {
            success: false,
            error:
              user.authProvider === 'GOOGLE' && !user.passwordHash
                ? 'This account uses Google Sign-In. Please click "Continue with Google".'
                : 'Invalid email or password.',
          },
          { status: 401 },
        );
      }
    }

    // ─── Account Status Gate ──────────────────────────────────
    if (user.accountStatus === 'PENDING_MANAGER_APPROVAL') {
      return NextResponse.json(
        {
          success: false,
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
          accountStatus: user.accountStatus,
          error: 'Your account registration request was declined.',
        },
        { status: 403 },
      );
    }

    if (expectedRole && user.role !== expectedRole) {
      return NextResponse.json(
        {
          success: false,
          error: `This account holds the ${user.role} role. Switch to the ${
            user.role === 'USER'
              ? 'Employee Portal'
              : user.role === 'MANAGER'
                ? 'Manager Portal'
                : 'Admin Control Portal'
          } tab to sign in.`,
        },
        { status: 403 },
      );
    }

    const safeUser = { ...user };
    delete (safeUser as { passwordHash?: string }).passwordHash;
    const response = NextResponse.json({ success: true, user: safeUser });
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
        error: err instanceof Error ? err.message : 'Login failed.',
      },
      { status: 500 },
    );
  }
}
