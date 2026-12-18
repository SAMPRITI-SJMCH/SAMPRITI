import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  user: null as {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    emailVerified: boolean;
  } | null,
  docs: new Map<string, Record<string, unknown>>(),
  readErrors: new Map<string, Error>(),
  writtenDocs: [] as Array<{ path: string; data: Record<string, unknown> }>,
  updatedDocs: [] as Array<{ path: string; data: Record<string, unknown> }>,
}));

vi.mock('@/services/firebase/client', () => ({
  getFirebaseClient: () => ({
    db: { __mockDb: true },
    auth: { currentUser: mockState.user },
  }),
}));

vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(async () => ({ id: 'audit_mock_1' })),
  collection: vi.fn((_db: unknown, name: string) => ({ path: name })),
  deleteDoc: vi.fn(),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  getDoc: vi.fn(async (ref: { path: string }) => {
    const err = mockState.readErrors.get(ref.path);
    if (err) {
      throw err;
    }
    const data = mockState.docs.get(ref.path);
    return {
      id: ref.path.split('/').pop() || '',
      exists: () => data !== undefined,
      data: () => (data ? { ...data } : undefined),
    };
  }),
  getDocs: vi.fn(async () => ({ docs: [], size: 0 })),
  query: vi.fn(),
  runTransaction: vi.fn(),
  setDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    mockState.docs.set(ref.path, { ...data });
    mockState.writtenDocs.push({ path: ref.path, data: { ...data } });
  }),
  updateDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    const prev = mockState.docs.get(ref.path) || {};
    mockState.docs.set(ref.path, { ...prev, ...data });
    mockState.updatedDocs.push({ path: ref.path, data: { ...data } });
  }),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-time'),
  writeBatch: vi.fn(() => {
    const ops: Array<() => void> = [];
    const stage = (ref: {path:string}, data:Record<string,unknown>) =>
      ops.push(() => mockState.docs.set(ref.path,{...mockState.docs.get(ref.path),...data}));
    return { set: stage, update: stage, commit:async () => ops.forEach(op => op()) };
  }),
}));

import { sparkBackendApi } from '@/services/functions/sparkFallback';

describe('Super Admin Google Sign-In & Spark syncSelfMemberProfile diagnostics', () => {
  beforeEach(() => {
    mockState.docs.clear();
    mockState.readErrors.clear();
    mockState.writtenDocs.length = 0;
    mockState.updatedDocs.length = 0;
    mockState.user = {
      uid: 'google_super_uid_1',
      email: 'designated.admin@example.org',
      displayName: 'Designated Custodian',
      photoURL: null,
      emailVerified: true,
    };
    mockState.docs.set('system_settings/portal_config', { registrationMode: 'invite_only' });
  });

  it('provisions a verified Super Admin from unlocked bootstrap in invite_only mode and locks custody', async () => {
    mockState.docs.set('system_settings/bootstrap', {
      superAdminEmail: 'designated.admin@example.org',
    });

    const res = await sparkBackendApi.syncSelfMemberProfile({});

    expect(res).toEqual({
      created: true,
      role: 'super_admin',
      pendingVerifiedRole: null,
    });
    expect(mockState.docs.get('members/google_super_uid_1')?.role).toBe('super_admin');
    expect(mockState.docs.get('system_settings/bootstrap')?.claimedByUid).toBe('google_super_uid_1');
    expect(mockState.docs.get('system_settings/bootstrap')?.bootstrapLocked).toBe(true);
  });

  it('keeps an existing Super Admin signed in directly even after bootstrap is locked', async () => {
    mockState.docs.set('system_settings/bootstrap', {
      superAdminEmail: 'designated.admin@example.org',
      claimedByUid: 'google_super_uid_1',
      bootstrapLocked: true,
    });
    mockState.docs.set('members/google_super_uid_1', {
      uid: 'google_super_uid_1',
      email: 'designated.admin@example.org',
      role: 'super_admin',
      status: 'active',
    });

    const res = await sparkBackendApi.syncSelfMemberProfile({});
    expect(res.created).toBe(false);
    expect(res.role).toBe('super_admin');
    expect(res.enrollmentRequired).toBeUndefined();
  });

  it('requires enrollment if a different UID signs in with the same email after bootstrap is locked', async () => {
    mockState.docs.set('system_settings/bootstrap', {
      superAdminEmail: 'designated.admin@example.org',
      claimedByUid: 'original_password_uid',
      bootstrapLocked: true,
    });

    const res = await sparkBackendApi.syncSelfMemberProfile({});
    expect(res.enrollmentRequired).toBe(true);
    expect(res.created).toBe(false);
  });

  it('propagates Firestore permission errors instead of misinterpreting them as pending_approval', async () => {
    const permErr = Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    });
    mockState.readErrors.set('system_settings/bootstrap', permErr);

    await expect(sparkBackendApi.syncSelfMemberProfile({})).rejects.toThrow(/insufficient permissions/i);
  });
});
