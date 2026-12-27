/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Security Rules Specification & Test Cases for Audiory Firestore Rules.
 * Verifies the 12 adversarial payloads defined in security_spec.md.
 */

export interface RuleTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
  note: string;
}

export const AUDIORY_SECURITY_TEST_CASES: RuleTestCase[] = [
  {
    name: '1. Identity spoofing on book create',
    operation: 'create',
    path: '/books/b1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'ownerId="bob" rejected because ownerId must equal request.auth.uid',
  },
  {
    name: '2. Shadow field injection on user profile create',
    operation: 'create',
    path: '/users/alice',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'Extra field isAdmin:true rejected by keys().hasOnly()',
  },
  {
    name: '3. Cross-user PII read',
    operation: 'get',
    path: '/users/bob',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'Non-owner non-admin cannot read another user profile',
  },
  {
    name: '4. Blanket book list scraping',
    operation: 'list',
    path: '/books',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'Unfiltered list fails existing().ownerId == request.auth.uid',
  },
  {
    name: '5. Unverified admin email spoofing',
    operation: 'get',
    path: '/users/bob',
    auth: { uid: 'eve', email: 'samuel.abiodun@chrischarisconcept.org', email_verified: false },
    expected: 'PERMISSION_DENIED',
    note: 'isAdmin() requires request.auth.token.email_verified == true',
  },
  {
    name: '6. Orphan chapter creation under foreign book',
    operation: 'create',
    path: '/books/bobs_book/chapters/c1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'isBookOwner(bookId) verifies parent document ownerId',
  },
  {
    name: '7. Path ID poisoning with illegal characters',
    operation: 'create',
    path: '/books/bad id with spaces!',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'isValidId enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    name: '8. Immortal ownerId/createdAt mutation',
    operation: 'update',
    path: '/books/b1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'ownerId and createdAt immutability gates block mutation',
  },
  {
    name: '9. Value poisoning on progressPercent update',
    operation: 'update',
    path: '/books/b1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'isValidBook enforces progressPercent >= 0 && <= 100',
  },
  {
    name: '10. Client-forged createdAt timestamp',
    operation: 'create',
    path: '/books/b1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'createdAt == request.time required on create',
  },
  {
    name: '11. Non-admin write to platformSettings',
    operation: 'update',
    path: '/platformSettings/global',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'Only verified isAdmin() may mutate platform settings',
  },
  {
    name: '12. Terminal completed job regression by non-admin',
    operation: 'update',
    path: '/audioJobs/j1',
    auth: { uid: 'alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    note: 'existing().status != "completed" prevents reopening finished jobs',
  },
];
