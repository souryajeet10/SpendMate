export const ENTRY_TYPES = ['expense', 'refund', 'income'] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];

export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  expense: 'Expense',
  refund: 'Refund',
  income: 'Income',
};

export const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Housing & Utilities',
  'Shopping',
  'Entertainment',
  'Health & Wellness',
  'Travel',
  'Subscriptions',
  'Other',
] as const;

export const INCOME_CATEGORIES = [
  'Salary & Wages',
  'Freelance & Business',
  'Investments & Interest',
  'Cashback & Refunds',
  'Gifts & Transfers',
  'Other',
] as const;

export const SPEND_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Housing & Utilities',
  'Shopping',
  'Entertainment',
  'Health & Wellness',
  'Travel',
  'Subscriptions',
  'Salary & Wages',
  'Freelance & Business',
  'Investments & Interest',
  'Cashback & Refunds',
  'Gifts & Transfers',
  'Other',
] as const;

export type SpendCategory = (typeof SPEND_CATEGORIES)[number];

export const CATEGORY_COLORS: Record<SpendCategory, string> = {
  'Food & Dining': '#059669',
  Groceries: '#0D9488',
  Transport: '#2563EB',
  'Housing & Utilities': '#475569',
  Shopping: '#D97706',
  Entertainment: '#7C3AED',
  'Health & Wellness': '#16A34A',
  Travel: '#0284C7',
  Subscriptions: '#4F46E5',
  'Salary & Wages': '#15803D',
  'Freelance & Business': '#0F766E',
  'Investments & Interest': '#0369A1',
  'Cashback & Refunds': '#0284C7',
  'Gifts & Transfers': '#EA580C',
  Other: '#64748B',
};

export const SUPPORTED_CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'Indian Rupee' },
  { code: 'USD', symbol: '$', label: 'US Dollar' },
  { code: 'EUR', symbol: '€', label: 'Euro' },
  { code: 'GBP', symbol: '£', label: 'British Pound' },
  { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen' },
] as const;

export function formatMoney(amount: number, currency: string): string {
  const code = currency || 'INR';
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: code === 'JPY' ? 0 : 2,
      maximumFractionDigits: code === 'JPY' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export function isSpendCategory(value: string): value is SpendCategory {
  return (SPEND_CATEGORIES as readonly string[]).includes(value);
}

export function isEntryType(value: string): value is EntryType {
  return (ENTRY_TYPES as readonly string[]).includes(value);
}
