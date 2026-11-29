import {
  isEntryType,
  isSpendCategory,
  type EntryType,
  type SpendCategory,
} from './categories';

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json & firestore.rules
 */
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 200,
  CURRENCY_PATTERN: /^[A-Z]{3}$/,
  RAW_INPUT_MAX: 500,
  MERCHANT_MAX: 100,
  DESCRIPTION_MAX: 240,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  AMOUNT_MAX: 100_000_000,
  BASE_AMOUNT_MAX: 1_000_000_000,
} as const;

export interface ValidatedSpendPayload {
  id: string;
  userId: string;
  entryType: EntryType;
  rawInput: string;
  merchant: string;
  description: string;
  amount: number;
  currency: string;
  amountInBase: number;
  baseCurrency: string;
  category: SpendCategory;
  spentDate: string;
  aiParsed: boolean;
}

export function sanitizeText(value: string, maxLength: number, fallback: string): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLength);
}

export function normalizeCurrency(value: string, fallback = 'INR'): string {
  const upper = value.trim().toUpperCase();
  return BLUEPRINT_LIMITS.CURRENCY_PATTERN.test(upper) ? upper : fallback;
}

export function normalizeIsoDate(value: string, fallbackDate: string): string {
  const trimmed = value.trim();
  return BLUEPRINT_LIMITS.DATE_PATTERN.test(trimmed) ? trimmed : fallbackDate;
}

export function normalizePositiveAmount(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const rounded = Math.round(value * 100) / 100;
  if (rounded <= 0) {
    throw new Error('Amount must be at least 0.01.');
  }
  return Math.min(rounded, max);
}

export function buildValidatedSpendPayload(
  input: {
    id: string;
    userId: string;
    entryType: string;
    rawInput: string;
    merchant: string;
    description: string;
    amount: number;
    currency: string;
    amountInBase: number;
    baseCurrency: string;
    category: string;
    spentDate: string;
    aiParsed: boolean;
  },
  todayIso: string
): ValidatedSpendPayload {
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(input.id) || input.id.length > BLUEPRINT_LIMITS.ID_MAX) {
    throw new Error('Invalid entry identifier.');
  }
  if (!BLUEPRINT_LIMITS.ID_PATTERN.test(input.userId) || input.userId.length > BLUEPRINT_LIMITS.ID_MAX) {
    throw new Error('Invalid user identifier.');
  }

  const entryType: EntryType = isEntryType(input.entryType) ? input.entryType : 'expense';
  const category: SpendCategory = isSpendCategory(input.category) ? input.category : 'Other';

  return {
    id: input.id,
    userId: input.userId,
    entryType,
    rawInput: sanitizeText(input.rawInput, BLUEPRINT_LIMITS.RAW_INPUT_MAX, 'Ledger entry'),
    merchant: sanitizeText(input.merchant, BLUEPRINT_LIMITS.MERCHANT_MAX, 'Counterparty'),
    description: sanitizeText(input.description, BLUEPRINT_LIMITS.DESCRIPTION_MAX, 'Transaction'),
    amount: normalizePositiveAmount(input.amount, BLUEPRINT_LIMITS.AMOUNT_MAX),
    currency: normalizeCurrency(input.currency, 'INR'),
    amountInBase: normalizePositiveAmount(input.amountInBase, BLUEPRINT_LIMITS.BASE_AMOUNT_MAX),
    baseCurrency: normalizeCurrency(input.baseCurrency, 'INR'),
    category,
    spentDate: normalizeIsoDate(input.spentDate, todayIso),
    aiParsed: Boolean(input.aiParsed),
  };
}
