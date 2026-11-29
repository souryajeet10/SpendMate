import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Calendar,
  Download,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  Plus,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import { AiInsightsPanel } from './components/AiInsightsPanel';
import { BudgetSettingsModal } from './components/BudgetSettingsModal';
import { MonthlySpendChart } from './components/MonthlySpendChart';
import { OverviewBanner } from './components/OverviewBanner';
import { RecentTransactionsCard } from './components/RecentTransactionsCard';
import { SpendDonutChart } from './components/SpendDonutChart';
import { SpendEntryComposer } from './components/SpendEntryComposer';
import { SpendLedgerTable } from './components/SpendLedgerTable';
import { SpendMateLogo } from './components/SpendMateLogo';
import {
  ENTRY_TYPE_LABELS,
  formatMoney,
  type EntryType,
  type SpendCategory,
} from './lib/categories';
import { auth, googleProvider } from './lib/firebase';
import {
  createSpendsBatch,
  deleteSpendEntry,
  ensureUserProfile,
  getTodayIsoDate,
  subscribeSpends,
  subscribeUserProfile,
  updateSpendEntry,
  updateUserPreferences,
  type ParsedSpendDraft,
  type SpendEntry,
  type UserProfile,
} from './lib/spendService';

type ActiveTab = 'dashboard' | 'add' | 'transactions' | 'insights';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Dashboard',
  add: 'Add Expense',
  transactions: 'All Transactions',
  insights: 'AI Insights',
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [spends, setSpends] = useState<SpendEntry[]>([]);
  const [isLoadingSpends, setIsLoadingSpends] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getTodayIsoDate().slice(0, 7));
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (firestoreError) {
    throw firestoreError;
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setSpends([]);
        setIsLoadingSpends(false);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let active = true;
    let unsubProfile: (() => void) | null = null;
    let unsubSpends: (() => void) | null = null;

    setIsLoadingSpends(true);

    ensureUserProfile(user)
      .then((initialProfile) => {
        if (!active) return;
        setProfile(initialProfile);

        unsubProfile = subscribeUserProfile(
          user.uid,
          (nextProfile) => {
            if (active && nextProfile) setProfile(nextProfile);
          },
          (err) => {
            if (active) setFirestoreError(err);
          }
        );

        unsubSpends = subscribeSpends(
          user.uid,
          (entries) => {
            if (active) {
              setSpends(entries);
              setIsLoadingSpends(false);
              if (
                entries.length === 0 &&
                initialProfile.baseCurrency === 'USD' &&
                initialProfile.monthlyBudget === 2500
              ) {
                void updateUserPreferences(user.uid, {
                  displayName: initialProfile.displayName,
                  baseCurrency: 'INR',
                  monthlyBudget: 25000,
                });
              }
            }
          },
          (err) => {
            if (active) setFirestoreError(err);
          }
        );
      })
      .catch((err) => {
        if (active) {
          setFirestoreError(err instanceof Error ? err : new Error(String(err)));
        }
      });

    return () => {
      active = false;
      if (unsubProfile) unsubProfile();
      if (unsubSpends) unsubSpends();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const handleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in could not complete.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const baseCurrency = profile?.baseCurrency || 'INR';
  const monthlyBudget = profile?.monthlyBudget ?? 25000;
  const currentMonthKey = getTodayIsoDate().slice(0, 7);

  const dashboardMetrics = useMemo(() => {
    let grossExpenseAll = 0;
    let totalRefundAll = 0;
    let totalIncomeAll = 0;
    let monthGrossExpense = 0;
    let monthRefund = 0;
    let monthCount = 0;

    const catMap = new Map<SpendCategory, number>();
    for (const s of spends) {
      const type = s.entryType || 'expense';
      const inCurrentMonth = s.spentDate.startsWith(currentMonthKey);
      if (inCurrentMonth) monthCount += 1;

      if (type === 'income') {
        totalIncomeAll += s.amountInBase;
      } else if (type === 'refund') {
        totalRefundAll += s.amountInBase;
        if (inCurrentMonth) monthRefund += s.amountInBase;
        catMap.set(s.category, (catMap.get(s.category) ?? 0) - s.amountInBase);
      } else {
        grossExpenseAll += s.amountInBase;
        if (inCurrentMonth) monthGrossExpense += s.amountInBase;
        catMap.set(s.category, (catMap.get(s.category) ?? 0) + s.amountInBase);
      }
    }

    const netSpendAll = Math.max(grossExpenseAll - totalRefundAll, 0);
    const thisMonthNetSpend = Math.max(monthGrossExpense - monthRefund, 0);
    const netCashflowAll = totalIncomeAll - (grossExpenseAll - totalRefundAll);

    let topCategory: { name: SpendCategory; total: number } | null = null;
    for (const [name, total] of catMap.entries()) {
      if (total > 0 && (!topCategory || total > topCategory.total)) {
        topCategory = { name, total };
      }
    }

    return {
      netSpendAll,
      totalRefundAll,
      totalIncomeAll,
      netCashflowAll,
      thisMonthNetSpend,
      monthRefund,
      totalCount: spends.length,
      monthCount,
      topCategory,
    };
  }, [spends, currentMonthKey]);

  const handleSaveDrafts = async (
    drafts: ParsedSpendDraft[],
    rawInput: string,
    aiParsed: boolean
  ) => {
    if (!user) return;
    await createSpendsBatch(user.uid, drafts, rawInput, aiParsed);
    const firstDateMonth = drafts[0]?.spentDate?.slice(0, 7);
    if (firstDateMonth && selectedMonth !== 'all' && firstDateMonth !== selectedMonth) {
      setSelectedMonth(firstDateMonth);
    }
    setToastMessage(
      `Saved ${drafts.length} ${drafts.length === 1 ? 'spend entry' : 'spend entries'} to your ledger.`
    );
    setActiveTab('dashboard');
  };

  const handleUpdateSpend = async (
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
  ) => {
    if (!user) return;
    await updateSpendEntry(user.uid, existing, updates);
    setToastMessage('Entry updated.');
  };

  const handleDeleteSpend = async (spendId: string) => {
    if (!user) return;
    await deleteSpendEntry(user.uid, spendId);
    setToastMessage('Entry deleted.');
  };

  const handleSavePreferences = async (updates: {
    displayName: string;
    baseCurrency: string;
    monthlyBudget: number;
  }) => {
    if (!user) return;
    await updateUserPreferences(user.uid, updates);
    setToastMessage('Preferences saved.');
  };

  const handleExportAllCsv = () => {
    if (spends.length === 0) {
      setToastMessage('Add at least one entry before exporting.');
      return;
    }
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
    const rows = spends.map((s) =>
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
    link.download = `spendmate-ledger-${getTodayIsoDate()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const formattedToday = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const currentMonthLabel = new Date().toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const userInitials = useMemo(() => {
    const name = profile?.displayName || user?.displayName || user?.email || 'SM';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }, [profile, user]);

  const navigateTo = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutGrid className="w-4 h-4" aria-hidden="true" /> },
    { id: 'add', label: 'Add Expense', icon: <Plus className="w-4 h-4" aria-hidden="true" /> },
    {
      id: 'transactions',
      label: 'All Transactions',
      icon: <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />,
    },
    { id: 'insights', label: 'AI Insights', icon: <BarChart3 className="w-4 h-4" aria-hidden="true" /> },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-7 overflow-y-auto">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SpendMateLogo size={34} />
              <span>SpendMate</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Workspace Nav */}
          <div className="space-y-2">
            <div className="px-3 text-[11px] font-semibold tracking-wide text-slate-400">
              Workspace
            </div>
            <nav aria-label="Workspace navigation" className="space-y-1">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-amber-50/90 text-[#B45309] border border-amber-200/80'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <span className={isActive ? 'text-[#C2410C]' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Your Data Section */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="px-3 text-[11px] font-semibold tracking-wide text-slate-400">
              Your Data
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleExportAllCsv}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Export expenses</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  if (user) {
                    setShowSettingsModal(true);
                  } else {
                    void handleSignIn();
                  }
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Budget & Currency</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom MateOne Info Card */}
        <div className="p-4 space-y-3 border-t border-slate-100">
          <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-4 space-y-1">
            <div className="text-xs font-semibold text-slate-900">A smarter way to spend.</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Type plain text in INR or any currency—SpendMate converts and categorizes every entry.
            </p>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb & Primary Action Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigateTo('dashboard')}
              className="lg:hidden inline-flex items-center gap-2 font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SpendMateLogo size={28} />
              <span>SpendMate</span>
            </button>

            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap truncate">
              <span>Workspace</span>
              <span aria-hidden="true">&gt;</span>
              <span className="font-medium text-slate-900">{TAB_LABELS[activeTab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-500">
              {formattedToday}
            </span>

            <button
              type="button"
              onClick={() => navigateTo('add')}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add expense
            </button>

            {!authReady ? (
              <div className="w-9 h-9 rounded-full bg-slate-100" />
            ) : user ? (
              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                title={`${profile?.displayName || user.email} · Settings`}
                className="w-9 h-9 rounded-full bg-amber-100 border border-amber-200 text-[#9A3412] text-xs font-bold flex items-center justify-center shrink-0 hover:bg-amber-200/70 transition-colors cursor-pointer"
              >
                {userInitials}
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-[#9A3412] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSigningIn && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                Sign in
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
          {authError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3"
            >
              {authError}
            </div>
          )}

          {toastMessage && (
            <div
              role="status"
              className="bg-slate-900 text-white text-xs font-medium rounded-xl px-4 py-3 flex items-center justify-between"
            >
              <span>{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-slate-300 hover:text-white ml-4 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {!authReady ? (
            <div className="py-24 flex items-center justify-center">
              <Loader2 className="w-6 h-6 text-[#C2410C] animate-spin" aria-label="Loading SpendMate" />
            </div>
          ) : !user ? (
            /* Signed-Out Mode: Clean Welcome + Live AI Parser */
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">Your money, made simple</p>
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900 mt-1">
                    Overview.
                  </h1>
                  <p className="text-sm text-slate-500 mt-1">
                    A fresh perspective on your everyday INR spending.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void handleSignIn()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-medium text-white bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  Continue with Google to Save Spends
                </button>
              </div>

              <OverviewBanner
                onQuickAdd={() => navigateTo('add')}
                onExploreInsights={() => void handleSignIn()}
              />

              <SpendEntryComposer
                baseCurrency="INR"
                isAuthenticated={false}
                onSaveDrafts={handleSaveDrafts}
                onRequestSignIn={() => void handleSignIn()}
              />
            </div>
          ) : activeTab === 'dashboard' ? (
            /* Signed-In Dashboard Overview */
            <div className="space-y-6">
              <div>
                <p className="text-xs font-medium text-slate-500">Your money, made simple</p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 mt-1">
                  Overview.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  A fresh perspective on your everyday spending.
                </p>
              </div>

              <OverviewBanner
                onQuickAdd={() => navigateTo('add')}
                onExploreInsights={() => navigateTo('insights')}
              />

              {/* 4-Card KPI Row */}
              <section
                aria-label="Key financial metrics"
                className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5"
              >
                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Net spent</span>
                    <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-100 flex items-center justify-center text-[#C2410C]">
                      <Wallet className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatMoney(dashboardMetrics.netSpendAll, baseCurrency)}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">
                      {dashboardMetrics.totalRefundAll > 0
                        ? `${formatMoney(dashboardMetrics.totalRefundAll, baseCurrency)} refunded`
                        : `${dashboardMetrics.totalCount} total transactions`}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">This month</span>
                    <span className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-700">
                      <Calendar className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatMoney(dashboardMetrics.thisMonthNetSpend, baseCurrency)}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 tabular-nums">
                      {currentMonthLabel} · {dashboardMetrics.monthCount} entries
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Total income</span>
                    <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700">
                      <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                      {formatMoney(dashboardMetrics.totalIncomeAll, baseCurrency)}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      Net balance: {dashboardMetrics.netCashflowAll >= 0 ? '+' : '-'}
                      {formatMoney(Math.abs(dashboardMetrics.netCashflowAll), baseCurrency)}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">Top spend category</span>
                    <span className="w-8 h-8 rounded-lg bg-orange-50 border border-orange-100 flex items-center justify-center text-[#E57339]">
                      <Award className="w-4 h-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div>
                    <div className="text-xl font-bold text-slate-900 truncate">
                      {dashboardMetrics.topCategory ? dashboardMetrics.topCategory.name : 'None yet'}
                    </div>
                    <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      {dashboardMetrics.topCategory
                        ? `${formatMoney(dashboardMetrics.topCategory.total, baseCurrency)} net spend`
                        : 'Log an entry to begin'}
                    </div>
                  </div>
                </div>
              </section>

              {/* 2-Column Charts Row */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                <SpendDonutChart
                  spends={spends}
                  baseCurrency={baseCurrency}
                  currentMonthKey={currentMonthKey}
                  selectedCategory={selectedCategory}
                  onSelectCategory={(cat) => {
                    setSelectedCategory(cat);
                    if (cat !== 'all') {
                      setActiveTab('transactions');
                    }
                  }}
                />
                <MonthlySpendChart spends={spends} baseCurrency={baseCurrency} />
              </div>

              {/* Recent Transactions */}
              <RecentTransactionsCard
                spends={spends}
                baseCurrency={baseCurrency}
                isLoading={isLoadingSpends}
                onViewAll={() => navigateTo('transactions')}
                onAddExpense={() => navigateTo('add')}
              />
            </div>
          ) : activeTab === 'add' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-medium text-slate-500">AI spend converter</p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 mt-1">
                  Add expense.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Enter natural text in INR or foreign currency—SpendMate converts and categorizes every item.
                </p>
              </div>

              <SpendEntryComposer
                baseCurrency={baseCurrency}
                isAuthenticated={true}
                onSaveDrafts={handleSaveDrafts}
                onRequestSignIn={() => void handleSignIn()}
              />
            </div>
          ) : activeTab === 'transactions' ? (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-medium text-slate-500">Full expense history</p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 mt-1">
                  All transactions.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Search, filter by month or category, edit details inline, or export CSV.
                </p>
              </div>

              <SpendLedgerTable
                spends={spends}
                baseCurrency={baseCurrency}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                selectedCategory={selectedCategory}
                onChangeCategory={setSelectedCategory}
                onUpdateSpend={handleUpdateSpend}
                onDeleteSpend={handleDeleteSpend}
                isLoading={isLoadingSpends}
              />
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="text-xs font-medium text-slate-500">Monthly budget & patterns</p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 mt-1">
                  AI insights.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Analyze your spending distribution and monitor your monthly {baseCurrency} budget target.
                </p>
              </div>

              <AiInsightsPanel
                spends={spends}
                baseCurrency={baseCurrency}
                monthlyBudget={monthlyBudget}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                onOpenBudgetSettings={() => setShowSettingsModal(true)}
              />
            </div>
          )}
        </main>
      </div>

      {showSettingsModal && profile && (
        <BudgetSettingsModal
          profile={profile}
          onClose={() => setShowSettingsModal(false)}
          onSave={handleSavePreferences}
        />
      )}
    </div>
  );
}
