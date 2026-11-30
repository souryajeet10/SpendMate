import React, { useMemo, useState } from 'react';
import { BarChart3, Loader2 } from 'lucide-react';
import { CATEGORY_COLORS, formatMoney, type SpendCategory } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';

interface AiInsightsPanelProps {
  spends: SpendEntry[];
  baseCurrency: string;
  monthlyBudget: number;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  onOpenBudgetSettings: () => void;
}

interface InsightsResponse {
  headline: string;
  bullets: string[];
}

export const AiInsightsPanel: React.FC<AiInsightsPanelProps> = ({
  spends,
  baseCurrency,
  monthlyBudget,
  selectedMonth,
  onChangeMonth,
  onOpenBudgetSettings,
}) => {
  const [insights, setInsights] = useState<InsightsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isQuotaError, setIsQuotaError] = useState(false);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const s of spends) {
      if (s.spentDate.length >= 7) {
        months.add(s.spentDate.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [spends]);

  const scopedEntries = useMemo(() => {
    if (selectedMonth === 'all') return spends;
    return spends.filter((s) => s.spentDate.startsWith(selectedMonth));
  }, [spends, selectedMonth]);

  const stats = useMemo(() => {
    let grossExpense = 0;
    let totalRefund = 0;
    let totalIncome = 0;

    const catMap = new Map<SpendCategory, { total: number; count: number }>();
    for (const s of scopedEntries) {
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
  }, [scopedEntries]);

  const budgetRatio =
    monthlyBudget > 0 ? Math.min((stats.netSpend / monthlyBudget) * 100, 100) : 0;
  const isOverBudget = monthlyBudget > 0 && stats.netSpend > monthlyBudget;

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
      const data = (await response.json()) as InsightsResponse & { error?: string; code?: string };
      if (!response.ok) {
        if (response.status === 429 || data.code === 'QUOTA_EXCEEDED') {
          setIsQuotaError(true);
        }
        throw new Error(data.error || 'Could not generate spending insights.');
      }
      setInsights({ headline: data.headline, bullets: data.bullets || [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze cashflow.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">AI Cashflow & Spend Analysis</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Analyzes expenses, refunds, and income together against your {baseCurrency} budget target.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            aria-label="Select analysis period"
            value={selectedMonth}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="px-3 py-2 min-h-[40px] text-xs font-mono border border-slate-200 rounded-lg bg-white focus:border-[#E57339] focus:outline-none"
          >
            <option value="all">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={isLoading || scopedEntries.length === 0}
            onClick={() => void handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Analyzing...
              </>
            ) : (
              <>
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                Analyze Period
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Net Spend vs. Budget</h3>
            <button
              type="button"
              onClick={onOpenBudgetSettings}
              className="text-xs font-medium text-[#C2410C] hover:text-[#9A3412] cursor-pointer"
            >
              Adjust Budget
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatMoney(stats.netSpend, baseCurrency)}
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                of {monthlyBudget > 0 ? formatMoney(monthlyBudget, baseCurrency) : 'No cap'}
              </span>
            </div>

            {monthlyBudget > 0 && (
              <>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      isOverBudget ? 'bg-red-600' : 'bg-[#E57339]'
                    }`}
                    style={{ width: `${budgetRatio}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {isOverBudget
                    ? `Over budget by ${formatMoney(stats.netSpend - monthlyBudget, baseCurrency)}`
                    : `${formatMoney(monthlyBudget - stats.netSpend, baseCurrency)} remaining`}
                </p>
              </>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-xs">
            <div>
              <div className="text-slate-400">Income</div>
              <div className="font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
                +{formatMoney(stats.totalIncome, baseCurrency)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Refunds</div>
              <div className="font-mono tabular-nums font-semibold text-sky-700 mt-0.5">
                +{formatMoney(stats.totalRefund, baseCurrency)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Net Balance</div>
              <div
                className={`font-mono tabular-nums font-semibold mt-0.5 ${
                  stats.netCashflow >= 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                {stats.netCashflow >= 0 ? '+' : '-'}
                {formatMoney(Math.abs(stats.netCashflow), baseCurrency)}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="text-xs font-medium text-slate-500">Top Net Spend Categories</div>
            {stats.categoryBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">No net expenses in this period.</p>
            ) : (
              stats.categoryBreakdown.slice(0, 5).map((item) => (
                <div key={item.category} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-slate-700">
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                      aria-hidden="true"
                    />
                    {item.category}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 font-medium">
                    {formatMoney(item.total, baseCurrency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">AI Breakdown & Observations</h3>
            {error && (
              <div
                role="alert"
                className={`p-3 text-xs rounded-lg border ${
                  isQuotaError
                    ? 'text-amber-900 bg-amber-50 border-amber-200'
                    : 'text-red-700 bg-red-50 border-red-200'
                }`}
              >
                {error}
              </div>
            )}
            {insights ? (
              <div className="space-y-3">
                <p className="text-base font-semibold text-slate-900">{insights.headline}</p>
                <ul className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-disc pl-5">
                  {insights.bullets.map((b, idx) => (
                    <li key={idx}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-800">
                  {scopedEntries.length === 0
                    ? 'Add transactions first to unlock insights'
                    : 'Ready to analyze your cashflow'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Click Analyze Period above to review net spend, refunds recovered, income balance, and category patterns.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
