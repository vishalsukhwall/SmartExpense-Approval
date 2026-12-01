'use client';
import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  IndianRupee,
  Clock,
  Mail,
  X,
  Download,
  FileSpreadsheet,
} from 'lucide-react';
import type { IAnalyticsSummary } from '../types/spendGuard';

interface AnalyticsOverviewTabProps {
  analytics: IAnalyticsSummary | null;
  loading: boolean;
  onExportPDF?: () => void;
}

function formatINR(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}K`;
  return `₹${val.toLocaleString('en-IN')}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LightTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-lg">
      <p className="text-slate-900 text-xs mb-1.5 font-semibold">{label}</p>
      {payload.map((p: { name: string; value: number; color: string }, i: number) => (
        <p key={i} style={{ color: p.color }} className="text-xs font-medium tabular-nums">
          {p.name}: ₹{Number(p.value).toLocaleString('en-IN')}
        </p>
      ))}
    </div>
  );
};

export default function AnalyticsOverviewTab({
  analytics,
  loading,
  onExportPDF,
}: AnalyticsOverviewTabProps) {
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailData, setEmailData] = useState<{
    htmlPreview: string;
    emailSent: boolean;
  } | null>(null);
  const [emailError, setEmailError] = useState('');

  const handleGenerateReport = async () => {
    setEmailLoading(true);
    setEmailError('');
    try {
      const res = await fetch('/api/reports/month-end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Failed');
      setEmailData(json.data);
      setEmailModalOpen(true);
    } catch (err) {
      setEmailError(
        err instanceof Error ? err.message : 'Failed to generate report',
      );
    } finally {
      setEmailLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin w-8 h-8 border-2 border-blue-700 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!analytics) {
    return (
      <p className="text-slate-500 text-center py-16">
        Analytics data unavailable.
      </p>
    );
  }

  const kpiCards = [
    {
      label: "Today's Requests",
      display: String(analytics.todaysRequestsCount),
      icon: Clock,
      color: 'text-blue-700',
      bg: 'bg-blue-50',
      border: 'border-blue-100',
    },
    {
      label: 'Total Claimed (₹)',
      display: formatINR(analytics.totalClaimedINR),
      icon: IndianRupee,
      color: 'text-slate-900',
      bg: 'bg-slate-100',
      border: 'border-slate-200',
    },
    {
      label: 'Pending Queue',
      display: String(analytics.pendingQueueCount),
      icon: Clock,
      color: 'text-amber-700',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      label: 'This Month vs Last',
      display: `${analytics.momDeltaPercent > 0 ? '+' : ''}${analytics.momDeltaPercent}%`,
      icon: analytics.momDeltaPercent > 0 ? TrendingUp : TrendingDown,
      color:
        analytics.momDeltaPercent > 10 ? 'text-rose-700' : 'text-emerald-700',
      bg: analytics.momDeltaPercent > 10 ? 'bg-rose-50' : 'bg-emerald-50',
      border:
        analytics.momDeltaPercent > 10
          ? 'border-rose-200'
          : 'border-emerald-200',
      sub: `₹${analytics.currentMonthSpend.toLocaleString('en-IN')} vs ₹${analytics.previousMonthSpend.toLocaleString('en-IN')}`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm"
          >
            <div
              className={`w-9 h-9 ${kpi.bg} ${kpi.border} border rounded-lg flex items-center justify-center mb-3`}
            >
              <kpi.icon className={`w-4 h-4 ${kpi.color}`} />
            </div>
            <p className="text-slate-500 text-xs uppercase tracking-wider font-semibold">
              {kpi.label}
            </p>
            <p
              className={`font-heading text-2xl font-bold mt-1 tabular-nums ${kpi.color}`}
            >
              {kpi.display}
            </p>
            {kpi.sub && (
              <p className="text-slate-500 text-[11px] mt-1 tabular-nums">
                {kpi.sub}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* YoY Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="font-heading text-slate-900 font-bold text-base">
              12-Month Year-over-Year Spend Comparison
            </h2>
            <p className="text-slate-500 text-xs mt-0.5">
              2026 Royal Blue Bars vs. 2025 Slate Trendline — INR (₹)
            </p>
          </div>
          {onExportPDF && (
            <button
              onClick={onExportPDF}
              className="inline-flex items-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition shadow-sm"
            >
              <Download className="w-3.5 h-3.5" /> Export 3-Page Visual PDF
            </button>
          )}
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart
            data={analytics.yoyMonthlySeries}
            margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis
              dataKey="month"
              tick={{ fill: '#64748B', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => formatINR(v)}
              tick={{ fill: '#64748B', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={60}
            />
            <Tooltip content={<LightTooltip />} />
            <Legend
              wrapperStyle={{
                fontSize: '12px',
                color: '#475569',
                paddingTop: '10px',
              }}
            />
            <Bar
              dataKey="year2026"
              name="2026 Actual (₹)"
              fill="#1D4ED8"
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
            <Line
              type="monotone"
              dataKey="year2025"
              name="2025 Baseline (₹)"
              stroke="#0F172A"
              strokeWidth={2}
              dot={{ fill: '#0F172A', r: 3 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Department Budget Burn + Executive Reporting */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
          <h2 className="font-heading text-slate-900 font-bold text-sm mb-4">
            Department Budget Utilization (Nov 2026)
          </h2>
          <div className="space-y-4">
            {analytics.departmentBudgets.map((d) => {
              const barColor =
                d.utilization > 90
                  ? 'bg-rose-600'
                  : d.utilization > 75
                    ? 'bg-amber-600'
                    : 'bg-emerald-600';
              const textColor =
                d.utilization > 90
                  ? 'text-rose-700'
                  : d.utilization > 75
                    ? 'text-amber-700'
                    : 'text-emerald-700';
              return (
                <div key={d.department}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-slate-800 text-sm font-semibold">
                      {d.department}
                    </span>
                    <span className={`text-sm font-bold tabular-nums ${textColor}`}>
                      {d.utilization}%
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/60">
                    <div
                      className={`h-full ${barColor} rounded-full transition-all duration-700`}
                      style={{ width: `${Math.min(d.utilization, 100)}%` }}
                    />
                  </div>
                  <div className="flex justify-between mt-1 tabular-nums">
                    <span className="text-slate-600 text-[11px]">
                      ₹{d.spent.toLocaleString('en-IN')} spent
                    </span>
                    <span className="text-slate-400 text-[11px]">
                      cap ₹{d.monthlyLimit.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center mb-3">
              <FileSpreadsheet className="w-4 h-4 text-blue-700" />
            </div>
            <h2 className="font-heading text-slate-900 font-bold text-sm mb-2">
              Month-End Executive Email &amp; Board Dossier
            </h2>
            <p className="text-slate-600 text-xs leading-relaxed mb-4">
              Generate a boardroom-ready HTML spend digest with MoM/YoY comparisons and pending escalations, or download the 3-page Visual Executive PDF Dossier (Canvas charts + 30-day descending department breakdowns).
            </p>
            {emailError && (
              <p className="text-rose-600 text-xs mb-3">{emailError}</p>
            )}
          </div>

          <div className="space-y-2.5">
            <button
              onClick={handleGenerateReport}
              disabled={emailLoading}
              className="w-full flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-lg transition shadow-sm"
            >
              <Mail className="w-4 h-4" />
              {emailLoading
                ? 'Generating Digest...'
                : 'Generate & Preview Month-End Email'}
            </button>
            {onExportPDF && (
              <button
                onClick={onExportPDF}
                className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold py-2.5 rounded-lg transition shadow-sm"
              >
                <Download className="w-4 h-4" />
                Download 3-Page Visual PDF Dossier
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Email Preview Modal */}
      {emailModalOpen && emailData && (
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setEmailModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-slate-200 bg-slate-50 rounded-t-2xl">
              <div>
                <h3 className="font-heading text-slate-900 font-bold">
                  Month-End Executive Email Preview
                </h3>
                <p className="text-slate-500 text-xs mt-0.5">
                  {emailData.emailSent
                    ? 'Email dispatched via SMTP'
                    : 'Preview ready — configure SMTP_HOST in .env.local to send automatically'}
                </p>
              </div>
              <button
                onClick={() => setEmailModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto rounded-b-2xl bg-slate-50">
              <iframe
                srcDoc={emailData.htmlPreview}
                className="w-full h-full min-h-[520px] rounded-b-2xl"
                title="Email Preview"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
