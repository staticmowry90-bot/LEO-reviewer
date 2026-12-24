/**
 * Phase 0 Security Rules Test Specification for L.E.O reviewer
 * Verifies all 12 "Dirty Dozen" adversarial payloads return PERMISSION_DENIED.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-tenant dossier read',
    path: '/users/userA/dossiers/dos-1',
    operation: 'get',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email device registration',
    path: '/users/userA/devices/dev-1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { ownerId: 'userA', deviceName: 'Phone', platform: 'ios' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Owner ID spoofing on dossier create',
    path: '/users/userA/dossiers/dos-2',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', fullName: 'Ofc. Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow ghost field injection (isVerified)',
    path: '/users/userA/dossiers/dos-3',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', isVerified: true, fullName: 'Ofc. Ghost' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-HTTPS sourceUrl injection',
    path: '/users/userA/appendedLinks/link-1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      officerId: 'me-msp-001',
      incidentId: 'inc-1',
      title: 'Bad Link',
      url: 'javascript:alert(1)',
      origin: 'official_public_records',
      datePublished: '2026-01-01',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID poisoning (>128 chars)',
    path: `/users/userA/dossiers/${'x'.repeat(180)}`,
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client forged timestamp on create',
    path: '/users/userA/iceReports/rep-1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      type: 'Sighting',
      city: 'Portland',
      state: 'ME',
      zip: '04101',
      lat: 43.65,
      lng: -70.25,
      summary: 'Forged timestamp entry for test.',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable createdAt mutation on update',
    path: '/users/userA/dossiers/dos-1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: '2021-01-01T00:00:00Z', destination: 'local_ledger' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning on whitelisted destination field',
    path: '/users/userA/dossiers/dos-1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { destination: 'global_override' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Oversize summary DoS (>2000 chars)',
    path: '/users/userA/appendedIncidents/inc-dos',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      officerId: 'me-msp-001',
      summary: 'A'.repeat(2500),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid enum value on ICE report type',
    path: '/users/userA/iceReports/rep-bad',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      type: 'InvalidType',
      city: 'Bangor',
      state: 'ME',
      zip: '04401',
      lat: 44.8,
      lng: -68.77,
      summary: 'Testing invalid enum rejection.',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-tenant list scraping on ICE reports & ICE misconduct',
    path: '/users/userA/iceMisconduct',
    operation: 'list',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Invalid division enum & non-HTTPS citation on ICE misconduct',
    path: '/users/userA/iceMisconduct/mis-bad',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      title: 'Test ICE Misconduct',
      division: 'FakeDivision',
      sourceUrl: 'http://insecure.example.com',
    },
    expected: 'PERMISSION_DENIED',
  },
];
