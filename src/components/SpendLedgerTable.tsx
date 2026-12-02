import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Layers,
  LayoutGrid,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLORS,
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  formatMoney,
  SPEND_CATEGORIES,
  SUPPORTED_CURRENCIES,
  type EntryType,
  type SpendCategory,
} from '../lib/categories';
import type { SpendEntry } from '../lib/spendService';
import { BLUEPRINT_LIMITS } from '../lib/validation';
import { CategoryIcon } from './CategoryIcon';

interface SpendLedgerTableProps {
  spends: SpendEntry[];
  baseCurrency: string;
  selectedMonth: string;
  onChangeMonth: (month: string) => void;
  selectedCategory: string;
  onChangeCategory: (category: string) => void;
  onUpdateSpend: (
    existing: SpendEntry,
    updates: {
      entryType: EntryType;
      merchant: string;
      description: string;
      amount: number;
      currency: string;
      amountInBase: number;
      baseCurrency: string;
      category: SpendCategory;
      spentDate: string;
    }
  ) => Promise<void>;
  onDeleteSpend: (spendId: string) => Promise<void>;
  isLoading: boolean;
  onAddExpense?: () => void;
}

type SortMode = 'newest' | 'oldest' | 'highest' | 'lowest';

const SORT_LABELS: Record<SortMode, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  highest: 'Highest',
  lowest: 'Lowest',
};

const SORT_ORDER: SortMode[] = ['newest', 'oldest', 'highest', 'lowest'];
const PAGE_SIZE = 10;

function formatWeekday(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-IN', { weekday: 'short' });
}

