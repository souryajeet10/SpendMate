import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_ENTRY_TYPES = ['expense', 'refund', 'income'] as const;

const ALLOWED_CATEGORIES = [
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

let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

interface ParseCacheEntry {
  expiresAt: number;
  payload: { items: unknown[]; overallSummary: string };
}

const PARSE_CACHE = new Map<string, ParseCacheEntry>();
const PARSE_CACHE_TTL_MS = 10 * 60 * 1000;
const PARSE_CACHE_MAX_ENTRIES = 200;

function getCachedParse(key: string): ParseCacheEntry['payload'] | null {
  const hit = PARSE_CACHE.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    PARSE_CACHE.delete(key);
    return null;
  }
  return hit.payload;
}

function setCachedParse(key: string, payload: ParseCacheEntry['payload']): void {
  if (PARSE_CACHE.size >= PARSE_CACHE_MAX_ENTRIES) {
    const oldestKey = PARSE_CACHE.keys().next().value;
    if (oldestKey) PARSE_CACHE.delete(oldestKey);
  }
  PARSE_CACHE.set(key, { expiresAt: Date.now() + PARSE_CACHE_TTL_MS, payload });
}

function clampString(val: unknown, max: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.trim().replace(/\s+/g, ' ');
  return cleaned ? cleaned.slice(0, max) : fallback;
}

function clampCurrency(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const upper = val.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(upper) ? upper : fallback;
}

function clampDate(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

function parseRetryDelay(details: unknown): string | undefined {
  if (!Array.isArray(details)) return undefined;
  for (const item of details) {
    if (
      item &&
      typeof item === 'object' &&
      'retryDelay' in item &&
      typeof (item as { retryDelay?: unknown }).retryDelay === 'string'
    ) {
      return (item as { retryDelay: string }).retryDelay;
    }
  }
  return undefined;
}

interface ParsedApiError {
  status: number;
  code: string;
  message: string;
  retryDelay?: string;
}

function parseGeminiError(error: unknown, fallbackMessage: string): ParsedApiError {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const numericStatus =
    error && typeof error === 'object' && 'status' in error && typeof (error as { status?: unknown }).status === 'number'
      ? (error as { status: number }).status
      : undefined;

  let extractedStatus = numericStatus;
  let extractedCode = '';
  let retryDelay: string | undefined;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: unknown;
        };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') extractedStatus = parsed.error.code;
        if (typeof parsed.error.status === 'string') extractedCode = parsed.error.status;
        retryDelay = parseRetryDelay(parsed.error.details);
      }
    } catch {
      // Non-JSON error message; fall through to pattern matching.
    }
  }

  const isQuota =
    extractedStatus === 429 ||
    extractedCode === 'RESOURCE_EXHAUSTED' ||
    /resource_exhausted|exceeded your current quota|rate limit|\b429\b/i.test(rawMessage);

  if (isQuota) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      retryDelay,
      message:
        'Gemini AI free-tier request quota has been reached for now. Attach a billing-enabled API key in Settings > Secrets for higher limits, or use the Manual Form to continue logging.',
    };
  }

  if (extractedStatus === 401 || extractedStatus === 403 || /api key|permission_denied/i.test(rawMessage)) {
    return {
      status: extractedStatus || 403,
      code: 'AUTH_ERROR',
      message:
        'Gemini API access was denied. Verify GEMINI_API_KEY in Settings > Secrets and try again.',
    };
  }

  const isTransient =
    extractedStatus === 500 ||
    extractedStatus === 502 ||
    extractedStatus === 503 ||
    extractedStatus === 504 ||
    extractedCode === 'UNAVAILABLE' ||
    extractedCode === 'INTERNAL' ||
    extractedCode === 'DEADLINE_EXCEEDED' ||
    (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) ||
    /unavailable|high demand|overloaded|try again later|timed out|abort|\b503\b/i.test(rawMessage);

  if (isTransient) {
    return {
      status: extractedStatus && extractedStatus >= 500 && extractedStatus < 600 ? extractedStatus : 503,
      code: 'SERVICE_UNAVAILABLE',
      message:
        'The AI parser is temporarily busy right now. Please try again in a few seconds, or switch to the Manual Form to log your entry immediately.',
    };
  }

  return {
    status: extractedStatus && extractedStatus >= 400 && extractedStatus < 600 ? extractedStatus : 500,
    code: extractedCode || 'AI_REQUEST_FAILED',
    message: fallbackMessage,
  };
}

