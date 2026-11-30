import React, { useMemo, useState } from 'react';
import { formatMoney } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';

interface MonthlySpendChartProps {
  spends: SpendEntry[];
  baseCurrency: string;
}

function formatCompactAxis(value: number, currency: string): string {
  const symbol = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
  if (value === 0) return `${symbol}0`;
  if (currency === 'INR') {
    if (value >= 100000) return `${symbol}${(value / 100000).toFixed(1)}L`;
    if (value >= 1000) return `${symbol}${Math.round(value / 1000)}k`;
  } else if (value >= 1000) {
    return `${symbol}${Math.round(value / 1000)}k`;
  }
  return `${symbol}${Math.round(value)}`;
}

export const MonthlySpendChart: React.FC<MonthlySpendChartProps> = ({
  spends,
  baseCurrency,
}) => {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const months = useMemo(() => {
    const now = new Date();
    const result: { key: string; label: string; income: number; expense: number; refund: number }[] = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const key = `${y}-${m}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      result.push({ key, label, income: 0, expense: 0, refund: 0 });
    }

    const bucketMap = new Map(result.map((r) => [r.key, r]));
    for (const s of spends) {
      const key = s.spentDate.slice(0, 7);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      if (s.entryType === 'income') {
        bucket.income += s.amountInBase;
      } else if (s.entryType === 'refund') {
        bucket.refund += s.amountInBase;
      } else {
        bucket.expense += s.amountInBase;
      }
    }
    return result;
  }, [spends]);

  const hasIncome = months.some((m) => m.income > 0);
  const rawMax = Math.max(
    ...months.map((m) => Math.max(m.income, Math.max(m.expense - m.refund, 0))),
    0
  );
  const niceMax = useMemo(() => {
    if (rawMax <= 0) return baseCurrency === 'INR' ? 12000 : 1200;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
    const scaled = Math.ceil((rawMax / magnitude) * 1.15) * magnitude;
    return Math.max(scaled, 4);
  }, [rawMax, baseCurrency]);

  const yTicks = [
    niceMax,
    Math.round(niceMax * 0.75),
    Math.round(niceMax * 0.5),
    Math.round(niceMax * 0.25),
    0,
  ];
  const currentKey = months[months.length - 1]?.key;

  return (
    <section
      aria-label="Cashflow over time"
      className="bg-white border border-orange-100/80 rounded-3xl p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.08)] h-full flex flex-col justify-between"
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Cashflow over time</h2>
          <p className="text-xs text-slate-500 mt-0.5">Income vs. net spend across 6 months</p>
        </div>
        <span className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg whitespace-nowrap shrink-0">
          Last 6 months
        </span>
      </div>

      <div className="flex justify-end gap-4 mb-3">
        {hasIncome && (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
            Income
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
          <span className="w-2 h-2 rounded-full bg-[#E57339]" aria-hidden="true" />
          Net spend
        </span>
      </div>

      <div className="relative h-48 flex gap-3">
        <div className="flex flex-col justify-between text-[11px] font-mono tabular-nums text-slate-400 pb-6 pr-1 text-right shrink-0">
          {yTicks.map((tick, idx) => (
            <span key={idx}>{formatCompactAxis(tick, baseCurrency)}</span>
          ))}
        </div>

        <div className="relative flex-1 flex flex-col">
          <div className="relative flex-1 flex items-end justify-between gap-3 sm:gap-5 px-2">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
              {yTicks.map((_, idx) => (
                <div
                  key={idx}
                  className="w-full border-b border-dashed border-slate-200/80"
                />
              ))}
            </div>

            {months.map((m) => {
              const netSpend = Math.max(m.expense - m.refund, 0);
              const spendPct = niceMax > 0 ? (netSpend / niceMax) * 100 : 0;
              const incomePct = niceMax > 0 ? (m.income / niceMax) * 100 : 0;
              const isCurrent = m.key === currentKey;
              const isHovered = hoveredKey === m.key;

              return (
                <div
                  key={m.key}
                  onMouseEnter={() => setHoveredKey(m.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className="relative z-10 flex-1 h-full flex flex-col items-center justify-end"
                >
                  {isHovered && (
                    <div className="mb-1.5 px-2 py-1 bg-slate-900 text-white text-[10px] font-mono tabular-nums rounded shadow-xs whitespace-nowrap z-20">
                      {hasIncome && (
                        <div className="text-emerald-300">
                          +{formatMoney(m.income, baseCurrency)}
                        </div>
                      )}
                      <div>-{formatMoney(netSpend, baseCurrency)}</div>
                    </div>
                  )}

                  <div className="w-full h-full flex items-end justify-center gap-1">
                    {hasIncome && (
                      <div
                        className="w-full max-w-[16px] rounded-t-sm bg-emerald-600/85 transition-all duration-200"
                        style={{ height: `${m.income > 0 ? Math.max(incomePct, 4) : 0}%` }}
                      />
                    )}
                    <div
                      className={`w-full ${hasIncome ? 'max-w-[16px]' : 'max-w-[34px]'} rounded-t-md transition-all duration-200 ${
                        isCurrent
                          ? 'bg-[#E57339]'
                          : isHovered
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#FDE68A]'
                      }`}
                      style={{ height: `${netSpend > 0 ? Math.max(spendPct, 5) : 2}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-between gap-3 sm:gap-5 px-2 pt-2">
            {months.map((m) => (
              <span
                key={m.key}
                className={`flex-1 text-center text-xs tabular-nums ${
                  m.key === currentKey ? 'font-semibold text-slate-900' : 'text-slate-500'
                }`}
              >
                {m.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
