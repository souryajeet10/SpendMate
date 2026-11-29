import React, { useMemo, useState } from 'react';
import { CATEGORY_COLORS, formatMoney, type SpendCategory } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';

interface SpendDonutChartProps {
  spends: SpendEntry[];
  baseCurrency: string;
  currentMonthKey: string;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
}

export const SpendDonutChart: React.FC<SpendDonutChartProps> = ({
  spends,
  baseCurrency,
  currentMonthKey,
  selectedCategory,
  onSelectCategory,
}) => {
  const [scope, setScope] = useState<'all' | 'month'>('all');
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const scopedExpenses = useMemo(() => {
    const inPeriod =
      scope === 'month'
        ? spends.filter((s) => s.spentDate.startsWith(currentMonthKey))
        : spends;
    return inPeriod.filter((s) => s.entryType !== 'income');
  }, [spends, scope, currentMonthKey]);

  const { segments, netSpent } = useMemo(() => {
    const map = new Map<SpendCategory, number>();
    for (const s of scopedExpenses) {
      const curr = map.get(s.category) ?? 0;
      const delta = s.entryType === 'refund' ? -s.amountInBase : s.amountInBase;
      map.set(s.category, curr + delta);
    }

    const positiveList = Array.from(map.entries())
      .filter(([, amount]) => amount > 0)
      .map(([category, amount]) => ({
        category,
        amount,
        color: CATEGORY_COLORS[category] || '#64748B',
      }))
      .sort((a, b) => b.amount - a.amount);

    const totalPositive = positiveList.reduce((sum, item) => sum + item.amount, 0);
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    const gap = positiveList.length > 1 ? 4 : 0;

    let offset = 0;
    const built = positiveList.map((item) => {
      const share = totalPositive > 0 ? (item.amount / totalPositive) * 100 : 0;
      const rawLength = totalPositive > 0 ? (item.amount / totalPositive) * circumference : 0;
      const strokeLength = Math.max(rawLength - gap, 2);
      const currentOffset = offset;
      offset += rawLength;
      return {
        ...item,
        share,
        radius,
        circumference,
        strokeLength,
        strokeDashoffset: -currentOffset,
      };
    });

    return { segments: built, netSpent: totalPositive };
  }, [scopedExpenses]);

  const activeHover = segments.find((s) => s.category === hoveredCategory) ?? null;

  return (
    <section
      aria-label="Spending breakdown"
      className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
    >
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Spending breakdown</h2>
          <p className="text-xs text-slate-500 mt-0.5">Net spend by category (after refunds)</p>
        </div>
        <button
          type="button"
          onClick={() => setScope((prev) => (prev === 'all' ? 'month' : 'all'))}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {scope === 'all' ? 'All time' : 'This month'}
        </button>
      </div>

      {segments.length === 0 ? (
        <div className="py-16 text-center text-sm text-slate-500">
          Log an expense to see your category breakdown.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
          <div className="sm:col-span-6 flex items-center justify-center">
            <div className="relative w-44 h-44 flex items-center justify-center">
              <svg
                viewBox="0 0 160 160"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="Category net spend distribution chart"
              >
                <circle
                  cx="80"
                  cy="80"
                  r="64"
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="18"
                />
                {segments.map((seg) => {
                  const isDimmed =
                    (hoveredCategory && hoveredCategory !== seg.category) ||
                    (selectedCategory !== 'all' && selectedCategory !== seg.category);
                  return (
                    <circle
                      key={seg.category}
                      cx="80"
                      cy="80"
                      r={seg.radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={hoveredCategory === seg.category ? 21 : 18}
                      strokeDasharray={`${seg.strokeLength} ${seg.circumference}`}
                      strokeDashoffset={seg.strokeDashoffset}
                      opacity={isDimmed ? 0.35 : 1}
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredCategory(seg.category)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() =>
                        onSelectCategory(
                          selectedCategory === seg.category ? 'all' : seg.category
                        )
                      }
                    />
                  );
                })}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
                <span className="text-[11px] text-slate-500 truncate max-w-[110px]">
                  {activeHover ? activeHover.category : 'Net spent'}
                </span>
                <span className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
                  {formatMoney(activeHover ? activeHover.amount : netSpent, baseCurrency)}
                </span>
              </div>
            </div>
          </div>

          <div className="sm:col-span-6 space-y-2">
            {segments.slice(0, 8).map((seg) => {
              const isSelected = selectedCategory === seg.category;
              return (
                <button
                  key={seg.category}
                  type="button"
                  onMouseEnter={() => setHoveredCategory(seg.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  onClick={() =>
                    onSelectCategory(isSelected ? 'all' : seg.category)
                  }
                  className={`w-full flex items-center justify-between gap-3 px-2 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-100 font-semibold' : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                      aria-hidden="true"
                    />
                    <span className="text-slate-700 truncate">{seg.category}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 shrink-0">
                    {Math.round(seg.share)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
