import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  ChevronDown,
  ChevronRight,
  PieChart,
  ScanText,
  Settings,
  Sparkles,
} from 'lucide-react';
import { CATEGORY_COLORS, ENTRY_TYPE_LABELS, type SpendCategory } from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';
import { CategoryIcon } from './CategoryIcon';
import { MonthlySpendChart } from './MonthlySpendChart';

interface HomeDashboardProps {
  spends: SpendEntry[];
  baseCurrency: string;
  monthlyBudget: number;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSigningIn: boolean;
  onQuickAdd: () => void;
  onViewReports: () => void;
  onViewAllTransactions: () => void;
  onOpenBudget: () => void;
  onOpenSettings: () => void;
  onSignIn: () => void;
}

function formatHeroMoney(amount: number, currency: string): string {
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
    return `${currency} ${safe.toFixed(hasCents ? 2 : 0)}`;
  }
}

function formatFriendlyDate(isoDate: string): string {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yesterdayIso = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(
    yest.getDate()
  ).padStart(2, '0')}`;

  if (isoDate === todayIso) return 'Today';
  if (isoDate === yesterdayIso) return 'Yesterday';

  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: parsed.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return '';
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  spends,
  baseCurrency,
  monthlyBudget,
  isAuthenticated,
  isLoading,
  isSigningIn,
  onQuickAdd,
  onViewReports,
  onViewAllTransactions,
  onOpenBudget,
  onOpenSettings,
  onSignIn,
}) => {
  const [heroPeriod, setHeroPeriod] = useState<'month' | 'all'>('month');

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthKey = getPreviousMonthKey(currentMonthKey);

  const metrics = useMemo(() => {
    let monthGross = 0;
    let monthRefund = 0;
    let monthIncome = 0;
    let prevMonthGross = 0;
    let prevMonthRefund = 0;
    let allGross = 0;
    let allRefund = 0;
    let allIncome = 0;

    const catMonthMap = new Map<SpendCategory, number>();
    const catAllMap = new Map<SpendCategory, number>();

    for (const s of spends) {
      const type = s.entryType || 'expense';
      const inCurr = s.spentDate.startsWith(currentMonthKey);
      const inPrev = prevMonthKey ? s.spentDate.startsWith(prevMonthKey) : false;

      if (type === 'income') {
        allIncome += s.amountInBase;
        if (inCurr) monthIncome += s.amountInBase;
      } else if (type === 'refund') {
        allRefund += s.amountInBase;
        catAllMap.set(s.category, (catAllMap.get(s.category) ?? 0) - s.amountInBase);
        if (inCurr) {
          monthRefund += s.amountInBase;
          catMonthMap.set(s.category, (catMonthMap.get(s.category) ?? 0) - s.amountInBase);
        }
        if (inPrev) prevMonthRefund += s.amountInBase;
      } else {
        allGross += s.amountInBase;
        catAllMap.set(s.category, (catAllMap.get(s.category) ?? 0) + s.amountInBase);
        if (inCurr) {
          monthGross += s.amountInBase;
          catMonthMap.set(s.category, (catMonthMap.get(s.category) ?? 0) + s.amountInBase);
        }
        if (inPrev) prevMonthGross += s.amountInBase;
      }
    }

    const monthNetSpend = Math.max(monthGross - monthRefund, 0);
    const prevMonthNetSpend = Math.max(prevMonthGross - prevMonthRefund, 0);
    const allNetSpend = Math.max(allGross - allRefund, 0);

    const deltaPct =
      prevMonthNetSpend > 0
        ? Math.round(((monthNetSpend - prevMonthNetSpend) / prevMonthNetSpend) * 100)
        : null;

    const activeCatMap = heroPeriod === 'month' && monthNetSpend > 0 ? catMonthMap : catAllMap;
    const sortedCats = Array.from(activeCatMap.entries())
      .filter(([, amount]) => amount > 0)
      .sort((a, b) => b[1] - a[1]);

    const topTwo = sortedCats.slice(0, 2).map(([label, amount]) => ({
      label,
      amount,
      color: CATEGORY_COLORS[label] || '#F97316',
    }));
    const othersTotal = sortedCats.slice(2).reduce((sum, [, amt]) => sum + amt, 0);
    const insightRows =
      othersTotal > 0
        ? [...topTwo, { label: 'Others', amount: othersTotal, color: '#FDBA74' }]
        : topTwo;

    const insightTotal = insightRows.reduce((sum, item) => sum + item.amount, 0);
    const spentPercent =
      monthlyBudget > 0
        ? Math.min(Math.round((monthNetSpend / monthlyBudget) * 100), 999)
        : insightTotal > 0
          ? 100
          : 0;

    return {
      monthNetSpend,
      monthRefund,
      monthIncome,
      allNetSpend,
      allRefund,
      allIncome,
      deltaPct,
      insightRows,
      insightTotal,
      spentPercent,
    };
  }, [spends, currentMonthKey, prevMonthKey, heroPeriod, monthlyBudget]);

  const displayedTotal = heroPeriod === 'month' ? metrics.monthNetSpend : metrics.allNetSpend;
  const displayedIncome = heroPeriod === 'month' ? metrics.monthIncome : metrics.allIncome;
  const displayedRefund = heroPeriod === 'month' ? metrics.monthRefund : metrics.allRefund;

  // Build SVG ring segments for Insights card
  const ringData = useMemo(() => {
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    const rows = metrics.insightRows;
    const total = metrics.insightTotal;
    if (rows.length === 0 || total <= 0) {
      return { radius, circumference, segments: [] as Array<{ label: string; color: string; dash: number; offset: number }> };
    }
    const gap = rows.length > 1 ? 3 : 0;
    let offset = 0;
    const segments = rows.map((row) => {
      const len = (row.amount / total) * circumference;
      const dash = Math.max(len - gap, 2);
      const currOffset = offset;
      offset += len;
      return {
        label: row.label,
        color: row.color,
        dash,
        offset: -currOffset,
      };
    });
    return { radius, circumference, segments };
  }, [metrics.insightRows, metrics.insightTotal]);

  const budgetStatus = useMemo(() => {
    if (!isAuthenticated) {
      return {
        title: 'Sync your ledger',
        subtitle: 'Sign in with Google',
      };
    }
    if (spends.length === 0) {
      return {
        title: 'Ready to track',
        subtitle: 'Add your first entry',
      };
    }
    if (monthlyBudget > 0) {
      const remaining = monthlyBudget - metrics.monthNetSpend;
      if (remaining < 0) {
        return {
          title: 'Over budget',
          subtitle: `${formatHeroMoney(Math.abs(remaining), baseCurrency)} over limit`,
        };
      }
      if (metrics.spentPercent >= 85) {
        return {
          title: 'Getting close',
          subtitle: `${formatHeroMoney(remaining, baseCurrency)} remaining`,
        };
      }
      return {
        title: "You're on track!",
        subtitle: `${formatHeroMoney(remaining, baseCurrency)} left to spend`,
      };
    }
    return {
      title: 'Steady tracking',
      subtitle: `${spends.length} logged entries`,
    };
  }, [isAuthenticated, spends.length, monthlyBudget, metrics.monthNetSpend, metrics.spentPercent, baseCurrency]);

  const recentEntries = spends.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Top Row: Hero Spend Wallet Card (+ Desktop Quick Companion Summary when needed) */}
      <section
        aria-label="Monthly spend overview"
        className="relative overflow-hidden rounded-[28px] border border-orange-200/80 bg-gradient-to-br from-[#FFF9F0] via-[#FFEDD5]/90 to-[#FED7AA]/85 px-6 py-6 sm:px-8 sm:py-7 shadow-[0_14px_34px_-14px_rgba(234,88,12,0.22)]"
      >
        {/* Subtle decorative background wave */}
        <div
          className="pointer-events-none absolute -right-10 -bottom-14 w-64 h-64 rounded-full bg-gradient-to-tr from-[#FDBA74]/40 to-[#FEF3C7]/40"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="space-y-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setHeroPeriod((p) => (p === 'month' ? 'all' : 'month'))}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 hover:text-[#C2410C] transition-colors cursor-pointer min-h-[32px]"
            >
              <span>{heroPeriod === 'month' ? 'This Month' : 'All Time'}</span>
              <ChevronDown className="w-4 h-4 text-slate-600" aria-hidden="true" />
            </button>

            <div className="text-4xl sm:text-5xl font-bold font-display tabular-nums tracking-tight text-[#0F172A]">
              {formatHeroMoney(displayedTotal, baseCurrency)}
            </div>

            {!isAuthenticated ? (
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#FB923C] to-[#EA580C] hover:from-[#F97316] hover:to-[#C2410C] text-white text-xs font-semibold shadow-sm cursor-pointer transition-all"
                >
                  Continue with Google
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="text-xs text-slate-600">or try AI Text Convert</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-medium">
                {heroPeriod === 'month' && metrics.deltaPct !== null ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center text-white ${
                        metrics.deltaPct > 0 ? 'bg-emerald-600' : 'bg-orange-500'
                      }`}
                    >
                      {metrics.deltaPct >= 0 ? (
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      )}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-700">
                      {metrics.deltaPct >= 0 ? '+' : ''}
                      {metrics.deltaPct}%
                    </span>
                    <span className="text-slate-600">from last month</span>
                  </span>
                ) : (
                  <span className="text-slate-700 tabular-nums">
                    {displayedIncome > 0 || displayedRefund > 0 ? (
                      <>
                        {displayedIncome > 0 && (
                          <span className="text-emerald-700 font-semibold">
                            +{formatHeroMoney(displayedIncome, baseCurrency)} income
                          </span>
                        )}
                        {displayedIncome > 0 && displayedRefund > 0 && (
                          <span className="mx-1.5 text-slate-400" aria-hidden="true">
                            ·
                          </span>
                        )}
                        {displayedRefund > 0 && (
                          <span className="text-sky-700 font-semibold">
                            +{formatHeroMoney(displayedRefund, baseCurrency)} refunded
                          </span>
                        )}
                      </>
                    ) : (
                      <span>{spends.length} recorded transactions</span>
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Warm 3D-Styled Orange Wallet & Gold Coins Illustration */}
          <div className="shrink-0 select-none" aria-hidden="true">
            <svg
              className="w-28 h-28 sm:w-36 sm:h-36 drop-shadow-[0_10px_18px_rgba(234,88,12,0.22)]"
              viewBox="0 0 150 150"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="walletBody" x1="35" y1="55" x2="122" y2="132" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FBBF24" />
                  <stop offset="55%" stopColor="#FB923C" />
                  <stop offset="100%" stopColor="#EA580C" />
                </linearGradient>
                <linearGradient id="coinGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FDE047" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>

              {/* Spark rays */}
              <rect x="28" y="44" width="14" height="5" rx="2.5" transform="rotate(28 28 44)" fill="#F97316" />
              <rect x="20" y="64" width="15" height="5" rx="2.5" transform="rotate(3 20 64)" fill="#FB923C" />
              <rect x="25" y="85" width="14" height="5" rx="2.5" transform="rotate(-24 25 85)" fill="#F59E0B" />

              {/* Floating Top Coin */}
              <circle cx="114" cy="24" r="15" fill="url(#coinGrad)" stroke="#FDE68A" strokeWidth="2" />
              <circle cx="114" cy="24" r="10.5" stroke="#D97706" strokeOpacity="0.35" strokeWidth="1.5" />

              {/* Coin slipping into wallet */}
              <ellipse cx="83" cy="57" rx="18" ry="12" transform="rotate(-12 83 57)" fill="url(#coinGrad)" stroke="#FEF08A" strokeWidth="2" />

              {/* Wallet Back Flap */}
              <rect
                x="44"
                y="58"
                width="74"
                height="58"
                rx="16"
                transform="rotate(-10 44 58)"
                fill="#C2410C"
              />

              {/* Wallet Front Body */}
              <rect
                x="44"
                y="64"
                width="78"
                height="62"
                rx="16"
                transform="rotate(-10 44 64)"
                fill="url(#walletBody)"
                stroke="#FED7AA"
                strokeWidth="1.5"
              />

              {/* Wallet Strap & Snap Button */}
              <rect
                x="96"
                y="78"
                width="30"
                height="20"
                rx="10"
                transform="rotate(-10 96 78)"
                fill="#FDBA74"
                stroke="#EA580C"
                strokeWidth="1.2"
              />
              <circle cx="106" cy="89" r="5" fill="#FFFFFF" />
            </svg>
          </div>
        </div>
      </section>

      {/* 4 Quick Action Tiles */}
      <section aria-label="Quick actions" className="grid grid-cols-4 gap-2.5 sm:gap-5">
        <button
          type="button"
          onClick={onQuickAdd}
          className="group flex flex-col items-center gap-2 cursor-pointer focus:outline-none"
        >
          <span className="w-full max-w-[84px] aspect-square rounded-2xl bg-gradient-to-br from-[#FDBA74] to-[#FB923C] shadow-[0_6px_16px_-4px_rgba(249,115,22,0.35)] flex items-center justify-center group-hover:scale-[1.03] transition-transform">
            <ScanText className="w-7 h-7 text-[#9A3412]" aria-hidden="true" />
          </span>
          <span className="text-[11px] sm:text-xs font-semibold text-slate-800 whitespace-nowrap">
            Add Expense
          </span>
        </button>

        <button
          type="button"
          onClick={onViewReports}
          className="group flex flex-col items-center gap-2 cursor-pointer focus:outline-none"
        >
          <span className="w-full max-w-[84px] aspect-square rounded-2xl bg-[#FFF3DF] border border-amber-100 shadow-[0_4px_12px_-4px_rgba(245,158,11,0.16)] flex items-center justify-center group-hover:scale-[1.03] transition-transform">
            <BarChart3 className="w-7 h-7 text-[#F59E0B]" aria-hidden="true" />
          </span>
          <span className="text-[11px] sm:text-xs font-semibold text-slate-800 whitespace-nowrap">
            View Reports
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenBudget}
          className="group flex flex-col items-center gap-2 cursor-pointer focus:outline-none"
        >
          <span className="w-full max-w-[84px] aspect-square rounded-2xl bg-[#FFF3DF] border border-amber-100 shadow-[0_4px_12px_-4px_rgba(245,158,11,0.16)] flex items-center justify-center group-hover:scale-[1.03] transition-transform">
            <PieChart className="w-7 h-7 text-[#EA580C]" aria-hidden="true" />
          </span>
          <span className="text-[11px] sm:text-xs font-semibold text-slate-800 whitespace-nowrap">
            Set Budget
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="group flex flex-col items-center gap-2 cursor-pointer focus:outline-none"
        >
          <span className="w-full max-w-[84px] aspect-square rounded-2xl bg-[#FFECE0] border border-orange-100 shadow-[0_4px_12px_-4px_rgba(234,88,12,0.14)] flex items-center justify-center group-hover:scale-[1.03] transition-transform">
            <Settings className="w-7 h-7 text-[#EA580C]" aria-hidden="true" />
          </span>
          <span className="text-[11px] sm:text-xs font-semibold text-slate-800 whitespace-nowrap">
            Settings
          </span>
        </button>
      </section>

      {/* Insights Summary Card + Desktop Cashflow Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section
          aria-label="Spending insights summary"
          className="lg:col-span-7 bg-white border border-orange-100/80 rounded-3xl p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.08)] flex flex-col justify-between gap-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#F59E0B] fill-[#F59E0B]" aria-hidden="true" />
              <h2 className="text-lg font-bold tracking-tight text-slate-900">Insights</h2>
            </div>

            <button
              type="button"
              onClick={onViewReports}
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#EA580C] hover:text-[#C2410C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              See More
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            {/* Donut + Top 3 Breakdown */}
            <div className="sm:col-span-8 flex flex-wrap sm:flex-nowrap items-center gap-5">
              <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="50"
                    cy="50"
                    r={ringData.radius}
                    fill="none"
                    stroke="#FFF1E0"
                    strokeWidth="12"
                  />
                  {ringData.segments.map((seg) => (
                    <circle
                      key={seg.label}
                      cx="50"
                      cy="50"
                      r={ringData.radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeDasharray={`${seg.dash} ${ringData.circumference}`}
                      strokeDashoffset={seg.offset}
                    />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                  <span className="text-xl font-bold font-display tabular-nums text-slate-900 leading-none">
                    {metrics.spentPercent}%
                  </span>
                  <span className="text-[11px] text-slate-500 mt-1">
                    {monthlyBudget > 0 ? 'Spent' : 'Tracked'}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-[160px] space-y-2.5">
                {metrics.insightRows.length === 0 ? (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Add expenses, refunds, or income to see your top spend categories here.
                  </p>
                ) : (
                  metrics.insightRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 text-xs sm:text-sm"
                    >
                      <span className="flex items-center gap-2 min-w-0 text-slate-700">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                        {formatHeroMoney(row.amount, baseCurrency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Warm Cream Status Card */}
            <div className="sm:col-span-4 rounded-2xl bg-[#FFF9EC] border border-amber-100/90 px-4 py-4 flex flex-col items-center justify-center text-center gap-1.5">
              <div className="w-9 h-9 rounded-full bg-amber-100/80 flex items-center justify-center mb-0.5">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.87c.63.46 1 1.19 1 1.97V16h5v-.16c0-.78.37-1.51 1-1.97A6 6 0 0 0 12 3Z"
                    fill="#FBBF24"
                    stroke="#D97706"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <div className="text-sm font-bold text-slate-900">{budgetStatus.title}</div>
              <div className="text-xs text-slate-500 tabular-nums">{budgetStatus.subtitle}</div>
            </div>
          </div>
        </section>

        {/* Desktop Cashflow Over Time Chart */}
        <div className="lg:col-span-5">
          <MonthlySpendChart spends={spends} baseCurrency={baseCurrency} />
        </div>
      </div>

      {/* Recent Transactions List */}
      <section aria-label="Recent transactions" className="space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold tracking-tight text-slate-900">Recent Transactions</h2>
          <button
            type="button"
            onClick={onViewAllTransactions}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#EA580C] hover:text-[#C2410C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            See All
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border border-orange-100/70 rounded-2xl px-4 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-full bg-orange-50" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-28 bg-slate-100 rounded" />
                    <div className="h-3 w-20 bg-slate-100 rounded" />
                  </div>
                </div>
                <div className="h-4 w-16 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : recentEntries.length === 0 ? (
          <div className="bg-white border border-orange-100/80 rounded-2xl p-6 text-center space-y-3 shadow-[0_4px_16px_-8px_rgba(15,23,42,0.06)]">
            <p className="text-sm font-semibold text-slate-900">No transactions yet</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Log your first expense, refund, or income in plain text—SpendMate automatically converts currencies and categorizes every rupee.
            </p>
            <button
              type="button"
              onClick={onQuickAdd}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-white text-xs font-semibold cursor-pointer hover:from-[#F97316] hover:to-[#C2410C] transition-all"
            >
              Add Your First Entry
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentEntries.map((item) => {
              const type = item.entryType || 'expense';
              const isCredit = type === 'income' || type === 'refund';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={onViewAllTransactions}
                  className="w-full text-left bg-white border border-orange-100/80 hover:border-orange-200 rounded-2xl px-4 py-3.5 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.05)] flex items-center justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <CategoryIcon category={item.category} variant="circle" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {item.merchant}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {item.category}
                        {type !== 'expense' && (
                          <span className="text-slate-400"> · {ENTRY_TYPE_LABELS[type]}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <div
                        className={`text-sm font-bold font-mono tabular-nums ${
                          type === 'income'
                            ? 'text-emerald-700'
                            : type === 'refund'
                              ? 'text-sky-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {isCredit ? '+ ' : '- '}
                        {formatHeroMoney(item.amountInBase, baseCurrency)}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatFriendlyDate(item.spentDate)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
