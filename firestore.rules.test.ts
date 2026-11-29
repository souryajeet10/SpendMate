/**
 * Security Rules Specification & Verification Cases for Spend Mate
 * Covers the "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface SecurityTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    name: '01. Unauthenticated Write',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: null,
    payload: { id: 's1', userId: 'u1', merchant: 'Coffee' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified Email Write',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: false },
    payload: { id: 's1', userId: 'u1', merchant: 'Coffee' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Cross-User PII Profile Get',
    operation: 'get',
    path: '/users/u1',
    auth: { uid: 'u2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Cross-User Spend List',
    operation: 'list',
    path: '/users/u1/spends',
    auth: { uid: 'u2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Identity Spoofing on Create',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: true },
    payload: { id: 's1', userId: 'u2', merchant: 'Coffee', amount: 5 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Orphaned Subcollection Write (No Parent Profile)',
    operation: 'create',
    path: '/users/u_missing/spends/s1',
    auth: { uid: 'u_missing', email_verified: true },
    payload: { id: 's1', userId: 'u_missing', merchant: 'Coffee', amount: 5 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Shadow Ghost Field Injection',
    operation: 'create',
    path: '/users/u1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      uid: 'u1',
      displayName: 'Alex',
      email: 'alex@example.com',
      baseCurrency: 'USD',
      monthlyBudget: 2000,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. ID Poisoning (Invalid Characters)',
    operation: 'create',
    path: '/users/u1/spends/bad$id',
    auth: { uid: 'u1', email_verified: true },
    payload: { id: 'bad$id', userId: 'u1', merchant: 'Coffee', amount: 5 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Client Timestamp Forgery',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      id: 's1',
      userId: 'u1',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Negative Spend Amount',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      id: 's1',
      userId: 'u1',
      amount: -25,
      amountInBase: -25,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Invalid Category Enum',
    operation: 'create',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      id: 's1',
      userId: 'u1',
      category: 'ArbitraryCategory',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Immutable Field Tampering on Update',
    operation: 'update',
    path: '/users/u1/spends/s1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      userId: 'u2',
      merchant: 'Updated Merchant',
    },
    expected: 'PERMISSION_DENIED',
  },
];