function formatEntryTime(entry: SpendEntry): string {
  const sec = entry.createdAt?.seconds;
  if (!sec) return '';
  const d = new Date(sec * 1000);
  const createdIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
  if (createdIso !== entry.spentDate) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function getSummaryCardStyle(index: number): { bg: string; border: string; activeBorder: string } {
  if (index === 0) {
    return {
      bg: 'bg-emerald-50/70',
      border: 'border-emerald-200/70',
      activeBorder: 'border-emerald-500 ring-2 ring-emerald-500/15',
    };
  }
  if (index === 1) {
    return {
      bg: 'bg-indigo-50/70',
      border: 'border-indigo-200/70',
      activeBorder: 'border-indigo-500 ring-2 ring-indigo-500/15',
    };
  }
  return {
    bg: 'bg-sky-50/70',
    border: 'border-sky-200/70',
    activeBorder: 'border-sky-500 ring-2 ring-sky-500/15',
  };
}

export const SpendLedgerTable: React.FC<SpendLedgerTableProps> = ({
  spends,
  baseCurrency,
  selectedMonth,
  onChangeMonth,
  selectedCategory,
  onChangeCategory,
  onUpdateSpend,
  onDeleteSpend,
  isLoading,
  onAddExpense,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | EntryType>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [currentPage, setCurrentPage] = useState(1);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    entryType: EntryType;
    merchant: string;
    description: string;
    amount: string;
    currency: string;
    amountInBase: string;
    category: SpendCategory;
    spentDate: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const s of spends) {
      if (s.spentDate.length >= 7) {
        months.add(s.spentDate.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [spends]);

  // Scope before category filter (used for the 4-card summary strip)
  const preCategorySpends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return spends.filter((s) => {
      if (selectedType !== 'all' && s.entryType !== selectedType) return false;
      if (selectedMonth !== 'all' && !s.spentDate.startsWith(selectedMonth)) return false;
      if (!q) return true;
      return (
        s.merchant.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.entryType.toLowerCase().includes(q) ||
        s.rawInput.toLowerCase().includes(q)
      );
    });
  }, [spends, selectedType, selectedMonth, searchQuery]);

  const filteredSpends = useMemo(() => {
    const list =
      selectedCategory === 'all'
        ? preCategorySpends
        : preCategorySpends.filter((s) => s.category === selectedCategory);

    const copy = [...list];
    if (sortMode === 'oldest') {
      copy.sort((a, b) => {
        if (a.spentDate !== b.spentDate) return a.spentDate.localeCompare(b.spentDate);
        return (a.createdAt?.seconds ?? 0) - (b.createdAt?.seconds ?? 0);
      });
    } else if (sortMode === 'highest') {
      copy.sort((a, b) => b.amountInBase - a.amountInBase);
    } else if (sortMode === 'lowest') {
      copy.sort((a, b) => a.amountInBase - b.amountInBase);
    } else {
      copy.sort((a, b) => {
        if (a.spentDate !== b.spentDate) return b.spentDate.localeCompare(a.spentDate);
        return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
      });
    }
    return copy;
  }, [preCategorySpends, selectedCategory, sortMode]);

  // Reset to page 1 when filters or sort change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedType, selectedMonth, selectedCategory, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filteredSpends.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedSpends = useMemo(
    () => filteredSpends.slice(pageStartIdx, pageStartIdx + PAGE_SIZE),
    [filteredSpends, pageStartIdx]
  );

  // Build 3 category cards + Total Spent card
  const summaryStats = useMemo(() => {
    const catNetMap = new Map<SpendCategory, number>();
    let grossFiltered = 0;
    let refundFiltered = 0;

    for (const s of preCategorySpends) {
      if (s.entryType === 'refund') {
        catNetMap.set(s.category, (catNetMap.get(s.category) ?? 0) - s.amountInBase);
      } else if (s.entryType !== 'income') {
        catNetMap.set(s.category, (catNetMap.get(s.category) ?? 0) + s.amountInBase);
      }
    }

    for (const s of filteredSpends) {
      if (s.entryType === 'refund') {
        refundFiltered += s.amountInBase;
      } else if (s.entryType !== 'income') {
        grossFiltered += s.amountInBase;
      }
    }

    const totalSpent = Math.max(grossFiltered - refundFiltered, 0);

    const activeRanked = Array.from(catNetMap.entries())
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([category, amount]) => ({ category, amount }));

    const defaults: SpendCategory[] = ['Food & Dining', 'Shopping', 'Travel'];
    const cards: Array<{ category: SpendCategory; amount: number }> = [...activeRanked.slice(0, 3)];
    for (const defCat of defaults) {
      if (cards.length >= 3) break;
      if (!cards.some((c) => c.category === defCat)) {
        cards.push({ category: defCat, amount: Math.max(catNetMap.get(defCat) ?? 0, 0) });
      }
    }

    return { cards, totalSpent };
  }, [preCategorySpends, filteredSpends]);

  const paginationItems = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const items: Array<number | 'ellipsis-left' | 'ellipsis-right'> = [1];
    if (safePage > 3) items.push('ellipsis-left');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let p = start; p <= end; p++) {
      items.push(p);
    }
    if (safePage < totalPages - 2) items.push('ellipsis-right');
    items.push(totalPages);
    return items;
  }, [totalPages, safePage]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedType !== 'all' ||
    selectedCategory !== 'all';

  const cycleSort = () => {
    const idx = SORT_ORDER.indexOf(sortMode);
    setSortMode(SORT_ORDER[(idx + 1) % SORT_ORDER.length]);
  };

  const startEdit = (item: SpendEntry) => {
    setEditingId(item.id);
    setConfirmDeleteId(null);
    setActionError(null);
    setEditForm({
      entryType: item.entryType || 'expense',
      merchant: item.merchant,
      description: item.description,
      amount: String(item.amount),
      currency: item.currency,
      amountInBase: String(item.amountInBase),
      category: item.category,
      spentDate: item.spentDate,
    });
  };

  const saveEdit = async (item: SpendEntry) => {
    if (!editForm) return;
    const amt = Number(editForm.amount);
    const baseAmt =
      editForm.currency === baseCurrency ? amt : Number(editForm.amountInBase) || amt;
    if (!Number.isFinite(amt) || amt <= 0 || !Number.isFinite(baseAmt) || baseAmt <= 0) {
      setActionError('Enter a valid positive amount.');
      return;
    }

    setBusyId(item.id);
    setActionError(null);
    try {
      await onUpdateSpend(item, {
        entryType: editForm.entryType,
        merchant: editForm.merchant,
        description: editForm.description,
        amount: amt,
        currency: editForm.currency,
        amountInBase: baseAmt,
        baseCurrency,
        category: editForm.category,
        spentDate: editForm.spentDate,
      });
      setEditingId(null);
      setEditForm(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update entry.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (spendId: string) => {
    setBusyId(spendId);
    setActionError(null);
    try {
      await onDeleteSpend(spendId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete entry.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Date',
      'Type',
      'Counterparty',
      'Description',
      'Category',
      'Original Amount',
      'Original Currency',
      `Amount (${baseCurrency})`,
      'Source Text',
    ];
    const escapeCell = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = filteredSpends.map((s) =>
      [
        s.spentDate,
        ENTRY_TYPE_LABELS[s.entryType || 'expense'],
        s.merchant,
        s.description,
        s.category,
        s.amount.toFixed(2),
        s.currency,
        s.amountInBase.toFixed(2),
        s.rawInput,
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `spendmate-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Warm Peach History Hero Banner */}
      <section
        aria-label="Transactions overview"
        className="relative overflow-hidden rounded-[28px] border border-orange-200/70 bg-gradient-to-br from-[#FFF9F2] via-[#FFF0E0] to-[#FFE1C6] px-6 py-6 sm:px-8 sm:py-7 shadow-[0_14px_34px_-16px_rgba(234,88,12,0.18)]"
      >
        <div
          className="pointer-events-none absolute -right-12 -bottom-16 w-72 h-72 rounded-full bg-gradient-to-tr from-[#FDBA74]/35 to-[#FEF3C7]/35"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-xl">
            <p className="text-xs font-semibold text-[#C2410C]">Full Ledger History</p>
            <h1 className="text-2xl sm:text-4xl font-bold font-display tracking-tight text-slate-900">
              All Transactions
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Search, filter and manage your ledger with ease.
            </p>
          </div>

          {/* Warm Wallet & Receipt Graphic */}
          <div className="hidden sm:block shrink-0 select-none" aria-hidden="true">
            <svg
              className="w-40 h-28 drop-shadow-[0_12px_20px_rgba(234,88,12,0.2)]"
              viewBox="0 0 180 120"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="histWallet" x1="55" y1="32" x2="155" y2="108" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FBBF24" />
                  <stop offset="55%" stopColor="#FB923C" />
                  <stop offset="100%" stopColor="#EA580C" />
                </linearGradient>
                <linearGradient id="histCard" x1="65" y1="12" x2="135" y2="55" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#1D4ED8" />
                </linearGradient>
              </defs>
              {/* Receipt slipping out */}
              <path
                d="M28 52 L66 42 L78 96 L38 104 Z"
                fill="#FFFFFF"
                stroke="#FED7AA"
                strokeWidth="1.5"
              />
              <line x1="38" y1="62" x2="58" y2="57" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="41" y1="73" x2="62" y2="68" stroke="#CBD5E1" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="44" y1="84" x2="56" y2="81" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" />

              {/* Blue Card */}
              <rect x="76" y="14" width="66" height="44" rx="10" transform="rotate(8 76 14)" fill="url(#histCard)" />
              <rect x="84" y="25" width="22" height="5" rx="2.5" transform="rotate(8 84 25)" fill="#DBEAFE" fillOpacity="0.85" />

              {/* Orange Wallet */}
              <rect x="64" y="38" width="90" height="64" rx="16" fill="url(#histWallet)" stroke="#FED7AA" strokeWidth="1.5" />
              <rect x="128" y="58" width="30" height="22" rx="11" fill="#FDBA74" stroke="#C2410C" strokeWidth="1.2" />
              <circle cx="139" cy="69" r="5" fill="#FFFFFF" />
            </svg>
          </div>
        </div>
      </section>

      {/* Main Transaction Ledger Card */}
      <section
        id="ledger"
        aria-label="Transaction ledger"
        className="bg-white border border-orange-100/90 rounded-[24px] shadow-[0_8px_28px_-12px_rgba(15,23,42,0.08)] overflow-hidden"
      >
        {/* Ledger Header + Filter Controls + 4-Card Strip */}
        <div className="p-5 sm:p-6 space-y-5 border-b border-orange-100/80">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white flex items-center justify-center shadow-xs shrink-0">
                <Wallet className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900">Transaction Ledger</h2>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Showing <span className="font-semibold text-slate-800">{filteredSpends.length}</span> of{' '}
                  <span className="font-semibold text-slate-800">{spends.length}</span> recorded entries
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={filteredSpends.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Export CSV
              </button>

              <button
                type="button"
                onClick={cycleSort}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Cycle sort order"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                Sort: {SORT_LABELS[sortMode]}
              </button>
            </div>
          </div>

          {/* 4-Control Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
            <div className="relative lg:col-span-5">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search merchant, income, note..."
                aria-label="Search transactions"
                className="w-full pl-10 pr-3.5 py-2 min-h-[40px] text-xs sm:text-sm bg-[#FFFDFB] border border-slate-200 rounded-xl focus:border-[#EA580C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="relative lg:col-span-2">
              <LayoutGrid
                className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by type"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as 'all' | EntryType)}
                className="w-full pl-8 pr-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 border border-slate-200 rounded-xl bg-white focus:border-[#EA580C] focus:outline-none cursor-pointer"
              >
                <option value="all">All Types</option>
                <option value="expense">Expenses</option>
                <option value="refund">Refunds</option>
                <option value="income">Income</option>
              </select>
            </div>

            <div className="relative lg:col-span-2">
              <Calendar
                className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by month"
                value={selectedMonth}
                onChange={(e) => onChangeMonth(e.target.value)}
                className="w-full pl-8 pr-3 py-2 min-h-[40px] text-xs font-mono tabular-nums font-medium text-slate-700 border border-slate-200 rounded-xl bg-white focus:border-[#EA580C] focus:outline-none cursor-pointer"
              >
                <option value="all">All Months</option>
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative lg:col-span-3">
              <Layers
                className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by category"
                value={selectedCategory}
                onChange={(e) => onChangeCategory(e.target.value)}
                className="w-full pl-8 pr-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 border border-slate-200 rounded-xl bg-white focus:border-[#EA580C] focus:outline-none cursor-pointer"
              >
                <option value="all">All Categories</option>
                {SPEND_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4-Column Summary Strip (3 Clickable Category Cards + Total Spent) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {summaryStats.cards.map((card, idx) => {
              const style = getSummaryCardStyle(idx);
              const isSelected = selectedCategory === card.category;
              return (
                <button
                  key={card.category}
                  type="button"
                  onClick={() =>
                    onChangeCategory(isSelected ? 'all' : card.category)
                  }
                  className={`text-left rounded-2xl border p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    style.bg
                  } ${isSelected ? style.activeBorder : style.border} hover:brightness-[0.98]`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon category={card.category} size={18} variant="square" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-600 truncate">
                        {card.category}
                      </div>
                      <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                        {formatMoney(card.amount, baseCurrency)}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isSelected ? 'text-slate-900 rotate-90' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}

            {/* 4th Card: Total Spent */}
            <button
              type="button"
              onClick={() => onChangeCategory('all')}
              className="text-left rounded-2xl border border-orange-200/80 bg-[#FFF4EA] p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer hover:bg-[#FFEDD5]/70"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#9A3412]">Total Spent</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatMoney(summaryStats.totalSpent, baseCurrency)}
                  </div>
                </div>
              </div>
              <TrendingUp className="w-5 h-5 text-[#EA580C] shrink-0" aria-hidden="true" />
            </button>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>
                Filtered results
                {selectedCategory !== 'all' ? ` · Category: ${selectedCategory}` : ''}
                {selectedType !== 'all' ? ` · Type: ${ENTRY_TYPE_LABELS[selectedType]}` : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedType('all');
                  onChangeCategory('all');
                }}
                className="font-semibold text-[#EA580C] hover:text-[#C2410C] cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          )}
        </div>

        {actionError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700">
            {actionError}
          </div>
        )}

        {/* Ledger Content */}
        {isLoading ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-6 py-4 flex items-center justify-between gap-4">
                <div className="h-4 w-24 bg-slate-100 rounded" />
                <div className="h-4 w-48 bg-slate-100 rounded flex-1 max-w-xs" />
                <div className="h-4 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : filteredSpends.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              {spends.length === 0 ? 'Your SpendMate ledger is empty' : 'No matching entries'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {spends.length === 0
                ? 'Add expenses, refunds, or income in plain text to start building your INR ledger.'
                : 'Try clearing the search query or adjusting your type, month, and category filters.'}
            </p>
            {spends.length === 0 && onAddExpense && (
              <button
                type="button"
                onClick={onAddExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] rounded-xl cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Log First Entry
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-[#FFFDFB] text-xs font-semibold text-slate-500">
                    <th className="py-3 pl-6 pr-3 whitespace-nowrap">Date</th>
                    <th className="py-3 px-3">Details</th>
                    <th className="py-3 px-3 whitespace-nowrap">Category & Type</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">
                      Amount ({baseCurrency})
                    </th>
                    <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedSpends.map((item) => {
                    const isEditing = editingId === item.id && editForm;
                    const catColor = CATEGORY_COLORS[item.category] || '#64748B';
                    const entryType = item.entryType || 'expense';
                    const isCredit = entryType === 'income' || entryType === 'refund';
                    const weekday = formatWeekday(item.spentDate);
                    const timeLabel = formatEntryTime(item);

                    if (isEditing) {
                      return (
                        <tr key={item.id} className="bg-orange-50/40">
                          <td className="py-3 pl-6 pr-3">
                            <input
                              type="date"
                              value={editForm.spentDate}
                              onChange={(e) =>
                                setEditForm({ ...editForm, spentDate: e.target.value })
                              }
                              className="px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                            />
                          </td>
                          <td className="py-3 px-3 space-y-1.5">
                            <input
                              type="text"
                              value={editForm.merchant}
                              maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                              onChange={(e) =>
                                setEditForm({ ...editForm, merchant: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
                            />
                            <input
                              type="text"
                              value={editForm.description}
                              maxLength={BLUEPRINT_LIMITS.DESCRIPTION_MAX}
                              onChange={(e) =>
                                setEditForm({ ...editForm, description: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            />
                          </td>
                          <td className="py-3 px-3 space-y-1.5">
                            <select
                              value={editForm.entryType}
                              onChange={(e) =>
                                setEditForm({
                                  ...editForm,
                                  entryType: e.target.value as EntryType,
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            >
                              {ENTRY_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {ENTRY_TYPE_LABELS[t]}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editForm.category}
                              onChange={(e) =>
                                setEditForm({
                                  ...editForm,
                                  category: e.target.value as SpendCategory,
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                            >
                              {SPEND_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={editForm.amount}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, amount: e.target.value })
                                }
                                className="w-24 px-2 py-1.5 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded-lg"
                              />
                              <select
                                value={editForm.currency}
                                onChange={(e) =>
                                  setEditForm({ ...editForm, currency: e.target.value })
                                }
                                className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                              >
                                {SUPPORTED_CURRENCIES.map((c) => (
                                  <option key={c.code} value={c.code}>
                                    {c.code}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                          <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => void saveEdit(item)}
                                aria-label="Save changes"
                                className="w-8 h-8 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 flex items-center justify-center cursor-pointer"
                              >
                                <Check className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditForm(null);
                                }}
                                aria-label="Cancel edit"
                                className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-orange-50/35 transition-colors"
                      >
                        <td className="py-3.5 pl-6 pr-3 whitespace-nowrap align-middle">
                          <div className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-slate-900">
                            {item.spentDate}
                          </div>
                          {(weekday || timeLabel) && (
                            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {weekday}
                              {timeLabel ? ` · ${timeLabel}` : ''}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 min-w-[220px] align-middle">
                          <div className="flex items-center gap-3">
                            <CategoryIcon category={item.category} size={18} variant="circle" />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 leading-snug truncate">
                                {item.merchant}
                              </div>
                              <div className="text-xs text-slate-500 leading-snug mt-0.5 truncate max-w-[300px]">
                                {item.description}
                                <span aria-hidden="true"> · </span>
                                <span className="text-slate-400">
                                  {item.aiParsed ? 'AI converted' : 'Manual'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap align-middle">
                          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: catColor }}
                              aria-hidden="true"
                            />
                            <span>{item.category}</span>
                          </div>
                          <div
                            className={`text-[11px] font-semibold mt-1 pl-4 ${
                              entryType === 'income'
                                ? 'text-emerald-700'
                                : entryType === 'refund'
                                  ? 'text-sky-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            {ENTRY_TYPE_LABELS[entryType]}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right font-mono tabular-nums whitespace-nowrap align-middle">
                          <div
                            className={`text-sm font-bold ${
                              entryType === 'income'
                                ? 'text-emerald-600'
                                : entryType === 'refund'
                                  ? 'text-sky-600'
                                  : 'text-rose-600'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatMoney(item.amountInBase, baseCurrency)}
                          </div>
                          {item.currency !== baseCurrency && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {formatMoney(item.amount, item.currency)}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap align-middle">
                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => void handleDelete(item.id)}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                aria-label={`Edit ${item.merchant}`}
                                className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:border-slate-300 hover:bg-slate-50 inline-flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label={`Delete ${item.merchant}`}
                                className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 inline-flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 bg-[#FFFDFB]">
              <div className="text-xs text-slate-500 tabular-nums">
                Showing {pageStartIdx + 1}–{Math.min(pageStartIdx + PAGE_SIZE, filteredSpends.length)} of{' '}
                {filteredSpends.length} {filteredSpends.length === 1 ? 'entry' : 'entries'}
              </div>

              <nav aria-label="Ledger pagination" className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                  className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>

                {paginationItems.map((item) =>
                  typeof item === 'number' ? (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      aria-current={item === safePage ? 'page' : undefined}
                      className={`w-8 h-8 rounded-full text-xs font-semibold tabular-nums inline-flex items-center justify-center transition-colors cursor-pointer ${
                        item === safePage
                          ? 'bg-[#F97316] text-white shadow-xs'
                          : 'text-slate-600 hover:bg-orange-50'
                      }`}
                    >
                      {item}
                    </button>
                  ) : (
                    <span
                      key={item}
                      className="w-7 text-center text-xs text-slate-400 select-none"
                      aria-hidden="true"
                    >
                      ...
                    </span>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                  className="w-8 h-8 rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </nav>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
