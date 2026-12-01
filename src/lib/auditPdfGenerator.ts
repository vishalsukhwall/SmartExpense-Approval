// ============================================================
// SpendGuard AI — 3-Page Visual Executive PDF Dossier Generator
// ============================================================
import type {
  IExpense,
  IDepartmentBudget,
  IAnalyticsSummary,
  Department,
} from '../types/spendGuard';

function fmtINR(amount: number): string {
  return `INR ${Math.round(amount).toLocaleString('en-IN')}`;
}

function fmtShortINR(amount: number): string {
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(1)}L`;
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(0)}K`;
  return `₹${amount}`;
}

function renderYoYCanvasChart(
  series: IAnalyticsSummary['yoyMonthlySeries'],
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  // 2x DPI crisp canvas
  canvas.width = 1200;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // White card surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

  // Title & Legend
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px Inter, system-ui, sans-serif';
  ctx.fillText('12-Month Year-over-Year Spend Comparison (2026 vs 2025)', 32, 42);

  // Legend top-right
  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(920, 24, 18, 18);
  ctx.fillStyle = '#334155';
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText('2026', 946, 40);

  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(1020, 24, 18, 18);
  ctx.fillStyle = '#334155';
  ctx.fillText('2025', 1046, 40);

  const padL = 95;
  const padR = 32;
  const padT = 76;
  const padB = 52;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;

  const maxVal = Math.max(
    10000,
    ...series.flatMap((d) => [d.year2025, d.year2026]),
  );

  // Gridlines
  const steps = 4;
  ctx.font = '500 16px Inter, system-ui, sans-serif';
  for (let i = 0; i <= steps; i++) {
    const ratio = i / steps;
    const y = padT + plotH - ratio * plotH;
    ctx.strokeStyle = i === 0 ? '#CBD5E1' : '#F1F5F9';
    ctx.lineWidth = i === 0 ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'right';
    ctx.fillText(fmtShortINR(Math.round(maxVal * ratio)), padL - 12, y + 6);
  }

  // Grouped bars
  const groupW = plotW / Math.max(series.length, 1);
  const barW = Math.min(26, groupW * 0.32);
  const gap = 5;

  series.forEach((pt, idx) => {
    const cx = padL + idx * groupW + groupW / 2;

    // 2025 bar
    const h25 = (pt.year2025 / maxVal) * plotH;
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(cx - barW - gap / 2, padT + plotH - h25, barW, h25);

    // 2026 bar
    const h26 = (pt.year2026 / maxVal) * plotH;
    ctx.fillStyle = '#1D4ED8';
    ctx.fillRect(cx + gap / 2, padT + plotH - h26, barW, h26);

    // Month label
    ctx.fillStyle = '#475569';
    ctx.font = '600 16px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(pt.month, cx, padT + plotH + 28);
  });

  return canvas.toDataURL('image/png');
}

