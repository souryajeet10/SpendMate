import React, { useState } from 'react';
import { ArrowRight, Check, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  ENTRY_TYPE_LABELS,
  ENTRY_TYPES,
  formatMoney,
  SPEND_CATEGORIES,
  SUPPORTED_CURRENCIES,
  type EntryType,
  type SpendCategory,
} from '../lib/categories';
import { getTodayIsoDate, type ParsedSpendDraft } from '../lib/spendService';
import { BLUEPRINT_LIMITS } from '../lib/validation';

interface SpendEntryComposerProps {
  baseCurrency: string;
  isAuthenticated: boolean;
  onSaveDrafts: (drafts: ParsedSpendDraft[], rawInput: string, aiParsed: boolean) => Promise<void>;
  onRequestSignIn: () => void;
}

const EXAMPLE_PROMPTS = [
  'Salary ₹85,000 credited, Zomato refund ₹340, and Blinkit groceries ₹640',
  'Freelance client paid ₹18,500 yesterday and Uber Auto ₹140 today',
  'Amazon return refund ₹1,299, JioFiber ₹999, and $15 SaaS tool',
];

export const SpendEntryComposer: React.FC<SpendEntryComposerProps> = ({
  baseCurrency,
  isAuthenticated,
  onSaveDrafts,
  onRequestSignIn,
}) => {
  const [rawText, setRawText] = useState('');
  const [mode, setMode] = useState<'ai' | 'manual'>('ai');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showManualFallbackAction, setShowManualFallbackAction] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ParsedSpendDraft[]>([]);

  // Manual entry state
  const [manualType, setManualType] = useState<EntryType>('expense');
  const [manualMerchant, setManualMerchant] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualCurrency, setManualCurrency] = useState(baseCurrency);
  const [manualCategory, setManualCategory] = useState<SpendCategory>('Food & Dining');
  const [manualDate, setManualDate] = useState(getTodayIsoDate());

  const handleManualTypeChange = (nextType: EntryType) => {
    setManualType(nextType);
    if (nextType === 'income') {
      setManualCategory('Salary & Wages');
    } else if (nextType === 'refund') {
      setManualCategory('Cashback & Refunds');
    } else {
      setManualCategory('Food & Dining');
    }
  };

  const handleConvertText = async (inputOverride?: string) => {
    const textToParse = (inputOverride ?? rawText).trim();
    if (!textToParse) {
      setErrorMsg('Enter a note like "Salary ₹85k, Zomato refund ₹340, chai ₹60" to convert.');
      return;
    }

    setErrorMsg(null);
    setShowManualFallbackAction(false);
    setIsParsing(true);
    try {
      const response = await fetch('/api/parse-spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToParse,
          baseCurrency,
          currentDate: getTodayIsoDate(),
        }),
      });

      const rawBody = await response.text();
      let data: {
        items?: ParsedSpendDraft[];
        overallSummary?: string;
        error?: string;
        code?: string;
      } = {};
      try {
        data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
      } catch {
        throw new Error(
          response.ok
            ? 'Received an unexpected response from the server.'
            : 'The AI parser is temporarily unavailable. Please try again or use the Manual Form.'
        );
      }

      if (!response.ok) {
        if (
          response.status === 429 ||
          response.status === 503 ||
          data.code === 'QUOTA_EXCEEDED' ||
          data.code === 'SERVICE_UNAVAILABLE'
        ) {
          setShowManualFallbackAction(true);
        }
        throw new Error(data.error || 'Could not convert your entry text.');
      }

      const items = Array.isArray(data.items) ? data.items : [];
      if (items.length === 0) {
        setDrafts([]);
        setAiSummary(null);
        setErrorMsg(
          data.overallSummary || 'No monetary amount was detected. Try adding an amount like ₹250.'
        );
        return;
      }

      setDrafts(items);
      setAiSummary(data.overallSummary || `Ready to log ${items.length} transaction(s).`);
    } catch (err) {
      if (err instanceof TypeError) {
        setShowManualFallbackAction(true);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse input text.');
    } finally {
      setIsParsing(false);
    }
  };

  const handleUpdateDraft = <K extends keyof ParsedSpendDraft>(
    index: number,
    field: K,
    value: ParsedSpendDraft[K]
  ) => {
    setDrafts((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const next = { ...item, [field]: value };
        if (field === 'amount' && item.currency === baseCurrency) {
          next.amountInBase = Number(value) || 0;
        }
        return next;
      })
    );
  };

  const handleRemoveDraft = (index: number) => {
    setDrafts((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCommitDrafts = async () => {
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }
    if (drafts.length === 0) return;

    setErrorMsg(null);
    setIsSaving(true);
    try {
      await onSaveDrafts(drafts, rawText.trim(), true);
      setDrafts([]);
      setAiSummary(null);
      setRawText('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save entries.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequestSignIn();
      return;
    }

    const numericAmount = Number(manualAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setErrorMsg('Enter a valid positive amount.');
      return;
    }
    if (!manualMerchant.trim()) {
      setErrorMsg('Enter a merchant, employer, or source name.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const draft: ParsedSpendDraft = {
        entryType: manualType,
        merchant: manualMerchant.trim(),
        description: manualDescription.trim() || manualMerchant.trim(),
        amount: numericAmount,
        currency: manualCurrency,
        amountInBase: numericAmount,
        baseCurrency,
        category: manualCategory,
        spentDate: manualDate,
      };
      await onSaveDrafts(
        [draft],
        `${manualType}: ${manualMerchant.trim()} ${manualAmount} ${manualCurrency}`,
        false
      );
      setManualMerchant('');
      setManualDescription('');
      setManualAmount('');
      setManualDate(getTodayIsoDate());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const netDraftEffect = drafts.reduce((sum, item) => {
    const val = Number(item.amountInBase) || 0;
    return item.entryType === 'expense' ? sum - val : sum + val;
  }, 0);

  return (
    <section
      aria-label="Add transaction entry"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Log Expenses, Refunds & Income
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Type any mix of spends, refunds, cashbacks, or salary/income—SpendMate classifies, converts to {baseCurrency}, and categorizes everything.
          </p>
        </div>

        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg shrink-0" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'ai'}
            onClick={() => {
              setMode('ai');
              setErrorMsg(null);
              setShowManualFallbackAction(false);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'ai'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Text Convert
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            onClick={() => {
              setMode('manual');
              setErrorMsg(null);
              setShowManualFallbackAction(false);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'manual'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Manual Form
          </button>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {mode === 'ai' ? (
          <>
            <div className="space-y-3">
              <div className="relative">
                <label htmlFor="spend-natural-input" className="sr-only">
                  Natural-language transaction description
                </label>
                <textarea
                  id="spend-natural-input"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.RAW_INPUT_MAX}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      void handleConvertText();
                    }
                  }}
                  placeholder="e.g., Salary ₹85,000 credited, Zomato refund ₹340, and Blinkit groceries ₹640 yesterday"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-[#E57339] focus:outline-none focus:ring-2 focus:ring-[#E57339]/15 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Try sample:</span>
                  {EXAMPLE_PROMPTS.map((sample, idx) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => {
                        setRawText(sample);
                        void handleConvertText(sample);
                      }}
                      className="text-xs text-slate-600 hover:text-[#C2410C] hover:bg-amber-50/70 border border-slate-200 rounded-md px-2.5 py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Example {idx + 1}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {rawText.length}/{BLUEPRINT_LIMITS.RAW_INPUT_MAX}
                  </span>
                  {rawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawText('');
                        setDrafts([]);
                        setAiSummary(null);
                        setErrorMsg(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isParsing}
                    onClick={() => void handleConvertText()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isParsing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        Converting...
                      </>
                    ) : (
                      <>
                        Convert & Preview
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {drafts.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Parsed Entries ({drafts.length})
                    </h3>
                    {aiSummary && <p className="text-xs text-slate-500 mt-0.5">{aiSummary}</p>}
                  </div>
                  <div
                    className={`text-sm font-mono tabular-nums font-semibold ${
                      netDraftEffect >= 0 ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    Net effect: {netDraftEffect >= 0 ? '+' : '-'}
                    {formatMoney(Math.abs(netDraftEffect), baseCurrency)}
                  </div>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {drafts.map((draft, index) => (
                    <div
                      key={`${draft.merchant}-${index}`}
                      className="p-3.5 bg-slate-50/40 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                    >
                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-1">Type</label>
                        <select
                          value={draft.entryType}
                          onChange={(e) =>
                            handleUpdateDraft(index, 'entryType', e.target.value as EntryType)
                          }
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-[#E57339] focus:outline-none"
                        >
                          {ENTRY_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {ENTRY_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] text-slate-500 mb-1">
                          {draft.entryType === 'income' ? 'Source / Payer' : 'Merchant'}
                        </label>
                        <input
                          type="text"
                          value={draft.merchant}
                          maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                          onChange={(e) => handleUpdateDraft(index, 'merchant', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-[#E57339] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-1">Category</label>
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            handleUpdateDraft(index, 'category', e.target.value as SpendCategory)
                          }
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-[#E57339] focus:outline-none"
                        >
                          {SPEND_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-1">Date</label>
                        <input
                          type="date"
                          value={draft.spentDate}
                          onChange={(e) => handleUpdateDraft(index, 'spentDate', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-[#E57339] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Amount ({draft.currency})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={draft.amount}
                          onChange={(e) =>
                            handleUpdateDraft(index, 'amount', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-[#E57339] focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-1 flex md:justify-end pt-4 md:pt-0">
                        <button
                          type="button"
                          aria-label={`Remove ${draft.merchant}`}
                          onClick={() => handleRemoveDraft(index)}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      {(draft.description || draft.conversionNote || draft.currency !== baseCurrency) && (
                        <div className="md:col-span-12 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                          <span>{draft.description}</span>
                          {draft.currency !== baseCurrency && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-slate-700">
                                {formatMoney(draft.amountInBase, baseCurrency)}
                              </span>
                            </>
                          )}
                          {draft.conversionNote && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400">{draft.conversionNote}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDrafts([]);
                      setAiSummary(null);
                    }}
                    className="px-4 py-2 min-h-[40px] text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleCommitDrafts()}
                    className="inline-flex items-center gap-2 px-5 py-2 min-h-[40px] text-sm font-medium text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        Saving...
                      </>
                    ) : isAuthenticated ? (
                      <>
                        <Check className="w-4 h-4" aria-hidden="true" />
                        Save to Ledger
                      </>
                    ) : (
                      <>
                        Sign in with Google to Save
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={(e) => void handleManualSubmit(e)} className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-600 mr-1">Entry type:</span>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                {ENTRY_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleManualTypeChange(t)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      manualType === t
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ENTRY_TYPE_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-3">
                <label htmlFor="manual-merchant" className="block text-xs font-medium text-slate-700 mb-1">
                  {manualType === 'income' ? 'Payer / Source' : 'Merchant'}
                </label>
                <input
                  id="manual-merchant"
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                  value={manualMerchant}
                  onChange={(e) => setManualMerchant(e.target.value)}
                  placeholder={
                    manualType === 'income'
                      ? 'Company Payroll'
                      : manualType === 'refund'
                        ? 'Amazon India'
                        : 'Blinkit'
                  }
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="manual-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Note
                </label>
                <input
                  id="manual-desc"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.DESCRIPTION_MAX}
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder={
                    manualType === 'income'
                      ? 'Monthly salary credited'
                      : manualType === 'refund'
                        ? 'Returned item refund'
                        : 'Milk, vegetables & snacks'
                  }
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="manual-amount" className="block text-xs font-medium text-slate-700 mb-1">
                  Amount
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="manual-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={manualAmount}
                    onChange={(e) => setManualAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
                  />
                  <select
                    aria-label="Currency"
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value)}
                    className="px-2 py-2 min-h-[40px] text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 focus:border-[#E57339] focus:outline-none"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="manual-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="manual-category"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as SpendCategory)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
                >
                  {SPEND_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="manual-date" className="block text-xs font-medium text-slate-700 mb-1">
                  Date
                </label>
                <input
                  id="manual-date"
                  type="date"
                  required
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-[#E57339] focus:outline-none"
                />
              </div>

              <div className="md:col-span-12 flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  )}
                  {isAuthenticated ? `Add ${ENTRY_TYPE_LABELS[manualType]}` : 'Sign in to Add'}
                </button>
              </div>
            </div>
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className={`text-sm rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 border ${
              showManualFallbackAction
                ? 'text-amber-900 bg-amber-50 border-amber-200'
                : 'text-red-700 bg-red-50 border-red-200'
            }`}
          >
            <span>{errorMsg}</span>
            {showManualFallbackAction && mode === 'ai' && (
              <button
                type="button"
                onClick={() => {
                  setMode('manual');
                  setErrorMsg(null);
                  setShowManualFallbackAction(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Switch to Manual Form
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
