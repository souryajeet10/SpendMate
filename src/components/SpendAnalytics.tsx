import React, { useMemo, useState } from 'react';
import { BarChart3, Loader2 } from 'lucide-react';
import { CATEGORY_COLORS, formatMoney, type SpendCategory } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';

interface SpendAnalyticsProps {
  spends: SpendEntry[];
  baseCurrency: string;
  monthlyBudget: number;
  selectedMonth: string;
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  onOpenBudgetModal: () => void;
}

interface AiInsightsResult {
  headline: string;
  bullets: string[];
}

export const SpendAnalytics: React.FC<SpendAnalyticsProps> = ({
  spends,
  baseCurrency,
  monthlyBudget,
  selectedMonth,
  selectedCategory,
  onSelectCategory,
  onOpenBudgetModal,
}) => {
  const [insights, setInsights] = useState<AiInsightsResult | null>(null);
  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const monthSpends = useMemo(() => {
    if (selectedMonth === 'all') return spends;
    return spends.filter((s) => s.spentDate.startsWith(selectedMonth));
  }, [spends, selectedMonth]);

  const totalSpend = useMemo(
    () => monthSpends.reduce((sum, s) => sum + s.amountInBase, 0),
    [monthSpends]
  );

  const categoryTotals = useMemo(() => {
    const map = new Map<SpendCategory, { total: number; count: number }>();
    for (const s of monthSpends) {
      const curr = map.get(s.category) ?? { total: 0, count: 0 };
      map.set(s.category, { total: curr.total + s.amountInBase, count: curr.count + 1 });
    }
    return Array.from(map.entries())
      .map(([category, stats]) => ({
        category,
        total: stats.total,
        count: stats.count,
        share: totalSpend > 0 ? (stats.total / totalSpend) * 100 : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [monthSpends, totalSpend]);

  const dailyBuckets = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of monthSpends) {
      map.set(s.spentDate, (map.get(s.spentDate) ?? 0) + s.amountInBase);
    }
    const sorted = Array.from(map.entries())
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return sorted.slice(-14);
  }, [monthSpends]);

  const maxDailySpend = useMemo(
    () => Math.max(...dailyBuckets.map((d) => d.total), 1),
    [dailyBuckets]
  );

  const uniqueDays = useMemo(
    () => Math.max(new Set(monthSpends.map((s) => s.spentDate)).size, 1),
    [monthSpends]
  );

  const dailyAverage = monthSpends.length > 0 ? totalSpend / uniqueDays : 0;
  const topCategory = categoryTotals[0] ?? null;

  const budgetRemaining = monthlyBudget - totalSpend;
  const budgetRatio = monthlyBudget > 0 ? Math.min((totalSpend / monthlyBudget) * 100, 100) : 0;
  const isOverBudget = monthlyBudget > 0 && totalSpend > monthlyBudget;
  const isNearBudget = monthlyBudget > 0 && !isOverBudget && budgetRatio >= 80;

  const handleAnalyzeMonth = async () => {
    if (monthSpends.length === 0) return;
    setIsLoadingInsights(true);
    setInsightsError(null);
    try {
      const response = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          spends: monthSpends.map((s) => ({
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
      const data = (await response.json()) as AiInsightsResult & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate insights.');
      }
      setInsights({
        headline: data.headline,
        bullets: data.bullets || [],
      });
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'Failed to analyze spending.');
    } finally {
      setIsLoadingInsights(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4-Column KPI Strip */}
      <section
        aria-label="Spending summary metrics"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">
            {selectedMonth === 'all' ? 'All-Time Spend' : 'Period Spend'}
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatMoney(totalSpend, baseCurrency)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {monthSpends.length} {monthSpends.length === 1 ? 'entry' : 'entries'}
          </div>
        </div>

        <div className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500 font-medium">Monthly Budget</span>
            <button
              type="button"
              onClick={onOpenBudgetModal}
              className="text-xs text-emerald-700 hover:text-emerald-800 font-medium cursor-pointer"
            >
              Adjust
            </button>
          </div>
          <div
            className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums ${
              isOverBudget
                ? 'text-red-600'
                : isNearBudget
                  ? 'text-amber-600'
                  : 'text-slate-900'
            }`}
          >
            {monthlyBudget > 0 ? formatMoney(Math.abs(budgetRemaining), baseCurrency) : 'No limit'}
          </div>
          <div className="mt-2 space-y-1.5">
            {monthlyBudget > 0 && (
              <>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      isOverBudget
                        ? 'bg-red-600'
                        : isNearBudget
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${budgetRatio}%` }}
                  />
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {isOverBudget ? 'Over budget by ' : 'Remaining of '}
                  {formatMoney(monthlyBudget, baseCurrency)}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">Active Day Average</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatMoney(dailyAverage, baseCurrency)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Across {monthSpends.length > 0 ? uniqueDays : 0} active{' '}
            {uniqueDays === 1 ? 'day' : 'days'}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs text-slate-500 font-medium">Top Category</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-900 truncate">
            {topCategory ? topCategory.category : 'No spends yet'}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {topCategory
              ? `${formatMoney(topCategory.total, baseCurrency)} · ${topCategory.share.toFixed(0)}%`
              : 'Add an expense above'}
          </div>
        </div>
      </section>

      {/* Category Breakdown + Daily Spend Velocity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Category Breakdown */}
        <section
          aria-label="Category breakdown"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Category Breakdown</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any category row to filter the ledger below.
                </p>
              </div>
              {selectedCategory !== 'all' && (
                <button
                  type="button"
                  onClick={() => onSelectCategory('all')}
                  className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Show all
                </button>
              )}
            </div>

            {categoryTotals.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Category distribution will appear once you log your first spend.
              </div>
            ) : (
              <div className="space-y-3">
                {categoryTotals.map((item) => {
                  const isActive = selectedCategory === item.category;
                  const barColor = CATEGORY_COLORS[item.category];
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() =>
                        onSelectCategory(isActive ? 'all' : item.category)
                      }
                      className={`w-full text-left rounded-lg px-3 py-2 transition-colors cursor-pointer ${
                        isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-sm mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: barColor }}
                            aria-hidden="true"
                          />
                          <span className="font-medium text-slate-900 truncate">
                            {item.category}
                          </span>
                          <span className="text-xs text-slate-400 shrink-0 tabular-nums">
                            · {item.count}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                          <span className="text-xs text-slate-500">
                            {item.share.toFixed(1)}%
                          </span>
                          <span className="text-sm font-medium text-slate-900">
                            {formatMoney(item.total, baseCurrency)}
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-200"
                          style={{
                            width: `${Math.max(item.share, 2)}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Daily Spend Chart & AI Insights */}
        <section
          aria-label="Daily trend and AI insights"
          className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6"
        >
          <div>
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Recent Daily Trend</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Spend volume across your most recent active days.
                </p>
              </div>
              <button
                type="button"
                disabled={isLoadingInsights || monthSpends.length === 0}
                onClick={() => void handleAnalyzeMonth()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isLoadingInsights ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                    Analyze Spending
                  </>
                )}
              </button>
            </div>

            {dailyBuckets.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-sm text-slate-500">
                Daily spend bars will populate after your first entry.
              </div>
            ) : (
              <div className="h-44 flex items-end gap-2 pt-4 pb-1 border-b border-slate-200">
                {dailyBuckets.map((day) => {
                  const pct = Math.max((day.total / maxDailySpend) * 100, 6);
                  const shortDate = day.date.slice(5);
                  return (
                    <div
                      key={day.date}
                      className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group"
                    >
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity mb-1 truncate max-w-full">
                        {formatMoney(day.total, baseCurrency)}
                      </div>
                      <div
                        className="w-full max-w-[32px] bg-emerald-600/85 hover:bg-emerald-700 rounded-t-sm transition-colors"
                        style={{ height: `${pct}%` }}
                        title={`${day.date}: ${formatMoney(day.total, baseCurrency)}`}
                      />
                      <span className="mt-2 text-[10px] font-mono tabular-nums text-slate-400 truncate max-w-full">
                        {shortDate}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Grounded AI Observations */}
          <div className="pt-4 border-t border-slate-200">
            {insightsError && (
              <p className="text-xs text-red-600">{insightsError}</p>
            )}
            {insights ? (
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">{insights.headline}</h3>
                <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-disc pl-4">
                  {insights.bullets.map((bullet, idx) => (
                    <li key={idx}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click <span className="font-medium text-slate-700">Analyze Spending</span> to generate an AI summary of your current period.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
