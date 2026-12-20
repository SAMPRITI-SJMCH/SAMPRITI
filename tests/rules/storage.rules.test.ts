import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';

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
}, 120_000);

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
    await setDoc(doc(db, 'tasks', 'task1'), {
      title: 'Seeded Storage Test Task',
      assignedTo: ['mem1'],
      creditValue: 20,
    });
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

  it('enforces workflow attachment MIME allowlist and blocks unassigned task file uploads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tasks', 'photo_only_task'), {
        title: 'Campus Photography Contest Task',
        assignedTo: ['mem1'],
        creditValue: 20,
        workflowSnapshot: {
          submissionRequirements: {
            allowedAttachmentTypes: ['image'],
          },
        },
      });
    });

    const mem1Storage = testEnv.authenticatedContext('mem1').storage();
    const mem2Storage = testEnv.authenticatedContext('mem2').storage();

    // mem1 CAN upload PNG image for photography workflow
    await assertSucceeds(
      uploadBytes(ref(mem1Storage, 'task_submissions/photo_only_task/mem1/entry.png'), sampleImage, {
        contentType: 'image/png',
      }),
    );
    // mem1 CANNOT upload PDF when workflow allows only ['image']
    await assertFails(
      uploadBytes(ref(mem1Storage, 'task_submissions/photo_only_task/mem1/wrong.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
    // Unassigned mem2 CANNOT upload into photo_only_task or non-existent task
    await assertFails(
      uploadBytes(ref(mem2Storage, 'task_submissions/photo_only_task/mem2/unassigned.png'), sampleImage, {
        contentType: 'image/png',
      }),
    );
    await assertFails(
      uploadBytes(ref(mem1Storage, 'task_submissions/nonexistent_task/mem1/orphan.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
  });

  it('enforces opaque uploadKey isolation for anonymous competition entries without UID paths', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'judge1'), { uid: 'judge1', role: 'member', status: 'active' });
      await setDoc(doc(db, 'events', 'comp_blind'), {
        title: 'Blind Essay Contest',
        publicationStatus: 'published',
        isCompetition: true,
        roundRules: {
          round_1: {
            scoringStatus: 'scoring_open',
            assignedJudges: { judge1: true },
            assignedJudgeList: ['judge1'],
            anonymousJudging: true,
          },
        },
      });
      await setDoc(doc(db, 'event_registrations', 'comp_blind__mem1'), {
        eventId: 'comp_blind',
        uid: 'mem1',
        status: 'approved',
        uploadKey: 'uk_opaque_991',
      });
    });

    const mem1Storage = testEnv.authenticatedContext('mem1').storage();
    const mem2Storage = testEnv.authenticatedContext('mem2').storage();
    const judgeStorage = testEnv.authenticatedContext('judge1').storage();

    // Rejects UID-based path (would leak participant identity!) or mismatched uploadKey
    await assertFails(
      uploadBytes(ref(mem1Storage, 'competition_entries/comp_blind/round_1/mem1/leak.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );
    await assertFails(
      uploadBytes(ref(mem1Storage, 'competition_entries/comp_blind/round_1/uk_wrong/bad.pdf'), samplePdf, {
        contentType: 'application/pdf',
      }),
    );

    // Succeeds via opaque uploadKey; assigned judge can read without seeing UID; unassigned peer cannot read
    await assertSucceeds(
      uploadBytes(
        ref(mem1Storage, 'competition_entries/comp_blind/round_1/uk_opaque_991/blind_submission_1.pdf'),
        samplePdf,
        { contentType: 'application/pdf' },
      ),
    );
    await assertSucceeds(
      getBytes(ref(judgeStorage, 'competition_entries/comp_blind/round_1/uk_opaque_991/blind_submission_1.pdf')),
    );
    await assertFails(
      getBytes(ref(mem2Storage, 'competition_entries/comp_blind/round_1/uk_opaque_991/blind_submission_1.pdf')),
    );
  });

  it('isolates draft CMS media from public reads, enforces MIME safety, and blocks deleting referenced public assets', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'media_assets', 'med_draft_1'), {
        id: 'med_draft_1',
        status: 'draft',
        activePublishedReleaseRefs: 0,
      });
      await setDoc(doc(db, 'media_assets', 'med_pub_1'), {
        id: 'med_pub_1',
        status: 'published',
        activePublishedReleaseRefs: 1,
      });
    });

    const secStorage = testEnv.authenticatedContext('sec1').storage();
    const memStorage = testEnv.authenticatedContext('mem1').storage();
    const unauthStorage = testEnv.unauthenticatedContext().storage();

    // Draft CMS upload succeeds for Secretary, rejects disallowed executable/SVG MIME, and blocks unauth/members from reading
    await assertSucceeds(
      uploadBytes(ref(secStorage, 'cms_media/draft/med_draft_1/preview.png'), sampleImage, { contentType: 'image/png' }),
    );
    await assertFails(
      uploadBytes(ref(secStorage, 'cms_media/draft/med_draft_1/xss.svg'), sampleImage, { contentType: 'image/svg+xml' }),
    );
    await assertFails(getBytes(ref(unauthStorage, 'cms_media/draft/med_draft_1/preview.png')));
    await assertFails(getBytes(ref(memStorage, 'cms_media/draft/med_draft_1/preview.png')));

    // Public CMS upload succeeds cleanly, is readable by visitors only when media_assets status == 'published', and cannot be deleted while published
    await assertSucceeds(
      uploadBytes(ref(secStorage, 'cms_media/public/med_pub_1/banner.png'), sampleImage, { contentType: 'image/png' }),
    );
    await assertSucceeds(getBytes(ref(unauthStorage, 'cms_media/public/med_pub_1/banner.png')));
    await assertFails(deleteObject(ref(secStorage, 'cms_media/public/med_pub_1/banner.png')));

    // Draft unused file CAN be deleted by Secretary
    await assertSucceeds(deleteObject(ref(secStorage, 'cms_media/draft/med_draft_1/preview.png')));
  });
});
