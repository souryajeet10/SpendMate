import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  Keyboard,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';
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
  onBackToHistory?: () => void;
}

interface QuickExampleItem {
  label: string;
  prompt: string;
  tint: string;
  icon: React.ReactNode;
}

const QUICK_EXAMPLES_BY_TYPE: Record<EntryType, QuickExampleItem[]> = {
  expense: [
    {
      label: 'Zomato ₹340',
      prompt: 'Zomato dinner ₹340 today',
      tint: 'bg-orange-50/90 hover:bg-orange-100/80 border-orange-200/80 text-[#9A3412]',
      icon: <Utensils className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />,
    },
    {
      label: 'Blinkit ₹640',
      prompt: 'Blinkit groceries ₹640 today',
      tint: 'bg-emerald-50/90 hover:bg-emerald-100/80 border-emerald-200/80 text-emerald-900',
      icon: <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />,
    },
    {
      label: 'Electricity Bill ₹1200',
      prompt: 'Electricity bill ₹1,200 paid today',
      tint: 'bg-sky-50/90 hover:bg-sky-100/80 border-sky-200/80 text-sky-900',
      icon: <Zap className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />,
    },
    {
      label: 'Petrol ₹1500',
      prompt: 'Petrol refill ₹1,500 today',
      tint: 'bg-amber-50/90 hover:bg-amber-100/80 border-amber-200/80 text-amber-900',
      icon: <Car className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />,
    },
  ],
  refund: [
    {
      label: 'Zomato refund ₹340',
      prompt: 'Zomato order refund ₹340 received today',
      tint: 'bg-sky-50/90 hover:bg-sky-100/80 border-sky-200/80 text-sky-900',
      icon: <RefreshCw className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />,
    },
    {
      label: 'Amazon return ₹1299',
      prompt: 'Amazon return refund ₹1,299 credited',
      tint: 'bg-orange-50/90 hover:bg-orange-100/80 border-orange-200/80 text-[#9A3412]',
      icon: <ShoppingBag className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />,
    },
    {
      label: 'UPI cashback ₹150',
      prompt: 'UPI cashback ₹150 received today',
      tint: 'bg-emerald-50/90 hover:bg-emerald-100/80 border-emerald-200/80 text-emerald-900',
      icon: <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />,
    },
    {
      label: 'Ticket refund ₹2400',
      prompt: 'Train ticket cancellation refund ₹2,400',
      tint: 'bg-amber-50/90 hover:bg-amber-100/80 border-amber-200/80 text-amber-900',
      icon: <Car className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />,
    },
  ],
  income: [
    {
      label: 'Salary ₹85,000',
      prompt: 'Monthly salary ₹85,000 credited today',
      tint: 'bg-emerald-50/90 hover:bg-emerald-100/80 border-emerald-200/80 text-emerald-900',
      icon: <Download className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />,
    },
    {
      label: 'Freelance ₹18,500',
      prompt: 'Freelance client paid ₹18,500 yesterday',
      tint: 'bg-orange-50/90 hover:bg-orange-100/80 border-orange-200/80 text-[#9A3412]',
      icon: <TrendingUp className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />,
    },
    {
      label: 'Dividend ₹2,400',
      prompt: 'Stock dividend ₹2,400 credited',
      tint: 'bg-sky-50/90 hover:bg-sky-100/80 border-sky-200/80 text-sky-900',
      icon: <Sparkles className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />,
    },
    {
      label: 'Bonus ₹12,000',
      prompt: 'Performance bonus ₹12,000 received',
      tint: 'bg-amber-50/90 hover:bg-amber-100/80 border-amber-200/80 text-amber-900',
      icon: <Wallet className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />,
    },
  ],
};

const PLACEHOLDERS_BY_TYPE: Record<EntryType, string> = {
  expense: 'e.g. Salary ₹85,000 credited, Zomato refund ₹340, and Blinkit groceries ₹640 yesterday',
  refund: 'e.g. Zomato refund ₹340, Amazon return ₹1,299 credited yesterday',
  income: 'e.g. Salary ₹85,000 credited, freelance project ₹18,500 received',
};

