import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { SUPPORTED_CURRENCIES } from '../lib/categories';
import type { UserProfile } from '../lib/spendService';
import { BLUEPRINT_LIMITS } from '../lib/validation';

interface BudgetSettingsModalProps {
  profile: UserProfile;
  onClose: () => void;
  onSave: (updates: {
    displayName: string;
    baseCurrency: string;
    monthlyBudget: number;
  }) => Promise<void>;
}

export const BudgetSettingsModal: React.FC<BudgetSettingsModalProps> = ({
  profile,
  onClose,
  onSave,
}) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [baseCurrency, setBaseCurrency] = useState(profile.baseCurrency);
  const [monthlyBudget, setMonthlyBudget] = useState(String(profile.monthlyBudget));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const budgetNum = Number(monthlyBudget);
    if (!Number.isFinite(budgetNum) || budgetNum < 0) {
      setError('Monthly budget must be 0 or higher.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSave({
        displayName: displayName.trim() || profile.displayName,
        baseCurrency,
        monthlyBudget: budgetNum,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 id="settings-modal-title" className="text-base font-semibold text-slate-900">
            Ledger & Budget Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preferences"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          <div>
            <label htmlFor="pref-name" className="block text-xs font-medium text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id="pref-name"
              type="text"
              required
              maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pref-currency" className="block text-xs font-medium text-slate-700 mb-1">
              Base Ledger Currency
            </label>
            <select
              id="pref-currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.label} ({c.symbol})
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              AI converts multi-currency spend entries into this base currency automatically.
            </p>
          </div>

          <div>
            <label htmlFor="pref-budget" className="block text-xs font-medium text-slate-700 mb-1">
              Monthly Spend Target ({baseCurrency})
            </label>
            <input
              id="pref-budget"
              type="number"
              min="0"
              step="500"
              required
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">Set to 0 to hide the monthly budget cap.</p>
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[40px] text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2 min-h-[40px] text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              Save Preferences
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
