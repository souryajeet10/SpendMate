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

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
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
  }
) {
  try {
    return await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: params.contents,
      config: {
        abortSignal: AbortSignal.timeout(12000),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: params.systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: params.responseSchema,
      },
    });
  } catch (primaryErr) {
    const parsed = parseGeminiError(primaryErr, 'Primary model failed.');
    if (parsed.code !== 'QUOTA_EXCEEDED' && parsed.code !== 'SERVICE_UNAVAILABLE') {
      throw primaryErr;
    }

    try {
      return await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
    } catch (fallbackErr) {
      const parsedFallback = parseGeminiError(fallbackErr, 'Fallback model failed.');
      if (parsedFallback.code !== 'SERVICE_UNAVAILABLE') {
        throw fallbackErr;
      }
      await sleep(500);
      return await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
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

      const ai = getAiClient();

      const response = await generateWithFallback(ai, {
        contents: `Convert this natural-language money note into structured ledger entries (expenses, refunds, or income).\nToday's local date: ${todayIso}\nUser's base ledger currency: ${targetCurrency}\nInput text: "${rawText}"`,
        systemInstruction: [
          'You are SpendMate, a precise Indian personal finance parser handling expenses, refunds, and income.',
          'Extract one or more distinct financial entries from the user text.',
          `Classify each item's entryType as EXACTLY one of: ${ALLOWED_ENTRY_TYPES.join(', ')}.`,
          '- Use "income" for money received/earned: salary, stipend, freelance payment, client invoice, bonus, dividend, interest, rent received, pocket money, or UPI transfer received.',
          '- Use "refund" for money returned/credited back: order refund, cancelled ticket/order, cashback, merchant return, reimbursement, or reversal (e.g. Zomato refund, Amazon return, GPay cashback, IRCTC cancellation refund). For refunds, categorize under the original spend category (e.g. Shopping, Travel, Food & Dining) OR "Cashback & Refunds" when it is general cashback/reward.',
          '- Use "expense" for money spent/paid.',
          `Allowed categories (use EXACTLY one of these strings): ${ALLOWED_CATEGORIES.join(', ')}.`,
          'Detect the source currency from symbols, words, or Indian shorthand (₹, Rs, Rs., INR, rupees, k for thousands like 1.5k = 1500, lakh = 100000, $, USD, €, EUR, £, GBP, AED, SGD). If no currency is mentioned, assume the user base ledger currency (default INR).',
          'Understand Indian merchants and financial context accurately: Swiggy, Zomato, Chai Point, Blue Tokai -> Food & Dining; Blinkit, Zepto, Instamart, BigBasket, DMart -> Groceries; Uber, Ola, Rapido, Metro, DMRC, Auto, FASTag -> Transport; Jio, Airtel, Vi, BESCOM, Rent, Maid -> Housing & Utilities; Flipkart, Amazon, Myntra, Ajio, Nykaa, Croma -> Shopping; BookMyShow, PVR -> Entertainment; 1mg, PharmEasy, Apollo, Cult.fit -> Health & Wellness; IRCTC, IndiGo, Air India, MakeMyTrip, RedBus -> Travel; Netflix, Hotstar, JioCinema, Spotify -> Subscriptions; Salary, Stipend, Payroll -> Salary & Wages; Freelance, Client, Consulting -> Freelance & Business; Dividend, FD interest, Mutual Fund -> Investments & Interest; Cashback, Reward -> Cashback & Refunds; Gift, Friend UPI -> Gifts & Transfers.',
          'If source currency differs from the user base ledger currency, convert amountInBase using realistic current market FX rates (e.g. USD/EUR/GBP/AED to INR) and mention the approximate FX rate in conversionNote.',
          'If source currency matches the base ledger currency, set amountInBase equal to amount.',
          'Resolve relative dates like "yesterday", "kal", "last Friday", or "on Nov 20" relative to Today\'s local date in YYYY-MM-DD format. Default to Today\'s local date when unspecified.',
          'Keep merchant/source under 100 chars and description under 240 chars. Always return positive numbers for amount and amountInBase. Do not invent entries not present in the input.',
          'If no monetary amount can be reasonably found in the text, return an empty items array and explain what is missing in overallSummary.',
        ].join(' '),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  entryType: {
                    type: Type.STRING,
                    description: 'Must be expense, refund, or income.',
                  },
                  merchant: {
                    type: Type.STRING,
                    description: 'Short merchant, store, employer, or payer name.',
                  },
                  description: {
                    type: Type.STRING,
                    description: 'Clean summary of the transaction.',
                  },
                  amount: {
                    type: Type.NUMBER,
                    description: 'Positive numeric amount in the original currency.',
                  },
                  currency: {
                    type: Type.STRING,
                    description: '3-letter uppercase ISO 4217 currency code.',
                  },
                  amountInBase: {
                    type: Type.NUMBER,
                    description: 'Converted positive numeric amount in the user base currency.',
                  },
                  category: {
                    type: Type.STRING,
                    description: 'One of the allowed ledger categories.',
                  },
                  spentDate: {
                    type: Type.STRING,
                    description: 'Calendar date in YYYY-MM-DD format.',
                  },
                  conversionNote: {
                    type: Type.STRING,
                    description: 'Short note on FX conversion, entry type, or categorization.',
                  },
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
            overallSummary: {
              type: Type.STRING,
              description: 'One concise sentence summarizing the parsed entries.',
            },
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

      res.json({
        items: sanitizedItems,
        overallSummary: clampString(
          parsed.overallSummary,
          240,
          sanitizedItems.length > 0
            ? `Parsed ${sanitizedItems.length} ${sanitizedItems.length === 1 ? 'entry' : 'entries'}.`
            : 'Could not detect a valid amount in your text.'
        ),
      });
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
