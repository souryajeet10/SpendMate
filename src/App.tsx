import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Loader2, LogOut } from 'lucide-react';
import { BudgetSettingsModal } from './components/BudgetSettingsModal';
import { SpendAnalytics } from './components/SpendAnalytics';
import { SpendEntryComposer } from './components/SpendEntryComposer';
import { SpendLedgerTable } from './components/SpendLedgerTable';
import { SpendMateLogo } from './components/SpendMateLogo';
import { SPEND_CATEGORIES, type SpendCategory } from './lib/categories';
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

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [spends, setSpends] = useState<SpendEntry[]>([]);
  const [isLoadingSpends, setIsLoadingSpends] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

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
      `Saved ${drafts.length} ${drafts.length === 1 ? 'spend entry' : 'spend entries'} to your ledger.`
    );
  };

  const handleUpdateSpend = async (
    existing: SpendEntry,
    updates: {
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
    setToastMessage('Spend entry updated.');
  };

  const handleDeleteSpend = async (spendId: string) => {
    if (!user) return;
    await deleteSpendEntry(user.uid, spendId);
    setToastMessage('Spend entry deleted.');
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <SpendMateLogo size={32} />
            <span>SpendMate</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            {user ? (
              <>
                <a
                  href="#composer"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Quick Log
                </a>
                <a
                  href="#analytics"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Analytics
                </a>
                <a
                  href="#ledger"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Ledger
                </a>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(true)}
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Preferences
                </button>
              </>
            ) : (
              <>
                <a
                  href="#composer"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Try Parser
                </a>
                <a
                  href="#workflow"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  How It Works
                </a>
                <a
                  href="#categories"
                  className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
                >
                  Categories
                </a>
              </>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <div className="h-10 w-28 bg-slate-100 rounded-lg" />
            ) : user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSigningIn && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                Continue with Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-8">
        {authError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3"
          >
            {authError}
          </div>
        )}

        {toastMessage && (
          <div
            role="status"
            className="bg-emerald-950 text-white text-xs font-medium rounded-lg px-4 py-2.5 flex items-center justify-between"
          >
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              className="text-emerald-200 hover:text-white ml-4 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {!authReady ? (
          <div className="py-24 flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-emerald-700 animate-spin" aria-label="Loading workspace" />
          </div>
        ) : user ? (
          <>
            {/* Workspace Context Strip */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-slate-200">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-800">
                  {profile?.displayName || user.displayName || 'Personal Ledger'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{baseCurrency} Ledger</span>
                <span aria-hidden="true">·</span>
                <span>{user.email}</span>
              </div>

              <button
                type="button"
                onClick={() => setShowSettingsModal(true)}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Currency & Budget Settings
              </button>
            </div>

            <div id="composer">
              <SpendEntryComposer
                baseCurrency={baseCurrency}
                isAuthenticated={true}
                onSaveDrafts={handleSaveDrafts}
                onRequestSignIn={() => void handleSignIn()}
              />
            </div>

            <div id="analytics">
              <SpendAnalytics
                spends={spends}
                baseCurrency={baseCurrency}
                monthlyBudget={monthlyBudget}
                selectedMonth={selectedMonth}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                onOpenBudgetModal={() => setShowSettingsModal(true)}
              />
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
          </>
        ) : (
          <div className="space-y-10 py-4">
            {/* Editorial Workspace Intro */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <p className="text-xs font-medium text-emerald-700 tracking-wide">
                  Natural-Language Expense Ledger
                </p>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-[1.15]">
                  Type what you spent. Let AI convert and categorize the rest.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Skip tedious receipt forms. Write a quick note with one or multiple expenses—even across currencies—and Spend Mate turns it into clean, structured ledger entries.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isSigningIn}
                    onClick={() => void handleSignIn()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSigningIn && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    )}
                    Sign in with Google to Start Tracking
                  </button>
                  <a
                    href="#composer"
                    className="inline-flex items-center px-4 py-2.5 min-h-[44px] text-sm font-medium text-slate-700 hover:text-slate-900 border border-slate-200 hover:bg-white rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Try Live AI Parser Below
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="text-xs font-medium text-slate-500">Example Conversion</div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                  “Blue Tokai coffee ₹260, Uber Auto ₹140, and Zomato dinner ₹520 yesterday”
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900">Blue Tokai</div>
                      <div className="text-slate-500">Food & Dining · Today</div>
                    </div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">₹260.00</div>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900">Uber Auto</div>
                      <div className="text-slate-500">Transport · Today</div>
                    </div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">₹140.00</div>
                  </div>
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-slate-900">Zomato</div>
                      <div className="text-slate-500">Food & Dining · Yesterday</div>
                    </div>
                    <div className="font-mono tabular-nums font-medium text-slate-900">₹520.00</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Live Try-It Composer */}
            <div id="composer">
              <SpendEntryComposer
                baseCurrency="INR"
                isAuthenticated={false}
                onSaveDrafts={handleSaveDrafts}
                onRequestSignIn={() => void handleSignIn()}
              />
            </div>

            {/* 3-Step Workflow */}
            <section
              id="workflow"
              className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200"
            >
              <div className="p-6 space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  01. Plain-Text Capture
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Paste or type single items or whole day recaps with relative dates like “yesterday” or mixed currencies.
                </p>
              </div>
              <div className="p-6 space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  02. Instant AI Normalization
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Spend Mate extracts merchants, normalizes currency amounts into your base ledger currency, and assigns a category.
                </p>
              </div>
              <div className="p-6 space-y-1.5">
                <h2 className="text-sm font-semibold text-slate-900">
                  03. Private Cloud Sync
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Your entries, monthly budgets, and CSV exports stay synced privately to your Google-authenticated account.
                </p>
              </div>
            </section>

            {/* Supported Categories Directory */}
            <section id="categories" className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Supported Expense Categories
              </h2>
              <p className="text-xs text-slate-500">
                {SPEND_CATEGORIES.join(' · ')}
              </p>
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-2">
            <SpendMateLogo size={18} />
            <span>SpendMate · MateOne Series</span>
          </span>
          <span>Multi-currency AI conversion & category analytics</span>
        </div>
      </footer>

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
