import React, { useState } from 'react';
import { ArrowRight, Check, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  formatMoney,
  SPEND_CATEGORIES,
  SUPPORTED_CURRENCIES,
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
  'Chai & poha ₹120, Auto to metro ₹85, and Blinkit groceries ₹640',
  'Zomato dinner ₹480 yesterday and Swiggy Instamart ₹310',
  'JioFiber ₹999, Spotify ₹119, and $15 SaaS tool',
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
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ParsedSpendDraft[]>([]);

  // Manual entry state
  const [manualMerchant, setManualMerchant] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualCurrency, setManualCurrency] = useState(baseCurrency);
  const [manualCategory, setManualCategory] = useState<SpendCategory>('Food & Dining');
  const [manualDate, setManualDate] = useState(getTodayIsoDate());

  const handleConvertText = async (inputOverride?: string) => {
    const textToParse = (inputOverride ?? rawText).trim();
    if (!textToParse) {
      setErrorMsg('Enter a spend note like "Chai ₹60 and metro ₹40" to convert.');
      return;
    }

    setErrorMsg(null);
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

      const data = (await response.json()) as {
        items?: ParsedSpendDraft[];
        overallSummary?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || 'Could not convert your spend text.');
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
      setAiSummary(data.overallSummary || `Ready to log ${items.length} spend item(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse spend text.');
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
      setErrorMsg(err instanceof Error ? err.message : 'Could not save spend entries.');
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
      setErrorMsg('Enter a merchant or payee name.');
      return;
    }

    setErrorMsg(null);
    setIsSaving(true);
    try {
      const draft: ParsedSpendDraft = {
        merchant: manualMerchant.trim(),
        description: manualDescription.trim() || manualMerchant.trim(),
        amount: numericAmount,
        currency: manualCurrency,
        amountInBase: numericAmount,
        baseCurrency,
        category: manualCategory,
        spentDate: manualDate,
      };
      await onSaveDrafts([draft], `${manualMerchant.trim()} ${manualAmount} ${manualCurrency}`, false);
      setManualMerchant('');
      setManualDescription('');
      setManualAmount('');
      setManualDate(getTodayIsoDate());
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save spend entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const totalDraftBase = drafts.reduce((sum, item) => sum + (Number(item.amountInBase) || 0), 0);

  return (
    <section
      aria-label="Add spend entry"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Log Spend from Plain Text
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Write naturally—Spend Mate extracts amounts, converts currencies into {baseCurrency}, and categorizes each item.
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
                  Natural-language spend description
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
                  placeholder="e.g., Swiggy lunch ₹340, Rapido ride ₹95, and DMart groceries ₹1,450 yesterday"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15 resize-none"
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
                      className="text-xs text-slate-600 hover:text-emerald-700 hover:bg-emerald-50/60 border border-slate-200 rounded-md px-2.5 py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                    <h2 className="text-sm font-semibold text-slate-900">
                      Parsed Entries ({drafts.length})
                    </h2>
                    {aiSummary && <p className="text-xs text-slate-500 mt-0.5">{aiSummary}</p>}
                  </div>
                  <div className="text-sm font-mono tabular-nums text-slate-900 font-semibold">
                    Total: {formatMoney(totalDraftBase, baseCurrency)}
                  </div>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {drafts.map((draft, index) => (
                    <div
                      key={`${draft.merchant}-${index}`}
                      className="p-3.5 bg-slate-50/40 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                    >
                      <div className="md:col-span-3">
                        <label className="block text-[11px] text-slate-500 mb-1">Merchant</label>
                        <input
                          type="text"
                          value={draft.merchant}
                          maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                          onChange={(e) => handleUpdateDraft(index, 'merchant', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-emerald-600 focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] text-slate-500 mb-1">Category</label>
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            handleUpdateDraft(index, 'category', e.target.value as SpendCategory)
                          }
                          className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:border-emerald-600 focus:outline-none"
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
                          className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-emerald-600 focus:outline-none"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[11px] text-slate-500 mb-1">
                          Amount ({draft.currency})
                          {draft.currency !== baseCurrency && (
                            <span className="text-slate-400">
                              {' '}
                              · {formatMoney(draft.amountInBase, baseCurrency)}
                            </span>
                          )}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={draft.amount}
                            onChange={(e) =>
                              handleUpdateDraft(index, 'amount', parseFloat(e.target.value) || 0)
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-md focus:border-emerald-600 focus:outline-none"
                          />
                        </div>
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

                      {(draft.description || draft.conversionNote) && (
                        <div className="md:col-span-12 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                          <span>{draft.description}</span>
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
                    className="inline-flex items-center gap-2 px-5 py-2 min-h-[40px] text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          <form onSubmit={(e) => void handleManualSubmit(e)} className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-3">
              <label htmlFor="manual-merchant" className="block text-xs font-medium text-slate-700 mb-1">
                Merchant
              </label>
              <input
                id="manual-merchant"
                type="text"
                required
                maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                value={manualMerchant}
                onChange={(e) => setManualMerchant(e.target.value)}
                placeholder="Blinkit"
                className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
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
                placeholder="Milk, vegetables & snacks"
                className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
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
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
                />
                <select
                  aria-label="Currency"
                  value={manualCurrency}
                  onChange={(e) => setManualCurrency(e.target.value)}
                  className="px-2 py-2 min-h-[40px] text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 focus:border-emerald-600 focus:outline-none"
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
                className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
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
                className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-12 flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plus className="w-4 h-4" aria-hidden="true" />
                )}
                {isAuthenticated ? 'Add Spend Entry' : 'Sign in to Add'}
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3"
          >
            {errorMsg}
          </div>
        )}
      </div>
    </section>
  );
};
