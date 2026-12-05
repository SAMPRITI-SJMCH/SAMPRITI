import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { getBytes, ref, uploadBytes } from 'firebase/storage';

const PROJECT_ID = 'demo-sampriti-rules-test';
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
    storage: {
      rules: readFileSync('storage.rules', 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearStorage();
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'members', 'admin1'), { uid: 'admin1', role: 'super_admin', status: 'active' });
    await setDoc(doc(db, 'members', 'sec1'), { uid: 'sec1', role: 'secretary', status: 'active' });
    await setDoc(doc(db, 'members', 'mem1'), { uid: 'mem1', role: 'member', status: 'active' });
    await setDoc(doc(db, 'members', 'mem2'), { uid: 'mem2', role: 'member', status: 'active' });
    await setDoc(doc(db, 'members', 'susp1'), { uid: 'susp1', role: 'member', status: 'suspended' });
  });
});

describe('Storage Security Rules — Spark Cross-Service & Claims Support', () => {
  const sampleImage = new Uint8Array([137, 80, 78, 71]);
  const samplePdf = new Uint8Array([37, 80, 68, 70]);

  it('allows active member to upload own avatar and active peer to read it, blocking suspended/unapproved callers', async () => {
    const mem1Storage = testEnv.authenticatedContext('mem1').storage();
    await assertSucceeds(uploadBytes(ref(mem1Storage, 'profiles/mem1/avatar.png'), sampleImage, { contentType: 'image/png' }));

    const secStorage = testEnv.authenticatedContext('sec1').storage();
    await assertSucceeds(getBytes(ref(secStorage, 'profiles/mem1/avatar.png')));

    const suspStorage = testEnv.authenticatedContext('susp1').storage();
    await assertFails(getBytes(ref(suspStorage, 'profiles/mem1/avatar.png')));
    await assertFails(uploadBytes(ref(suspStorage, 'profiles/susp1/avatar.png'), sampleImage, { contentType: 'image/png' }));

    const unauthStorage = testEnv.unauthenticatedContext().storage();
    await assertFails(getBytes(ref(unauthStorage, 'profiles/mem1/avatar.png')));
  });

  it('allows staff (via Spark Firestore fallback without custom claims) to upload event assets and blocks members', async () => {
    const secStorage = testEnv.authenticatedContext('sec1').storage();
    await assertSucceeds(uploadBytes(ref(secStorage, 'events/evt1/documents/brief.pdf'), samplePdf, { contentType: 'application/pdf' }));

    const memStorage = testEnv.authenticatedContext('mem1').storage();
    await assertFails(uploadBytes(ref(memStorage, 'events/evt1/documents/brief.pdf'), samplePdf, { contentType: 'application/pdf' }));
    await assertSucceeds(getBytes(ref(memStorage, 'events/evt1/documents/brief.pdf')));
  });

  it('protects task_submissions files to owner and staff only', async () => {
    const mem1Storage = testEnv.authenticatedContext('mem1').storage();
    await assertSucceeds(
      uploadBytes(ref(mem1Storage, 'task_submissions/task1/mem1/work.pdf'), samplePdf, { contentType: 'application/pdf' }),
    );

    const peerStorage = testEnv.authenticatedContext('mem2').storage();
    await assertFails(getBytes(ref(peerStorage, 'task_submissions/task1/mem1/work.pdf')));

    const adminStorage = testEnv.authenticatedContext('admin1').storage();
    await assertSucceeds(getBytes(ref(adminStorage, 'task_submissions/task1/mem1/work.pdf')));
  });

  it('immediately revokes Storage staff access when an outgoing secretary is demoted even with a stale custom claim', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'members', 'sec1'), { uid: 'sec1', role: 'member', status: 'active' });
    });
    const staleSecStorage = testEnv.authenticatedContext('sec1', { role: 'secretary' }).storage();
    await assertFails(
      uploadBytes(ref(staleSecStorage, 'events/evt1/documents/unauthorized.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
    await assertFails(
      uploadBytes(ref(staleSecStorage, 'tasks/task1/brief/unauthorized.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
  });

  it('denies Storage access when an active members/{uid} record is absent even with super_admin custom claims', async () => {
    const phantomStorage = testEnv
      .authenticatedContext('no_member_doc_uid', { role: 'super_admin' })
      .storage();
    await assertFails(
      uploadBytes(ref(phantomStorage, 'events/evt1/documents/forged.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
    await assertFails(
      uploadBytes(ref(phantomStorage, 'profiles/no_member_doc_uid/avatar.png'), sampleImage, {
        contentType: 'image/png',
      }),
    );
  });

  it('allows staff to upload society branding logos under /branding/sampriti/ while keeping member writes blocked', async () => {
    const secStorage = testEnv.authenticatedContext('sec1').storage();
    await assertSucceeds(
      uploadBytes(ref(secStorage, 'branding/sampriti/logo.png'), sampleImage, {
        contentType: 'image/png',
      }),
    );

    const memStorage = testEnv.authenticatedContext('mem1').storage();
    await assertSucceeds(getBytes(ref(memStorage, 'branding/sampriti/logo.png')));
    await assertFails(
      uploadBytes(ref(memStorage, 'branding/sampriti/fake.png'), sampleImage, {
        contentType: 'image/png',
      }),
    );

    // Rejects non-image uploads to branding assets
    await assertFails(
      uploadBytes(ref(secStorage, 'branding/sampriti/script.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
  });

  it('grants custom-role Storage upload access and revokes it immediately when archived', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'role_definitions', 'event_convener'), {
        id: 'event_convener',
        name: 'Event Convener',
        status: 'active',
        permissions: { 'events.manage': true },
      });
      await setDoc(doc(db, 'members', 'mem1'), {
        uid: 'mem1',
        role: 'member',
        status: 'active',
        customRoleId: 'event_convener',
      });
    });

    const memStorage = testEnv.authenticatedContext('mem1').storage();
    await assertSucceeds(
      uploadBytes(ref(memStorage, 'events/evt_custom/documents/schedule.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );

    // Archive custom role -> immediate Storage permission revocation
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'role_definitions', 'event_convener'), {
        id: 'event_convener',
        name: 'Event Convener',
        status: 'archived',
        permissions: { 'events.manage': true },
      });
    });

    await assertFails(
      uploadBytes(ref(memStorage, 'events/evt_custom/documents/revoked.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
  });
});
