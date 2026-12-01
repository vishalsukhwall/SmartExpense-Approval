import { NextRequest, NextResponse } from 'next/server';
import {
  dbFindUserById,
  dbGetUsers,
  dbUpdateUserApproval,
} from '../../../../../lib/db';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, context: Params) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const { action, actorId } = body as {
      action?: 'APPROVE' | 'REJECT' | 'PROMOTE_TO_ADMIN';
      actorId?: string;
    };

    if (!action || !actorId) {
      return NextResponse.json(
        { success: false, error: 'action and actorId are required.' },
        { status: 400 },
      );
    }

    const [actor, target] = await Promise.all([
      dbFindUserById(actorId),
      dbFindUserById(id),
    ]);

    if (!actor || actor.accountStatus !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Active approver account required.' },
        { status: 403 },
      );
    }

    if (!target) {
      return NextResponse.json(
        { success: false, error: 'Target user not found.' },
        { status: 404 },
      );
    }

    if (action === 'PROMOTE_TO_ADMIN') {
      if (actor.role !== 'ADMIN') {
        return NextResponse.json(
          { success: false, error: 'Only an active Admin can promote a Manager to Admin.' },
          { status: 403 },
        );
      }
      if (target.role !== 'MANAGER' || target.accountStatus !== 'ACTIVE') {
        return NextResponse.json(
          { success: false, error: 'Only an ACTIVE Manager can be promoted to Admin.' },
          { status: 400 },
        );
      }
      const updated = await dbUpdateUserApproval(id, { role: 'ADMIN' });
      const users = (await dbGetUsers()).map((u) => {
        const copy = { ...u };
        delete (copy as { passwordHash?: string }).passwordHash;
        return copy;
      });
      const safeUpdated = updated ? (() => {
        const copy = { ...updated };
        delete (copy as { passwordHash?: string }).passwordHash;
        return copy;
      })() : null;
      return NextResponse.json({
        success: true,
        user: safeUpdated,
        users,
        message: `${target.name} promoted to ADMIN.`,
      });
    }

    if (action !== 'APPROVE' && action !== 'REJECT') {
      return NextResponse.json(
        { success: false, error: 'Invalid approval action.' },
        { status: 400 },
      );
    }

    // ─── Hierarchical Authorization Check ──────────────────────
    if (target.accountStatus === 'PENDING_MANAGER_APPROVAL') {
      const isAssignedManager =
        actor.role === 'MANAGER' && target.managerId === actor._id;
      if (!isAssignedManager) {
        return NextResponse.json(
          {
            success: false,
            error:
              'Only the assigned active Reporting Manager can approve or reject this Employee request.',
          },
          { status: 403 },
        );
      }
    } else if (target.accountStatus === 'PENDING_ADMIN_APPROVAL') {
      if (actor.role !== 'ADMIN') {
        return NextResponse.json(
          {
            success: false,
            error: 'Only an active Admin can approve or reject Manager accounts.',
          },
          { status: 403 },
        );
      }
    } else {
      return NextResponse.json(
        {
          success: false,
          error: `Account is already ${target.accountStatus}.`,
        },
        { status: 400 },
      );
    }

    const nextStatus = action === 'APPROVE' ? 'ACTIVE' : 'REJECTED';
    const updated = await dbUpdateUserApproval(id, { accountStatus: nextStatus });
    const users = (await dbGetUsers()).map((u) => {
      const copy = { ...u };
      delete (copy as { passwordHash?: string }).passwordHash;
      return copy;
    });
    const safeUpdated = updated
      ? (() => {
          const copy = { ...updated };
          delete (copy as { passwordHash?: string }).passwordHash;
          return copy;
        })()
      : null;

    return NextResponse.json({
      success: true,
      user: safeUpdated,
      users,
      message: `${target.name} marked as ${nextStatus}.`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Approval update failed.',
      },
      { status: 500 },
    );
  }
}
