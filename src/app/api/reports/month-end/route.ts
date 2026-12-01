import { NextRequest, NextResponse } from 'next/server';
import { dbGetExpenses, dbGetBudgets, dbFindUserById } from '../../../../lib/db';

export async function POST(req: NextRequest) {
  try {
    const uid = req.cookies.get('spendguard_uid')?.value;
    if (!uid) {
      return NextResponse.json(
        { success: false, error: 'Authentication required.' },
        { status: 401 },
      );
    }
    const caller = await dbFindUserById(uid);
    if (!caller || caller.accountStatus !== 'ACTIVE' || caller.role === 'USER') {
      return NextResponse.json(
        { success: false, error: 'Executive reports are restricted to Managers and Admins.' },
        { status: 403 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const { recipientEmail } = body as { recipientEmail?: string };

    const [expenses, budgets] = await Promise.all([
      dbGetExpenses(),
      dbGetBudgets(),
    ]);

    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const monthLabel = now.toLocaleString('en-IN', { month: 'long', year: 'numeric' });

    const approved = expenses.filter((e) => e.status === 'APPROVED');
    const currentMonthSpend = approved
      .filter((e) => e.expenseDate.startsWith(currentMonth))
      .reduce((s, e) => s + e.amount, 0);
    const previousMonthSpend = approved
      .filter((e) => e.expenseDate.startsWith(prevMonth))
      .reduce((s, e) => s + e.amount, 0);
    const momDeltaPercent =
      previousMonthSpend === 0
        ? 0
        : Math.round(((currentMonthSpend - previousMonthSpend) / previousMonthSpend) * 100);

    const year2025Spend = approved
      .filter((e) => e.expenseDate.startsWith(`2025-${String(now.getMonth() + 1).padStart(2, '0')}`))
      .reduce((s, e) => s + e.amount, 0);
    const yoyDeltaPercent =
      year2025Spend === 0
        ? 0
        : Math.round(((currentMonthSpend - year2025Spend) / year2025Spend) * 100);

    const catMap: Record<string, number> = {};
    approved
      .filter((e) => e.expenseDate.startsWith(currentMonth))
      .forEach((e) => {
        catMap[e.category] = (catMap[e.category] || 0) + e.amount;
      });
    const topCategories = Object.entries(catMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([category, total]) => ({ category, total }));

    const pendingCount = expenses.filter((e) => e.status === 'PENDING_MANAGER').length;
    const escalatedCount = expenses.filter((e) => e.status === 'ESCALATED_ADMIN').length;

    const deptRows = budgets
      .map((b) => {
        const spent = approved
          .filter((e) => e.department === b.department && e.expenseDate.startsWith(currentMonth))
          .reduce((s, e) => s + e.amount, 0);
        const util = Math.round((spent / b.monthlyLimit) * 100);
        return `<tr style="border-bottom:1px solid #E2E8F0">
          <td style="padding:10px 12px;color:#0F172A;font-weight:600">${b.department}</td>
          <td style="padding:10px 12px;color:#334155">₹${spent.toLocaleString('en-IN')}</td>
          <td style="padding:10px 12px;color:#64748B">₹${b.monthlyLimit.toLocaleString('en-IN')}</td>
          <td style="padding:10px 12px;font-weight:700;color:${util > 90 ? '#DC2626' : util > 75 ? '#D97706' : '#059669'}">${util}%</td>
        </tr>`;
      })
      .join('');

    const catRows = topCategories
      .map(
        (c) =>
          `<tr style="border-bottom:1px solid #E2E8F0">
            <td style="padding:10px 12px;color:#0F172A;font-weight:500">${c.category}</td>
            <td style="padding:10px 12px;color:#1D4ED8;font-weight:600">₹${c.total.toLocaleString('en-IN')}</td>
          </tr>`,
      )
      .join('');

    const subject = `SpendGuard AI — Month-End Executive Digest: ${monthLabel}`;

    const htmlPreview = `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/><title>${subject}</title></head>
<body style="background:#F8FAFC;font-family:Inter,system-ui,sans-serif;color:#0F172A;margin:0;padding:24px">
  <div style="max-width:640px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:14px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,0.06)">
    <div style="background:linear-gradient(135deg,#0F172A,#1D4ED8);padding:28px 32px">
      <div style="font-size:11px;font-weight:700;color:#BFDBFE;text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">SpendGuard AI · Executive FinTech Briefing</div>
      <h1 style="margin:0;font-size:22px;font-weight:700;color:#FFFFFF">Month-End Executive Spend Digest</h1>
      <p style="margin:4px 0 0;font-size:13px;color:#DBEAFE">${monthLabel}</p>
    </div>
    <div style="padding:28px 32px">
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;margin-bottom:26px">
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px">
          <p style="margin:0 0 4px;font-size:11px;color:#64748B;text-transform:uppercase;font-weight:600">Total Spent</p>
          <p style="margin:0;font-size:20px;font-weight:700;color:#1D4ED8">₹${currentMonthSpend.toLocaleString('en-IN')}</p>
        </div>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px">
          <p style="margin:0 0 4px;font-size:11px;color:#64748B;text-transform:uppercase;font-weight:600">MoM Change</p>
          <p style="margin:0;font-size:20px;font-weight:700;color:${momDeltaPercent > 0 ? '#DC2626' : '#059669'}">${momDeltaPercent > 0 ? '+' : ''}${momDeltaPercent}%</p>
        </div>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:10px;padding:14px">
          <p style="margin:0 0 4px;font-size:11px;color:#64748B;text-transform:uppercase;font-weight:600">YoY vs ${prevDate.getFullYear()}</p>
          <p style="margin:0;font-size:20px;font-weight:700;color:${yoyDeltaPercent > 0 ? '#D97706' : '#059669'}">${yoyDeltaPercent > 0 ? '+' : ''}${yoyDeltaPercent}%</p>
        </div>
      </div>
      <h2 style="font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.06em;margin:0 0 10px">Department Budget Utilization</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden">
        <thead><tr style="background:#F1F5F9">
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Department</th>
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Spent</th>
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Budget</th>
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Util%</th>
        </tr></thead>
        <tbody>${deptRows}</tbody>
      </table>
      <h2 style="font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.06em;margin:0 0 10px">Top Spend Categories</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;border:1px solid #E2E8F0;border-radius:8px;overflow:hidden">
        <thead><tr style="background:#F1F5F9">
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Category</th>
          <th style="padding:9px 12px;text-align:left;font-size:11px;color:#475569;text-transform:uppercase">Total</th>
        </tr></thead>
        <tbody>${catRows}</tbody>
      </table>
      <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:10px;padding:14px 16px;margin-bottom:20px">
        <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#B45309">Pending Approval Bottlenecks</p>
        <p style="margin:0;font-size:13px;color:#92400E">${pendingCount} claim${pendingCount !== 1 ? 's' : ''} awaiting Manager approval &nbsp;·&nbsp; ${escalatedCount} claim${escalatedCount !== 1 ? 's' : ''} escalated to Admin</p>
      </div>
      <p style="font-size:11px;color:#64748B;margin:0">Generated by SpendGuard AI on ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST. Confidential Enterprise Audit Digest.</p>
    </div>
  </div>
</body>
</html>`;

    let emailSent = false;
    const smtpHost = process.env.SMTP_HOST;
    if (smtpHost && recipientEmail) {
      try {
        const nodemailer = await import('nodemailer');
        const transporter = nodemailer.default.createTransport({
          host: smtpHost,
          port: parseInt(process.env.SMTP_PORT || '587', 10),
          secure: false,
          auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          },
        });
        await transporter.sendMail({
          from: `"SpendGuard AI" <${process.env.SMTP_USER}>`,
          to: recipientEmail,
          subject,
          html: htmlPreview,
        });
        emailSent = true;
      } catch (mailErr) {
        console.warn('[Report] Email send failed:', mailErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        subject,
        htmlPreview,
        stats: {
          currentMonthSpend,
          momDeltaPercent,
          yoyDeltaPercent,
          topCategories,
          pendingCount,
          escalatedCount,
        },
        emailSent,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Report generation failed.',
      },
      { status: 500 },
    );
  }
}
