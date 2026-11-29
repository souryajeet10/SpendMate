import React, { useMemo, useState } from 'react';
import { Check, Download, Pencil, Search, Trash2, X } from 'lucide-react';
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
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | EntryType>('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');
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

  const filteredSpends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = spends.filter((s) => {
      if (selectedType !== 'all' && s.entryType !== selectedType) return false;
      if (selectedMonth !== 'all' && !s.spentDate.startsWith(selectedMonth)) return false;
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        s.merchant.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.entryType.toLowerCase().includes(q) ||
        s.rawInput.toLowerCase().includes(q)
      );
    });

    if (sortBy === 'amount') {
      return [...list].sort((a, b) => b.amountInBase - a.amountInBase);
    }
    return list;
  }, [spends, selectedType, selectedMonth, selectedCategory, searchQuery, sortBy]);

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
    <section
      id="ledger"
      aria-label="Transaction ledger"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Transaction Ledger</h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Showing {filteredSpends.length} of {spends.length} recorded entries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search merchant, income, note..."
              aria-label="Search transactions"
              className="pl-8 pr-3 py-1.5 min-h-[38px] w-48 sm:w-56 text-xs border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as 'all' | EntryType)}
            className="px-3 py-1.5 min-h-[38px] text-xs border border-slate-200 rounded-lg bg-white focus:border-[#E57339] focus:outline-none"
          >
            <option value="all">All Types</option>
            <option value="expense">Expenses</option>
            <option value="refund">Refunds</option>
            <option value="income">Income</option>
          </select>

          <select
            aria-label="Filter by month"
            value={selectedMonth}
            onChange={(e) => onChangeMonth(e.target.value)}
            className="px-3 py-1.5 min-h-[38px] text-xs font-mono border border-slate-200 rounded-lg bg-white focus:border-[#E57339] focus:outline-none"
          >
            <option value="all">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={selectedCategory}
            onChange={(e) => onChangeCategory(e.target.value)}
            className="px-3 py-1.5 min-h-[38px] text-xs border border-slate-200 rounded-lg bg-white focus:border-[#E57339] focus:outline-none"
          >
            <option value="all">All Categories</option>
            {SPEND_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSortBy((prev) => (prev === 'date' ? 'amount' : 'date'))}
            className="px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sort: {sortBy === 'date' ? 'Newest' : 'Highest'}
          </button>

          <button
            type="button"
            disabled={filteredSpends.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
        </div>
      </div>

      {actionError && (
        <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-700">
          {actionError}
        </div>
      )}

      {isLoading ? (
        <div className="divide-y divide-slate-100">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="px-6 py-3.5 flex items-center justify-between gap-4">
              <div className="h-4 w-24 bg-slate-100 rounded" />
              <div className="h-4 w-48 bg-slate-100 rounded flex-1 max-w-xs" />
              <div className="h-4 w-20 bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : filteredSpends.length === 0 ? (
        <div className="py-14 px-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">
            {spends.length === 0 ? 'Your SpendMate ledger is empty' : 'No matching entries'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {spends.length === 0
              ? 'Add expenses, refunds, or income in plain text to start building your INR ledger.'
              : 'Try clearing the search query or adjusting your type, month, and category filters.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-6 pr-3 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3">Details</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Category & Type</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Amount ({baseCurrency})</th>
                <th className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredSpends.map((item) => {
                const isEditing = editingId === item.id && editForm;
                const catColor = CATEGORY_COLORS[item.category] || '#64748B';
                const entryType = item.entryType || 'expense';
                const isCredit = entryType === 'income' || entryType === 'refund';

                if (isEditing) {
                  return (
                    <tr key={item.id} className="bg-slate-50/80">
                      <td className="py-2.5 pl-6 pr-3">
                        <input
                          type="date"
                          value={editForm.spentDate}
                          onChange={(e) =>
                            setEditForm({ ...editForm, spentDate: e.target.value })
                          }
                          className="px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <input
                          type="text"
                          value={editForm.merchant}
                          maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                          onChange={(e) =>
                            setEditForm({ ...editForm, merchant: e.target.value })
                          }
                          className="w-full px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded"
                        />
                        <input
                          type="text"
                          value={editForm.description}
                          maxLength={BLUEPRINT_LIMITS.DESCRIPTION_MAX}
                          onChange={(e) =>
                            setEditForm({ ...editForm, description: e.target.value })
                          }
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2.5 px-3 space-y-1">
                        <select
                          value={editForm.entryType}
                          onChange={(e) =>
                            setEditForm({
                              ...editForm,
                              entryType: e.target.value as EntryType,
                            })
                          }
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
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
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        >
                          {SPEND_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1 justify-end">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editForm.amount}
                            onChange={(e) =>
                              setEditForm({ ...editForm, amount: e.target.value })
                            }
                            className="w-24 px-2 py-1 text-xs font-mono tabular-nums text-right bg-white border border-slate-300 rounded"
                          />
                          <select
                            value={editForm.currency}
                            onChange={(e) =>
                              setEditForm({ ...editForm, currency: e.target.value })
                            }
                            className="px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded"
                          >
                            {SUPPORTED_CURRENCIES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void saveEdit(item)}
                            aria-label="Save changes"
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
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
                            className="p-1.5 text-slate-500 hover:bg-slate-200 rounded cursor-pointer"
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
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 pl-6 pr-3 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {item.spentDate}
                    </td>
                    <td className="py-3 px-3 min-w-[200px]">
                      <div className="font-medium text-slate-900 leading-snug">
                        {item.merchant}
                      </div>
                      <div className="text-xs text-slate-500 leading-snug mt-0.5">
                        {item.description}
                        <span aria-hidden="true"> · </span>
                        <span className="text-slate-400">
                          {item.aiParsed ? 'AI converted' : 'Manual'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 text-xs text-slate-700">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                          aria-hidden="true"
                        />
                        <span>{item.category}</span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span
                          className={
                            entryType === 'income'
                              ? 'text-emerald-700 font-medium'
                              : entryType === 'refund'
                                ? 'text-sky-700 font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {ENTRY_TYPE_LABELS[entryType]}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={`font-medium ${
                          entryType === 'income'
                            ? 'text-emerald-700'
                            : entryType === 'refund'
                              ? 'text-sky-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatMoney(item.amountInBase, baseCurrency)}
                      </div>
                      {item.currency !== baseCurrency && (
                        <div className="text-[11px] text-slate-400">
                          {formatMoney(item.amount, item.currency)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                      {confirmDeleteId === item.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleDelete(item.id)}
                            className="px-2 py-1 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900 rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            aria-label={`Edit ${item.merchant}`}
                            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.merchant}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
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
      )}
    </section>
  );
};
