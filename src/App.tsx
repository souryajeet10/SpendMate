import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  Download,
  History,
  Home,
  Loader2,
  LogOut,
  Plus,
  SlidersHorizontal,
  User as UserIcon,
} from 'lucide-react';
import { AiInsightsPanel } from './components/AiInsightsPanel';
import { BudgetSettingsModal } from './components/BudgetSettingsModal';
import { HomeDashboard } from './components/HomeDashboard';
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

type ActiveTab = 'dashboard' | 'add' | 'transactions' | 'insights' | 'profile';

const TAB_LABELS: Record<ActiveTab, string> = {
  dashboard: 'Home',
  add: 'Add Expense',
  transactions: 'History',
  insights: 'Analytics',
  profile: 'Profile',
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
      `Saved ${drafts.length} ${drafts.length === 1 ? 'entry' : 'entries'} to your ledger.`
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBudgetModal = () => {
    if (user && profile) {
      setShowSettingsModal(true);
    } else {
      void handleSignIn();
    }
  };

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Home', icon: <Home className="w-4 h-4" aria-hidden="true" /> },
    { id: 'add', label: 'Add Expense', icon: <Plus className="w-4 h-4" aria-hidden="true" /> },
    { id: 'insights', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" aria-hidden="true" /> },
    {
      id: 'transactions',
      label: 'History',
      icon: <History className="w-4 h-4" aria-hidden="true" />,
    },
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-4 h-4" aria-hidden="true" /> },
  ];

  return (
    <div className="min-h-screen bg-[#FFFBF7] text-slate-900 flex relative overflow-x-clip">
      {/* Warm Peach Atmospheric Corner Wash */}
      <div
        className="pointer-events-none fixed top-0 right-0 w-[420px] h-[360px] bg-radial from-[#FDBA74]/25 via-[#FFEDD5]/20 to-transparent -z-0"
        aria-hidden="true"
      />

      {/* Desktop Left Sidebar Navigation */}
      <aside className="hidden lg:flex lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-white/95 backdrop-blur-xs border-r border-orange-100/80 flex-col justify-between">
        <div className="p-5 space-y-7 overflow-y-auto">
          {/* Brand Header */}
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="w-full text-left inline-flex items-center gap-3 cursor-pointer"
          >
            <SpendMateLogo size={42} />
            <div className="min-w-0">
              <div className="font-display text-xl font-bold tracking-tight leading-none">
                <span className="text-[#0F172A]">Spend</span>
                <span className="text-[#F97316]">Mate</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 truncate">
                Track Smart. Spend Better.
              </div>
            </div>
          </button>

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
                    className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-orange-50 text-[#C2410C] border border-orange-200/80'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-orange-50/40 border border-transparent'
                    }`}
                  >
                    <span className={isActive ? 'text-[#EA580C]' : 'text-slate-400'}>
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Your Data Section */}
          <div className="space-y-2 pt-2 border-t border-orange-100/70">
            <div className="px-3 text-[11px] font-semibold tracking-wide text-slate-400">
              Your Data
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleExportAllCsv}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-orange-50/40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Export expenses</span>
              </button>

              <button
                type="button"
                onClick={openBudgetModal}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-xl text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-orange-50/40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Budget & Currency</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Info & Sign Out */}
        <div className="p-4 space-y-3 border-t border-orange-100/70">
          <div className="rounded-2xl bg-[#FFF6EB] border border-orange-100 p-4 space-y-1">
            <div className="text-xs font-semibold text-slate-900">A smarter way to spend.</div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Type expenses, refunds, or income in INR—SpendMate categorizes every entry.
            </p>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Desktop Top Bar */}
        <header className="hidden lg:flex sticky top-0 z-30 h-16 bg-[#FFFBF7]/90 backdrop-blur-xs border-b border-orange-100/80 px-6 items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap truncate">
            <span>SpendMate</span>
            <span aria-hidden="true">&gt;</span>
            <span className="font-semibold text-slate-900">{TAB_LABELS[activeTab]}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono tabular-nums text-slate-500">{formattedToday}</span>

            <button
              type="button"
              onClick={() => navigateTo('add')}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] hover:from-[#F97316] hover:to-[#C2410C] rounded-xl shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add expense
            </button>

            {!authReady ? (
              <div className="w-9 h-9 rounded-full bg-orange-100" />
            ) : user ? (
              <button
                type="button"
                onClick={openBudgetModal}
                title={`${profile?.displayName || user.email} · Preferences`}
                className="w-9 h-9 rounded-full bg-orange-100 border border-orange-200 text-[#9A3412] text-xs font-bold flex items-center justify-center shrink-0 hover:bg-orange-200/70 transition-colors cursor-pointer"
              >
                {userInitials}
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-[#C2410C] bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSigningIn && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                Sign in
              </button>
            )}
          </div>
        </header>

        {/* Mobile Brand Header (Matching Mockup: Wallet M Logo + SpendMate + Tagline + Quick Action) */}
        <header className="lg:hidden px-5 pt-5 pb-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigateTo('dashboard')}
            className="inline-flex items-center gap-3 text-left min-w-0 cursor-pointer"
          >
            <SpendMateLogo size={48} />
            <div className="min-w-0">
              <div className="font-display text-2xl font-bold tracking-tight leading-none">
                <span className="text-[#0F172A]">Spend</span>
                <span className="text-[#F97316]">Mate</span>
              </div>
              <div className="text-xs text-slate-600 mt-1 truncate">
                Track Smart. Spend Better.
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => (user ? navigateTo('profile') : void handleSignIn())}
            aria-label={user ? 'Open profile and preferences' : 'Sign in with Google'}
            className="w-11 h-11 rounded-2xl bg-[#FFF6EB] border border-orange-100 shadow-xs flex items-center justify-center text-[#9A3412] font-bold text-xs shrink-0 cursor-pointer hover:bg-orange-100/70 transition-colors"
          >
            {user ? userInitials : <UserIcon className="w-5 h-5 text-[#EA580C]" aria-hidden="true" />}
          </button>
        </header>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 pb-28 lg:py-8 space-y-6">
          {authError && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-2xl px-4 py-3"
            >
              {authError}
            </div>
          )}

          {toastMessage && (
            <div
              role="status"
              className="bg-slate-900 text-white text-xs font-medium rounded-2xl px-4 py-3 flex items-center justify-between shadow-sm"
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
              <Loader2 className="w-6 h-6 text-[#EA580C] animate-spin" aria-label="Loading SpendMate" />
            </div>
          ) : activeTab === 'dashboard' ? (
            <HomeDashboard
              spends={spends}
              baseCurrency={baseCurrency}
              monthlyBudget={monthlyBudget}
              isAuthenticated={Boolean(user)}
              isLoading={isLoadingSpends}
              isSigningIn={isSigningIn}
              onQuickAdd={() => navigateTo('add')}
              onViewReports={() => navigateTo('insights')}
              onViewAllTransactions={() => navigateTo('transactions')}
              onOpenBudget={openBudgetModal}
              onOpenSettings={() => (user ? navigateTo('profile') : void handleSignIn())}
              onSignIn={() => void handleSignIn()}
            />
          ) : activeTab === 'add' ? (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-[#EA580C]">AI spend converter</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
                  Add expense, refund, or income.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Enter natural text in INR or any currency—SpendMate converts and categorizes every item.
                </p>
              </div>

              <SpendEntryComposer
                baseCurrency={baseCurrency}
                isAuthenticated={Boolean(user)}
                onSaveDrafts={handleSaveDrafts}
                onRequestSignIn={() => void handleSignIn()}
              />
            </div>
          ) : activeTab === 'transactions' ? (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-[#EA580C]">Full ledger history</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
                  All transactions.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Search, filter by month or category, edit details inline, or export CSV.
                </p>
              </div>

              {!user ? (
                <div className="bg-white border border-orange-100 rounded-3xl p-8 text-center space-y-4">
                  <p className="text-base font-semibold text-slate-900">Sign in to view your ledger history</p>
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] rounded-xl cursor-pointer"
                  >
                    Continue with Google
                  </button>
                </div>
              ) : (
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
              )}
            </div>
          ) : activeTab === 'insights' ? (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-semibold text-[#EA580C]">Monthly budget & patterns</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
                  Analytics & AI insights.
                </h1>
                <p className="text-sm text-slate-500 mt-1">
                  Analyze your net spending, refunds recovered, and income against your {baseCurrency} budget target.
                </p>
              </div>

              <AiInsightsPanel
                spends={spends}
                baseCurrency={baseCurrency}
                monthlyBudget={monthlyBudget}
                selectedMonth={selectedMonth}
                onChangeMonth={setSelectedMonth}
                onOpenBudgetSettings={openBudgetModal}
              />
            </div>
          ) : (
            /* Profile & Preferences Tab */
            <div className="space-y-5 max-w-2xl">
              <div>
                <p className="text-xs font-semibold text-[#EA580C]">Account & ledger</p>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
                  Profile & settings.
                </h1>
              </div>

              {!user ? (
                <div className="bg-white border border-orange-100 rounded-3xl p-7 space-y-4">
                  <div className="flex items-center gap-3.5">
                    <SpendMateLogo size={48} />
                    <div>
                      <div className="text-base font-bold text-slate-900">Sign in to SpendMate</div>
                      <p className="text-xs text-slate-500">
                        Sync your INR expenses, refunds, and monthly budgets securely across devices.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] rounded-xl cursor-pointer"
                  >
                    {isSigningIn && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    Continue with Google
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-orange-100 rounded-3xl p-6 space-y-5 shadow-[0_8px_24px_-12px_rgba(15,23,42,0.08)]">
                  <div className="flex items-center justify-between gap-4 pb-5 border-b border-orange-100/70">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-12 h-12 rounded-full bg-orange-100 border border-orange-200 text-[#9A3412] font-bold flex items-center justify-center shrink-0">
                        {userInitials}
                      </div>
                      <div className="min-w-0">
                        <div className="text-base font-bold text-slate-900 truncate">
                          {profile?.displayName || user.displayName || 'SpendMate User'}
                        </div>
                        <div className="text-xs text-slate-500 truncate">{user.email}</div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="rounded-2xl bg-[#FFF9F2] border border-orange-100 p-4">
                      <div className="text-xs text-slate-500">Base Currency</div>
                      <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                        {baseCurrency}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#FFF9F2] border border-orange-100 p-4">
                      <div className="text-xs text-slate-500">Monthly Target</div>
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                        {monthlyBudget > 0 ? formatMoney(monthlyBudget, baseCurrency) : 'No cap'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowSettingsModal(true)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-[#FB923C] to-[#EA580C] rounded-xl cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                      Edit Budget & Currency
                    </button>

                    <button
                      type="button"
                      onClick={handleExportAllCsv}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
                    >
                      <Download className="w-4 h-4" aria-hidden="true" />
                      Export CSV
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium text-red-700 bg-red-50 hover:bg-red-100/80 border border-red-200 rounded-xl cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (Matching Mockup: Home, Analytics, +, History, Profile) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-orange-100 shadow-[0_-6px_24px_-8px_rgba(15,23,42,0.1)] px-2 grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
            activeTab === 'dashboard' ? 'text-[#EA580C]' : 'text-slate-500'
          }`}
        >
          <Home className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Home</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('insights')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
            activeTab === 'insights' ? 'text-[#EA580C]' : 'text-slate-500'
          }`}
        >
          <BarChart3 className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Analytics</span>
        </button>

        <div className="flex items-center justify-center">
          <button
            type="button"
            aria-label="Add expense"
            onClick={() => navigateTo('add')}
            className="w-14 h-14 -mt-6 rounded-full bg-gradient-to-br from-[#FB923C] to-[#EA580C] text-white shadow-[0_10px_20px_-4px_rgba(234,88,12,0.45)] border-4 border-[#FFFBF7] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <Plus className="w-7 h-7" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigateTo('transactions')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
            activeTab === 'transactions' ? 'text-[#EA580C]' : 'text-slate-500'
          }`}
        >
          <History className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">History</span>
        </button>

        <button
          type="button"
          onClick={() => navigateTo('profile')}
          className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer ${
            activeTab === 'profile' ? 'text-[#EA580C]' : 'text-slate-500'
          }`}
        >
          <UserIcon className="w-5 h-5" aria-hidden="true" />
          <span className="text-[11px] font-semibold leading-none">Profile</span>
        </button>
      </nav>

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
