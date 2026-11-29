import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { CATEGORY_COLORS, ENTRY_TYPE_LABELS, formatMoney } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';
import { CategoryIcon } from './CategoryIcon';

interface RecentTransactionsCardProps {
  spends: SpendEntry[];
  baseCurrency: string;
  isLoading: boolean;
  onViewAll: () => void;
  onAddExpense: () => void;
}

function formatIndianDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const RecentTransactionsCard: React.FC<RecentTransactionsCardProps> = ({
  spends,
  baseCurrency,
  isLoading,
  onViewAll,
  onAddExpense,
}) => {
  const recent = spends.slice(0, 6);

  return (
    <section
      aria-label="Recent transactions"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Recent transactions</h2>
          <p className="text-xs text-slate-500 mt-0.5">Expenses, refunds, and income in one place</p>
        </div>

        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          View all
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="px-6 py-3.5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-slate-100 rounded-lg" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-32 bg-slate-100 rounded" />
                  <div className="h-3 w-24 bg-slate-100 rounded" />
                </div>
              </div>
              <div className="h-4 w-20 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : recent.length === 0 ? (
        <div className="py-12 px-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">No entries logged yet</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Add your first spend, refund, or income in plain text—like “Salary ₹85k, Zomato refund ₹340, and chai ₹60”.
          </p>
          <button
            type="button"
            onClick={onAddExpense}
            className="inline-flex items-center px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            Log First Entry
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-400">
                <th className="py-2.5 pl-6 pr-3">Transaction</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 pl-3 pr-6 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {recent.map((item) => {
                const catColor = CATEGORY_COLORS[item.category] || '#64748B';
                const isCredit = item.entryType === 'income' || item.entryType === 'refund';
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pl-6 pr-3">
                      <div className="flex items-center gap-3">
                        <CategoryIcon category={item.category} />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {item.merchant}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[260px]">
                            {item.description}
                            {item.entryType !== 'expense' && (
                              <span className="text-slate-400">
                                {' '}
                                · {ENTRY_TYPE_LABELS[item.entryType]}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                          aria-hidden="true"
                        />
                        {item.category}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatIndianDate(item.spentDate)}
                    </td>
                    <td
                      className={`py-3 pl-3 pr-6 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                        item.entryType === 'income'
                          ? 'text-emerald-700'
                          : item.entryType === 'refund'
                            ? 'text-sky-700'
                            : 'text-slate-900'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatMoney(item.amountInBase, baseCurrency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
