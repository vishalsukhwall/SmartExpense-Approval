import { NextRequest, NextResponse } from 'next/server';
import { dbUpdateBudget, dbFindUserById } from '../../../lib/db';

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { department, monthlyLimit, actorId } = body as {
      department?: string;
      monthlyLimit?: number;
      actorId?: string;
    };

    if (!department || typeof monthlyLimit !== 'number' || monthlyLimit < 10000) {
      return NextResponse.json(
        { success: false, error: 'Valid department and monthlyLimit (>= 10000) required.' },
        { status: 400 },
      );
    }

    if (actorId) {
      const actor = await dbFindUserById(actorId);
      if (!actor || actor.role !== 'ADMIN' || actor.accountStatus !== 'ACTIVE') {
        return NextResponse.json(
          { success: false, error: 'Only an active Admin can update department budgets.' },
          { status: 403 },
        );
      }
    }

    const updated = await dbUpdateBudget(department, { monthlyLimit });
    if (!updated) {
      return NextResponse.json(
        { success: false, error: 'Department budget not found.' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, budget: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to update budget.',
      },
      { status: 500 },
    );
  }
}
