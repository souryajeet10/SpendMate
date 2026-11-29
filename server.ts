import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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
        res.status(400).json({ error: 'Please enter a spend description to convert.' });
        return;
      }

      const rawText = text.trim().slice(0, 500);
      const targetCurrency = clampCurrency(baseCurrency, 'INR');
      const todayIso = clampDate(currentDate, new Date().toISOString().slice(0, 10));

      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Convert this natural-language spend note into structured expense entries.\nToday's local date: ${todayIso}\nUser's base ledger currency: ${targetCurrency}\nInput text: "${rawText}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: [
            'You are SpendMate, a precise Indian personal finance expense parser.',
            'Extract one or more distinct expenses from the user text.',
            `Allowed categories (use EXACTLY one of these strings): ${ALLOWED_CATEGORIES.join(', ')}.`,
            'Detect the source currency from symbols, words, or Indian shorthand (₹, Rs, Rs., INR, rupees, k for thousands like 1.5k = 1500, lakh = 100000, $, USD, €, EUR, £, GBP, AED, SGD). If no currency is mentioned, assume the user base ledger currency (default INR).',
            'Understand Indian merchants and daily spends accurately: Swiggy, Zomato, Chai Point, Blue Tokai, Third Wave, Haldiram -> Food & Dining; Blinkit, Zepto, Instamart, BigBasket, DMart, Mother Dairy -> Groceries; Uber, Ola, Rapido, Namma Yatri, Metro, DMRC, Auto, FASTag, IndianOil -> Transport; Jio, Airtel, Vi, BESCOM, MSEDCL, Tata Power, Indane, Rent, Maid -> Housing & Utilities; Flipkart, Amazon, Myntra, Ajio, Nykaa, Croma -> Shopping; BookMyShow, PVR, INOX -> Entertainment; 1mg, PharmEasy, Apollo, Cult.fit -> Health & Wellness; IRCTC, IndiGo, Air India, MakeMyTrip, RedBus -> Travel; Netflix, Hotstar, JioCinema, Spotify, YouTube Premium -> Subscriptions.',
            'If source currency differs from the user base ledger currency, convert amountInBase using realistic current market FX rates (e.g. USD/EUR/GBP/AED to INR) and mention the approximate FX rate in conversionNote.',
            'If source currency matches the base ledger currency, set amountInBase equal to amount.',
            'Resolve relative dates like "yesterday", "kal", "last Friday", or "on Nov 20" relative to Today\'s local date in YYYY-MM-DD format. Default to Today\'s local date when unspecified.',
            'Keep merchant under 100 chars and description under 240 chars. Do not invent expenses that are not present in the input.',
            'If no monetary amount can be reasonably found in the text, return an empty items array and explain what is missing in overallSummary.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    merchant: {
                      type: Type.STRING,
                      description: 'Short merchant, store, or payee name.',
                    },
                    description: {
                      type: Type.STRING,
                      description: 'Clean summary of what was purchased.',
                    },
                    amount: {
                      type: Type.NUMBER,
                      description: 'Numeric amount in the original currency.',
                    },
                    currency: {
                      type: Type.STRING,
                      description: '3-letter uppercase ISO 4217 currency code.',
                    },
                    amountInBase: {
                      type: Type.NUMBER,
                      description: 'Converted numeric amount in the user base currency.',
                    },
                    category: {
                      type: Type.STRING,
                      description: 'One of the allowed expense categories.',
                    },
                    spentDate: {
                      type: Type.STRING,
                      description: 'Calendar date in YYYY-MM-DD format.',
                    },
                    conversionNote: {
                      type: Type.STRING,
                      description: 'Short note on FX conversion or categorization rationale.',
                    },
                  },
                  required: [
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
                description: 'One concise sentence summarizing the parsed spend items.',
              },
            },
            required: ['items', 'overallSummary'],
          },
        },
      });

      const rawJson = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawJson) as {
        items?: Array<Record<string, unknown>>;
        overallSummary?: unknown;
      };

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

          const categoryRaw = typeof item.category === 'string' ? item.category.trim() : 'Other';
          const category = (ALLOWED_CATEGORIES as readonly string[]).includes(categoryRaw)
            ? categoryRaw
            : 'Other';

          return {
            merchant: clampString(item.merchant, 100, 'Expense'),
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
            ? `Parsed ${sanitizedItems.length} spend ${sanitizedItems.length === 1 ? 'entry' : 'entries'}.`
            : 'Could not detect a valid spend amount in your text.'
        ),
      });
    } catch (error) {
      console.error('Error in /api/parse-spend:', error);
      const message = error instanceof Error ? error.message : 'Failed to parse spend text.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/insights', async (req, res) => {
    try {
      const { spends, baseCurrency, monthlyBudget, periodLabel } = req.body as {
        spends?: Array<{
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
        res.status(400).json({ error: 'Add at least one spend entry to generate insights.' });
        return;
      }

      const targetCurrency = clampCurrency(baseCurrency, 'INR');
      const budget = typeof monthlyBudget === 'number' && monthlyBudget >= 0 ? monthlyBudget : 0;
      const compactSpends = spends.slice(0, 120).map((s) => ({
        merchant: String(s.merchant).slice(0, 60),
        amount: Number(s.amountInBase) || 0,
        category: String(s.category),
        date: String(s.spentDate),
      }));

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          period: clampString(periodLabel, 60, 'Current period'),
          baseCurrency: targetCurrency,
          monthlyBudget: budget,
          spends: compactSpends,
        }),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a concise personal finance analyst for Spend Mate. Analyze the user expense list and return 1 crisp headline and 3 grounded, data-backed observations referencing exact categories, merchants, or totals in the provided currency. Avoid fluff or generic clichés.',
          responseMimeType: 'application/json',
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
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        headline?: string;
        bullets?: string[];
      };

      res.json({
        headline: clampString(parsed.headline, 160, 'Spending Summary'),
        bullets: Array.isArray(parsed.bullets)
          ? parsed.bullets.slice(0, 4).map((b) => clampString(b, 220, '')).filter(Boolean)
          : [],
      });
    } catch (error) {
      console.error('Error in /api/insights:', error);
      const message = error instanceof Error ? error.message : 'Failed to generate insights.';
      res.status(500).json({ error: message });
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
    console.log(`Spend Mate server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