function parseModelJson<T>(rawText: string | undefined): T {
  let cleaned = (rawText ?? '{}').trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return JSON.parse(cleaned) as T;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
    preferFast?: boolean;
  }
) {
  const primaryModel = params.preferFast ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
  const fallbackModel = params.preferFast ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';

  const callModel = (model: string, timeoutMs: number) =>
    ai.models.generateContent({
      model,
      contents: params.contents,
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        ...(model === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      },
    });

  try {
    return await callModel(primaryModel, params.preferFast ? 5000 : 8000);
  } catch (primaryErr) {
    const parsed = parseGeminiError(primaryErr, 'Primary model failed.');
    if (parsed.code !== 'QUOTA_EXCEEDED' && parsed.code !== 'SERVICE_UNAVAILABLE') {
      throw primaryErr;
    }

    try {
      return await callModel(fallbackModel, 7000);
    } catch (fallbackErr) {
      const parsedFallback = parseGeminiError(fallbackErr, 'Fallback model failed.');
      if (parsedFallback.code !== 'SERVICE_UNAVAILABLE') {
        throw fallbackErr;
      }
      await sleep(300);
      return await callModel('gemini-3.1-flash-lite', 7000);
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/parse-spend', async (req, res) => {
    try {
      const { text, baseCurrency, currentDate } = req.body as {
        text?: unknown;
        baseCurrency?: unknown;
        currentDate?: unknown;
      };

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Please enter a transaction note to convert.' });
        return;
      }

      const rawText = text.trim().slice(0, 500);
      const targetCurrency = clampCurrency(baseCurrency, 'INR');
      const todayIso = clampDate(currentDate, new Date().toISOString().slice(0, 10));
      const cacheKey = `${targetCurrency}|${todayIso}|${rawText.toLowerCase()}`;
      const cached = getCachedParse(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }

      const ai = getAiClient();

      const response = await generateWithFallback(ai, {
        preferFast: true,
        contents: `Date: ${todayIso}\nBase: ${targetCurrency}\nInput: "${rawText}"`,
        systemInstruction: [
          'Parse Indian personal finance text into structured JSON entries (expense, refund, or income).',
          `entryType must be one of: ${ALLOWED_ENTRY_TYPES.join(', ')}.`,
          'income = salary, stipend, freelance, invoice, bonus, dividend, interest, rent received, UPI received.',
          'refund = order refund, cancelled ticket, cashback, return, reimbursement (use original spend category or "Cashback & Refunds").',
          'expense = money spent/paid.',
          `category must be EXACTLY one of: ${ALLOWED_CATEGORIES.join(', ')}.`,
          'Indian context: Swiggy/Zomato/Chai -> Food & Dining; Blinkit/Zepto/Instamart/DMart -> Groceries; Uber/Ola/Rapido/Metro/Petrol/FASTag -> Transport; Jio/Airtel/Electricity/Rent/Maid -> Housing & Utilities; Flipkart/Amazon/Myntra/Nykaa -> Shopping; BookMyShow/PVR -> Entertainment; 1mg/Apollo/Cult.fit -> Health & Wellness; IRCTC/IndiGo/MakeMyTrip -> Travel; Netflix/Hotstar/Spotify -> Subscriptions.',
          'Parse INR shorthand (₹, Rs, k=1000, lakh=100000) and foreign currencies (USD, EUR, GBP, AED, SGD). Default currency = base currency.',
          'If currency != base currency, convert amountInBase with realistic FX rates and mention FX in conversionNote; otherwise amountInBase = amount and conversionNote = "".',
          'Resolve relative dates ("yesterday", "kal") to YYYY-MM-DD using Date; default to Date. Return positive numbers only. If no amount exists, return items: [].',
        ].join(' '),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  entryType: { type: Type.STRING },
                  merchant: { type: Type.STRING },
                  description: { type: Type.STRING },
                  amount: { type: Type.NUMBER },
                  currency: { type: Type.STRING },
                  amountInBase: { type: Type.NUMBER },
                  category: { type: Type.STRING },
                  spentDate: { type: Type.STRING },
                  conversionNote: { type: Type.STRING },
                },
                required: [
                  'entryType',
                  'merchant',
                  'description',
                  'amount',
                  'currency',
                  'amountInBase',
                  'category',
                  'spentDate',
                  'conversionNote',
                ],
              },
            },
            overallSummary: { type: Type.STRING },
          },
          required: ['items', 'overallSummary'],
        },
      });

      const parsed = parseModelJson<{
        items?: Array<Record<string, unknown>>;
        overallSummary?: unknown;
      }>(response.text);

      const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
      const sanitizedItems = rawItems
        .map((item) => {
          const amountNum = Number(item.amount);
          const baseNum = Number(item.amountInBase);
          if (!Number.isFinite(amountNum) || amountNum <= 0) return null;
          const currency = clampCurrency(item.currency, targetCurrency);
          const resolvedBase =
            currency === targetCurrency
              ? Math.round(amountNum * 100) / 100
              : Number.isFinite(baseNum) && baseNum > 0
                ? Math.round(baseNum * 100) / 100
                : Math.round(amountNum * 100) / 100;

          const typeRaw = typeof item.entryType === 'string' ? item.entryType.trim().toLowerCase() : 'expense';
          const entryType = (ALLOWED_ENTRY_TYPES as readonly string[]).includes(typeRaw)
            ? typeRaw
            : 'expense';

          const categoryRaw = typeof item.category === 'string' ? item.category.trim() : 'Other';
          const category = (ALLOWED_CATEGORIES as readonly string[]).includes(categoryRaw)
            ? categoryRaw
            : 'Other';

          return {
            entryType,
            merchant: clampString(item.merchant, 100, 'Transaction'),
            description: clampString(item.description, 240, rawText.slice(0, 120)),
            amount: Math.round(amountNum * 100) / 100,
            currency,
            amountInBase: resolvedBase,
            baseCurrency: targetCurrency,
            category,
            spentDate: clampDate(item.spentDate, todayIso),
            conversionNote: clampString(item.conversionNote, 160, ''),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const responsePayload = {
        items: sanitizedItems,
        overallSummary: clampString(
          parsed.overallSummary,
          240,
          sanitizedItems.length > 0
            ? `Parsed ${sanitizedItems.length} ${sanitizedItems.length === 1 ? 'entry' : 'entries'}.`
            : 'Could not detect a valid amount in your text.'
        ),
      };
      if (sanitizedItems.length > 0) {
        setCachedParse(cacheKey, responsePayload);
      }
      res.json(responsePayload);
    } catch (error) {
      console.error('Error in /api/parse-spend:', error);
      const parsedErr = parseGeminiError(error, 'Failed to parse input text.');
      res.status(parsedErr.status).json({
        error: parsedErr.message,
        code: parsedErr.code,
        retryDelay: parsedErr.retryDelay,
      });
    }
  });

  app.post('/api/insights', async (req, res) => {
    try {
      const { spends, baseCurrency, monthlyBudget, periodLabel } = req.body as {
        spends?: Array<{
          entryType?: string;
          merchant: string;
          amountInBase: number;
          category: string;
          spentDate: string;
        }>;
        baseCurrency?: string;
        monthlyBudget?: number;
        periodLabel?: string;
      };

      if (!Array.isArray(spends) || spends.length === 0) {
        res.status(400).json({ error: 'Add at least one entry to generate insights.' });
        return;
      }

      const targetCurrency = clampCurrency(baseCurrency, 'INR');
      const budget = typeof monthlyBudget === 'number' && monthlyBudget >= 0 ? monthlyBudget : 0;
      const compactSpends = spends.slice(0, 150).map((s) => ({
        type: s.entryType || 'expense',
        merchant: String(s.merchant).slice(0, 60),
        amount: Number(s.amountInBase) || 0,
        category: String(s.category),
        date: String(s.spentDate),
      }));

      const ai = getAiClient();
      const response = await generateWithFallback(ai, {
        contents: JSON.stringify({
          period: clampString(periodLabel, 60, 'Current period'),
          baseCurrency: targetCurrency,
          monthlyBudget: budget,
          entries: compactSpends,
        }),
        systemInstruction:
          'You are a concise personal finance analyst for SpendMate (INR / Indian context). Analyze expenses, refunds, and income together. Return 1 crisp headline and 3 grounded, data-backed observations referencing net spend (expenses minus refunds), income/savings if present, exact categories, merchants, or totals in the provided currency. Avoid fluff or generic clichés.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            bullets: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['headline', 'bullets'],
        },
      });

      const parsed = parseModelJson<{
        headline?: string;
        bullets?: string[];
      }>(response.text);

      res.json({
        headline: clampString(parsed.headline, 160, 'Cashflow Summary'),
        bullets: Array.isArray(parsed.bullets)
          ? parsed.bullets.slice(0, 4).map((b) => clampString(b, 220, '')).filter(Boolean)
          : [],
      });
    } catch (error) {
      console.error('Error in /api/insights:', error);
      const parsedErr = parseGeminiError(error, 'Failed to generate insights.');
      res.status(parsedErr.status).json({
        error: parsedErr.message,
        code: parsedErr.code,
        retryDelay: parsedErr.retryDelay,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SpendMate server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