export const SpendEntryComposer: React.FC<SpendEntryComposerProps> = ({
  baseCurrency,
  isAuthenticated,
  onSaveDrafts,
  onRequestSignIn,
  onBackToHistory,
}) => {
  const [selectedIntent, setSelectedIntent] = useState<EntryType>('expense');
  const [rawText, setRawText] = useState('');
  const [showAdvancedManual, setShowAdvancedManual] = useState(false);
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

  const syncTypeDefaults = (nextType: EntryType) => {
    setSelectedIntent(nextType);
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
            : 'The AI parser is temporarily unavailable. Please try again or use Advanced Options below.'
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

  const quickExamples = QUICK_EXAMPLES_BY_TYPE[selectedIntent];

  return (
    <div className="space-y-6">
      {/* Warm Peach Add Expense Hero Banner */}
      <section
        aria-label="Add transaction header"
        className="relative overflow-hidden rounded-[28px] border border-orange-200/70 bg-gradient-to-br from-[#FFF9F2] via-[#FFF0E0] to-[#FFE1C6] px-6 py-6 sm:px-8 sm:py-7 shadow-[0_14px_34px_-16px_rgba(234,88,12,0.18)]"
      >
        <div
          className="pointer-events-none absolute -right-12 -bottom-16 w-72 h-72 rounded-full bg-gradient-to-tr from-[#FDBA74]/35 to-[#FEF3C7]/35"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            {onBackToHistory && (
              <button
                type="button"
                onClick={onBackToHistory}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white border border-orange-200/70 text-xs font-semibold text-[#9A3412] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <Wallet className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>All Expenses</span>
              </button>
            )}

            <div>
              <h1 className="text-2xl sm:text-4xl font-bold font-display tracking-tight text-slate-900">
                Add Expense
              </h1>
              <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                Enter your text in {baseCurrency} or select from suggested examples — SpendMate converts and categorizes everything.
              </p>
            </div>
          </div>

          {/* Warm Orange Wallet + Rupee Coin Graphic */}
          <div className="hidden sm:block shrink-0 select-none" aria-hidden="true">
            <svg
              className="w-36 h-28 drop-shadow-[0_12px_20px_rgba(234,88,12,0.22)]"
              viewBox="0 0 150 125"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <linearGradient id="addWallet" x1="25" y1="42" x2="120" y2="112" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#FBBF24" />
                  <stop offset="55%" stopColor="#FB923C" />
                  <stop offset="100%" stopColor="#EA580C" />
                </linearGradient>
                <linearGradient id="addCoin" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FDE047" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>
              {/* Spark lines */}
              <line x1="124" y1="22" x2="134" y2="14" stroke="#EA580C" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="128" y1="31" x2="140" y2="30" stroke="#F97316" strokeWidth="2.5" strokeLinecap="round" />
              {/* Rupee Coin */}
              <circle cx="96" cy="36" r="20" fill="url(#addCoin)" stroke="#FEF08A" strokeWidth="2" />
              <text
                x="96"
                y="43"
                textAnchor="middle"
                fill="#B45309"
                fontSize="20"
                fontWeight="700"
                fontFamily="sans-serif"
              >
                ₹
              </text>
              {/* Back Flap */}
              <rect
                x="28"
                y="46"
                width="88"
                height="58"
                rx="16"
                transform="rotate(-8 28 46)"
                fill="#C2410C"
              />
              {/* Front Wallet */}
              <rect
                x="24"
                y="52"
                width="92"
                height="62"
                rx="16"
                transform="rotate(-8 24 52)"
                fill="url(#addWallet)"
                stroke="#FED7AA"
                strokeWidth="1.5"
              />
              {/* Strap & Snap */}
              <rect
                x="88"
                y="67"
                width="32"
                height="22"
                rx="11"
                transform="rotate(-8 88 67)"
                fill="#FDBA74"
                stroke="#EA580C"
                strokeWidth="1.2"
              />
              <circle cx="99" cy="79" r="5" fill="#FFFFFF" />
            </svg>
          </div>
        </div>
      </section>

      {/* Main Composer Card */}
      <section
        aria-label="Add transaction entry"
        className="bg-white border border-orange-100/90 rounded-[24px] p-5 sm:p-7 shadow-[0_10px_30px_-14px_rgba(234,88,12,0.14)] space-y-6"
      >
        {/* Card Header */}
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FFF3DF] border border-orange-200/70 flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5 text-[#EA580C]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold font-display tracking-tight text-slate-900">
              Log Expenses, Refunds & Income
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5 leading-relaxed">
              Type any mix of expenses, refunds, cashbacks, or salary/income — SpendMate classifies, converts to {baseCurrency}, and categorizes everything.
            </p>
          </div>
        </div>

        {/* 3-Tab Entry Intent Switcher */}
        <div
          role="tablist"
          aria-label="Entry intent"
          className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-[#FFF6EB] border border-orange-100"
        >
          {(
            [
              {
                id: 'expense',
                label: 'Add Expense',
                icon: <Wallet className="w-4 h-4" aria-hidden="true" />,
              },
              {
                id: 'refund',
                label: 'Add Refund',
                icon: <RefreshCw className="w-4 h-4" aria-hidden="true" />,
              },
              {
                id: 'income',
                label: 'Add Income',
                icon: <Download className="w-4 h-4" aria-hidden="true" />,
              },
            ] as const
          ).map((tab) => {
            const active = selectedIntent === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => syncTypeDefaults(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#FB923C] to-[#EA580C] text-white shadow-[0_6px_14px_-4px_rgba(234,88,12,0.4)]'
                    : 'text-slate-600 hover:text-[#9A3412] hover:bg-white/70'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Natural Text Input Box */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-orange-200/80 bg-[#FFFDFB] focus-within:bg-white focus-within:border-[#EA580C] focus-within:ring-2 focus-within:ring-[#FB923C]/20 transition-all p-4 space-y-2">
            <div className="flex items-start gap-3">
              <Sparkles className="w-4 h-4 text-[#EA580C] mt-1 shrink-0" aria-hidden="true" />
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
                placeholder={PLACEHOLDERS_BY_TYPE[selectedIntent]}
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {rawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawText('');
                      setDrafts([]);
                      setAiSummary(null);
                      setErrorMsg(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 rounded-lg hover:bg-orange-50 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-slate-500 font-medium">
                  <Keyboard className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>Ctrl + Enter</span>
                </span>
                <span aria-hidden="true" className="text-slate-300">|</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {rawText.length} / {BLUEPRINT_LIMITS.RAW_INPUT_MAX}
                </span>
              </div>
            </div>
          </div>

          {/* Quick Examples */}
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
              <Lightbulb className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
              <span>Quick Examples</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {quickExamples.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  disabled={isParsing}
                  onClick={() => {
                    setRawText(example.prompt);
                    void handleConvertText(example.prompt);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${example.tint}`}
                >
                  {example.icon}
                  <span>{example.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="pt-4 border-t border-orange-100/80 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            aria-expanded={showAdvancedManual}
            onClick={() => {
              setShowAdvancedManual((prev) => !prev);
              setErrorMsg(null);
              setShowManualFallbackAction(false);
            }}
            className="inline-flex items-center gap-2 px-3 py-2 min-h-[38px] rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#C2410C] hover:bg-orange-50/60 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4 text-slate-500" aria-hidden="true" />
            <span>{showAdvancedManual ? 'Hide Manual Form' : 'Advanced Options'}</span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform ${
                showAdvancedManual ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          <div className="flex items-center gap-4 ml-auto">
            <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-400">
              {rawText.length} / {BLUEPRINT_LIMITS.RAW_INPUT_MAX}
            </span>
            <button
              type="button"
              disabled={isParsing}
              onClick={() => void handleConvertText()}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] hover:from-[#F97316] hover:to-[#C2410C] disabled:opacity-60 rounded-xl shadow-[0_8px_18px_-4px_rgba(234,88,12,0.4)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isParsing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Converting...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  Convert & Preview
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div
            role="alert"
            className={`text-sm rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border ${
              showManualFallbackAction
                ? 'text-amber-900 bg-amber-50 border-amber-200'
                : 'text-red-700 bg-red-50 border-red-200'
            }`}
          >
            <span>{errorMsg}</span>
            {showManualFallbackAction && !showAdvancedManual && (
              <button
                type="button"
                onClick={() => {
                  setShowAdvancedManual(true);
                  setErrorMsg(null);
                  setShowManualFallbackAction(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-[#C2410C] rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Switch to Manual Form
              </button>
            )}
          </div>
        )}

        {/* Parsed Entries Preview */}
        {drafts.length > 0 && (
          <div className="pt-5 border-t border-orange-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Parsed Entries ({drafts.length})
                </h3>
                {aiSummary && <p className="text-xs text-slate-500 mt-0.5">{aiSummary}</p>}
              </div>
              <div
                className={`text-sm font-mono tabular-nums font-bold ${
                  netDraftEffect >= 0 ? 'text-emerald-700' : 'text-slate-900'
                }`}
              >
                Net effect: {netDraftEffect >= 0 ? '+' : '-'}
                {formatMoney(Math.abs(netDraftEffect), baseCurrency)}
              </div>
            </div>

            <div className="divide-y divide-orange-100/80 border border-orange-200/70 rounded-2xl overflow-hidden">
              {drafts.map((draft, index) => (
                <div
                  key={`${draft.merchant}-${index}`}
                  className="p-4 bg-[#FFFDFB] grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Type</label>
                    <select
                      value={draft.entryType}
                      onChange={(e) =>
                        handleUpdateDraft(index, 'entryType', e.target.value as EntryType)
                      }
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#EA580C] focus:outline-none"
                    >
                      {ENTRY_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {ENTRY_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      {draft.entryType === 'income' ? 'Source / Payer' : 'Merchant'}
                    </label>
                    <input
                      type="text"
                      value={draft.merchant}
                      maxLength={BLUEPRINT_LIMITS.MERCHANT_MAX}
                      onChange={(e) => handleUpdateDraft(index, 'merchant', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#EA580C] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Category</label>
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        handleUpdateDraft(index, 'category', e.target.value as SpendCategory)
                      }
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:border-[#EA580C] focus:outline-none"
                    >
                      {SPEND_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Date</label>
                    <input
                      type="date"
                      value={draft.spentDate}
                      onChange={(e) => handleUpdateDraft(index, 'spentDate', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:border-[#EA580C] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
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
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:border-[#EA580C] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-1 flex md:justify-end pt-4 md:pt-0">
                    <button
                      type="button"
                      aria-label={`Remove ${draft.merchant}`}
                      onClick={() => handleRemoveDraft(index)}
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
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
                className="px-4 py-2 min-h-[40px] text-sm font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleCommitDrafts()}
                className="inline-flex items-center gap-2 px-5 py-2 min-h-[40px] text-sm font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] hover:from-[#F97316] hover:to-[#C2410C] disabled:opacity-60 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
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

        {/* Advanced Options: Manual Entry Form */}
        {showAdvancedManual && (
          <form
            onSubmit={(e) => void handleManualSubmit(e)}
            className="pt-5 border-t border-orange-100 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Manual Entry Form</h3>
                <p className="text-xs text-slate-500">
                  Log an individual expense, refund, or income entry directly with custom fields.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-[#FFF6EB] border border-orange-100 rounded-xl">
                {ENTRY_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => syncTypeDefaults(t)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      manualType === t
                        ? 'bg-white text-[#C2410C] shadow-xs'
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
                <label htmlFor="manual-merchant" className="block text-xs font-semibold text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-xl focus:border-[#EA580C] focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="manual-desc" className="block text-xs font-semibold text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-xl focus:border-[#EA580C] focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="manual-amount" className="block text-xs font-semibold text-slate-700 mb-1">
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
                    className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-xl focus:border-[#EA580C] focus:outline-none"
                  />
                  <select
                    aria-label="Currency"
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value)}
                    className="px-2 py-2 min-h-[40px] text-xs font-mono border border-slate-200 rounded-xl bg-slate-50 focus:border-[#EA580C] focus:outline-none"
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
                <label htmlFor="manual-category" className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="manual-category"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as SpendCategory)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm border border-slate-200 rounded-xl focus:border-[#EA580C] focus:outline-none"
                >
                  {SPEND_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="manual-date" className="block text-xs font-semibold text-slate-700 mb-1">
                  Date
                </label>
                <input
                  id="manual-date"
                  type="date"
                  required
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full px-3 py-2 min-h-[40px] text-sm font-mono tabular-nums border border-slate-200 rounded-xl focus:border-[#EA580C] focus:outline-none"
                />
              </div>

              <div className="md:col-span-12 flex justify-end">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[40px] text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
      </section>
    </div>
  );
};
