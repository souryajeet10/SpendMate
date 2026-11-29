import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isEntryType, type EntryType, type SpendCategory } from './categories';
import {
  BLUEPRINT_LIMITS,
  buildValidatedSpendPayload,
  normalizeCurrency,
  sanitizeText,
} from './validation';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  baseCurrency: string;
  monthlyBudget: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SpendEntry {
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ParsedSpendDraft {
  entryType: EntryType;
  merchant: string;
  description: string;
  amount: number;
  currency: string;
  amountInBase: number;
  baseCurrency: string;
  category: SpendCategory;
  spentDate: string;
  conversionNote?: string;
}

function generateDocId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `sp_${Date.now().toString(36)}_${randomPart}`;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap.exists()) {
    return snap.data() as UserProfile;
  }

  const profilePayload = {
    uid: user.uid,
    displayName: sanitizeText(
      user.displayName || user.email?.split('@')[0] || 'SpendMate User',
      BLUEPRINT_LIMITS.DISPLAY_NAME_MAX,
      'SpendMate User'
    ),
    email: sanitizeText(user.email || 'user@example.com', BLUEPRINT_LIMITS.EMAIL_MAX, 'user@example.com'),
    baseCurrency: 'INR',
    monthlyBudget: 25000,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, profilePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    uid: profilePayload.uid,
    displayName: profilePayload.displayName,
    email: profilePayload.email,
    baseCurrency: profilePayload.baseCurrency,
    monthlyBudget: profilePayload.monthlyBudget,
  };
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as UserProfile);
      } else {
        onData(null);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateUserPreferences(
  uid: string,
  updates: { displayName: string; baseCurrency: string; monthlyBudget: number }
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const safeBudget =
    Number.isFinite(updates.monthlyBudget) && updates.monthlyBudget >= 0
      ? Math.min(Math.round(updates.monthlyBudget * 100) / 100, BLUEPRINT_LIMITS.AMOUNT_MAX)
      : 0;

  try {
    await updateDoc(ref, {
      displayName: sanitizeText(updates.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX, 'SpendMate User'),
      baseCurrency: normalizeCurrency(updates.baseCurrency, 'INR'),
      monthlyBudget: safeBudget,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeSpends(
  uid: string,
  onData: (entries: SpendEntry[]) => void,
  onError: (err: Error) => void
): () => void {
  const path = `users/${uid}/spends`;
  const q = query(collection(db, 'users', uid, 'spends'), where('userId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const raw = d.data() as Partial<SpendEntry>;
        return {
          ...(raw as SpendEntry),
          entryType:
            typeof raw.entryType === 'string' && isEntryType(raw.entryType)
              ? raw.entryType
              : 'expense',
        };
      });
      items.sort((a, b) => {
        if (a.spentDate !== b.spentDate) {
          return b.spentDate.localeCompare(a.spentDate);
        }
        const aSec = a.createdAt?.seconds ?? 0;
        const bSec = b.createdAt?.seconds ?? 0;
        return bSec - aSec;
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createSpendsBatch(
  uid: string,
  drafts: ParsedSpendDraft[],
  rawInput: string,
  aiParsed: boolean
): Promise<void> {
  if (drafts.length === 0) return;

  const todayIso = getTodayIsoDate();
  const batch = writeBatch(db);
  const basePath = `users/${uid}/spends`;

  for (const draft of drafts) {
    const id = generateDocId();
    const validated = buildValidatedSpendPayload(
      {
        id,
        userId: uid,
        entryType: draft.entryType || 'expense',
        rawInput: rawInput || draft.description,
        merchant: draft.merchant,
        description: draft.description,
        amount: draft.amount,
        currency: draft.currency,
        amountInBase: draft.amountInBase,
        baseCurrency: draft.baseCurrency,
        category: draft.category,
        spentDate: draft.spentDate,
        aiParsed,
      },
      todayIso
    );

    const ref = doc(db, 'users', uid, 'spends', id);
    batch.set(ref, {
      ...validated,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, basePath);
  }
}

export async function updateSpendEntry(
  uid: string,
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
): Promise<void> {
  const path = `users/${uid}/spends/${existing.id}`;
  const todayIso = getTodayIsoDate();
  const validated = buildValidatedSpendPayload(
    {
      id: existing.id,
      userId: uid,
      entryType: updates.entryType,
      rawInput: existing.rawInput,
      merchant: updates.merchant,
      description: updates.description,
      amount: updates.amount,
      currency: updates.currency,
      amountInBase: updates.amountInBase,
      baseCurrency: updates.baseCurrency,
      category: updates.category,
      spentDate: updates.spentDate,
      aiParsed: existing.aiParsed,
    },
    todayIso
  );

  const ref = doc(db, 'users', uid, 'spends', existing.id);
  try {
    await updateDoc(ref, {
      entryType: validated.entryType,
      merchant: validated.merchant,
      description: validated.description,
      amount: validated.amount,
      currency: validated.currency,
      amountInBase: validated.amountInBase,
      baseCurrency: validated.baseCurrency,
      category: validated.category,
      spentDate: validated.spentDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSpendEntry(uid: string, spendId: string): Promise<void> {
  const path = `users/${uid}/spends/${spendId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'spends', spendId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