function renderDeptBudgetCanvasChart(
  deptBudgets: IAnalyticsSummary['departmentBudgets'],
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 330;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 24px Inter, system-ui, sans-serif';
  ctx.fillText('Department Monthly Budget vs. Actual Spend', 32, 42);

  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(830, 24, 18, 18);
  ctx.fillStyle = '#334155';
  ctx.font = '600 18px Inter, system-ui, sans-serif';
  ctx.fillText('Budget Cap', 856, 40);

  ctx.fillStyle = '#059669';
  ctx.fillRect(995, 24, 18, 18);
  ctx.fillStyle = '#334155';
  ctx.fillText('Actual Spend', 1021, 40);

  const padL = 105;
  const padR = 32;
  const padT = 76;
  const padB = 48;
  const plotW = canvas.width - padL - padR;
  const plotH = canvas.height - padT - padB;

  const maxVal = Math.max(
    50000,
    ...deptBudgets.flatMap((d) => [d.monthlyLimit, d.spent]),
  );

  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = padT + plotH - ratio * plotH;
    ctx.strokeStyle = i === 0 ? '#CBD5E1' : '#F1F5F9';
    ctx.lineWidth = i === 0 ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '500 16px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(fmtShortINR(Math.round(maxVal * ratio)), padL - 12, y + 6);
  }

  const groupW = plotW / Math.max(deptBudgets.length, 1);
  const barW = 58;
  const gap = 14;

  deptBudgets.forEach((d, idx) => {
    const cx = padL + idx * groupW + groupW / 2;

    const hLimit = (d.monthlyLimit / maxVal) * plotH;
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(cx - barW - gap / 2, padT + plotH - hLimit, barW, hLimit);

    const hSpent = (d.spent / maxVal) * plotH;
    ctx.fillStyle =
      d.utilization > 90
        ? '#DC2626'
        : d.utilization > 75
          ? '#D97706'
          : '#059669';
    ctx.fillRect(cx + gap / 2, padT + plotH - hSpent, barW, hSpent);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 17px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${d.department} (${d.utilization}%)`, cx, padT + plotH + 28);
  });

  return canvas.toDataURL('image/png');
}

function drawPageHeader(
  doc: InstanceType<typeof import('jspdf').jsPDF>,
  title: string,
  subtitle: string,
  pageNumber: number,
) {
  const W = 210;
  const marginX = 14;
  doc.setFillColor(15, 23, 42); // #0F172A Deep Navy
  doc.rect(0, 0, W, 28, 'F');
  doc.setFillColor(29, 78, 216); // #1D4ED8 Royal Blue accent
  doc.rect(0, 28, W, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('SpendGuard AI', marginX, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text(title, marginX, 19);

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(subtitle, marginX, 24.5);
  doc.text(`Page ${pageNumber} of 3`, W - marginX, 19, { align: 'right' });
}

export async function generateAuditPDF(
  expenses: IExpense[],
  budgets: IDepartmentBudget[],
  analytics: IAnalyticsSummary,
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W = 210;
  const marginX = 14;
  const timestampStr = `${new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
  })} IST`;

  const navy = [15, 23, 42] as [number, number, number];
  const slateText = [51, 65, 85] as [number, number, number];
  const mutedText = [100, 116, 139] as [number, number, number];
  const border = [226, 232, 240] as [number, number, number];
  const cardBg = [248, 250, 252] as [number, number, number];
  const royalBlue = [29, 78, 216] as [number, number, number];
  const emerald = [5, 150, 105] as [number, number, number];
  const amber = [217, 119, 6] as [number, number, number];
  const crimson = [220, 38, 38] as [number, number, number];

  // ═══════════════════════════════════════════════════════════
  // PAGE 1 — Executive Summary & Visual Comparison Charts
  // ═══════════════════════════════════════════════════════════
  drawPageHeader(
    doc,
    'Executive Spend Summary & YoY Variance Charts',
    `Generated: ${timestampStr} | Confidential Finance Audit Dossier`,
    1,
  );

  // KPI Cards
  let y = 36;
  const kpis = [
    {
      label: 'Total Claimed (All-Time)',
      value: fmtINR(analytics.totalClaimedINR),
      color: royalBlue,
    },
    {
      label: 'Current Month Spend',
      value: fmtINR(analytics.currentMonthSpend),
      color: navy,
    },
    {
      label: 'MoM Spend Delta',
      value: `${analytics.momDeltaPercent > 0 ? '+' : ''}${analytics.momDeltaPercent}%`,
      color: analytics.momDeltaPercent > 10 ? crimson : emerald,
    },
    {
      label: 'Pending Approval Queue',
      value: `${analytics.pendingQueueCount} Claims`,
      color: amber,
    },
  ];
  const cardW = (W - marginX * 2 - 9) / 4;
  kpis.forEach((kpi, i) => {
    const cx = marginX + i * (cardW + 3);
    doc.setFillColor(...cardBg);
    doc.setDrawColor(...border);
    doc.roundedRect(cx, y, cardW, 20, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...mutedText);
    doc.text(kpi.label, cx + 3.5, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...kpi.color);
    doc.text(kpi.value, cx + 3.5, y + 15);
  });

  // Chart 1: 12-Month YoY Canvas Chart
  y = 62;
  const yoyImg = renderYoYCanvasChart(analytics.yoyMonthlySeries);
  if (yoyImg) {
    doc.addImage(yoyImg, 'PNG', marginX, y, W - marginX * 2, 63);
    y += 68;
  }

  // Chart 2: Department Budget vs Actual Canvas Chart
  const deptBudgetsData =
    analytics.departmentBudgets.length > 0
      ? analytics.departmentBudgets
      : budgets.map((b) => ({
          department: b.department,
          monthlyLimit: b.monthlyLimit,
          spent: b.currentMonthSpent,
          utilization: Math.round(
            (b.currentMonthSpent / Math.max(b.monthlyLimit, 1)) * 100,
          ),
        }));

  const deptImg = renderDeptBudgetCanvasChart(deptBudgetsData);
  if (deptImg) {
    doc.addImage(deptImg, 'PNG', marginX, y, W - marginX * 2, 50);
    y += 55;
  }

  // Department Budget Summary Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...navy);
  doc.text('DEPARTMENT BUDGET UTILIZATION SUMMARY', marginX, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [['Department', 'Actual Spent', 'Monthly Cap', 'Utilization', 'Governance Status']],
    body: deptBudgetsData.map((d) => [
      d.department,
      fmtINR(d.spent),
      fmtINR(d.monthlyLimit),
      `${d.utilization}%`,
      d.utilization > 90
        ? 'OVERRUN (>90%)'
        : d.utilization > 75
          ? 'WARNING (75-90%)'
          : 'HEALTHY (<75%)',
    ]),
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: slateText,
      lineColor: border,
      lineWidth: 0.25,
      fontSize: 8,
      cellPadding: 3,
    },
    headStyles: {
      fillColor: navy,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: { fillColor: cardBg },
    margin: { left: marginX, right: marginX },
  });

  // ═══════════════════════════════════════════════════════════
  // PAGE 2 — Department-Wise Last 30 Days Expenses (Descending)
  // ═══════════════════════════════════════════════════════════
  doc.addPage();
  drawPageHeader(
    doc,
    'Department-Wise Last 30 Days Expenses (Sorted Highest to Lowest)',
    `Rolling 30-Day Window | Strictly Descending by Amount`,
    2,
  );

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const recent30 = expenses.filter((e) => {
    const dt = new Date(e.expenseDate);
    return !Number.isNaN(dt.getTime()) && dt >= thirtyDaysAgo;
  });

  const departments: Department[] = ['Engineering', 'Sales', 'Operations'];
  y = 36;

  departments.forEach((dept) => {
    const deptRows = recent30
      .filter((e) => e.department === dept)
      .sort((a, b) => b.amount - a.amount);
    const subtotal = deptRows.reduce((sum, e) => sum + e.amount, 0);

    if (y > 245) {
      doc.addPage();
      drawPageHeader(
        doc,
        'Department-Wise Last 30 Days Expenses (Continued)',
        `Rolling 30-Day Window | Strictly Descending by Amount`,
        2,
      );
      y = 36;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...royalBlue);
    doc.text(
      `${dept.toUpperCase()} — LAST 30 DAYS (${deptRows.length} Claims | Subtotal: ${fmtINR(subtotal)})`,
      marginX,
      y,
    );
    y += 3;

    const bodyRows: string[][] =
      deptRows.length > 0
        ? deptRows.map((e) => [
            e.expenseDate.slice(0, 10),
            e.userName,
            e.location ? `${e.merchant} (${e.location})` : e.merchant,
            e.category,
            e.status,
            fmtINR(e.amount),
          ])
        : [['—', 'No expenses recorded in last 30 days', '—', '—', '—', 'INR 0']];

    bodyRows.push([
      '',
      '',
      '',
      '',
      `${dept} Subtotal`,
      fmtINR(subtotal),
    ]);

    autoTable(doc, {
      startY: y,
      head: [['Date', 'Employee', 'Merchant', 'Category', 'Status', 'Amount']],
      body: bodyRows,
      theme: 'grid',
      styles: {
        fillColor: [255, 255, 255],
        textColor: slateText,
        lineColor: border,
        lineWidth: 0.2,
        fontSize: 7.5,
        cellPadding: 2.3,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: navy,
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      columnStyles: {
        5: { halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        if (hookData.row.index === bodyRows.length - 1) {
          hookData.cell.styles.fillColor = [239, 246, 255];
          hookData.cell.styles.textColor = royalBlue;
          hookData.cell.styles.fontStyle = 'bold';
        }
      },
      margin: { left: marginX, right: marginX },
    });

    y =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
        .finalY + 8;
  });

  // ═══════════════════════════════════════════════════════════
  // PAGE 3 — Policy Violations & Immutable Audit Trail Log
  // ═══════════════════════════════════════════════════════════
  doc.addPage();
  drawPageHeader(
    doc,
    'Policy Violations, Escalations & Immutable Audit Trail Log',
    `Complete Compliance & Revision History`,
    3,
  );

  y = 36;
  const flaggedOrEscalated = expenses
    .filter(
      (e) =>
        e.policyFlags.length > 0 ||
        e.status === 'ESCALATED_ADMIN' ||
        e.status === 'REJECTED',
    )
    .slice(0, 20);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...crimson);
  doc.text(
    `FLAGGED, REJECTED & ESCALATED CLAIMS (${flaggedOrEscalated.length})`,
    marginX,
    y,
  );
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [['Claim ID', 'Employee', 'Dept', 'Amount', 'Policy Flags', 'Status']],
    body:
      flaggedOrEscalated.length > 0
        ? flaggedOrEscalated.map((e) => [
            e._id,
            e.userName,
            e.department,
            fmtINR(e.amount),
            e.policyFlags.length > 0 ? e.policyFlags.join(', ') : 'ESCALATION_THRESHOLD',
            e.status,
          ])
        : [['—', 'No flagged or escalated claims', '—', 'INR 0', '—', 'CLEAN']],
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: slateText,
      lineColor: border,
      lineWidth: 0.2,
      fontSize: 7,
      cellPadding: 2.2,
    },
    headStyles: {
      fillColor: [254, 242, 242],
      textColor: crimson,
      fontStyle: 'bold',
      fontSize: 7,
    },
    margin: { left: marginX, right: marginX },
  });

  y =
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...navy);
  doc.text('IMMUTABLE AUDIT TRAIL LOG (v1 -> Rejection -> v2 -> Approval)', marginX, y);
  y += 3;

  const auditRows: string[][] = [];
  expenses.slice(0, 35).forEach((e) => {
    e.auditTrail.forEach((a) => {
      auditRows.push([
        e._id.slice(0, 12),
        e.userName,
        a.action,
        a.actorName,
        a.actorRole,
        `v${a.version ?? e.version}`,
        a.timestamp.slice(0, 16).replace('T', ' '),
        (a.remark || '—').slice(0, 38),
      ]);
    });
  });

  autoTable(doc, {
    startY: y,
    head: [['Claim', 'Submitter', 'Action', 'Actor', 'Role', 'Ver', 'Timestamp', 'Remark']],
    body: auditRows,
    theme: 'grid',
    styles: {
      fillColor: [255, 255, 255],
      textColor: slateText,
      lineColor: border,
      lineWidth: 0.2,
      fontSize: 6.2,
      cellPadding: 1.8,
    },
    headStyles: {
      fillColor: navy,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.5,
    },
    alternateRowStyles: { fillColor: cardBg },
    margin: { left: marginX, right: marginX },
  });

  doc.save('SpendGuard_Executive_Audit_Dossier_3Page.pdf');
}
