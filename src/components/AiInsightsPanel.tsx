import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Scale,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { CATEGORY_COLORS, formatMoney, type SpendCategory } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';

interface AiInsightsPanelProps {
  spends: SpendEntry[];
  baseCurrency: string;
  monthlyBudget: number;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onOpenBudgetSettings: () => void;
  onAddExpense?: () => void;
}

interface InsightsResponse {
  headline: string;
  bullets: string[];
}

type OverviewRange = 'this_month' | 'last_month' | 'six_months';

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return '';
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatCompactMoney(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasCents = Math.round(safe * 100) % 100 !== 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0,
    }).format(safe);
  } catch {
    return `${currency} ${safe.toFixed(0)}`;
  }
}

function buildSparklinePoints(values: number[], width = 160, height = 38): { line: string; area: string } {
  const safeValues =
    values.length >= 2
      ? values
      : values.length === 1
        ? [values[0] * 0.6, values[0]]
        : [0, 0, 0, 0, 0, 0];

  const min = Math.min(...safeValues, 0);
  const max = Math.max(...safeValues, 1);
  const span = max - min || 1;
  const padTop = 5;
  const padBottom = 4;
  const usableHeight = height - padTop - padBottom;

  const coords = safeValues.map((val, idx) => {
    const x = (idx / Math.max(safeValues.length - 1, 1)) * width;
    const normalized = max === min && val === 0 ? 0.15 : (val - min) / span;
    const y = padTop + usableHeight * (1 - normalized);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  if (coords.length < 2) {
    return { line: `M 0 ${height - 6} L ${width} ${height - 6}`, area: '' };
  }

  let line = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const curr = coords[i];
    const next = coords[i + 1];
    const midX = Number(((curr.x + next.x) / 2).toFixed(1));
    line += ` C ${midX} ${curr.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
  }

  const area = `${line} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
  return { line, area };
}

interface PeriodTotals {
  grossExpense: number;
  totalRefund: number;
  totalIncome: number;
  netSpend: number;
  netCashflow: number;
  categoryBreakdown: Array<{ category: SpendCategory; total: number; count: number }>;
}

function computePeriodTotals(entries: SpendEntry[]): PeriodTotals {
  let grossExpense = 0;
  let totalRefund = 0;
  let totalIncome = 0;

  const catMap = new Map<SpendCategory, { total: number; count: number }>();
  for (const s of entries) {
    if (s.entryType === 'income') {
      totalIncome += s.amountInBase;
    } else if (s.entryType === 'refund') {
      totalRefund += s.amountInBase;
      const curr = catMap.get(s.category) ?? { total: 0, count: 0 };
      catMap.set(s.category, { total: curr.total - s.amountInBase, count: curr.count + 1 });
    } else {
      grossExpense += s.amountInBase;
      const curr = catMap.get(s.category) ?? { total: 0, count: 0 };
      catMap.set(s.category, { total: curr.total + s.amountInBase, count: curr.count + 1 });
    }
  }

  const netSpend = Math.max(grossExpense - totalRefund, 0);
  const netCashflow = totalIncome - (grossExpense - totalRefund);
  const categoryBreakdown = Array.from(catMap.entries())
    .filter(([, v]) => v.total > 0)
    .map(([category, v]) => ({ category, total: v.total, count: v.count }))
    .sort((a, b) => b.total - a.total);

  return { grossExpense, totalRefund, totalIncome, netSpend, netCashflow, categoryBreakdown };
}

export const AiInsightsPanel: React.FC<AiInsightsPanelProps> = ({
  spends,
  baseCurrency,
  monthlyBudget,
  selectedMonth,
  onChangeMonth,
  onOpenBudgetSettings,
  onAddExpense,
}) => {
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState(false);
  const [overviewRange, setOverviewRange] = useState<OverviewRange>('this_month');
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const currentMonthKey = getCurrentMonthKey();

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    months.add(currentMonthKey);
    for (const s of spends) {
      if (s.spentDate.length >= 7) {
        months.add(s.spentDate.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [spends, currentMonthKey]);

  const scopedEntries = useMemo(() => {
    if (selectedMonth === 'all') return spends;
    return spends.filter((s) => s.spentDate.startsWith(selectedMonth));
  }, [spends, selectedMonth]);

  const prevMonthKey = useMemo(() => {
    if (selectedMonth === 'all') return '';
    return shiftMonthKey(selectedMonth, -1);
  }, [selectedMonth]);

  const prevScopedEntries = useMemo(() => {
    if (!prevMonthKey) return [];
    return spends.filter((s) => s.spentDate.startsWith(prevMonthKey));
  }, [spends, prevMonthKey]);

  const stats = useMemo(() => computePeriodTotals(scopedEntries), [scopedEntries]);
  const prevStats = useMemo(() => computePeriodTotals(prevScopedEntries), [prevScopedEntries]);

  const calcDeltaPct = (curr: number, prev: number): number | null => {
    if (!prevMonthKey) return null;
    if (prev === 0 && curr === 0) return 0;
    if (prev === 0) return null;
    return Math.round(((curr - prev) / Math.abs(prev)) * 100);
  };

  const incomeDelta = calcDeltaPct(stats.totalIncome, prevStats.totalIncome);
  const refundDelta = calcDeltaPct(stats.totalRefund, prevStats.totalRefund);
  const balanceDelta = calcDeltaPct(stats.netCashflow, prevStats.netCashflow);

  // Build 6-bucket series across scoped entries for mini sparklines
  const sparklines = useMemo(() => {
    const sorted = [...scopedEntries].sort((a, b) => a.spentDate.localeCompare(b.spentDate));
    const bucketCount = 6;
    const incomeBuckets = Array(bucketCount).fill(0) as number[];
    const refundBuckets = Array(bucketCount).fill(0) as number[];
    const netBuckets = Array(bucketCount).fill(0) as number[];

    if (sorted.length > 0) {
      sorted.forEach((entry, idx) => {
        const bIdx = Math.min(
          bucketCount - 1,
          Math.floor((idx / Math.max(sorted.length, 1)) * bucketCount)
        );
        if (entry.entryType === 'income') {
          incomeBuckets[bIdx] += entry.amountInBase;
          netBuckets[bIdx] += entry.amountInBase;
        } else if (entry.entryType === 'refund') {
          refundBuckets[bIdx] += entry.amountInBase;
          netBuckets[bIdx] += entry.amountInBase;
        } else {
          netBuckets[bIdx] -= entry.amountInBase;
        }
      });
    }

    return {
      income: buildSparklinePoints(incomeBuckets),
      refund: buildSparklinePoints(refundBuckets),
      balance: buildSparklinePoints(netBuckets),
    };
  }, [scopedEntries]);

  // Budget status
  const budgetRatio =
    monthlyBudget > 0 ? Math.min((stats.netSpend / monthlyBudget) * 100, 100) : 0;
  const isOverBudget = monthlyBudget > 0 && stats.netSpend > monthlyBudget;
  const isNearBudget = monthlyBudget > 0 && !isOverBudget && budgetRatio >= 80;
  const underBudgetPct =
    monthlyBudget > 0 ? Math.max(Math.round(((monthlyBudget - stats.netSpend) / monthlyBudget) * 100), 0) : 0;

  // Spending Overview card scoped by overviewRange tabs
  const overviewData = useMemo(() => {
    const anchorMonth = selectedMonth === 'all' ? currentMonthKey : selectedMonth;
    let rangeEntries: SpendEntry[] = [];
    let rangeBudget = monthlyBudget;

    if (overviewRange === 'this_month') {
      rangeEntries =
        selectedMonth === 'all'
          ? spends.filter((s) => s.spentDate.startsWith(currentMonthKey))
          : scopedEntries;
    } else if (overviewRange === 'last_month') {
      const target = shiftMonthKey(anchorMonth, -1);
      rangeEntries = spends.filter((s) => s.spentDate.startsWith(target));
    } else {
      const validMonths = new Set<string>();
      for (let i = 0; i < 6; i++) {
        validMonths.add(shiftMonthKey(anchorMonth, -i));
      }
      rangeEntries = spends.filter((s) => validMonths.has(s.spentDate.slice(0, 7)));
      rangeBudget = monthlyBudget * 6;
    }

    const totals = computePeriodTotals(rangeEntries);
    const totalPositive = totals.categoryBreakdown.reduce((sum, c) => sum + c.total, 0);

    // Build donut segments
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    const gap = totals.categoryBreakdown.length > 1 ? 4 : 0;
    let offset = 0;

    const segments = totals.categoryBreakdown.map((item) => {
      const share = totalPositive > 0 ? (item.total / totalPositive) * 100 : 0;
      const rawLength = totalPositive > 0 ? (item.total / totalPositive) * circumference : 0;
      const strokeLength = Math.max(rawLength - gap, 3);
      const currentOffset = offset;
      offset += rawLength;
      return {
        ...item,
        color: CATEGORY_COLORS[item.category] || '#64748B',
        share,
        radius,
        circumference,
        strokeLength,
        strokeDashoffset: -currentOffset,
      };
    });

    // Build display rows (top 4 categories or fallback showcase rows when empty)
    const rows =
      segments.length > 0
        ? segments.slice(0, 5)
        : (['Food & Dining', 'Shopping', 'Travel', 'Other'] as SpendCategory[]).map((cat) => ({
            category: cat,
            total: 0,
            count: 0,
            color: CATEGORY_COLORS[cat] || '#64748B',
            share: 0,
          }));

    const rangeUnderPct =
      rangeBudget > 0
        ? Math.round(((rangeBudget - totals.netSpend) / rangeBudget) * 100)
        : null;

    return {
      totalSpend: totals.netSpend,
      segments,
      rows,
      rangeBudget,
      rangeUnderPct,
    };
  }, [overviewRange, selectedMonth, currentMonthKey, spends, scopedEntries, monthlyBudget]);

  const activeHover =
    overviewData.segments.find((s) => s.category === hoveredCategory) ?? null;

  const extraTelemetry = useMemo(() => {
    const expenseEntries = scopedEntries.filter((e) => (e.entryType || 'expense') === 'expense');
    const avgTicket =
      expenseEntries.length > 0
        ? stats.grossExpense / expenseEntries.length
        : 0;
    const refundRate =
      stats.grossExpense > 0
        ? Math.min(Math.round((stats.totalRefund / stats.grossExpense) * 100), 100)
        : 0;
    const topMerchantMap = new Map<string, number>();
    for (const e of expenseEntries) {
      topMerchantMap.set(e.merchant, (topMerchantMap.get(e.merchant) ?? 0) + e.amountInBase);
    }
    const topMerchant = Array.from(topMerchantMap.entries()).sort((a, b) => b[1] - a[1])[0] ?? null;
    return {
      expenseCount: expenseEntries.length,
      avgTicket,
      refundRate,
      topMerchant,
    };
  }, [scopedEntries, stats.grossExpense, stats.totalRefund]);

  const handleAnalyze = async () => {
    if (scopedEntries.length === 0) return;
    setIsLoading(true);
    setError(null);
    setIsQuotaError(false);
    try {
      const response = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spends: scopedEntries.map((s) => ({
            entryType: s.entryType || 'expense',
            merchant: s.merchant,
            amountInBase: s.amountInBase,
            category: s.category,
            spentDate: s.spentDate,
          })),
          baseCurrency,
          monthlyBudget,
          periodLabel: selectedMonth === 'all' ? 'All Recorded Time' : selectedMonth,
        }),
      });
      const rawBody = await response.text();
      let data: Partial<InsightsResponse> & { error?: string; code?: string } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
      } catch {
        throw new Error('The AI insights service is temporarily unavailable. Please try again.');
      }
      if (!response.ok) {
        if (
          response.status === 429 ||
          response.status === 503 ||
          data.code === 'QUOTA_EXCEEDED' ||
          data.code === 'SERVICE_UNAVAILABLE'
        ) {
          setIsQuotaError(true);
        }
        throw new Error(data.error || 'Could not generate spending insights.');
      }
      setInsights({ headline: data.headline || 'Cashflow Summary', bullets: data.bullets || [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze cashflow.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Lavender-Indigo Analytics Hero Header */}
      <section
        aria-label="Analytics overview"
        className="relative overflow-hidden rounded-[28px] border border-indigo-200/70 bg-gradient-to-br from-[#F7F6FF] via-[#EFEDFE] to-[#E5E2FC] px-6 py-6 sm:px-8 sm:py-7 shadow-[0_14px_34px_-16px_rgba(79,70,229,0.18)]"
      >
        {/* Subtle decorative curve */}
        <div
          className="pointer-events-none absolute -right-12 -bottom-16 w-72 h-72 rounded-full bg-gradient-to-tr from-indigo-300/30 to-violet-200/20"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Monthly Budget & Patterns</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-bold font-display tracking-tight text-slate-900">
              Analytics & <span className="text-[#5B4AF4]">AI</span> Insights.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Analyze your net spending, refunds recovered, and income against your {baseCurrency} budget target.
            </p>
          </div>

          {/* Wallet + Rising Bar Chart Vector Graphic */}
          <div className="hidden sm:block shrink-0 select-none" aria-hidden="true">
            <svg
              className="w-40 h-28 drop-shadow-[0_12px_20px_rgba(79,70,229,0.18)]"
              viewBox="0 0 180 120"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="anaWallet" x1="20" y1="30" x2="105" y2="105" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#334155" />
                  <stop offset="100%" stopColor="#0F172A" />
                </linearGradient>
                <linearGradient id="anaCard" x1="35" y1="15" x2="95" y2="55" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#818CF8" />
                  <stop offset="100%" stopColor="#4F46E5" />
                </linearGradient>
                <linearGradient id="anaBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#818CF8" />
                  <stop offset="100%" stopColor="#4F46E5" />
                </linearGradient>
              </defs>
              {/* Card peeking out */}
              <rect x="34" y="16" width="66" height="44" rx="10" transform="rotate(-8 34 16)" fill="url(#anaCard)" />
              <rect x="42" y="26" width="22" height="5" rx="2.5" transform="rotate(-8 42 26)" fill="#E0E7FF" fillOpacity="0.8" />
              {/* Dark Navy Wallet */}
              <rect x="24" y="34" width="84" height="62" rx="14" fill="url(#anaWallet)" stroke="#475569" strokeWidth="1.5" />
              <rect x="86" y="54" width="26" height="20" rx="10" fill="#1E293B" stroke="#64748B" strokeWidth="1.2" />
              <circle cx="96" cy="64" r="4.5" fill="#CBD5E1" />
              {/* Rising Bar Chart beside Wallet */}
              <rect x="122" y="68" width="12" height="28" rx="4" fill="#A5B4FC" />
              <rect x="139" y="52" width="12" height="44" rx="4" fill="#818CF8" />
              <rect x="156" y="34" width="12" height="62" rx="4" fill="url(#anaBar)" />
              <path
                d="M122 52 L140 38 L152 42 L166 20"
                stroke="#4F46E5"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M158 20 L166 20 L166 28"
                stroke="#4F46E5"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* AI Cashflow & Spend Analysis Action Bar */}
      <div className="bg-white border border-indigo-100/80 rounded-2xl p-4 sm:px-6 sm:py-4 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.08)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#EFEDFE] border border-indigo-100 flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5 text-[#5B4AF4]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 truncate">
              AI Cashflow & Spend Analysis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Analyze expenses, refunds, and income together against your {baseCurrency} budget target.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative flex items-center">
            <Calendar
              className="w-3.5 h-3.5 text-slate-500 absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Select analysis period"
              value={selectedMonth}
              onChange={(e) => onChangeMonth(e.target.value)}
              className="pl-8 pr-3 py-2 min-h-[40px] text-xs font-mono tabular-nums font-medium text-slate-700 border border-slate-200 rounded-xl bg-white hover:border-indigo-200 focus:border-[#5B4AF4] focus:outline-none cursor-pointer"
            >
              <option value="all">All Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={isLoading || scopedEntries.length === 0}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1E2252] hover:bg-[#14173D] disabled:opacity-50 rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Analyzing...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-indigo-300" aria-hidden="true" />
                Analyze Period
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <section
        aria-label="Period cashflow metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {/* KPI 1: Net Spend vs Budget */}
        <div className="bg-white border border-indigo-100/80 rounded-2xl p-5 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-indigo-50 text-[#5B4AF4] flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-slate-600 truncate">
                Net Spend vs. Budget
              </span>
            </div>
            {monthlyBudget > 0 && (
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold shrink-0 ${
                  isOverBudget
                    ? 'text-red-600'
                    : isNearBudget
                      ? 'text-amber-600'
                      : 'text-emerald-600'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isOverBudget
                      ? 'bg-red-600'
                      : isNearBudget
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  aria-hidden="true"
                />
                {isOverBudget ? 'Over Budget' : isNearBudget ? 'Near Limit' : 'On Track'}
              </span>
            )}
          </div>

          <div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {formatMoney(stats.netSpend, baseCurrency)}
            </div>
            {monthlyBudget > 0 ? (
              <div className="mt-2.5 space-y-1.5">
                <div className="w-full h-2 bg-indigo-50 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isOverBudget
                        ? 'bg-red-600'
                        : isNearBudget
                          ? 'bg-amber-500'
                          : 'bg-[#5B4AF4]'
                    }`}
                    style={{ width: `${budgetRatio}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                  <span>
                    {isOverBudget
                      ? `${formatMoney(stats.netSpend - monthlyBudget, baseCurrency)} over cap`
                      : `${formatMoney(monthlyBudget - stats.netSpend, baseCurrency)} remaining`}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenBudgetSettings}
                    className="font-semibold text-[#5B4AF4] hover:text-indigo-800 cursor-pointer shrink-0"
                  >
                    Adjust
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>No monthly cap set</span>
                <button
                  type="button"
                  onClick={onOpenBudgetSettings}
                  className="font-semibold text-[#5B4AF4] hover:text-indigo-800 cursor-pointer"
                >
                  Set Budget
                </button>
              </div>
            )}
          </div>
        </div>

        {/* KPI 2: Income */}
        <div className="bg-white border border-indigo-100/80 rounded-2xl p-5 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-slate-600">Income</span>
            </div>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-semibold text-emerald-700 shrink-0">
              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              {incomeDelta !== null ? `${incomeDelta >= 0 ? '+' : ''}${incomeDelta}%` : '0%'}
            </span>
          </div>

          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600">
            +{formatMoney(stats.totalIncome, baseCurrency)}
          </div>

          <svg viewBox="0 0 160 38" className="w-full h-9 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="sparkIncome" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </linearGradient>
            </defs>
            {sparklines.income.area && (
              <path d={sparklines.income.area} fill="url(#sparkIncome)" />
            )}
            <path
              d={sparklines.income.line}
              fill="none"
              stroke="#10B981"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* KPI 3: Refunds */}
        <div className="bg-white border border-indigo-100/80 rounded-2xl p-5 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-slate-600">Refunds</span>
            </div>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-semibold text-sky-700 shrink-0">
              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              {refundDelta !== null ? `${refundDelta >= 0 ? '+' : ''}${refundDelta}%` : '0%'}
            </span>
          </div>

          <div className="text-2xl font-bold font-mono tabular-nums text-sky-600">
            +{formatMoney(stats.totalRefund, baseCurrency)}
          </div>

          <svg viewBox="0 0 160 38" className="w-full h-9 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="sparkRefund" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0284C7" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0" />
              </linearGradient>
            </defs>
            {sparklines.refund.area && (
              <path d={sparklines.refund.area} fill="url(#sparkRefund)" />
            )}
            <path
              d={sparklines.refund.line}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* KPI 4: Net Balance */}
        <div className="bg-white border border-indigo-100/80 rounded-2xl p-5 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold text-slate-600">Net Balance</span>
            </div>
            <span
              className={`inline-flex items-center gap-0.5 text-[11px] font-mono tabular-nums font-semibold shrink-0 ${
                stats.netCashflow >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {stats.netCashflow >= 0 ? (
                <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
              ) : (
                <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
              )}
              {balanceDelta !== null ? `${balanceDelta >= 0 ? '+' : ''}${balanceDelta}%` : '0%'}
            </span>
          </div>

          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              stats.netCashflow >= 0 ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {stats.netCashflow >= 0 ? '+' : '-'}
            {formatMoney(Math.abs(stats.netCashflow), baseCurrency)}
          </div>

          <svg viewBox="0 0 160 38" className="w-full h-9 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id="sparkBalance" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={stats.netCashflow >= 0 ? '#10B981' : '#F43F5E'}
                  stopOpacity="0.2"
                />
                <stop
                  offset="100%"
                  stopColor={stats.netCashflow >= 0 ? '#10B981' : '#F43F5E'}
                  stopOpacity="0"
                />
              </linearGradient>
            </defs>
            {sparklines.balance.area && (
              <path d={sparklines.balance.area} fill="url(#sparkBalance)" />
            )}
            <path
              d={sparklines.balance.line}
              fill="none"
              stroke={stats.netCashflow >= 0 ? '#10B981' : '#F43F5E'}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </section>

      {/* Bottom 2-Column Split: Spending Overview Donut + AI Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left: Spending Overview */}
        <section
          aria-label="Spending overview"
          className="lg:col-span-6 bg-white border border-indigo-100/80 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#5B4AF4]" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">Spending Overview</h3>
            </div>

            <div
              role="tablist"
              aria-label="Spending overview timeframe"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90"
            >
              {(
                [
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_month', label: 'Last Month' },
                  { id: 'six_months', label: '6 Months' },
                ] as const
              ).map((tab) => {
                const active = overviewRange === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setOverviewRange(tab.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#1E2252] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            {/* Donut SVG */}
            <div className="sm:col-span-5 flex items-center justify-center">
              <div className="relative w-40 h-40 flex items-center justify-center">
                <svg
                  viewBox="0 0 148 148"
                  className="w-full h-full -rotate-90"
                  role="img"
                  aria-label="Category spending donut chart"
                >
                  <circle
                    cx="74"
                    cy="74"
                    r="58"
                    fill="none"
                    stroke="#EEF2FF"
                    strokeWidth="16"
                  />
                  {overviewData.segments.map((seg) => {
                    const isDimmed = hoveredCategory && hoveredCategory !== seg.category;
                    return (
                      <circle
                        key={seg.category}
                        cx="74"
                        cy="74"
                        r={seg.radius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={hoveredCategory === seg.category ? 19 : 16}
                        strokeLinecap="round"
                        strokeDasharray={`${seg.strokeLength} ${seg.circumference}`}
                        strokeDashoffset={seg.strokeDashoffset}
                        opacity={isDimmed ? 0.35 : 1}
                        className="transition-all duration-150 cursor-pointer"
                        onMouseEnter={() => setHoveredCategory(seg.category)}
                        onMouseLeave={() => setHoveredCategory(null)}
                      />
                    );
                  })}
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
                  <span className="text-xl font-bold font-display tabular-nums text-slate-900 leading-tight">
                    {formatCompactMoney(
                      activeHover ? activeHover.total : overviewData.totalSpend,
                      baseCurrency
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[100px]">
                    {activeHover ? activeHover.category : 'Total Spend'}
                  </span>
                </div>
              </div>
            </div>

            {/* Category Breakdown List */}
            <div className="sm:col-span-7 space-y-2.5">
              {overviewData.rows.map((row) => (
                <div
                  key={row.category}
                  onMouseEnter={() => setHoveredCategory(row.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className="flex items-center justify-between gap-3 py-1 px-2 rounded-lg hover:bg-indigo-50/40 transition-colors text-xs sm:text-sm"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: row.color }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-700 truncate">{row.category}</span>
                  </span>
                  <span className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                    <span className="font-semibold text-slate-900">
                      {formatMoney(row.total, baseCurrency)}
                    </span>
                    <span className="w-9 text-right text-xs text-slate-500">
                      {Math.round(row.share)}%
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Budget Status Footer Note */}
          <div className="rounded-xl bg-[#F6F5FE] border border-indigo-100/80 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-slate-700">
            <div className="flex items-center gap-2 min-w-0">
              <Target className="w-4 h-4 text-[#5B4AF4] shrink-0" aria-hidden="true" />
              <span className="truncate">
                {monthlyBudget > 0
                  ? overviewData.rangeUnderPct !== null && overviewData.rangeUnderPct >= 0
                    ? `You are ${overviewData.rangeUnderPct}% under your budget target.`
                    : `You exceeded your budget target by ${Math.abs(overviewData.rangeUnderPct ?? 0)}%.`
                  : `Set a monthly ${baseCurrency} budget target to track pacing.`}
              </span>
            </div>
            {spends.length === 0 && onAddExpense ? (
              <button
                type="button"
                onClick={onAddExpense}
                className="font-semibold text-[#5B4AF4] hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add Entry
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenBudgetSettings}
                className="font-semibold text-[#5B4AF4] hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {monthlyBudget > 0 ? 'Budget' : 'Set Cap'}
              </button>
            )}
          </div>
        </section>

        {/* Right: AI Insights */}
        <section
          aria-label="AI insights"
          className="lg:col-span-6 bg-white border border-indigo-100/80 rounded-2xl p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#5B4AF4]" aria-hidden="true" />
              <h3 className="text-base font-bold text-slate-900">AI Insights</h3>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!insights && scopedEntries.length > 0 && !showDetails) {
                  setShowDetails(true);
                } else {
                  setShowDetails((prev) => !prev);
                }
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#5B4AF4] hover:text-indigo-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showDetails ? 'Hide Details' : 'View Details'}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className={`p-3 text-xs rounded-xl border ${
                isQuotaError
                  ? 'text-amber-900 bg-amber-50 border-amber-200'
                  : 'text-red-700 bg-red-50 border-red-200'
              }`}
            >
              {error}
            </div>
          )}

          {insights ? (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="rounded-2xl bg-[#F7F6FF] border border-indigo-100 p-5 space-y-3">
                <p className="text-base font-bold text-slate-900 leading-snug">
                  {insights.headline}
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 leading-relaxed list-disc pl-5">
                  {insights.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              </div>

              {showDetails && (
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Avg Ticket</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                      {formatMoney(extraTelemetry.avgTicket, baseCurrency)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Refund Recovery</div>
                    <div className="font-mono tabular-nums font-semibold text-sky-700 mt-1">
                      {extraTelemetry.refundRate}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Top Merchant</div>
                    <div className="font-semibold text-slate-900 mt-1 truncate">
                      {extraTelemetry.topMerchant ? extraTelemetry.topMerchant[0] : '—'}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="rounded-2xl bg-gradient-to-br from-[#F4F2FE] via-[#EEEAFE] to-[#E6E2FC] border border-indigo-100/90 p-5 flex flex-col sm:flex-row items-center gap-5">
                {/* Crisp Assistant SVG Graphic */}
                <div className="shrink-0 select-none" aria-hidden="true">
                  <svg className="w-24 h-24" viewBox="0 0 110 110" fill="none">
                    <circle cx="55" cy="55" r="46" fill="#FFFFFF" fillOpacity="0.65" />
                    {/* Antenna */}
                    <line x1="55" y1="16" x2="55" y2="26" stroke="#6366F1" strokeWidth="3" strokeLinecap="round" />
                    <circle cx="55" cy="14" r="4" fill="#818CF8" />
                    {/* Head */}
                    <rect x="28" y="26" width="54" height="36" rx="16" fill="#FFFFFF" stroke="#C7D2FE" strokeWidth="2" />
                    <rect x="35" y="34" width="40" height="20" rx="10" fill="#1E2252" />
                    <circle cx="46" cy="44" r="3" fill="#67E8F9" />
                    <circle cx="64" cy="44" r="3" fill="#67E8F9" />
                    {/* Body + Mini Chart */}
                    <rect x="36" y="65" width="38" height="26" rx="12" fill="#FFFFFF" stroke="#C7D2FE" strokeWidth="2" />
                    <rect x="44" y="72" width="22" height="14" rx="4" fill="#EEF2FF" />
                    <path d="M47 82 L52 77 L56 80 L63 74" stroke="#4F46E5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>

                <div className="space-y-2 text-center sm:text-left">
                  <h4 className="text-base font-bold text-slate-900">
                    {scopedEntries.length === 0
                      ? 'Add transactions to unlock insights'
                      : 'Ready to analyze your cashflow!'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Click <span className="font-semibold text-[#1E2252]">Analyze Period</span> above to review net spend, refunds received, income balance, and category patterns.
                  </p>
                  {monthlyBudget > 0 && stats.netSpend > 0 && (
                    <p className="text-xs font-medium text-indigo-700 tabular-nums">
                      Current pace: {underBudgetPct}% budget headroom left ({formatMoney(stats.netSpend, baseCurrency)} net spent).
                    </p>
                  )}
                </div>
              </div>

              {showDetails && (
                <div className="grid grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Entries</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                      {scopedEntries.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Avg Expense</div>
                    <div className="font-mono tabular-nums font-semibold text-slate-900 mt-1">
                      {formatMoney(extraTelemetry.avgTicket, baseCurrency)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                    <div className="text-slate-500">Refund Rate</div>
                    <div className="font-mono tabular-nums font-semibold text-sky-700 mt-1">
                      {extraTelemetry.refundRate}%
                    </div>
                  </div>
                </div>
              )}

              {/* 3 Interactive Analysis Quick Triggers */}
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={isLoading || scopedEntries.length === 0}
                  onClick={() => void handleAnalyze()}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-50/80 hover:bg-emerald-100/70 border border-emerald-200/70 text-xs font-semibold text-emerald-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span className="truncate">Smart Insights</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading || scopedEntries.length === 0}
                  onClick={() => void handleAnalyze()}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-indigo-50/80 hover:bg-indigo-100/70 border border-indigo-200/70 text-xs font-semibold text-indigo-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <TrendingUp className="w-3.5 h-3.5 text-[#5B4AF4] shrink-0" aria-hidden="true" />
                  <span className="truncate">Spending Trends</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenBudgetSettings}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-sky-50/80 hover:bg-sky-100/70 border border-sky-200/70 text-xs font-semibold text-sky-800 transition-colors cursor-pointer"
                >
                  <Target className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
                  <span className="truncate">Budget Target</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
