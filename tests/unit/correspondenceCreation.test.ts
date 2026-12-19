import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOfficialLetter, nominateRecognition } from '@/services/db/correspondence.repo';

const mocks = vi.hoisted(() => ({
  setDoc: vi.fn(),
  getDocFromServer: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => name),
  doc: vi.fn((name) => ({ id: 'new-record', path: name + '/new-record' })),
  getDocFromServer: mocks.getDocFromServer,
  setDoc: mocks.setDoc,
}));

vi.mock('@/services/firebase/client', () => ({
  getFirebaseClient: () => ({ db: {} }),
}));

const actor = { uid: 'preparer', name: 'Officer' };
const award = {
  sessionId: '2026-2027', sessionLabel: 'Academic year', categoryKey: 'achievement', categoryLabel: 'Achievement',
  recipientUids: ['recipient'], recipientName: 'Member', title: 'Recognition award', citation: 'Approved evidence.',
  evidenceRefs: [{ module: 'claim' as const, id: 'claim-id', label: 'claim-id' }],
};
const letter = {
  sessionId: '2026-2027', sessionLabel: 'Academic year', letterType: 'appointment' as const,
  templateId: 'appointment', templateVersionId: 'config_1_appointment', templateLabel: 'Appointment',
  confidentialityLevel: 'recipient_and_officers' as const, recipientUid: 'recipient', recipientName: 'Member',
  subject: 'Appointment', bodyParagraphs: ['Letter content.'], signatoriesSnapshot: [],
};

describe('Phase 5D.3C-E creation retries', () => {
  const denial = new Error('Missing or insufficient permissions');

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.setDoc.mockRejectedValue(denial);
  });

  it('recognizes an already committed nomination when the same create is replayed', async () => {
    mocks.getDocFromServer.mockImplementation(async () => {
      const original = mocks.setDoc.mock.calls[0][1];
      return { exists: () => true, data: () => Object.fromEntries(Object.entries(original).reverse()) };
    });
    await expect(nominateRecognition(award, actor)).resolves.toBeUndefined();
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
  });

  it('recovers the same letter draft ID when its create acknowledgement is lost', async () => {
    mocks.getDocFromServer.mockImplementation(async () => ({
      exists: () => true, data: () => mocks.setDoc.mock.calls[0][1],
    }));
    await expect(createOfficialLetter(letter, actor)).resolves.toBe('new-record');
  });

  it('preserves a genuine denial and rejects a different record at the same path', async () => {
    mocks.getDocFromServer.mockRejectedValueOnce(denial);
    await expect(nominateRecognition(award, actor)).rejects.toBe(denial);
    mocks.getDocFromServer.mockImplementationOnce(async () => ({
      exists: () => true, data: () => ({ ...mocks.setDoc.mock.calls[1][1], subject: 'Different letter' }),
    }));
    await expect(createOfficialLetter(letter, actor)).rejects.toBe(denial);
  });
});
