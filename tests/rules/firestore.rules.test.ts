import { buildInitialApprovalSlots } from '../../src/utils/meetingEngine';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { DEFAULT_PUBLISHED_CONFIG, createInitialDraftFromPublished } from '../../src/config/defaultPortalConfig';
import { BUILTIN_WORKFLOW_TEMPLATES, withWorkflowRuleIndex } from '../../src/config/defaultWorkflows';

const PROJECT_ID = 'demo-sampriti-rules-test';
let testEnv: RulesTestEnvironment;

function makeMember(
  uid: string,
  role: 'super_admin' | 'secretary' | 'member',
  email: string,
  status: 'active' | 'suspended' = 'active',
) {
  return {
    uid,
    name: `User ${uid}`,
    email,
    role,
    designation: role,
    joinedAt: '2026-01-01T00:00:00.000Z',
    status,
    stats: {
      totalCredits: 0,
      completedTasks: 0,
      pendingTasks: 0,
      overdueTasks: 0,
      completionRate: 0,
      eventsParticipated: 0,
    },
    achievements: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
}, 120_000);

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'system_settings', 'portal_config'), {
      registrationMode: 'invite_only',
      allowSelfProfileEdit: true,
    });
    await setDoc(doc(db, 'system_settings', 'credit_policy'), {
      secretaryMaxAwardPerAction: 50,
    });
    await setDoc(doc(db, 'system_settings', 'bootstrap'), {
      superAdminEmail: 'official-society@example.org',
      claimedByUid: 'admin1',
      bootstrapLocked: true,
    });

    await setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'official-society@example.org'));
    await setDoc(doc(db, 'members', 'sec1'), makeMember('sec1', 'secretary', 'sec1@example.org'));
    await setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@example.org'));
    await setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@example.org'));
    await setDoc(doc(db, 'members', 'susp1'), makeMember('susp1', 'member', 'susp1@example.org', 'suspended'));
    await setDoc(doc(db, 'members', 'legacy1'), {
      ...makeMember('legacy1', 'member', 'legacy1@example.org'),
      phone: '+91-9000000000',
    });
    await setDoc(doc(db, 'members', 'mem1', 'private', 'contact'), { phone: '+91-9999999999' });

    await setDoc(doc(db, 'member_invites', 'invited@example.org'), {
      email: 'invited@example.org',
      name: 'Invited Member',
      role: 'member',
      designation: 'Editorial Member',
      invitedByUid: 'admin1',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    // Legacy dormant super_admin invite to ensure rules neutralize it
    await setDoc(doc(db, 'member_invites', 'dormant-admin@example.org'), {
      email: 'dormant-admin@example.org',
      name: 'Dormant Admin Invite',
      role: 'super_admin',
      designation: 'Chief',
      invitedByUid: 'admin1',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    await setDoc(doc(db, 'tasks', 'task1'), {
      title: 'Copyedit Journal Vol 1',
      description: 'Proofread articles',
      assignedTo: ['mem1', 'mem2'],
      creditValue: 30,
      createdByUid: 'sec1',
      assigneeStates: {
        mem1: { uid: 'mem1', status: 'assigned', creditsAwarded: 0 },
        mem2: { uid: 'mem2', status: 'assigned', creditsAwarded: 0 },
      },
    });

    await setDoc(doc(db, 'tasks', 'task_approved'), {
      title: 'Completed Issue Review',
      description: 'Already approved',
      assignedTo: ['mem1'],
      creditValue: 20,
      createdByUid: 'sec1',
      assigneeStates: {
        mem1: { uid: 'mem1', status: 'approved', creditsAwarded: 20 },
      },
    });
  });
});

describe('Published Drive rollout', () => {
  it('restricts the roster and grants a revision marker only to selected active members', async () => {
    const path = 'config_published/sampriti/submission_rollout';
    const admin = testEnv.authenticatedContext('admin1').firestore();
    const policy = doc(admin, path, 'policy');
    const roster = doc(admin, path, 'pilot_roster');
    const gate = doc(admin, path, 'pilot_gate');
    const revision = '00000000-0000-4000-8000-000000000000';
    const batch = writeBatch(admin);
    batch.set(policy, { mode: 'pilot', revision });
    batch.set(roster, { revision, uids: 'mem1,susp1' });
    batch.set(gate, { revision });
    await assertSucceeds(batch.commit());
    await assertSucceeds(getDoc(roster));
    await assertFails(getDoc(gate));
    const eligible = testEnv.authenticatedContext('mem1').firestore();
    expect((await assertSucceeds(getDoc(doc(eligible, path, 'pilot_gate')))).data()).toEqual({ revision });
    for (const uid of ['mem1', 'mem2', 'sec1', 'susp1']) {
      const db = testEnv.authenticatedContext(uid, { role: 'super_admin' }).firestore();
      await assertFails(getDoc(doc(db, path, 'pilot_roster')));
      await assertFails(getDocs(collection(db, path)));
      if (uid !== 'mem1') await assertFails(getDoc(doc(db, path, 'pilot_gate')));
      for (const key of ['policy', 'pilot_roster', 'pilot_gate']) {
        await assertFails(setDoc(doc(db, path, key), { mode: 'all', revision, uids: uid }));
      }
    }
    await assertSucceeds(updateDoc(roster, { uids: 'mem1, invalid' }));
    await assertFails(getDoc(doc(eligible, path, 'pilot_gate')));
    await assertSucceeds(updateDoc(roster, { uids: 'mem2' }));
    await assertFails(getDoc(doc(eligible, path, 'pilot_gate')));
  });
});

describe('Private submission drafts', () => {
  it('allows an assigned active member to save, restore and discard a draft', async () => {
    const db = testEnv.authenticatedContext('mem1').firestore();
    const ref = doc(db, 'members', 'mem1', 'submission_drafts', 'task1');
    const draft = { summary: 'Draft notes', links: '', checklistAcknowledged: false };
    await assertSucceeds(setDoc(ref, draft));
    expect((await assertSucceeds(getDoc(ref))).data()).toEqual(draft);
    await assertFails(setDoc(ref, { ...draft, bytes: 'binary data' }));
    await assertFails(setDoc(doc(db, 'members', 'mem1', 'submission_drafts', 'missing'), draft));
    await assertSucceeds(deleteDoc(ref));
  });

  it('denies cross-account and suspended access, including stale elevated claims', async () => {
    const owner = testEnv.authenticatedContext('mem1').firestore();
    const draft = { summary: 'Private notes', links: '', checklistAcknowledged: false };
    await assertSucceeds(setDoc(doc(owner, 'members', 'mem1', 'submission_drafts', 'task1'), draft));
    for (const uid of ['mem2', 'admin1', 'susp1']) {
      const db = testEnv.authenticatedContext(uid, { role: 'super_admin' }).firestore();
      const ref = doc(db, 'members', 'mem1', 'submission_drafts', 'task1');
      await assertFails(getDoc(ref));
      await assertFails(deleteDoc(ref));
    }
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'members', 'mem1'), { status: 'suspended' });
    });
    const revoked = doc(owner, 'members', 'mem1', 'submission_drafts', 'task1');
    await assertFails(getDoc(revoked));
    await assertFails(setDoc(revoked, draft));
  });
});

describe('1. Stale Claims Rejection, Unauthorized Access & Enrollment', () => {
  it('denies privileged and member access when an active members/{uid} doc is absent even with super_admin custom claims', async () => {
    const stalePhantomAdmin = testEnv
      .authenticatedContext('phantom_admin', {
        email: 'phantom@example.org',
        email_verified: true,
        role: 'super_admin',
      })
      .firestore();

    await assertFails(getDoc(doc(stalePhantomAdmin, 'members', 'mem1')));
    await assertFails(getDoc(doc(stalePhantomAdmin, 'audit_logs', 'any_log')));
    await assertFails(
      setDoc(doc(stalePhantomAdmin, 'tasks', 'forged_task'), {
        title: 'Forged',
        assignedTo: ['mem1'],
        creditValue: 10,
      }),
    );
    await assertFails(
      setDoc(doc(stalePhantomAdmin, 'config_published', 'sampriti'), DEFAULT_PUBLISHED_CONFIG),
    );
  });

  it('denies unauthenticated users and blocks uninvited self-registration in invite_only mode', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'members', 'mem1')));
    await assertFails(getDoc(doc(unauthDb, 'config_published', 'sampriti')));

    const newcomerDb = testEnv
      .authenticatedContext('newcomer1', { email: 'newcomer@example.org', email_verified: true })
      .firestore();
    await assertFails(setDoc(doc(newcomerDb, 'members', 'newcomer1'), makeMember('newcomer1', 'member', 'newcomer@example.org')));
    await assertFails(getDoc(doc(newcomerDb, 'members', 'mem1')));
  });

  it('allows pending enrollment_request submission and staff approval', async () => {
    const applicantDb = testEnv
      .authenticatedContext('newcomer1', { email: 'newcomer@example.org', email_verified: true })
      .firestore();
    await assertSucceeds(
      setDoc(doc(applicantDb, 'enrollment_requests', 'newcomer1'), {
        uid: 'newcomer1',
        email: 'newcomer@example.org',
        name: 'New Contributor',
        designation: 'Member',
        status: 'pending',
        requestedAt: '2026-02-01T00:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
      }),
    );
    await assertFails(updateDoc(doc(applicantDb, 'enrollment_requests', 'newcomer1'), { status: 'approved' }));

    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    await assertSucceeds(setDoc(doc(secDb, 'members', 'newcomer1'), { ...makeMember('newcomer1', 'member', 'newcomer@example.org'), joinedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await assertSucceeds(
      updateDoc(doc(secDb, 'enrollment_requests', 'newcomer1'), {
        status: 'approved',
        reviewedByUid: 'sec1',
      }),
    );
  });
});

describe('2. Permanent Bootstrap Lock & Dormant Invite Protection', () => {
  it('permanently locks bootstrap after initial claim and prevents dormant super_admin invite escalation', async () => {
    // Locked bootstrap rejects a second UID claiming official-society@example.org
    const secondUid = testEnv
      .authenticatedContext('attacker_boot', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(secondUid, 'members', 'attacker_boot'), makeMember('attacker_boot', 'super_admin', 'official-society@example.org')),
    );

    // Dormant invite with role=='super_admin' cannot mint super_admin
    const dormantCaller = testEnv
      .authenticatedContext('dormant1', { email: 'dormant-admin@example.org', email_verified: true })
      .firestore();
    await assertFails(
      setDoc(doc(dormantCaller, 'members', 'dormant1'), makeMember('dormant1', 'super_admin', 'dormant-admin@example.org')),
    );

    // Normal invited member claims strictly once and replay fails
    const invitedDb = testEnv.authenticatedContext('invUid1', { email: 'invited@example.org', email_verified: true }).firestore();
    const invited = { ...makeMember('invUid1', 'member', 'invited@example.org'), joinedAt: serverTimestamp(), updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(invitedDb,'members/invUid1'),invited));
    const claim = writeBatch(invitedDb);
    claim.set(doc(invitedDb,'members/invUid1'),invited);
    claim.update(doc(invitedDb,'member_invites/invited@example.org'),{claimedByUid:'invUid1',claimedAt:serverTimestamp()});
    await assertSucceeds(claim.commit());

    const replayDb = testEnv.authenticatedContext('invUid2', { email: 'invited@example.org', email_verified: true }).firestore();
    await assertFails(updateDoc(doc(replayDb, 'member_invites', 'invited@example.org'), { claimedByUid: 'invUid2', claimedAt: 'later' }));

    // Staff cannot create privileged invites (secretary cannot invite secretary, nobody can invite super_admin)
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(secDb, 'member_invites', 'sec_escalate@example.org'), {
        email: 'sec_escalate@example.org',
        name: 'Escalate',
        role: 'secretary',
        designation: 'Secretary',
        invitedByUid: 'sec1',
      }),
    );
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(admin1Db, 'member_invites', 'escalate@example.org'), {
        email: 'escalate@example.org',
        name: 'Escalate',
        role: 'super_admin',
        designation: 'Chief',
        invitedByUid: 'admin1',
      }),
    );
  });
});

describe('3. Rule-Enforced Custody Protection & Two-Step Verified Succession', () => {
  it('blocks direct raw API removal or suspension of bootstrap custodian Super Admin', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();

    await assertFails(updateDoc(doc(admin1Db, 'members', 'admin1'), { role: 'secretary' }));
    await assertFails(updateDoc(doc(admin1Db, 'members', 'admin1'), { status: 'suspended' }));
    await assertFails(deleteDoc(doc(admin1Db, 'members', 'admin1')));
    // Super Admin CAN update other members cleanly (proving custody lock, not expression limit, blocked admin1 self-demotion)
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'mem2'), { role: 'secretary', updatedAt: 'now' }));
  });

  it('rejects concurrent, cancelled, expired, wrong-UID, unverified, and non-atomic succession attempts', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const futureMs = Date.now() + 3_600_000;

    // Invalid suspended nominee fails
    await assertFails(
      setDoc(doc(admin1Db, 'system_settings', 'succession'), {
        incomingUid: 'susp1',
        incomingEmail: 'susp1@example.org',
        outgoingUid: 'admin1',
        demoteOutgoingTo: 'secretary',
        status: 'pending_acceptance',
        nominatedAt: 'now',
        expiresAtMs: futureMs,
      }),
    );

    // Valid nomination for sec1
    await assertSucceeds(
      setDoc(doc(admin1Db, 'system_settings', 'succession'), {
        incomingUid: 'sec1',
        incomingEmail: 'sec1@example.org',
        outgoingUid: 'admin1',
        demoteOutgoingTo: 'secretary',
        status: 'pending_acceptance',
        nominatedAt: 'now',
        expiresAtMs: futureMs,
      }),
    );

    // Concurrent overwrite of an active unexpired nomination is rejected
    await assertFails(
      setDoc(doc(admin1Db, 'system_settings', 'succession'), {
        incomingUid: 'mem1',
        incomingEmail: 'mem1@example.org',
        outgoingUid: 'admin1',
        demoteOutgoingTo: 'secretary',
        status: 'pending_acceptance',
        nominatedAt: 'now',
        expiresAtMs: futureMs + 1000,
      }),
    );

    // Wrong UID (mem1) cannot accept sec1's nomination
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    await assertFails(
      updateDoc(doc(mem1Db, 'members', 'mem1'), { role: 'super_admin', status: 'active', updatedAt: 'now' }),
    );

    // Unverified sec1 cannot accept custody
    const unverifiedSecDb = testEnv
      .authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: false })
      .firestore();
    const unverifiedBatch = writeBatch(unverifiedSecDb);
    unverifiedBatch.update(doc(unverifiedSecDb, 'members', 'sec1'), { role: 'super_admin', status: 'active', updatedAt: 'now' });
    unverifiedBatch.update(doc(unverifiedSecDb, 'system_settings', 'bootstrap'), {
      superAdminEmail: 'sec1@example.org',
      claimedByUid: 'sec1',
      bootstrapLocked: true,
      transferredFromUid: 'admin1',
      claimedAt: 'now',
      updatedAt: 'now',
    });
    unverifiedBatch.update(doc(unverifiedSecDb, 'members', 'admin1'), {
      role: 'secretary',
      roleRevokedAt: 'now',
      updatedAt: 'now',
    });
    unverifiedBatch.update(doc(unverifiedSecDb, 'system_settings', 'succession'), {
      status: 'completed',
      acceptedByUid: 'sec1',
      acceptedAt: 'now',
      updatedAt: 'now',
    });
    await assertFails(unverifiedBatch.commit());

    // Partial/non-atomic self-promotion by sec1 without updating bootstrap & succession is rejected
    const verifiedSecDb = testEnv
      .authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true })
      .firestore();
    await assertFails(
      updateDoc(doc(verifiedSecDb, 'members', 'sec1'), { role: 'super_admin', status: 'active', updatedAt: 'now' }),
    );

    // Cancelled nomination cannot be accepted
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'system_settings', 'succession'), {
        status: 'cancelled',
        cancelledByUid: 'admin1',
        cancelledAt: 'now',
        updatedAt: 'now',
      }),
    );
    await assertFails(
      updateDoc(doc(verifiedSecDb, 'members', 'sec1'), { role: 'super_admin', status: 'active', updatedAt: 'now' }),
    );

    // Expired nomination cannot be accepted
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'system_settings', 'succession'), {
        incomingUid: 'sec1',
        incomingEmail: 'sec1@example.org',
        outgoingUid: 'admin1',
        demoteOutgoingTo: 'secretary',
        status: 'pending_acceptance',
        nominatedAt: 'old',
        expiresAtMs: Date.now() - 60_000,
      });
    });
    const expiredBatch = writeBatch(verifiedSecDb);
    expiredBatch.update(doc(verifiedSecDb, 'members', 'sec1'), { role: 'super_admin', status: 'active', updatedAt: 'now' });
    expiredBatch.update(doc(verifiedSecDb, 'system_settings', 'bootstrap'), {
      superAdminEmail: 'sec1@example.org',
      claimedByUid: 'sec1',
      bootstrapLocked: true,
      transferredFromUid: 'admin1',
      claimedAt: 'now',
      updatedAt: 'now',
    });
    expiredBatch.update(doc(verifiedSecDb, 'system_settings', 'succession'), {
      status: 'completed',
      acceptedByUid: 'sec1',
      acceptedAt: 'now',
      updatedAt: 'now',
    });
    await assertFails(expiredBatch.commit());
  });

  it('completes atomic incoming acceptance batch, revokes outgoing admin immediately, and blocks bootstrap re-escalation', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    await assertSucceeds(
      setDoc(doc(admin1Db, 'system_settings', 'succession'), {
        incomingUid: 'sec1',
        incomingEmail: 'sec1@example.org',
        outgoingUid: 'admin1',
        demoteOutgoingTo: 'member',
        status: 'pending_acceptance',
        nominatedAt: 'now',
        expiresAtMs: Date.now() + 3_600_000,
      }),
    );

    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const acceptBatch = writeBatch(secDb);
    acceptBatch.update(doc(secDb, 'members', 'sec1'), {
      role: 'super_admin',
      status: 'active',
      updatedAt: 'now',
    });
    acceptBatch.update(doc(secDb, 'system_settings', 'bootstrap'), {
      superAdminEmail: 'sec1@example.org',
      claimedByUid: 'sec1',
      bootstrapLocked: true,
      transferredFromUid: 'admin1',
      claimedAt: 'now',
      updatedAt: 'now',
    });
    acceptBatch.update(doc(secDb, 'members', 'admin1'), {
      role: 'member',
      roleRevokedAt: 'now',
      updatedAt: 'now',
    });
    acceptBatch.update(doc(secDb, 'system_settings', 'succession'), {
      status: 'completed',
      acceptedByUid: 'sec1',
      acceptedAt: 'now',
      updatedAt: 'now',
    });
    acceptBatch.set(doc(secDb, 'audit_logs', 'log_succession_1'), {
      actorUid: 'sec1',
      actorRole: 'super_admin',
      action: 'member.super_admin_succession_accepted',
      targetType: 'member',
      targetId: 'sec1',
      createdAt: 'now',
    });

    await assertSucceeds(acceptBatch.commit());

    // Verify new custody & immediate outgoing revocation even if admin1 holds stale custom claim
    const staleAdmin1Db = testEnv
      .authenticatedContext('admin1', {
        email: 'official-society@example.org',
        email_verified: true,
        role: 'super_admin',
      })
      .firestore();
    await assertFails(getDoc(doc(staleAdmin1Db, 'audit_logs', 'log_succession_1')));
    await assertFails(updateDoc(doc(staleAdmin1Db, 'members', 'admin1'), { role: 'super_admin' }));
    await assertFails(
      updateDoc(doc(staleAdmin1Db, 'system_settings', 'bootstrap'), {
        superAdminEmail: 'official-society@example.org',
        claimedByUid: 'admin1',
      }),
    );

    const newAdminSnap = await assertSucceeds(getDoc(doc(secDb, 'members', 'sec1')));
    expect(newAdminSnap.data()?.role).toBe('super_admin');
  });

  it('allows self-creation in open registrationMode without exceeding rule expression budget', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'system_settings', 'portal_config'), {
        registrationMode: 'open',
      });
    });
    const openUserDb = testEnv
      .authenticatedContext('openUser1', { email: 'openuser@example.org', email_verified: true })
      .firestore();
    await assertSucceeds(setDoc(doc(openUserDb, 'members', 'openUser1'), { ...makeMember('openUser1', 'member', 'openuser@example.org'), joinedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  });
});

describe('4. Stage 2.1 Configuration Engine Rules & Atomic Version Lifecycle', () => {
  it('enforces draft restrictions for Secretaries and atomic Draft -> Publish -> Rollback for Super Admins', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    // Super Admin seeds draft v0 and publishes v1 atomically
    const draft0 = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    await assertSucceeds(setDoc(doc(admin1Db, 'config_drafts', 'sampriti'), draft0));

    // Member cannot read or modify drafts or versions
    await assertFails(getDoc(doc(mem1Db, 'config_drafts', 'sampriti')));
    await assertFails(setDoc(doc(mem1Db, 'config_published', 'sampriti'), DEFAULT_PUBLISHED_CONFIG));

    // Secretary CAN update branding in draft
    await assertSucceeds(
      updateDoc(doc(secDb, 'config_drafts', 'sampriti'), {
        'branding.shortName': 'SAMPRITI-SEC',
        draftRevision: 2,
      }),
    );

    // Secretary CANNOT alter security-critical registrationMode or credit cap in draft, and CANNOT publish
    await assertFails(
      updateDoc(doc(secDb, 'config_drafts', 'sampriti'), {
        'session.registrationMode': 'open',
      }),
    );
    await assertFails(
      updateDoc(doc(secDb, 'config_drafts', 'sampriti'), {
        'workflowAndCredits.secretaryMaxAwardPerAction': 900,
      }),
    );

    // Super Admin publishes v1 cleanly via batch
    const v1 = {
      ...DEFAULT_PUBLISHED_CONFIG,
      publishedVersionId: 'sampriti_v0001',
      publishedVersionNumber: 1,
      publishedByUid: 'admin1',
      publishedByName: 'Admin',
      publishedAt: 'now',
      branding: { ...DEFAULT_PUBLISHED_CONFIG.branding, shortName: 'SAMPRITI-V1' },
    };
    const b1 = writeBatch(admin1Db);
    b1.set(doc(admin1Db, 'config_versions', 'sampriti_v0001'), {
      societyId: 'sampriti',
      versionNumber: 1,
      changeSummary: 'Initial publish',
      publishedAt: 'now',
      publishedByUid: 'admin1',
      publishedByName: 'Admin',
      snapshot: v1,
    });
    b1.set(doc(admin1Db, 'config_published', 'sampriti'), v1);
    await assertSucceeds(b1.commit());

    // Immutable version history cannot be updated or deleted
    await assertFails(updateDoc(doc(admin1Db, 'config_versions', 'sampriti_v0001'), { changeSummary: 'tamper' }));
    await assertFails(deleteDoc(doc(admin1Db, 'config_versions', 'sampriti_v0001')));

    // Super Admin publishes v2 with tighter secretary credit cap (25), rules enforce cap immediately
    const v2 = {
      ...v1,
      publishedVersionId: 'sampriti_v0002',
      publishedVersionNumber: 2,
      branding: { ...v1.branding, shortName: 'SAMPRITI-V2' },
      workflowAndCredits: { ...v1.workflowAndCredits, secretaryMaxAwardPerAction: 25 },
    };
    const b2 = writeBatch(admin1Db);
    b2.set(doc(admin1Db, 'config_versions', 'sampriti_v0002'), {
      societyId: 'sampriti',
      versionNumber: 2,
      changeSummary: 'Tighten cap to 25',
      publishedAt: 'later',
      publishedByUid: 'admin1',
      publishedByName: 'Admin',
      snapshot: v2,
    });
    b2.set(doc(admin1Db, 'config_published', 'sampriti'), v2);
    await assertSucceeds(b2.commit());

    // Verify new config_published cap (25) is enforced directly by firestore.rules over legacy credit_policy (50)
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'tx_over_dynamic_cap'), {
        memberUid: 'mem1',
        type: 'admin_bonus',
        amount: 30,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );

    // Super Admin rolls back to v1 by creating v3 atomically
    const v3 = {
      ...v1,
      publishedVersionId: 'sampriti_v0003',
      publishedVersionNumber: 3,
      publishedAt: 'rollback-now',
    };
    const b3 = writeBatch(admin1Db);
    b3.set(doc(admin1Db, 'config_versions', 'sampriti_v0003'), {
      societyId: 'sampriti',
      versionNumber: 3,
      changeSummary: 'Rollback to v1',
      rolledBackFromVersionId: 'sampriti_v0001',
      publishedAt: 'rollback-now',
      publishedByUid: 'admin1',
      publishedByName: 'Admin',
      snapshot: v3,
    });
    b3.set(doc(admin1Db, 'config_published', 'sampriti'), v3);
    await assertSucceeds(b3.commit());

    const liveSnap = await assertSucceeds(getDoc(doc(mem1Db, 'config_published', 'sampriti')));
    expect(liveSnap.data()?.branding.shortName).toBe('SAMPRITI-V1');
    expect(liveSnap.data()?.publishedVersionNumber).toBe(3);
  });
});

describe('5. Outgoing Secretary Revocation, PII, Tasks, Credit Ledger & Audit Integrity', () => {
  it('immediately revokes secretary write privileges upon demotion even with stale custom claims', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'sec1'), { role: 'member', roleRevokedAt: 'now', updatedAt: 'now' }));

    const staleSecDb = testEnv
      .authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true, role: 'secretary' })
      .firestore();
    await assertFails(
      setDoc(doc(staleSecDb, 'tasks', 'task_revoked'), {
        title: 'Revoked Task',
        description: 'Denied',
        assignedTo: ['mem1'],
        creditValue: 10,
      }),
    );
    await assertFails(getDoc(doc(staleSecDb, 'members', 'mem1', 'private', 'contact')));
    await assertFails(
      setDoc(doc(staleSecDb, 'credit_transactions', 'tx_revoked'), {
        memberUid: 'mem1',
        type: 'admin_bonus',
        amount: 10,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );
  });

  it('protects private PII from peers while preserving legacy member compatibility', async () => {
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const legacyDb = testEnv.authenticatedContext('legacy1', { email: 'legacy1@example.org', email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(mem1Db, 'members', 'mem1', 'private', 'contact')));
    await assertFails(getDoc(doc(mem2Db, 'members', 'mem1', 'private', 'contact')));
    await assertSucceeds(getDoc(doc(secDb, 'members', 'mem1', 'private', 'contact')));
    await assertSucceeds(setDoc(doc(mem1Db, 'members', 'mem1', 'private', 'contact'), { phone: '+91-8888888888' }));
    await assertFails(updateDoc(doc(mem1Db, 'members', 'mem1'), { phone: '+91-8888888888' }));
    await assertSucceeds(getDoc(doc(mem1Db, 'members', 'legacy1')));
    await assertSucceeds(updateDoc(doc(legacyDb, 'members', 'legacy1'), { bio: 'Legacy OK' }));
  });

  it('prevents cross-member or approved task tampering and enforces credit cap, deduction, and ID rules', async () => {
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();

    await assertSucceeds(
      updateDoc(doc(mem1Db, 'tasks', 'task1'), {
        'assigneeStates.mem1.status': 'in_progress',
        updatedAt: 'now',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'tasks', 'task1'), {
        'assigneeStates.mem2.status': 'submitted',
        updatedAt: 'now',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'tasks', 'task1'), {
        'assigneeStates.mem1.creditsAwarded': 999,
        updatedAt: 'now',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'tasks', 'task_approved'), {
        'assigneeStates.mem1.status': 'in_progress',
        updatedAt: 'now',
      }),
    );

    // Credit ledger protections
    await assertFails(
      setDoc(doc(mem1Db, 'credit_transactions', 'tx_mem_forge'), {
        memberUid: 'mem1',
        type: 'admin_bonus',
        amount: 20,
        issuedByUid: 'mem1',
        issuedByRole: 'member',
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'tx_overcap'), {
        memberUid: 'mem1',
        type: 'admin_bonus',
        amount: 200,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'tx_deduct'), {
        memberUid: 'mem1',
        type: 'admin_deduction',
        amount: -10,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'tx_spoof_actor'), {
        memberUid: 'mem1',
        type: 'admin_bonus',
        amount: 10,
        issuedByUid: 'admin1',
        issuedByRole: 'super_admin',
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'random_tx_id'), {
        memberUid: 'mem1',
        type: 'task_reward',
        taskId: 'task1',
        amount: 30,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );

    // Direct standalone task_reward without atomic task_submission + task + member.stats commit MUST FAIL
    await assertFails(
      setDoc(doc(secDb, 'credit_transactions', 'task_task1_mem1'), {
        memberUid: 'mem1',
        type: 'task_reward',
        taskId: 'task1',
        amount: 30,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );

    // Legitimate atomic submission -> atomic approval + task_reward + member.stats sync SUCCEEDS
    const submitBatch = writeBatch(mem1Db);
    submitBatch.set(doc(mem1Db, 'task_submissions', 'sub_task1_mem1'), {
      taskId: 'task1',
      memberUid: 'mem1',
      status: 'submitted',
      summary: 'Submitted proofed copy for Task 1.',
    });
    submitBatch.update(doc(mem1Db, 'tasks', 'task1'), {
      'assigneeStates.mem1.status': 'submitted',
      'assigneeStates.mem1.latestSubmissionId': 'sub_task1_mem1',
      updatedAt: 'now',
    });
    await assertSucceeds(submitBatch.commit());

    await assertFails(setDoc(doc(mem1Db, 'task_submissions', 'duplicate_task1_mem1'), {
      taskId: 'task1',
      memberUid: 'mem1',
      status: 'submitted',
      summary: 'Duplicate of the same assignment attempt.',
    }));

    const approveBatch = writeBatch(secDb);
    approveBatch.update(doc(secDb, 'task_submissions', 'sub_task1_mem1'), {
      status: 'approved',
      reviewedByUid: 'sec1',
      creditsAwarded: 30,
      creditTransactionId: 'task_task1_mem1',
      updatedAt: 'now',
    });
    approveBatch.update(doc(secDb, 'tasks', 'task1'), {
      'assigneeStates.mem1.status': 'approved',
      'assigneeStates.mem1.creditsAwarded': 30,
      'assigneeStates.mem1.creditAwardedTxId': 'task_task1_mem1',
      updatedAt: 'now',
    });
    approveBatch.set(doc(secDb, 'credit_transactions', 'task_task1_mem1'), {
      memberUid: 'mem1',
      type: 'task_reward',
      taskId: 'task1',
      submissionId: 'sub_task1_mem1',
      amount: 30,
      issuedByUid: 'sec1',
      issuedByRole: 'secretary',
    });
    approveBatch.update(doc(secDb, 'members', 'mem1'), {
      stats: {
        totalCredits: 30,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_task1_mem1',
      },
      achievements: [],
      updatedAt: 'now',
    });
    await assertSucceeds(approveBatch.commit());
    await assertFails(updateDoc(doc(secDb, 'credit_transactions', 'task_task1_mem1'), { amount: 50 }));
  });

  it('blocks suspended accounts and enforces strict notification and audit_log integrity', async () => {
    const suspDb = testEnv
      .authenticatedContext('susp1', { email: 'susp1@example.org', email_verified: true, role: 'secretary' })
      .firestore();
    await assertFails(getDoc(doc(suspDb, 'tasks', 'task1')));
    await assertFails(setDoc(doc(suspDb, 'audit_logs', 'log_fake'), { actorUid: 'susp1', actorRole: 'member', action: 'task.work_submitted' }));

    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    await assertFails(setDoc(doc(mem1Db, 'notifications', 'n1'), { recipientUid: 'mem2', type: 'role_changed', read: false }));
    await assertSucceeds(setDoc(doc(mem1Db, 'notifications', 'n2'), { recipientUid: 'sec1', type: 'submission_received', read: false }));

    await assertFails(setDoc(doc(mem1Db, 'audit_logs', 'log_spoof_role'), { actorUid: 'mem1', actorRole: 'super_admin', action: 'task.work_submitted' }));
    await assertFails(setDoc(doc(mem1Db, 'audit_logs', 'log_spoof_action'), { actorUid: 'mem1', actorRole: 'member', action: 'member.role_assigned' }));
    await assertSucceeds(setDoc(doc(mem1Db, 'audit_logs', 'log_valid'), { actorUid: 'mem1', actorRole: 'member', action: 'task.work_submitted' }));

    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(admin1Db, 'audit_logs', 'log_valid')));
    await assertFails(getDoc(doc(mem1Db, 'audit_logs', 'log_valid')));
  });
});

describe('6. Stage 2.2 Academic Sessions, Single Active Invariant, Rollover & Archive Security', () => {
  it('enforces single active session, prevents concurrent activation races, blocks unauthorized archival, and preserves historical credits', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    // Super Admin initializes active session '2026-2027' atomically with system_settings/active_session
    const initBatch = writeBatch(admin1Db);
    initBatch.set(doc(admin1Db, 'academic_sessions', '2026-2027'), {
      id: '2026-2027',
      label: '2026–2027',
      title: 'Academic Session 2026–2027',
      startDate: '2026-07-01',
      endDate: '2027-06-30',
      status: 'active',
      configVersionId: 'sampriti_v0001',
      configVersionNumber: 1,
      createdByUid: 'admin1',
    });
    initBatch.set(doc(admin1Db, 'system_settings', 'active_session'), {
      sessionId: '2026-2027',
      academicCycle: '2026–2027',
      rolloverVersion: 1,
      activatedByUid: 'admin1',
    });
    await assertSucceeds(initBatch.commit());

    // Direct rogue creation of a SECOND active session without updating active_session FAILS
    await assertFails(
      setDoc(doc(admin1Db, 'academic_sessions', 'rogue-active'), {
        id: 'rogue-active',
        label: 'Rogue Active',
        title: 'Rogue Active Session',
        status: 'active',
        createdByUid: 'admin1',
      }),
    );

    // Secretary and Member CANNOT create, activate, or archive academic sessions
    await assertFails(
      setDoc(doc(secDb, 'academic_sessions', '2027-2028'), {
        id: '2027-2028',
        label: '2027–2028',
        title: 'Unauthorized',
        status: 'upcoming',
        createdByUid: 'sec1',
      }),
    );
    await assertFails(
      updateDoc(doc(secDb, 'academic_sessions', '2026-2027'), { status: 'archived' }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'academic_sessions', '2026-2027'), { status: 'archived' }),
    );

    // Super Admin schedules upcoming '2027-2028' and '2027-2028-alt' cleanly
    await assertSucceeds(
      setDoc(doc(admin1Db, 'academic_sessions', '2027-2028'), {
        id: '2027-2028',
        label: '2027–2028',
        title: 'Academic Session 2027–2028',
        status: 'upcoming',
        createdByUid: 'admin1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'academic_sessions', '2027-2028-alt'), {
        id: '2027-2028-alt',
        label: '2027–2028 Alt',
        title: 'Alt Concurrent Session',
        status: 'upcoming',
        createdByUid: 'admin1',
      }),
    );

    // Historical credit ledger entry created atomically under '2026-2027'
    const histTxBatch = writeBatch(admin1Db);
    histTxBatch.set(doc(admin1Db, 'credit_transactions', 'hist_tx_26'), {
      memberUid: 'mem1',
      type: 'event_contribution',
      amount: 60,
      sessionId: '2026-2027',
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    histTxBatch.update(doc(admin1Db, 'members', 'mem1'), {
      stats: {
        totalCredits: 60,
        completedTasks: 0,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 0,
        eventsParticipated: 1,
        lastCreditTxId: 'hist_tx_26',
      },
      achievements: [],
      updatedAt: 'now',
    });
    await assertSucceeds(histTxBatch.commit());

    // Interrupted rollover checkpoint can be saved and resumed before final completion
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'academic_sessions', '2026-2027'), {
        rollover: { status: 'in_progress', phase: 'preflight_reviewed', targetNextSessionId: '2027-2028' },
      }),
    );

    // Atomic Rollover Batch: archives '2026-2027', activates '2027-2028', bumps rolloverVersion -> 2
    const rolloverBatch = writeBatch(admin1Db);
    rolloverBatch.update(doc(admin1Db, 'academic_sessions', '2026-2027'), {
      status: 'archived',
      archivedAt: 'now',
      archivedByUid: 'admin1',
      rollover: { status: 'completed', phase: 'completed', targetNextSessionId: '2027-2028' },
      summaryStats: { totalCreditsAwarded: 60 },
    });
    rolloverBatch.update(doc(admin1Db, 'academic_sessions', '2027-2028'), {
      status: 'active',
      activatedAt: 'now',
      activatedByUid: 'admin1',
    });
    rolloverBatch.update(doc(admin1Db, 'system_settings', 'active_session'), {
      sessionId: '2027-2028',
      academicCycle: '2027–2028',
      rolloverVersion: 2,
      activatedByUid: 'admin1',
    });
    await assertSucceeds(rolloverBatch.commit());

    // Concurrent rollover with stale rolloverVersion == 2 trying to target wrong active session or stale version FAILS
    const staleConcurrentBatch = writeBatch(admin1Db);
    staleConcurrentBatch.update(doc(admin1Db, 'academic_sessions', '2027-2028'), { status: 'archived' });
    staleConcurrentBatch.update(doc(admin1Db, 'academic_sessions', '2027-2028-alt'), { status: 'active' });
    staleConcurrentBatch.update(doc(admin1Db, 'system_settings', 'active_session'), {
      sessionId: '2027-2028-alt',
      rolloverVersion: 2, // Stale! Live rolloverVersion is already 2, next must be 3
    });
    await assertFails(staleConcurrentBatch.commit());

    // Completed archived session cannot be mutated, deleted, or reactivated; historical credits stay immutable
    await assertFails(updateDoc(doc(admin1Db, 'academic_sessions', '2026-2027'), { status: 'active' }));
    await assertFails(updateDoc(doc(admin1Db, 'academic_sessions', '2026-2027'), { summaryStats: { totalCreditsAwarded: 0 } }));
    await assertFails(deleteDoc(doc(admin1Db, 'academic_sessions', '2026-2027')));
    await assertFails(updateDoc(doc(admin1Db, 'credit_transactions', 'hist_tx_26'), { amount: 0 }));
    await assertFails(deleteDoc(doc(admin1Db, 'credit_transactions', 'hist_tx_26')));

    // Active members can read both archived session snapshots and historical ledger records
    const archivedSnap = await assertSucceeds(getDoc(doc(mem1Db, 'academic_sessions', '2026-2027')));
    expect(archivedSnap.data()?.configVersionId).toBe('sampriti_v0001');
  });
});

describe('7. Stage 2.3 Dynamic Roles, Granular Permissions & Immediate Revocation', () => {
  it('enforces custom role permissions directly in Firestore Rules, blocks escalation, and revokes privileges on archival', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();

    // Non-Super-Admin cannot mint or modify role_definitions, and Super Admin cannot enable reserved Stage 2.4 permissions
    await assertFails(
      setDoc(doc(secDb, 'role_definitions', 'rogue_role'), {
        id: 'rogue_role',
        name: 'Rogue',
        status: 'active',
        permissions: { 'events.manage': true },
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'role_definitions', 'future_esc'), {
        id: 'future_esc',
        name: 'Future Esc',
        status: 'active',
        permissions: { 'website.manage_reserved': true },
      }),
    );

    // Super Admin creates custom role granting ONLY submissions.review and assigns it to mem1
    await assertSucceeds(
      setDoc(doc(admin1Db, 'role_definitions', 'proofreading_lead'), {
        id: 'proofreading_lead',
        name: 'Proofreading Lead',
        status: 'active',
        permissions: { 'submissions.review': true, 'events.manage': false },
      }),
    );
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'members', 'mem1'), {
        customRoleId: 'proofreading_lead',
        customRoleName: 'Proofreading Lead',
      }),
    );

    // Member cannot self-assign or escalate their own customRoleId
    await assertFails(
      updateDoc(doc(mem2Db, 'members', 'mem2'), {
        customRoleId: 'proofreading_lead',
      }),
    );

    // Prepare peer submission by mem2 on task1 atomically with task status transition
    const sub2Batch = writeBatch(mem2Db);
    sub2Batch.set(doc(mem2Db, 'task_submissions', 'sub_mem2'), {
      taskId: 'task1',
      memberUid: 'mem2',
      status: 'submitted',
      summary: 'Submitted proofed copy',
    });
    sub2Batch.update(doc(mem2Db, 'tasks', 'task1'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_mem2',
      updatedAt: 'now',
    });
    await assertSucceeds(sub2Batch.commit());

    // mem1 (Proofreading Lead) CANNOT create events because events.manage == false
    await assertFails(
      setDoc(doc(mem1Db, 'events', 'unauth_evt'), {
        title: 'Unauthorized Event',
        status: 'upcoming',
      }),
    );

    // mem1 CAN review mem2's submission and award deterministic task_reward credit atomically
    const revBatch = writeBatch(mem1Db);
    revBatch.update(doc(mem1Db, 'task_submissions', 'sub_mem2'), {
      status: 'approved',
      reviewedByUid: 'mem1',
      creditsAwarded: 20,
      creditTransactionId: 'task_task1_mem2',
    });
    revBatch.update(doc(mem1Db, 'tasks', 'task1'), {
      'assigneeStates.mem2.status': 'approved',
      'assigneeStates.mem2.creditsAwarded': 20,
      'assigneeStates.mem2.creditAwardedTxId': 'task_task1_mem2',
      updatedAt: 'now',
    });
    revBatch.set(doc(mem1Db, 'credit_transactions', 'task_task1_mem2'), {
      memberUid: 'mem2',
      type: 'task_reward',
      taskId: 'task1',
      submissionId: 'sub_mem2',
      amount: 20,
      issuedByUid: 'mem1',
      issuedByRole: 'member',
    });
    revBatch.update(doc(mem1Db, 'members', 'mem2'), {
      stats: {
        totalCredits: 20,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_task1_mem2',
      },
      achievements: [],
      updatedAt: 'now',
    });
    await assertSucceeds(revBatch.commit());

    // Standalone un-paired task_reward OR duplicate credit award is rejected
    await assertFails(
      setDoc(doc(mem1Db, 'credit_transactions', 'task_task1_mem2'), {
        memberUid: 'mem2',
        type: 'task_reward',
        taskId: 'task1',
        submissionId: 'sub_mem2',
        amount: 20,
        issuedByUid: 'mem1',
        issuedByRole: 'member',
      }),
    );

    // Prepare second submission on a fresh task by mem2 before role archival
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'tasks', 'task2'), {
        title: 'Second Proofing Task',
        assignedTo: ['mem1', 'mem2'],
        creditValue: 25,
        assigneeStates: {
          mem1: { uid: 'mem1', status: 'assigned', creditsAwarded: 0 },
          mem2: { uid: 'mem2', status: 'assigned', creditsAwarded: 0 },
        },
      });
    });

    const sub2SecondBatch = writeBatch(mem2Db);
    sub2SecondBatch.set(doc(mem2Db, 'task_submissions', 'sub_mem2_second'), {
      taskId: 'task2',
      memberUid: 'mem2',
      status: 'submitted',
      summary: 'Second submission',
    });
    sub2SecondBatch.update(doc(mem2Db, 'tasks', 'task2'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_mem2_second',
      updatedAt: 'now-2',
    });
    await assertSucceeds(sub2SecondBatch.commit());

    // Super Admin archives custom role => mem1 loses review privileges IMMEDIATELY even without editing mem1 doc
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'role_definitions', 'proofreading_lead'), {
        status: 'archived',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'task_submissions', 'sub_mem2_second'), {
        status: 'approved',
        reviewedByUid: 'mem1',
        creditsAwarded: 10,
      }),
    );
  });
});

describe('8. Stage 2.3 Immutable Workflow Versions, Task Binding & Archived Session Locks', () => {
  it('enforces immutable workflow versions, blocks self-approval, prevents workflow swap, and locks archived session tasks', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    const journalDef = withWorkflowRuleIndex(
      BUILTIN_WORKFLOW_TEMPLATES.find((w) => w.id === 'journal_article')!.definition,
    );

    // Super Admin publishes workflow_versions/journal_v0001 atomically with workflow_templates/journal
    const wfBatch = writeBatch(admin1Db);
    wfBatch.set(doc(admin1Db, 'workflow_templates', 'journal'), {
      id: 'journal',
      name: journalDef.name,
      status: 'published',
      latestVersionNumber: 1,
      latestPublishedVersionId: 'journal_v0001',
      draft: journalDef,
    });
    wfBatch.set(doc(admin1Db, 'workflow_versions', 'journal_v0001'), {
      templateId: 'journal',
      templateName: journalDef.name,
      versionNumber: 1,
      publishedByUid: 'admin1',
      definition: journalDef,
    });
    await assertSucceeds(wfBatch.commit());

    // Immutable workflow version cannot be altered or deleted
    await assertFails(updateDoc(doc(admin1Db, 'workflow_versions', 'journal_v0001'), { changeSummary: 'tamper' }));
    await assertFails(deleteDoc(doc(admin1Db, 'workflow_versions', 'journal_v0001')));

    // Secretary CAN edit draft fields of workflow_templates, CANNOT change status or publish versions
    await assertSucceeds(
      updateDoc(doc(secDb, 'workflow_templates', 'journal'), {
        name: 'Journal Publication Revised Draft',
      }),
    );
    await assertFails(
      updateDoc(doc(secDb, 'workflow_templates', 'journal'), {
        latestPublishedVersionId: 'fake_v2',
      }),
    );

    // Create task pinned to journal_v0001 inside active session '2026-2027'
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'academic_sessions', '2026-2027'), {
        id: '2026-2027',
        label: '2026–2027',
        title: 'Active Term',
        status: 'active',
      });
    });

    // Tampered initial workflowSnapshot mismatching published journal_v0001.definition MUST FAIL
    await assertFails(
      setDoc(doc(admin1Db, 'tasks', 'wf_task_tampered'), {
        title: 'Tampered Snapshot Task',
        assignedTo: ['mem1', 'sec1'],
        creditValue: 25,
        workflowTemplateId: 'journal',
        workflowVersionId: 'journal_v0001',
        workflowVersionNumber: 1,
        workflowSnapshot: {
          ...journalDef,
          submissionRequirements: { ...journalDef.submissionRequirements, requireAttachment: false },
        },
        sessionId: '2026-2027',
        assigneeStates: {
          mem1: { status: 'assigned', creditsAwarded: 0 },
          sec1: { status: 'assigned', creditsAwarded: 0 },
        },
      }),
    );

    await assertSucceeds(
      setDoc(doc(admin1Db, 'tasks', 'wf_task_1'), {
        title: 'Peer Review Manuscript',
        assignedTo: ['mem1', 'sec1'],
        creditValue: 25,
        workflowTemplateId: 'journal',
        workflowVersionId: 'journal_v0001',
        workflowVersionNumber: 1,
        workflowSnapshot: journalDef,
        sessionId: '2026-2027',
        assigneeStates: {
          mem1: { status: 'assigned', creditsAwarded: 0 },
          sec1: { status: 'assigned', creditsAwarded: 0 },
        },
      }),
    );

    // Pinned workflowVersionId cannot be overwritten once bound on the task
    await assertFails(
      updateDoc(doc(admin1Db, 'tasks', 'wf_task_1'), {
        workflowVersionId: 'other_v999',
      }),
    );

    // Secretary CANNOT submit without meeting workflowSnapshot.submissionRequirements (missing attachment + checklist)
    const badSecBatch = writeBatch(secDb);
    badSecBatch.set(doc(secDb, 'task_submissions', 'sub_sec1_bad'), {
      taskId: 'wf_task_1',
      memberUid: 'sec1',
      status: 'submitted',
      summary: 'Secretary manuscript draft meeting length',
      attachments: [],
      checklistAcknowledged: false,
    });
    badSecBatch.update(doc(secDb, 'tasks', 'wf_task_1'), {
      'assigneeStates.sec1.status': 'submitted',
      'assigneeStates.sec1.latestSubmissionId': 'sub_sec1_bad',
      updatedAt: 'now',
    });
    await assertFails(badSecBatch.commit());

    // Valid atomic submission satisfying journal_v0001 requirements succeeds
    const validSecBatch = writeBatch(secDb);
    validSecBatch.set(doc(secDb, 'task_submissions', 'sub_sec1'), {
      taskId: 'wf_task_1',
      memberUid: 'sec1',
      status: 'submitted',
      summary: 'Secretary manuscript draft with verified Vancouver citations.',
      attachments: [{ id: 'a1', name: 'manuscript.pdf', url: 'https://example.org/m.pdf', contentType: 'application/pdf', size: 100 }],
      checklistAcknowledged: true,
    });
    validSecBatch.update(doc(secDb, 'tasks', 'wf_task_1'), {
      'assigneeStates.sec1.status': 'submitted',
      'assigneeStates.sec1.latestSubmissionId': 'sub_sec1',
      updatedAt: 'now',
    });
    await assertSucceeds(validSecBatch.commit());

    // Secretary CANNOT self-approve their own submission (reviewer isolation)
    await assertFails(
      updateDoc(doc(secDb, 'task_submissions', 'sub_sec1'), {
        status: 'approved',
        reviewedByUid: 'sec1',
        creditsAwarded: 25,
      }),
    );

    // Once session '2026-2027' is archived, tasks and new submissions under it are strictly frozen
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'academic_sessions', '2026-2027'), {
        id: '2026-2027',
        label: '2026–2027',
        title: 'Archived Term',
        status: 'archived',
        rollover: { status: 'completed', phase: 'completed' },
      });
    });

    await assertFails(
      updateDoc(doc(mem1Db, 'tasks', 'wf_task_1'), {
        'assigneeStates.mem1.status': 'in_progress',
        updatedAt: 'after-archive',
      }),
    );
    const archivedSubBatch = writeBatch(mem1Db);
    archivedSubBatch.set(doc(mem1Db, 'task_submissions', 'sub_after_archive'), {
      taskId: 'wf_task_1',
      memberUid: 'mem1',
      status: 'submitted',
      summary: 'Late submission to archived term meeting length',
      attachments: [{ id: 'a2', name: 'late.pdf', url: 'https://example.org/l.pdf', contentType: 'application/pdf', size: 100 }],
      checklistAcknowledged: true,
    });
    archivedSubBatch.update(doc(mem1Db, 'tasks', 'wf_task_1'), {
      'assigneeStates.mem1.status': 'submitted',
      'assigneeStates.mem1.latestSubmissionId': 'sub_after_archive',
      updatedAt: 'after-archive',
    });
    await assertFails(archivedSubBatch.commit());
    await assertFails(
      updateDoc(doc(admin1Db, 'tasks', 'wf_task_1'), {
        title: 'Retroactive Edit After Archive',
      }),
    );
  });
});

describe('9. Stage 2.4 Part A Prerequisites — Rule-Enforced Workflow Transitions, Reviewer Scope & Concurrent Ledger Consistency', () => {
  it('enforces workflow ruleIndex transitions, blocks unauthorized custom-role reviewers, prevents direct credit/stats tampering, and keeps concurrent approvals consistent', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();

    // Build a strict two-step Photo Review workflow where:
    // 1. submitted -> approved shortcut is REMOVED (must go submitted -> under_review -> approved)
    // 2. Only 'photo_curator' custom role + 'super_admin' can approve ('proofreading_lead' and 'secretary' are NOT allowed on approved)
    const basePhoto = BUILTIN_WORKFLOW_TEMPLATES.find((w) => w.id === 'photography')!.definition;
    const strictPhotoDef = withWorkflowRuleIndex({
      ...basePhoto,
      name: 'Strict Photography Jury Pipeline',
      stages: basePhoto.stages.map((st) =>
        st.kind === 'review' || st.kind === 'approved'
          ? { ...st, reviewerTiers: ['super_admin'], reviewerCustomRoleIds: ['photo_curator'] }
          : st,
      ),
      transitions: basePhoto.transitions.filter(
        (tr) => !(tr.fromStageId === 'submitted' && tr.toStageId === 'approved'),
      ),
    });

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'role_definitions', 'proofreading_lead'), {
        id: 'proofreading_lead',
        name: 'Proofreading Lead',
        status: 'active',
        permissions: { 'submissions.review': true },
      });
      await setDoc(doc(db, 'role_definitions', 'photo_curator'), {
        id: 'photo_curator',
        name: 'Photo Curator',
        status: 'active',
        permissions: { 'submissions.review': true },
      });
      await setDoc(doc(db, 'members', 'mem1'), {
        ...makeMember('mem1', 'member', 'mem1@example.org'),
        customRoleId: 'proofreading_lead',
      });
      await setDoc(doc(db, 'members', 'curator1'), {
        ...makeMember('curator1', 'member', 'curator1@example.org'),
        customRoleId: 'photo_curator',
      });
      await setDoc(doc(db, 'workflow_versions', 'strict_photo_v0001'), {
        templateId: 'strict_photo',
        templateName: strictPhotoDef.name,
        versionNumber: 1,
        publishedByUid: 'admin1',
        definition: strictPhotoDef,
      });
    });

    const curatorDb = testEnv.authenticatedContext('curator1', { email: 'curator1@example.org', email_verified: true }).firestore();

    await assertSucceeds(
      setDoc(doc(admin1Db, 'tasks', 'strict_photo_task'), {
        title: 'Strict Campus Exhibition Contest',
        assignedTo: ['mem2'],
        creditValue: 25,
        workflowTemplateId: 'strict_photo',
        workflowVersionId: 'strict_photo_v0001',
        workflowVersionNumber: 1,
        workflowSnapshot: strictPhotoDef,
        assigneeStates: {
          mem2: { status: 'assigned', creditsAwarded: 0 },
        },
      }),
    );

    // mem2 CANNOT submit when checklistAcknowledged required by Photography workflow is omitted
    const missingChecklistBatch = writeBatch(mem2Db);
    missingChecklistBatch.set(doc(mem2Db, 'task_submissions', 'sub_photo_mem2_no_chk'), {
      taskId: 'strict_photo_task',
      memberUid: 'mem2',
      status: 'submitted',
      summary: 'High resolution courtyard photograph during golden hour.',
      attachments: [{ id: 'p1', name: 'courtyard.png', url: 'https://example.org/p.png', contentType: 'image/png', size: 512 }],
    });
    missingChecklistBatch.update(doc(mem2Db, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_photo_mem2_no_chk',
      updatedAt: 'now',
    });
    await assertFails(missingChecklistBatch.commit());

    // mem2 submits a photo atomically with checklist acknowledgment
    const submitBatch = writeBatch(mem2Db);
    submitBatch.set(doc(mem2Db, 'task_submissions', 'sub_photo_mem2'), {
      taskId: 'strict_photo_task',
      memberUid: 'mem2',
      status: 'submitted',
      summary: 'High resolution courtyard photograph during golden hour.',
      attachments: [{ id: 'p1', name: 'courtyard.png', url: 'https://example.org/p.png', contentType: 'image/png', size: 512 }],
      checklistAcknowledged: true,
    });
    submitBatch.update(doc(mem2Db, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_photo_mem2',
      updatedAt: 'now',
    });
    await assertSucceeds(submitBatch.commit());

    // Proofreading Lead (even with submissions.review) CANNOT begin review on Strict Photography task
    const unauthBeginBatch = writeBatch(mem1Db);
    unauthBeginBatch.update(doc(mem1Db, 'task_submissions', 'sub_photo_mem2'), {
      status: 'under_review',
      reviewedByUid: 'mem1',
      updatedAt: 'now',
    });
    unauthBeginBatch.update(doc(mem1Db, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'under_review',
      updatedAt: 'now',
    });
    await assertFails(unauthBeginBatch.commit());

    // Even Photo Curator CANNOT jump straight from submitted -> approved (shortcut transition removed in ruleIndex!)
    const skipStepBatch = writeBatch(curatorDb);
    skipStepBatch.update(doc(curatorDb, 'task_submissions', 'sub_photo_mem2'), {
      status: 'approved',
      reviewedByUid: 'curator1',
      creditsAwarded: 25,
      updatedAt: 'now',
    });
    skipStepBatch.update(doc(curatorDb, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'approved',
      'assigneeStates.mem2.creditsAwarded': 25,
      updatedAt: 'now',
    });
    skipStepBatch.set(doc(curatorDb, 'credit_transactions', 'task_strict_photo_task_mem2'), {
      memberUid: 'mem2',
      type: 'task_reward',
      taskId: 'strict_photo_task',
      submissionId: 'sub_photo_mem2',
      amount: 25,
      issuedByUid: 'curator1',
      issuedByRole: 'member',
    });
    skipStepBatch.update(doc(curatorDb, 'members', 'mem2'), {
      stats: {
        totalCredits: 25,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_strict_photo_task_mem2',
      },
      achievements: [],
      updatedAt: 'now',
    });
    await assertFails(skipStepBatch.commit());

    // Valid step 1: Photo Curator moves submitted -> under_review atomically
    const beginBatch = writeBatch(curatorDb);
    beginBatch.update(doc(curatorDb, 'task_submissions', 'sub_photo_mem2'), {
      status: 'under_review',
      reviewedByUid: 'curator1',
      updatedAt: 'now',
    });
    beginBatch.update(doc(curatorDb, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'under_review',
      updatedAt: 'now',
    });
    await assertSucceeds(beginBatch.commit());

    // Even Secretary is blocked from final approval when strictPhotoDef omits 'secretary' on approved stage!
    const secDeniedApprove = writeBatch(secDb);
    secDeniedApprove.update(doc(secDb, 'task_submissions', 'sub_photo_mem2'), {
      status: 'approved',
      reviewedByUid: 'sec1',
      creditsAwarded: 25,
      updatedAt: 'now',
    });
    secDeniedApprove.update(doc(secDb, 'tasks', 'strict_photo_task'), {
      'assigneeStates.mem2.status': 'approved',
      'assigneeStates.mem2.creditsAwarded': 25,
      updatedAt: 'now',
    });
    secDeniedApprove.set(doc(secDb, 'credit_transactions', 'task_strict_photo_task_mem2'), {
      memberUid: 'mem2',
      type: 'task_reward',
      taskId: 'strict_photo_task',
      submissionId: 'sub_photo_mem2',
      amount: 25,
      issuedByUid: 'sec1',
      issuedByRole: 'secretary',
    });
    secDeniedApprove.update(doc(secDb, 'members', 'mem2'), {
      stats: {
        totalCredits: 25,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_strict_photo_task_mem2',
      },
      achievements: [],
      updatedAt: 'now',
    });
    await assertFails(secDeniedApprove.commit());

    // Direct tampering: bumping mem2 totalCredits without a brand-new matching credit_transaction MUST FAIL
    await assertFails(
      updateDoc(doc(curatorDb, 'members', 'mem2'), {
        stats: {
          totalCredits: 50,
          completedTasks: 1,
          pendingTasks: 0,
          overdueTasks: 0,
          completionRate: 100,
          eventsParticipated: 0,
          lastCreditTxId: 'nonexistent_tx',
        },
        achievements: [],
        updatedAt: 'now',
      }),
    );

    // Concurrent transactional approval simulation: two reviewers race under_review -> approved on task + credit + member stats;
    // exactly one wins cleanly and mem2 ends with 25 credits, never 50
    const runAtomicApprove = async (dbInstance: typeof curatorDb, actorUid: string, role: 'member' | 'super_admin') =>
      runTransaction(dbInstance, async (tx) => {
        const subRef = doc(dbInstance, 'task_submissions', 'sub_photo_mem2');
        const taskRef = doc(dbInstance, 'tasks', 'strict_photo_task');
        const txRef = doc(dbInstance, 'credit_transactions', 'task_strict_photo_task_mem2');
        const memRef = doc(dbInstance, 'members', 'mem2');

        const [subSnap, existingTx, memSnap] = await Promise.all([
          tx.get(subRef),
          tx.get(txRef),
          tx.get(memRef),
        ]);
        if (subSnap.data()?.status === 'approved' || existingTx.exists()) {
          throw new Error('Already approved cleanly');
        }
        const prevCredits = Number(memSnap.data()?.stats?.totalCredits || 0);
        tx.update(subRef, {
          status: 'approved',
          reviewedByUid: actorUid,
          creditsAwarded: 25,
          creditTransactionId: 'task_strict_photo_task_mem2',
          updatedAt: 'now',
        });
        tx.update(taskRef, {
          'assigneeStates.mem2.status': 'approved',
          'assigneeStates.mem2.creditsAwarded': 25,
          'assigneeStates.mem2.creditAwardedTxId': 'task_strict_photo_task_mem2',
          updatedAt: 'now',
        });
        tx.set(txRef, {
          memberUid: 'mem2',
          type: 'task_reward',
          taskId: 'strict_photo_task',
          submissionId: 'sub_photo_mem2',
          amount: 25,
          issuedByUid: actorUid,
          issuedByRole: role,
        });
        tx.update(memRef, {
          stats: {
            totalCredits: prevCredits + 25,
            completedTasks: 1,
            pendingTasks: 0,
            overdueTasks: 0,
            completionRate: 100,
            eventsParticipated: 0,
            lastCreditTxId: 'task_strict_photo_task_mem2',
          },
          achievements: [],
          updatedAt: 'now',
        });
      });

    const settled = await Promise.allSettled([
      runAtomicApprove(curatorDb, 'curator1', 'member'),
      runAtomicApprove(admin1Db, 'admin1', 'super_admin'),
    ]);
    expect(settled.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter((r) => r.status === 'rejected')).toHaveLength(1);

    const finalMem2 = await getDoc(doc(admin1Db, 'members', 'mem2'));
    expect(finalMem2.data()?.stats?.totalCredits).toBe(25);
  });
});

describe('10. Stage 2.4 Events, Dynamic Forms, Participant PII, Anonymous Judging, Scoring & Results Security', () => {
  it('enforces duplicate registration prevention, deadline lock, anonymous judging data isolation, score bounds/locking, and controlled result corrections', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();

    // 1. Publish immutable form version cleanly; updates/deletes to form_versions fail
    const formBatch = writeBatch(secDb);
    formBatch.set(doc(secDb, 'form_definitions', 'essay_reg'), {
      id: 'essay_reg',
      title: 'Essay Registration',
      purpose: 'registration',
      status: 'published',
      latestVersionNumber: 1,
      latestPublishedVersionId: 'essay_reg_v0001',
    });
    formBatch.set(doc(secDb, 'form_versions', 'essay_reg_v0001'), {
      formId: 'essay_reg',
      formTitle: 'Essay Registration',
      purpose: 'registration',
      versionNumber: 1,
      publishedByUid: 'sec1',
      schema: { title: 'Essay Registration', fields: [] },
    });
    await assertSucceeds(formBatch.commit());
    await assertFails(updateDoc(doc(secDb, 'form_versions', 'essay_reg_v0001'), { formTitle: 'Tamper' }));

    // 2. Create published anonymous competition with sec1 assigned as judge & registration window open
    await assertSucceeds(
      setDoc(doc(admin1Db, 'events', 'comp_essay'), {
        title: 'Anonymous Essay Contest',
        status: 'upcoming',
        publicationStatus: 'published',
        isCompetition: true,
        registrationFormId: 'essay_reg',
        registrationCloseMs: Date.now() + 3_600_000,
        roundRules: {
          round_1: {
            scoringStatus: 'scoring_open',
            assignedJudges: { sec1: true },
            assignedJudgeList: ['sec1'],
            anonymousJudging: true,
            maxRawScore: 100,
            maxWeightedScore: 100,
          },
        },
        createdByUid: 'admin1',
      }),
    );

    // 3. Individual registration succeeds once, blocks duplicate or random doc IDs, and isolates PII from peers & judges
    await assertSucceeds(
      setDoc(doc(mem1Db, 'event_registrations', 'comp_essay__mem1'), {
        eventId: 'comp_essay',
        uid: 'mem1',
        memberName: 'User mem1',
        participantCode: 'SMP-MEM1-101',
        status: 'pending',
        formVersionId: 'essay_reg_v0001',
        answers: { dept: 'MBBS 2023' },
      }),
    );
    await assertFails(
      setDoc(doc(mem1Db, 'event_registrations', 'comp_essay__mem1_dup'), {
        eventId: 'comp_essay',
        uid: 'mem1',
        status: 'pending',
        formVersionId: 'essay_reg_v0001',
        answers: {},
      }),
    );
    // Peer mem2 CANNOT read mem1's private registration PII
    await assertFails(getDoc(doc(mem2Db, 'event_registrations', 'comp_essay__mem1')));

    // 4. Approve registration, create strictly anonymous competition entry + restricted event_entry_links
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'event_registrations', 'comp_essay__mem1'), {
        status: 'approved',
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'competition_entries', 'entry_leak'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryCode: 'ENT-LEAK',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry',
        participantUid: 'mem1', // FORBIDDEN on anonymous judging entry!
        assignedJudgeUids: ['sec1'],
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'competition_entries', 'entry_anon_1'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryCode: 'ENT-R1-401',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry #ENT-R1-401',
        assignedJudgeUids: ['sec1'],
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'event_entry_links', 'entry_anon_1'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryId: 'entry_anon_1',
        registrationId: 'comp_essay__mem1',
        participantUid: 'mem1',
        participantName: 'User mem1',
      }),
    );

    // Restrict event_entry_links to events.manage — a plain judge without events.manage CANNOT read secret mapping or registration PII!
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'members', 'judge1'), makeMember('judge1', 'member', 'judge1@example.org'));
      await updateDoc(doc(ctx.firestore(), 'events', 'comp_essay'), {
        'roundRules.round_1.assignedJudges': { sec1: true, judge1: true },
        'roundRules.round_1.assignedJudgeList': ['sec1', 'judge1'],
      });
      await updateDoc(doc(ctx.firestore(), 'competition_entries', 'entry_anon_1'), {
        assignedJudgeUids: ['sec1', 'judge1'],
      });
    });
    const judgeDb = testEnv.authenticatedContext('judge1', { email: 'judge1@example.org', email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(judgeDb, 'competition_entries', 'entry_anon_1')));
    await assertFails(getDoc(doc(judgeDb, 'event_entry_links', 'entry_anon_1')));
    await assertFails(getDoc(doc(judgeDb, 'event_registrations', 'comp_essay__mem1')));

    // 5. Assigned judge submits score cleanly, unassigned mem2 CANNOT score, out-of-bounds score fails, participant CANNOT read judge scores
    await assertFails(
      setDoc(doc(mem2Db, 'judge_scores', 'comp_essay__round_1__entry_anon_1__mem2'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryId: 'entry_anon_1',
        judgeUid: 'mem2',
        status: 'submitted',
        rawTotal: 90,
        weightedTotal: 90,
      }),
    );
    await assertFails(
      setDoc(doc(judgeDb, 'judge_scores', 'comp_essay__round_1__entry_anon_1__judge1'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryId: 'entry_anon_1',
        judgeUid: 'judge1',
        rubricVersionId: 'r_v1',
        status: 'submitted',
        rawTotal: 500, // Exceeds maxRawScore = 100!
        weightedTotal: 90,
      }),
    );
    await assertSucceeds(
      setDoc(doc(judgeDb, 'judge_scores', 'comp_essay__round_1__entry_anon_1__judge1'), {
        eventId: 'comp_essay',
        roundId: 'round_1',
        entryId: 'entry_anon_1',
        judgeUid: 'judge1',
        rubricVersionId: 'r_v1',
        status: 'submitted',
        rawTotal: 88,
        weightedTotal: 89.5,
      }),
    );
    await assertFails(getDoc(doc(mem1Db, 'judge_scores', 'comp_essay__round_1__entry_anon_1__judge1')));

    // Lock scoring -> judge can no longer alter submitted scores
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'events', 'comp_essay'), {
        'roundRules.round_1.scoringStatus': 'scoring_locked',
      }),
    );
    await assertFails(
      updateDoc(doc(judgeDb, 'judge_scores', 'comp_essay__round_1__entry_anon_1__judge1'), {
        rawTotal: 95,
        weightedTotal: 95,
        status: 'corrected',
        correctionReason: 'Late edit attempt',
      }),
    );

    // 6. Client-computed results are locked to draft/approved preview; clients CANNOT publish unverified official results
    // or forge server_verified authority; server-verified published results unlock controlled Super Admin corrections
    await assertFails(
      setDoc(doc(admin1Db, 'competition_results', 'comp_essay__forged'), {
        id: 'comp_essay__forged',
        eventId: 'comp_essay',
        status: 'published',
        verificationMode: 'server_verified',
        authorityVerified: true,
        correctionVersion: 0,
        rows: [],
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        id: 'comp_essay__overall',
        eventId: 'comp_essay',
        status: 'draft',
        verificationMode: 'spark_client_preview',
        authorityVerified: false,
        correctionVersion: 0,
        rows: [],
      }),
    );
    await assertFails(getDoc(doc(mem1Db, 'competition_results', 'comp_essay__overall')));
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        status: 'approved',
      }),
    );
    // Client SDK CANNOT promote an unverified preview to official published status or spoof server_verified
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        status: 'published',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        status: 'published',
        verificationMode: 'server_verified',
        authorityVerified: true,
      }),
    );

    // Trusted Admin SDK backend publishes verified official result -> members can read; post-publish edits require Super Admin + reason
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'competition_results', 'comp_essay__overall'), {
        status: 'published',
        verificationMode: 'server_verified',
        authorityVerified: true,
      });
    });
    await assertSucceeds(getDoc(doc(mem1Db, 'competition_results', 'comp_essay__overall')));
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        rows: [{ rank: 1 }],
      }),
    );
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'competition_results', 'comp_essay__overall'), {
        rows: [{ rank: 1 }],
        correctionVersion: 1,
        lastCorrectionReason: 'Applied documented tie-breaker audit',
      }),
    );
  });

  it('enforces Stage 2.4 public_events contract, atomic capacity/waitlist races, published-result credit provenance & archive locks', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'admin1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // 1. Safe non-PII public_events contract vs private events isolation
    await assertSucceeds(
      setDoc(doc(admin1Db, 'events', 'cap_comp'), {
        title: 'Limited Seat Medical Quiz',
        visibility: 'public',
        publicationStatus: 'published',
        isCompetition: true,
        participantLimit: 1,
        enableWaitlist: false,
        meetingLink: 'https://meet.example.org/secret-room',
        organizerUids: ['admin1'],
        roundRules: {
          round_1: {
            scoringStatus: 'scoring_open',
            assignedJudges: { sec1: true },
            assignedJudgeList: ['sec1'],
            anonymousJudging: true,
            maxRawScore: 100,
            maxWeightedScore: 100,
          },
        },
        createdByUid: 'admin1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'event_slots', 'cap_comp'), {
        eventId: 'cap_comp',
        participantLimit: 1,
        enableWaitlist: false,
        reservedCount: 0,
        waitlistCount: 0,
      }),
    );

    // Rejects public_events projection containing meetingLink or enabling public registration before Stage 2.5
    await assertFails(
      setDoc(doc(admin1Db, 'public_events', 'cap_comp'), {
        id: 'cap_comp',
        title: 'Limited Seat Medical Quiz',
        meetingLink: 'https://meet.example.org/secret-room',
        publicRegistrationEnabled: false,
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'public_events', 'cap_comp'), {
        id: 'cap_comp',
        title: 'Limited Seat Medical Quiz',
        publicRegistrationEnabled: true,
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'public_events', 'cap_comp'), {
        id: 'cap_comp',
        title: 'Limited Seat Medical Quiz',
        category: 'quiz',
        venue: 'Auditorium',
        format: 'offline',
        isCompetition: true,
        publicRegistrationEnabled: false,
      }),
    );

    // Unauthenticated callers can read safe public_events ONLY, never raw events
    await assertSucceeds(getDoc(doc(unauthDb, 'public_events', 'cap_comp')));
    await assertFails(getDoc(doc(unauthDb, 'events', 'cap_comp')));

    // 2. Concurrent capacity race (participantLimit = 1, enableWaitlist = false): exactly 1 succeeds, 2nd fails
    const registerTx = async (dbClient: typeof mem1Db, uid: string) =>
      runTransaction(dbClient, async (tx) => {
        const slotRef = doc(dbClient, 'event_slots', 'cap_comp');
        const regRef = doc(dbClient, 'event_registrations', `cap_comp__${uid}`);
        const slotSnap = await tx.get(slotRef);
        const reserved = Number(slotSnap.data()?.reservedCount || 0);
        tx.update(slotRef, {
          reservedCount: reserved + 1,
          lastRegId: `cap_comp__${uid}`,
          updatedAt: 'now',
        });
        tx.set(regRef, {
          eventId: 'cap_comp',
          uid,
          memberName: `User ${uid}`,
          participantCode: `SMP-TX-${uid.toUpperCase()}`,
          uploadKey: `uk_${uid}`,
          status: 'pending',
          answers: {},
        });
      });

    const raceResults = await Promise.allSettled([registerTx(mem1Db, 'mem1'), registerTx(mem2Db, 'mem2')]);
    const fulfilled = raceResults.filter((r) => r.status === 'fulfilled');
    const rejected = raceResults.filter((r) => r.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    // Waitlist test when capacity is already full and enableWaitlist becomes true
    await assertSucceeds(
      setDoc(
        doc(admin1Db, 'events', 'cap_comp'),
        { enableWaitlist: true },
        { merge: true },
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(admin1Db, 'event_slots', 'cap_comp'),
        { enableWaitlist: true },
        { merge: true },
      ),
    );
    const waitingUid = fulfilled[0] && (await getDoc(doc(admin1Db, 'event_registrations', 'cap_comp__mem1'))).exists()
      ? { uid: 'mem2', db: mem2Db }
      : { uid: 'mem1', db: mem1Db };
    // Still fails to claim 'pending' over capacity, succeeds with 'waitlisted'
    await assertFails(
      setDoc(doc(waitingUid.db, 'event_registrations', `cap_comp__${waitingUid.uid}`), {
        eventId: 'cap_comp',
        uid: waitingUid.uid,
        status: 'pending',
        participantCode: 'SMP-BYPASS',
        answers: {},
      }),
    );
    await assertSucceeds(
      setDoc(doc(waitingUid.db, 'event_registrations', `cap_comp__${waitingUid.uid}`), {
        eventId: 'cap_comp',
        uid: waitingUid.uid,
        status: 'waitlisted',
        participantCode: 'SMP-WAIT-1',
        answers: {},
      }),
    );

    // 3. Approve mem1 & enforce anonymous entry metadata sanitization + competition_award credit fabrication guard
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'event_registrations', 'cap_comp__mem1'), {
        status: 'approved',
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'competition_entries', 'cap_entry_1'), {
        eventId: 'cap_comp',
        roundId: 'round_1',
        entryCode: 'ENT-R1-001',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry',
        assignedJudgeUids: ['sec1'],
        attachments: [{ name: 'essay.pdf', uploadedByUid: 'mem1' }], // LEAK BLOCKED!
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'competition_entries', 'cap_entry_1'), {
        eventId: 'cap_comp',
        roundId: 'round_1',
        entryCode: 'ENT-R1-001',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry #ENT-R1-001',
        assignedJudgeUids: ['sec1'],
        attachments: [{ name: 'blind_submission_1.pdf' }],
      }),
    );

    // Unverified Spark client preview CANNOT unlock competition_award credit transactions or client-side publish
    await assertSucceeds(
      setDoc(doc(admin1Db, 'competition_results', 'cap_comp__overall'), {
        id: 'cap_comp__overall',
        eventId: 'cap_comp',
        status: 'draft',
        verificationMode: 'spark_client_preview',
        authorityVerified: false,
        correctionVersion: 0,
        rows: [{ entryId: 'cap_entry_1', participantUid: 'mem1', placement: 'winner' }],
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_results', 'cap_comp__overall'), {
        status: 'published',
      }),
    );
    const draftAwardBatch = writeBatch(admin1Db);
    draftAwardBatch.set(doc(admin1Db, 'credit_transactions', 'comp_cap_comp_winner_mem1'), {
      memberUid: 'mem1',
      type: 'competition_award',
      amount: 35,
      eventId: 'cap_comp',
      resultId: 'cap_comp__overall',
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    draftAwardBatch.update(doc(admin1Db, 'members', 'mem1'), {
      'stats.totalCredits': 35,
      'stats.lastCreditTxId': 'comp_cap_comp_winner_mem1',
    });
    await assertFails(draftAwardBatch.commit());

    // Even if a legacy doc had status='published' without server_verified + authorityVerified, competition_award is STILL blocked
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'competition_results', 'cap_comp__overall'), {
        status: 'published',
      });
    });
    const unverifiedPubAwardBatch = writeBatch(admin1Db);
    unverifiedPubAwardBatch.set(doc(admin1Db, 'credit_transactions', 'comp_cap_comp_winner_mem1'), {
      memberUid: 'mem1',
      type: 'competition_award',
      amount: 35,
      eventId: 'cap_comp',
      resultId: 'cap_comp__overall',
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    unverifiedPubAwardBatch.update(doc(admin1Db, 'members', 'mem1'), {
      'stats.totalCredits': 35,
      'stats.lastCreditTxId': 'comp_cap_comp_winner_mem1',
    });
    await assertFails(unverifiedPubAwardBatch.commit());

    // Trusted server-verified published result unlocks atomic competition_award credit transaction
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'competition_results', 'cap_comp__overall'), {
        status: 'published',
        verificationMode: 'server_verified',
        authorityVerified: true,
      });
    });
    const publishedAwardBatch = writeBatch(admin1Db);
    publishedAwardBatch.set(doc(admin1Db, 'credit_transactions', 'comp_cap_comp_winner_mem1'), {
      memberUid: 'mem1',
      type: 'competition_award',
      amount: 35,
      eventId: 'cap_comp',
      resultId: 'cap_comp__overall',
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    publishedAwardBatch.update(doc(admin1Db, 'members', 'mem1'), {
      'stats.totalCredits': 35,
      'stats.lastCreditTxId': 'comp_cap_comp_winner_mem1',
    });
    await assertSucceeds(publishedAwardBatch.commit());

    // 4. Archived Competition Lock: archiving permanently freezes event, registrations, entries, results & new credits
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'events', 'cap_comp'), {
        publicationStatus: 'archived',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'events', 'cap_comp'), {
        title: 'Tampered Archived Quiz Title',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'event_registrations', 'cap_comp__mem1'), {
        status: 'rejected',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_entries', 'cap_entry_1'), {
        submissionTitle: 'Tampered Submission',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'competition_results', 'cap_comp__overall'), {
        rows: [],
        correctionVersion: 1,
        lastCorrectionReason: 'Post-archive tamper attempt',
      }),
    );
    const postArchiveAwardBatch = writeBatch(admin1Db);
    postArchiveAwardBatch.set(doc(admin1Db, 'credit_transactions', 'comp_cap_comp_post_archive_mem2'), {
      memberUid: 'mem2',
      type: 'competition_award',
      amount: 20,
      eventId: 'cap_comp',
      resultId: 'cap_comp__overall',
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    postArchiveAwardBatch.update(doc(admin1Db, 'members', 'mem2'), {
      'stats.totalCredits': 20,
      'stats.lastCreditTxId': 'comp_cap_comp_post_archive_mem2',
    });
    await assertFails(postArchiveAwardBatch.commit());
  });
});

describe('11. Stage 2.5 Website CMS Security, Granular Permissions, Draft Isolation, Atomic Releases & Media Lock', () => {
  it('enforces CMS draft isolation, separate edit vs cms.publish authority, unsafe markup rejection, atomic releases, rollback & referenced media lock', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'admin1@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // Seed archived session for historical editorial board immutability test
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'academic_sessions', '2025-2026'), {
        id: '2025-2026',
        label: '2025-2026',
        status: 'archived',
      });
      await setDoc(doc(ctx.firestore(), 'editorial_boards', 'board_2025'), {
        id: 'board_2025',
        title: 'Vol 3 Archived Board',
        sessionId: '2025-2026',
        status: 'published',
        members: [],
      });
    });

    // 1. Editing permissions (Secretary) CAN save website_drafts & website_pages draft, while unauth/member CANNOT
    await assertFails(
      setDoc(doc(mem1Db, 'website_drafts', 'sampriti'), {
        id: 'sampriti',
        schemaVersion: 1,
        appearance: { siteTitle: 'Unauthorized', primaryColor: '#102a43', secondaryColor: '#f5efe6' },
      }),
    );
    await assertSucceeds(
      setDoc(doc(secDb, 'website_drafts', 'sampriti'), {
        id: 'sampriti',
        schemaVersion: 1,
        appearance: { siteTitle: 'SAMPRITI Official', primaryColor: '#102a43', secondaryColor: '#f5efe6' },
        navigation: [],
        publicFeeds: { publicRegistrationEnabled: false },
      }),
    );
    await assertFails(getDoc(doc(unauthDb, 'website_drafts', 'sampriti')));
    await assertFails(getDoc(doc(mem1Db, 'website_drafts', 'sampriti')));

    // 2. Reject unsafe HTML / script / javascript: URLs / bad slug / publicRegistrationEnabled: true in rules
    await assertFails(
      setDoc(doc(secDb, 'website_drafts', 'sampriti'), {
        id: 'sampriti',
        schemaVersion: 1,
        appearance: {
          siteTitle: '<script>alert(1)</script>',
          primaryColor: '#102a43',
          secondaryColor: '#f5efe6',
        },
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'publications', 'pub_xss'), {
        id: 'pub_xss',
        title: 'Issue 1',
        description: 'Normal',
        status: 'draft',
        pdfUrl: 'javascript:alert(document.cookie)',
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'website_pages', 'bad_slug'), {
        id: 'bad_slug',
        title: 'Bad Slug',
        slug: 'INVALID SLUG!',
        status: 'draft',
        draftSections: [],
      }),
    );

    // Working page containing draftSections is NEVER readable publicly or by plain members
    await assertSucceeds(
      setDoc(doc(secDb, 'website_pages', 'page_home'), {
        id: 'page_home',
        title: 'Home',
        slug: 'home',
        status: 'draft',
        draftSections: [{ id: 's1', type: 'hero_banner' }],
      }),
    );
    await assertFails(getDoc(doc(unauthDb, 'website_pages', 'page_home')));
    await assertFails(getDoc(doc(mem1Db, 'website_pages', 'page_home')));

    // 3. Separate Editing vs Publishing Authority: Secretary WITHOUT cms.publish CANNOT publish release!
    const secPublishAttempt = writeBatch(secDb);
    secPublishAttempt.set(doc(secDb, 'website_releases', 'sampriti_r0001'), {
      id: 'sampriti_r0001',
      siteId: 'sampriti',
      schemaVersion: 1,
      releaseNumber: 1,
      changeSummary: 'Unauthorized secretary publish',
      publishedByUid: 'sec1',
    });
    secPublishAttempt.set(doc(secDb, 'website_published', 'sampriti'), {
      id: 'sampriti',
      schemaVersion: 1,
      currentReleaseId: 'sampriti_r0001',
      currentReleaseNumber: 1,
      publicFeeds: { publicRegistrationEnabled: false },
      publishedByUid: 'sec1',
    });
    await assertFails(secPublishAttempt.commit());

    // Super Admin CAN publish atomically, while direct non-atomic or update/delete attempts on website_releases FAIL!
    await assertFails(
      setDoc(doc(admin1Db, 'website_published', 'sampriti'), {
        id: 'sampriti',
        schemaVersion: 1,
        currentReleaseId: 'nonexistent_rel',
        currentReleaseNumber: 1,
        publishedByUid: 'admin1',
      }),
    );
    const adminRelease1 = writeBatch(admin1Db);
    adminRelease1.set(doc(admin1Db, 'website_releases', 'sampriti_r0001'), {
      id: 'sampriti_r0001',
      siteId: 'sampriti',
      schemaVersion: 1,
      releaseNumber: 1,
      changeSummary: 'Release 1 verified publish',
      publishedByUid: 'admin1',
    });
    adminRelease1.set(doc(admin1Db, 'website_published', 'sampriti'), {
      id: 'sampriti',
      schemaVersion: 1,
      currentReleaseId: 'sampriti_r0001',
      currentReleaseNumber: 1,
      publicFeeds: { publicRegistrationEnabled: false },
      publishedByUid: 'admin1',
    });
    await assertSucceeds(adminRelease1.commit());

    // Public visitor CAN read published manifest & release, NEVER modify or delete immutable releases
    await assertSucceeds(getDoc(doc(unauthDb, 'website_published', 'sampriti')));
    await assertSucceeds(getDoc(doc(unauthDb, 'website_releases', 'sampriti_r0001')));
    await assertFails(updateDoc(doc(admin1Db, 'website_releases', 'sampriti_r0001'), { changeSummary: 'Tamper' }));
    await assertFails(deleteDoc(doc(admin1Db, 'website_releases', 'sampriti_r0001')));

    // Stale/conflicting releaseNumber (e.g. overwriting releaseNumber: 1 when 1 is active) FAILS
    const staleConflict = writeBatch(admin1Db);
    staleConflict.set(doc(admin1Db, 'website_releases', 'sampriti_conflict'), {
      id: 'sampriti_conflict',
      siteId: 'sampriti',
      schemaVersion: 1,
      releaseNumber: 1,
      changeSummary: 'Stale conflict',
      publishedByUid: 'admin1',
    });
    staleConflict.set(doc(admin1Db, 'website_published', 'sampriti'), {
      id: 'sampriti',
      schemaVersion: 1,
      currentReleaseId: 'sampriti_conflict',
      currentReleaseNumber: 1,
      publishedByUid: 'admin1',
    });
    await assertFails(staleConflict.commit());

    // 4. Custom role explicit cms.publish grant works cleanly and archival immediately revokes it
    await assertSucceeds(
      setDoc(doc(admin1Db, 'role_definitions', 'lead_publisher'), {
        id: 'lead_publisher',
        name: 'Website Lead Publisher',
        status: 'active',
        permissions: { 'cms.content.edit': true, 'cms.publish': true },
      }),
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'members', 'mem1'), { customRoleId: 'lead_publisher' });
    });
    const memPublisherRollback = writeBatch(mem1Db);
    memPublisherRollback.set(doc(mem1Db, 'website_releases', 'sampriti_r0002'), {
      id: 'sampriti_r0002',
      siteId: 'sampriti',
      schemaVersion: 1,
      releaseNumber: 2,
      rolledBackFromReleaseId: 'sampriti_r0001',
      changeSummary: 'Rollback release v2',
      publishedByUid: 'mem1',
    });
    memPublisherRollback.set(doc(mem1Db, 'website_published', 'sampriti'), {
      id: 'sampriti',
      schemaVersion: 1,
      currentReleaseId: 'sampriti_r0002',
      currentReleaseNumber: 2,
      publicFeeds: { publicRegistrationEnabled: false },
      publishedByUid: 'mem1',
    });
    await assertSucceeds(memPublisherRollback.commit());

    // Archive custom role -> immediate revocation blocks Release #3
    await assertSucceeds(updateDoc(doc(admin1Db, 'role_definitions', 'lead_publisher'), { status: 'archived' }));
    const revokedPublishAttempt = writeBatch(mem1Db);
    revokedPublishAttempt.set(doc(mem1Db, 'website_releases', 'sampriti_r0003'), {
      id: 'sampriti_r0003',
      siteId: 'sampriti',
      schemaVersion: 1,
      releaseNumber: 3,
      changeSummary: 'After archival revocation',
      publishedByUid: 'mem1',
    });
    revokedPublishAttempt.set(doc(mem1Db, 'website_published', 'sampriti'), {
      id: 'sampriti',
      schemaVersion: 1,
      currentReleaseId: 'sampriti_r0003',
      currentReleaseNumber: 3,
      publishedByUid: 'mem1',
    });
    await assertFails(revokedPublishAttempt.commit());

    // 5. Media draft isolation & referenced/published media deletion lock + archived board lock + official-only public_results
    await assertSucceeds(
      setDoc(doc(secDb, 'media_assets', 'med_ref'), {
        id: 'med_ref',
        title: 'Published Hero Banner',
        altText: 'Hero',
        status: 'published',
        url: 'https://sampriti.live/hero.jpg',
        usedByPages: ['page_home'],
        usedByPublications: [],
        usedByBoards: [],
        activePublishedReleaseRefs: 1,
      }),
    );
    await assertSucceeds(
      setDoc(doc(secDb, 'media_assets', 'med_draft'), {
        id: 'med_draft',
        title: 'Unused Draft Graphic',
        altText: 'Draft',
        status: 'draft',
        url: 'https://sampriti.live/draft.jpg',
        usedByPages: [],
        usedByPublications: [],
        usedByBoards: [],
        activePublishedReleaseRefs: 0,
      }),
    );
    await assertSucceeds(getDoc(doc(unauthDb, 'media_assets', 'med_ref')));
    await assertFails(getDoc(doc(unauthDb, 'media_assets', 'med_draft')));
    await assertFails(deleteDoc(doc(admin1Db, 'media_assets', 'med_ref'))); // Blocked because referenced/published
    await assertSucceeds(deleteDoc(doc(secDb, 'media_assets', 'med_draft'))); // Unused draft CAN be deleted

    // Historical archived-session board cannot be tampered with
    await assertFails(updateDoc(doc(admin1Db, 'editorial_boards', 'board_2025'), { title: 'Rewritten History' }));

    // Public competition results projection blocks draft and unverified results; allows only server_verified published results
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'competition_results', 'res_draft'), {
        id: 'res_draft',
        status: 'draft',
        verificationMode: 'spark_client_preview',
        authorityVerified: false,
      });
      await setDoc(doc(ctx.firestore(), 'competition_results', 'res_unverified_pub'), {
        id: 'res_unverified_pub',
        status: 'published',
        verificationMode: 'spark_client_preview',
        authorityVerified: false,
      });
      await setDoc(doc(ctx.firestore(), 'competition_results', 'res_pub'), {
        id: 'res_pub',
        status: 'published',
        verificationMode: 'server_verified',
        authorityVerified: true,
      });
    });
    await assertFails(
      setDoc(doc(secDb, 'public_results', 'res_draft'), { id: 'res_draft', sourceResultId: 'res_draft', eventTitle: 'Unofficial' }),
    );
    await assertFails(
      setDoc(doc(secDb, 'public_results', 'res_unverified_pub'), { id: 'res_unverified_pub', sourceResultId: 'res_unverified_pub', eventTitle: 'Unverified Pub' }),
    );
    await assertSucceeds(
      setDoc(doc(secDb, 'public_results', 'res_pub'), { id: 'res_pub', sourceResultId: 'res_pub', eventTitle: 'Official Quiz' }),
    );
  });
});

describe('10. Designated Super Admin Google Sign-In Bootstrap & Invite-Only Separation', () => {
  it('allows verified designated Super Admin to claim unlocked bootstrap directly in invite_only mode while blocking uninvited/hijack UIDs', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'system_settings', 'bootstrap'), {
        superAdminEmail: 'custodian@example.org',
      });
    });

    const googleSuperDb = testEnv
      .authenticatedContext('google_custodian_uid', {
        email: 'custodian@example.org',
        email_verified: true,
        firebase: { sign_in_provider: 'google.com' },
      })
      .firestore();

    // Designated verified Super Admin bypasses invite-only check via unlocked bootstrap doc
    await assertSucceeds(getDoc(doc(googleSuperDb, 'system_settings', 'bootstrap')));
    const bootstrap = writeBatch(googleSuperDb);
    bootstrap.set(doc(googleSuperDb, 'members', 'google_custodian_uid'), {
        uid: 'google_custodian_uid',
        name: 'Custodian',
        email: 'custodian@example.org',
        role: 'super_admin',
        designation: 'Super Admin / Chief Editor',
        status: 'active',
        stats: {
          totalCredits: 0,
          completedTasks: 0,
          pendingTasks: 0,
          overdueTasks: 0,
          completionRate: 0,
          eventsParticipated: 0,
        },
        achievements: [],
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    bootstrap.update(doc(googleSuperDb, 'system_settings', 'bootstrap'), {
        claimedByUid: 'google_custodian_uid',
        bootstrapLocked: true,
        claimedAt: '2026-12-06T00:00:00.000Z',
        updatedAt: '2026-12-06T00:00:00.000Z',
      });
    await assertSucceeds(bootstrap.commit());

    // Once locked, a second UID (even with same email) cannot hijack super_admin or reset bootstrap
    const splitUidDb = testEnv
      .authenticatedContext('split_second_uid', {
        email: 'custodian@example.org',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      setDoc(doc(splitUidDb, 'members', 'split_second_uid'), makeMember('split_second_uid', 'super_admin', 'custodian@example.org')),
    );
    await assertFails(
      updateDoc(doc(splitUidDb, 'system_settings', 'bootstrap'), {
        claimedByUid: 'split_second_uid',
        bootstrapLocked: true,
      }),
    );

    // Uninvited member cannot self-create in invite_only mode
    const outsiderDb = testEnv
      .authenticatedContext('outsider_uid', {
        email: 'outsider@example.org',
        email_verified: true,
      })
      .firestore();
    await assertFails(
      setDoc(doc(outsiderDb, 'members', 'outsider_uid'), makeMember('outsider_uid', 'member', 'outsider@example.org')),
    );
  });
});

describe('12. Stage 2.6 Institutional Continuity, Backups, Recovery, Handover & Asset Register Security', () => {
  it('enforces backup/recovery/asset permissions, blocks secret storage, preserves completed handovers & historical archives', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    // Regular member and default Secretary cannot create backup manifests, recovery logs, or read/edit institutional assets
    await assertFails(
      setDoc(doc(mem1Db, 'backup_records', 'bkp_unauth'), {
        id: 'bkp_unauth',
        schemaVersion: 1,
        createdByUid: 'mem1',
        checksumSha256: 'a'.repeat(64),
        format: 'json',
        includePrivateContacts: false,
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'backup_records', 'bkp_sec_blocked'), {
        id: 'bkp_sec_blocked',
        schemaVersion: 1,
        createdByUid: 'sec1',
        checksumSha256: 'a'.repeat(64),
        format: 'json',
        includePrivateContacts: false,
      }),
    );
    await assertFails(
      setDoc(doc(secDb, 'institutional_assets', 'asset_sec_blocked'), {
        id: 'asset_sec_blocked',
        category: 'domain',
        name: 'Primary Domain',
        authorityScope: 'domain_registrar_owner',
        maintenanceNotes: 'Restricted',
      }),
    );

    // Custom role with ONLY continuity.backup cannot read members/{uid}/private/* or includePrivateContacts
    await assertSucceeds(
      setDoc(doc(admin1Db, 'role_definitions', 'backup_operator'), {
        id: 'backup_operator',
        name: 'Backup Operator',
        status: 'active',
        permissions: { 'continuity.backup': true },
      }),
    );
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'mem1'), { customRoleId: 'backup_operator' }));

    await assertFails(
      setDoc(doc(mem1Db, 'backup_records', 'bkp_priv_denied'), {
        id: 'bkp_priv_denied',
        schemaVersion: 1,
        createdByUid: 'mem1',
        checksumSha256: 'b'.repeat(64),
        format: 'json',
        includePrivateContacts: true,
      }),
    );
    await assertFails(getDoc(doc(mem1Db, 'members', 'sec1', 'private', 'contact')));
    await assertSucceeds(
      setDoc(doc(mem1Db, 'backup_records', 'bkp_ok_nonpriv'), {
        id: 'bkp_ok_nonpriv',
        schemaVersion: 1,
        createdByUid: 'mem1',
        checksumSha256: 'b'.repeat(64),
        format: 'json',
        includePrivateContacts: false,
      }),
    );
    // Backup records are immutable once logged
    await assertFails(updateDoc(doc(admin1Db, 'backup_records', 'bkp_ok_nonpriv'), { schemaVersion: 2 }));
    await assertFails(deleteDoc(doc(admin1Db, 'backup_records', 'bkp_ok_nonpriv')));

    // Recovery log supports interrupted 'in_progress' -> 'aborted', rejects wrong actor or unsupported schema
    await assertFails(
      setDoc(doc(admin1Db, 'recovery_logs', 'rec_bad_schema'), {
        id: 'rec_bad_schema',
        backupSchemaVersion: 99,
        actorUid: 'admin1',
        status: 'completed',
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'recovery_logs', 'rec_interrupt'), {
        id: 'rec_interrupt',
        backupSchemaVersion: 1,
        actorUid: 'admin1',
        status: 'in_progress',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'recovery_logs', 'rec_interrupt'), {
        status: 'aborted',
        errorMessage: 'Simulated mid-run interrupt',
      }),
    );
    await assertFails(updateDoc(doc(admin1Db, 'recovery_logs', 'rec_interrupt'), { status: 'completed' }));

    // Institutional Asset Register enforces zero secrets/passwords/API keys
    await assertFails(
      setDoc(doc(admin1Db, 'institutional_assets', 'asset_secret_field'), {
        id: 'asset_secret_field',
        category: 'hosting',
        name: 'Hosting',
        authorityScope: 'firebase_iam_owner',
        password: 'leaked',
        maintenanceNotes: 'bad',
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'institutional_assets', 'asset_api_key_pattern'), {
        id: 'asset_api_key_pattern',
        category: 'firebase_project',
        name: 'Project Key',
        identifier: 'AIzaSyFakeKeyPattern123456789012345',
        authorityScope: 'firebase_iam_owner',
        maintenanceNotes: 'bad',
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'institutional_assets', 'asset_valid'), {
        id: 'asset_valid',
        category: 'domain',
        name: 'SAMPRITI Domain',
        identifier: 'sampriti.live',
        authorityScope: 'domain_registrar_owner',
        maintenanceNotes: 'Registrar access kept outside portal.',
      }),
    );
    await assertFails(getDoc(doc(secDb, 'institutional_assets', 'asset_valid')));

    // Handover record locks permanently once marked 'completed' and cannot touch succession/bootstrap locks
    await assertFails(
      setDoc(doc(secDb, 'handover_records', 'handover_unauth'), {
        id: 'handover_unauth',
        outgoingUid: 'sec1',
        status: 'in_progress',
      }),
    );
    await assertSucceeds(
      setDoc(doc(admin1Db, 'handover_records', 'handover_2026'), {
        id: 'handover_2026',
        outgoingUid: 'admin1',
        status: 'in_progress',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'handover_records', 'handover_2026'), { status: 'completed' }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'handover_records', 'handover_2026'), { status: 'in_progress' }),
    );
  });
});

describe('13. Institutional Export Centre Super Admin Enforcement & Secret Rejection', () => {
  it('restricts export_manifests strictly to verified active Super Admins and blocks secret leaks or tampering', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const unverifiedAdminDb = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: false })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const staleClaimDb = testEnv
      .authenticatedContext('ghost_admin', { email: 'ghost@example.org', email_verified: true, role: 'super_admin' })
      .firestore();

    // Custom role holding all continuity permissions still CANNOT write/read export_manifests (Super Admin only)
    await assertSucceeds(
      setDoc(doc(admin1Db, 'role_definitions', 'continuity_delegate'), {
        id: 'continuity_delegate',
        name: 'Continuity Delegate',
        status: 'active',
        permissions: { 'continuity.backup': true, 'continuity.recovery': true, 'continuity.assets': true },
      }),
    );
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'mem1'), { customRoleId: 'continuity_delegate' }));

    const validManifest = {
      id: 'exp_001',
      exportSchemaVersion: 1,
      mode: 'standalone_static_snapshot',
      availabilityStatus: 'implemented_client_export',
      gitRepositoryRef: 'https://github.com/sampriti-sjmch/portal',
      gitCheckpointTag: 'pre-stage-3',
      checksumSha256: 'c'.repeat(64),
      exportedByUid: 'admin1',
    };

    // Unverified super admin, secretary, custom-role delegate, and stale custom-claim ghost ALL blocked
    await assertFails(setDoc(doc(unverifiedAdminDb, 'export_manifests', 'exp_unver'), { ...validManifest, id: 'exp_unver' }));
    await assertFails(setDoc(doc(secDb, 'export_manifests', 'exp_sec'), { ...validManifest, id: 'exp_sec', exportedByUid: 'sec1' }));
    await assertFails(setDoc(doc(mem1Db, 'export_manifests', 'exp_del'), { ...validManifest, id: 'exp_del', exportedByUid: 'mem1' }));
    await assertFails(setDoc(doc(staleClaimDb, 'export_manifests', 'exp_ghost'), { ...validManifest, id: 'exp_ghost', exportedByUid: 'ghost_admin' }));

    // Secret keys / private key patterns rejected even for verified Super Admin
    await assertFails(
      setDoc(doc(admin1Db, 'export_manifests', 'exp_secret_key'), {
        ...validManifest,
        id: 'exp_secret_key',
        accessToken: 'ghp_leaked_token',
      }),
    );
    await assertFails(
      setDoc(doc(admin1Db, 'export_manifests', 'exp_pem_pattern'), {
        ...validManifest,
        id: 'exp_pem_pattern',
        gitRepositoryRef: '-----BEGIN RSA PRIVATE KEY-----',
      }),
    );

    // Verified active Super Admin succeeds, and non-Super-Admins cannot read; manifest is immutable
    await assertSucceeds(setDoc(doc(admin1Db, 'export_manifests', 'exp_001'), validManifest));
    await assertSucceeds(getDoc(doc(admin1Db, 'export_manifests', 'exp_001')));
    await assertFails(getDoc(doc(secDb, 'export_manifests', 'exp_001')));
    await assertFails(getDoc(doc(mem1Db, 'export_manifests', 'exp_001')));
    await assertFails(getDoc(doc(unverifiedAdminDb, 'export_manifests', 'exp_001')));
    await assertFails(updateDoc(doc(admin1Db, 'export_manifests', 'exp_001'), { mode: 'portal_cms_source' }));
    await assertFails(deleteDoc(doc(admin1Db, 'export_manifests', 'exp_001')));
  });
});

describe('14. Emergency Security Lockdown Ruleset Verification', () => {
  it('compiles firestore.emergency.rules cleanly and denies all client read/write SDK access', async () => {
    const emergencyEnv = await initializeTestEnvironment({
      projectId: 'demo-sampriti-emergency-rules-test',
      firestore: {
        host: '127.0.0.1',
        port: 8080,
        rules: readFileSync('firestore.emergency.rules', 'utf8'),
      },
    });
    try {
      await emergencyEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'members', 'admin1'), { uid: 'admin1', role: 'super_admin', status: 'active' });
        await setDoc(doc(ctx.firestore(), 'website_published', 'sampriti'), { currentReleaseId: 'rel_1' });
      });
      const adminDb = emergencyEnv.authenticatedContext('admin1', { email: 'admin@example.org', email_verified: true }).firestore();
      const unauthDb = emergencyEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(adminDb, 'members', 'admin1')));
      await assertFails(getDoc(doc(unauthDb, 'website_published', 'sampriti')));
      await assertFails(setDoc(doc(adminDb, 'tasks', 't_lock'), { title: 'Blocked' }));
    } finally {
      await emergencyEnv.cleanup();
    }
  });
});

describe('15. Phase 5B Task-Specific Reviewer Isolation & Team Leader Coordination Rules', () => {
  it('enforces scoped task reviewer isolation, atomic task rewards, team leader brief updates, and blocks credit/self escalation', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();

    // Seed saved team led by mem1 and scoped task + unrelated task
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'teams', 'team_ed_1'), {
        id: 'team_ed_1',
        name: 'Editorial Task Force',
        description: 'Manuscript copy team',
        leaderUid: 'mem1',
        memberUids: ['mem1', 'sec1'],
        createdByUid: 'admin1',
        updatedAt: 't0',
      });
      await setDoc(doc(db, 'tasks', 'task_scoped_5b'), {
        title: 'Proofread Issue 4',
        description: 'Scoped reviewer & team leader validation',
        instructions: 'Initial instructions',
        teamName: 'Editorial Task Force',
        leaderUid: 'mem1',
        reviewerUids: ['mem2'],
        assignedTo: ['sec1', 'mem1'],
        creditValue: 25,
        assigneeStates: {
          sec1: { uid: 'sec1', status: 'assigned', creditsAwarded: 0, history: [] },
          mem1: { uid: 'mem1', status: 'assigned', creditsAwarded: 0, history: [] },
        },
        createdByUid: 'admin1',
      });
      await setDoc(doc(db, 'tasks', 'task_other_5b'), {
        title: 'Unrelated Task',
        description: 'Other group',
        instructions: 'Private instructions',
        leaderUid: 'sec1',
        assignedTo: ['sec1'],
        creditValue: 20,
        assigneeStates: {
          sec1: { uid: 'sec1', status: 'assigned', creditsAwarded: 0, history: [] },
        },
        createdByUid: 'admin1',
      });
    });

    // Team Leader (mem1, member tier) can read scoped task and update ONLY instructions/teamName/updatedAt on task_scoped_5b
    await assertSucceeds(getDoc(doc(mem1Db, 'tasks', 'task_scoped_5b')));
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'tasks', 'task_scoped_5b'), {
        instructions: 'Updated peer checklist by Team Leader',
        teamName: 'Editorial Proofing Pod',
        updatedAt: 't1',
      }),
    );

    // Team Leader can update their led saved team roster without changing leaderUid or deleting the team
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'teams', 'team_ed_1'), {
        memberUids: ['mem1', 'sec1', 'mem2'],
        updatedAt: 't1',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'teams', 'team_ed_1'), {
        leaderUid: 'sec1',
        updatedAt: 't2',
      }),
    );
    await assertFails(deleteDoc(doc(mem1Db, 'teams', 'team_ed_1')));

    // Team Leader CANNOT alter creditValue, reviewerUids, assigneeStates, or edit an unrelated task
    await assertFails(updateDoc(doc(mem1Db, 'tasks', 'task_scoped_5b'), { creditValue: 100, updatedAt: 't2' }));
    await assertFails(updateDoc(doc(mem1Db, 'tasks', 'task_scoped_5b'), { reviewerUids: ['mem1'], updatedAt: 't2' }));
    await assertFails(updateDoc(doc(mem1Db, 'tasks', 'task_other_5b'), { instructions: 'Hijacked', updatedAt: 't2' }));

    // Assigned assignee (sec1) submits work with matched task scope
    const submitBatch = writeBatch(secDb);
    submitBatch.set(doc(secDb, 'task_submissions', 'sub_scoped_sec1'), {
      taskId: 'task_scoped_5b',
      memberUid: 'sec1',
      taskLeaderUid: 'mem1',
      taskReviewerUids: ['mem2'],
      status: 'submitted',
      summary: 'Formatted manuscript proofs completed cleanly.',
    });
    submitBatch.update(doc(secDb, 'tasks', 'task_scoped_5b'), {
      'assigneeStates.sec1.status': 'submitted',
      'assigneeStates.sec1.latestSubmissionId': 'sub_scoped_sec1',
      updatedAt: 't2',
    });
    await assertSucceeds(submitBatch.commit());

    // Spoofing taskReviewerUids during submission creation FAILS
    await assertFails(
      setDoc(doc(secDb, 'task_submissions', 'sub_spoof'), {
        taskId: 'task_scoped_5b',
        memberUid: 'sec1',
        taskLeaderUid: 'sec1',
        taskReviewerUids: ['sec1'],
        status: 'submitted',
        summary: 'Spoof attempt',
      }),
    );

    // Team Leader (mem1) can read sec1 submission on their led task, CANNOT approve it or award credits
    await assertSucceeds(getDoc(doc(mem1Db, 'task_submissions', 'sub_scoped_sec1')));
    await assertFails(
      updateDoc(doc(mem1Db, 'task_submissions', 'sub_scoped_sec1'), {
        status: 'approved',
        reviewedByUid: 'mem1',
      }),
    );

    // Task-Specific Reviewer (mem2, plain member without global submissions.review) can read task & submission and atomically approve sec1
    await assertSucceeds(getDoc(doc(mem2Db, 'tasks', 'task_scoped_5b')));
    await assertSucceeds(getDoc(doc(mem2Db, 'task_submissions', 'sub_scoped_sec1')));

    // Even a Secretary NOT listed in task.reviewerUids is blocked from reviewing a reviewer-scoped task
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'role_definitions', 'global_rev_only'), {
        id: 'global_rev_only',
        name: 'Global Reviewer',
        status: 'active',
        permissions: { 'submissions.review': true },
      });
      await setDoc(doc(ctx.firestore(), 'members', 'rev_global'), {
        uid: 'rev_global',
        email: 'revglobal@example.org',
        role: 'member',
        customRoleId: 'global_rev_only',
        status: 'active',
        stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 },
      });
    });
    const revGlobalDb = testEnv.authenticatedContext('rev_global', { email: 'revglobal@example.org', email_verified: true }).firestore();
    await assertFails(
      updateDoc(doc(revGlobalDb, 'task_submissions', 'sub_scoped_sec1'), {
        status: 'under_review',
        reviewedByUid: 'rev_global',
        reviewNotes: 'Unassigned global reviewer attempt',
      }),
    );

    // Appointed task-specific reviewer mem2 atomically approves + awards 25 credits
    const revApproveBatch = writeBatch(mem2Db);
    revApproveBatch.update(doc(mem2Db, 'task_submissions', 'sub_scoped_sec1'), {
      status: 'approved',
      reviewedByUid: 'mem2',
      creditsAwarded: 25,
      creditTransactionId: 'task_task_scoped_5b_sec1',
      updatedAt: 't3',
    });
    revApproveBatch.update(doc(mem2Db, 'tasks', 'task_scoped_5b'), {
      'assigneeStates.sec1.status': 'approved',
      'assigneeStates.sec1.creditsAwarded': 25,
      'assigneeStates.sec1.creditAwardedTxId': 'task_task_scoped_5b_sec1',
      updatedAt: 't3',
    });
    revApproveBatch.set(doc(mem2Db, 'credit_transactions', 'task_task_scoped_5b_sec1'), {
      memberUid: 'sec1',
      type: 'task_reward',
      taskId: 'task_scoped_5b',
      submissionId: 'sub_scoped_sec1',
      amount: 25,
      issuedByUid: 'mem2',
      issuedByRole: 'member',
    });
    revApproveBatch.update(doc(mem2Db, 'members', 'sec1'), {
      stats: {
        totalCredits: 25,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_task_scoped_5b_sec1',
      },
      achievements: [],
      updatedAt: 't3',
    });
    await assertSucceeds(revApproveBatch.commit());

    // Appointed task-specific reviewer mem2 CANNOT approve or read unrelated task_other_5b nor mint admin_bonus credits
    await assertFails(getDoc(doc(mem2Db, 'tasks', 'task_other_5b')));
    await assertFails(
      setDoc(doc(mem2Db, 'credit_transactions', 'rogue_bonus_5b'), {
        memberUid: 'sec1',
        type: 'admin_bonus',
        amount: 20,
        issuedByUid: 'mem2',
        issuedByRole: 'member',
      }),
    );

    // Super Admin retains oversight access
    await assertSucceeds(getDoc(doc(admin1Db, 'tasks', 'task_scoped_5b')));
  });
});

describe('16. Phase 5B Governance Correction — Designation-Agnostic Super Admin Custody & Succession', () => {
  it('supports Assistant Secretary Super Admin separate from serving Secretary and allows verified succession to any nominated designation', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    // Update admin1 designation to Assistant Secretary and mem1 to Core Member while sec1 remains serving Secretary
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'members', 'admin1'), {
        designation: 'Assistant Secretary',
        updatedAt: 't1',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(secDb, 'members', 'sec1'), {
        designation: 'Secretary',
        updatedAt: 't1',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'members', 'mem1'), {
        designation: 'Core Member',
        updatedAt: 't1',
      }),
    );

    // Serving Secretary (role: secretary) cannot self-claim Super Admin authority or alter bootstrap custody
    await assertFails(updateDoc(doc(secDb, 'members', 'sec1'), { role: 'super_admin', updatedAt: 't2' }));
    await assertFails(updateDoc(doc(secDb, 'system_settings', 'bootstrap'), { claimedByUid: 'sec1' }));

    // Assistant Secretary Super Admin nominates eligible active verified member mem1 (Core Member designation)
    await assertSucceeds(
      setDoc(doc(admin1Db, 'system_settings', 'succession'), {
        outgoingUid: 'admin1',
        incomingUid: 'mem1',
        incomingEmail: 'mem1@example.org',
        demoteOutgoingTo: 'member',
        status: 'pending_acceptance',
        expiresAtMs: Date.now() + 3_600_000,
        createdAt: 't2',
        updatedAt: 't2',
      }),
    );

    // Verified nominee mem1 accepts atomically, gaining super_admin authority while retaining Core Member designation
    const acceptBatch = writeBatch(mem1Db);
    acceptBatch.update(doc(mem1Db, 'members', 'mem1'), {
      role: 'super_admin',
      status: 'active',
      updatedAt: 't3',
    });
    acceptBatch.update(doc(mem1Db, 'system_settings', 'bootstrap'), {
      superAdminEmail: 'mem1@example.org',
      claimedByUid: 'mem1',
      bootstrapLocked: true,
      transferredFromUid: 'admin1',
      claimedAt: 't3',
      updatedAt: 't3',
    });
    acceptBatch.update(doc(mem1Db, 'members', 'admin1'), {
      role: 'member',
      roleRevokedAt: 't3',
      updatedAt: 't3',
    });
    acceptBatch.update(doc(mem1Db, 'system_settings', 'succession'), {
      status: 'completed',
      acceptedByUid: 'mem1',
      acceptedAt: 't3',
      updatedAt: 't3',
    });
    acceptBatch.set(doc(mem1Db, 'audit_logs', 'succ_5b_core_member'), {
      actorUid: 'mem1',
      actorEmail: 'mem1@example.org',
      actorRole: 'super_admin',
      action: 'member.super_admin_succession_accepted',
      targetType: 'member',
      targetId: 'mem1',
      details: { outgoingUid: 'admin1', incomingEmail: 'mem1@example.org', demoteOutgoingTo: 'member' },
      createdAt: 't3',
    });
    await assertSucceeds(acceptBatch.commit());

    const incomingAfter = await getDoc(doc(mem1Db, 'members', 'mem1'));
    expect(incomingAfter.data()?.role).toBe('super_admin');
    expect(incomingAfter.data()?.designation).toBe('Core Member');
    const secAfter = await getDoc(doc(secDb, 'members', 'sec1'));
    expect(secAfter.data()?.role).toBe('secretary');
    expect(secAfter.data()?.designation).toBe('Secretary');
  });
});

describe('Member metrics after a task save', () => {
  const metrics = {
    'stats.completedTasks': 1,
    'stats.pendingTasks': 2,
    'stats.overdueTasks': 1,
    'stats.completionRate': 33,
    'stats.eventsParticipated': 2,
    updatedAt: '2026-12-21T09:00:00.000Z',
  };

  it('refreshes only derived counters for active Super Admins and preserves ledger data', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'members', 'mem1'), {
        'stats.totalCredits': 7,
        'stats.lastCreditTxId': 'existing-credit',
        achievements: [{ badgeCode: 'existing-badge' }],
      });
      await updateDoc(doc(ctx.firestore(), 'members', 'mem2'), { stats: {} });
    });
    const admin = testEnv.authenticatedContext('admin1', { email_verified: true }).firestore();
    const member = doc(admin, 'members', 'mem1');
    await assertSucceeds(updateDoc(member, metrics));
    await assertSucceeds(updateDoc(doc(admin, 'members', 'mem2'), metrics));
    expect((await getDoc(member)).data()).toMatchObject({
      stats: { totalCredits: 7, lastCreditTxId: 'existing-credit', pendingTasks: 2, completionRate: 33 },
      achievements: [{ badgeCode: 'existing-badge' }],
    });
    await assertFails(updateDoc(member, { ...metrics, 'stats.totalCredits': 9 }));
    await assertFails(updateDoc(member, { ...metrics, 'stats.lastCreditTxId': 'forged-credit' }));
    await assertFails(updateDoc(member, { ...metrics, achievements: [{ badgeCode: 'forged-badge' }] }));
    await assertFails(updateDoc(member, { ...metrics, phone: 'private-data' }));
    await assertFails(updateDoc(member, { ...metrics, 'stats.overdueTasks': 3 }));
  });

  it('rejects metrics writes with demoted, missing, or suspended membership', async () => {
    for (const uid of ['sec1', 'mem1', 'missing-admin', 'susp1']) {
      const db = testEnv.authenticatedContext(uid, { role: 'super_admin', email_verified: true }).firestore();
      await assertFails(updateDoc(doc(db, 'members', 'mem2'), metrics));
    }
  });
});

describe('17. Phase 5C Multi-Team Projects, Scoped Coordinators, Dependencies, Visibility & Archival', () => {
  it('enforces scoped project coordinator access, update visibility, shallow prerequisite dependency lock, duplicate credit guard, and project archive lock', async () => {
    const admin1Db = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();

    // Seed an unlisted external member mem3 who does NOT belong to proj_winter
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'members', 'mem3'), {
        uid: 'mem3',
        email: 'mem3@example.org',
        role: 'member',
        designation: 'General Society Member',
        status: 'active',
        stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 },
      });
    });
    const mem3Db = testEnv.authenticatedContext('mem3', { email: 'mem3@example.org', email_verified: true }).firestore();

    // Secretary (projects.manage: true) creates Winter Project with mem1 as Coordinator, mem2 as Team Member, and mem3 excluded
    await assertSucceeds(
      setDoc(doc(secDb, 'projects', 'proj_winter'), {
        id: 'proj_winter',
        title: 'Winter Edition Newsletter 2026',
        description: 'Multi-team Winter edition',
        objectives: ['Publish cleanly'],
        category: 'Publications & Newsletter',
        status: 'active',
        startDate: '2026-12-01T00:00:00Z',
        deadline: '2026-12-25T00:00:00Z',
        coordinatorUids: ['mem1'],
        teams: [
          {
            teamId: 'tm_editorial',
            teamName: 'Editorial',
            leaderUid: 'mem1',
            memberUids: ['mem1', 'mem2'],
          },
        ],
        leaderUids: ['mem1'],
        participantMemberUids: ['mem1', 'mem2'],
        createdByUid: 'sec1',
        createdAt: 't0',
        updatedAt: 't0',
      }),
    );

    // Unlisted mem3 CANNOT create or read proj_winter; listed mem2 CAN read proj_winter
    await assertFails(getDoc(doc(mem3Db, 'projects', 'proj_winter')));
    await assertFails(
      setDoc(doc(mem3Db, 'projects', 'proj_rogue'), {
        id: 'proj_rogue',
        title: 'Rogue',
        status: 'active',
      }),
    );
    await assertSucceeds(getDoc(doc(mem2Db, 'projects', 'proj_winter')));

    // Coordinator mem1 CAN update allowed operational fields & create milestones on proj_winter,
    // but CANNOT change coordinatorUids or archive proj_winter without projects.manage
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'projects', 'proj_winter'), {
        description: 'Updated Winter scope by Coordinator',
        status: 'under_final_review',
        updatedAt: 't1',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'projects', 'proj_winter'), {
        coordinatorUids: ['mem1', 'mem3'],
        updatedAt: 't1',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'projects', 'proj_winter'), {
        status: 'archived',
        updatedAt: 't1',
      }),
    );

    // Discussion visibility enforcement: coordinators_and_leaders update readable by mem1, hidden from mem2
    await assertSucceeds(
      setDoc(doc(mem1Db, 'project_updates', 'upd_coord_1'), {
        id: 'upd_coord_1',
        projectId: 'proj_winter',
        kind: 'handoff',
        visibility: 'coordinators_and_leaders',
        body: 'Internal leader coordination update.',
        authorUid: 'mem1',
        authorName: 'Coordinator mem1',
        createdAt: 't1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem2Db, 'project_updates', 'upd_all_1'), {
        id: 'upd_all_1',
        projectId: 'proj_winter',
        kind: 'comment',
        visibility: 'all_participants',
        body: 'All-team progress comment.',
        authorUid: 'mem2',
        authorName: 'Member mem2',
        createdAt: 't1',
      }),
    );
    // Plain member mem2 cannot post restricted announcement OR read coordinators_and_leaders note
    await assertFails(getDoc(doc(mem2Db, 'project_updates', 'upd_coord_1')));
    await assertFails(
      setDoc(doc(mem2Db, 'project_updates', 'upd_bad_ann'), {
        id: 'upd_bad_ann',
        projectId: 'proj_winter',
        kind: 'announcement',
        visibility: 'all_participants',
        body: 'Unauthorized announcement',
        authorUid: 'mem2',
        authorName: 'mem2',
        createdAt: 't1',
      }),
    );
    // Scoped all_participants list query for mem2 succeeds cleanly
    const publicUpdatesSnap = await assertSucceeds(
      getDocs(
        query(
          collection(mem2Db, 'project_updates'),
          where('projectId', '==', 'proj_winter'),
          where('visibility', '==', 'all_participants'),
        ),
      ),
    );
    expect(publicUpdatesSnap.size).toBe(1);

    // Coordinator mem1 creates Prerequisite Task t_prereq (mem2) + Dependent Task t_dep (mem2, dependsOnTaskIds: ['t_prereq'])
    await assertSucceeds(
      setDoc(doc(mem1Db, 'tasks', 't_prereq'), {
        title: 'Prerequisite Intake',
        description: 'Collect items',
        projectId: 'proj_winter',
        projectCoordinatorUids: ['mem1'],
        leaderUid: 'mem1',
        reviewerUids: ['mem1'],
        assignedTo: ['mem2'],
        creditValue: 20,
        assigneeStates: { mem2: { uid: 'mem2', status: 'assigned', creditsAwarded: 0, history: [] } },
        createdByUid: 'mem1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem1Db, 'tasks', 't_dep'), {
        title: 'Dependent Compilation',
        description: 'Blocked until Intake approved',
        projectId: 'proj_winter',
        projectCoordinatorUids: ['mem1'],
        dependsOnTaskIds: ['t_prereq'],
        leaderUid: 'mem1',
        assignedTo: ['mem2'],
        creditValue: 25,
        assigneeStates: { mem2: { uid: 'mem2', status: 'assigned', creditsAwarded: 0, history: [] } },
        createdByUid: 'mem1',
      }),
    );

    // Attempting submission on dependent task BEFORE prerequisite t_prereq has taskCompleted == true FAILS
    const blockedSubBatch = writeBatch(mem2Db);
    blockedSubBatch.set(doc(mem2Db, 'task_submissions', 'sub_blocked'), {
      taskId: 't_dep',
      memberUid: 'mem2',
      taskLeaderUid: 'mem1',
      taskReviewerUids: [],
      projectCoordinatorUids: ['mem1'],
      status: 'submitted',
      summary: 'Trying to skip prerequisite dependency.',
    });
    blockedSubBatch.update(doc(mem2Db, 'tasks', 't_dep'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_blocked',
      updatedAt: 't2',
    });
    await assertFails(blockedSubBatch.commit());

    // Submit & atomically approve t_prereq (mem1 scoped reviewer sets taskCompleted: true)
    const preSubBatch = writeBatch(mem2Db);
    preSubBatch.set(doc(mem2Db, 'task_submissions', 'sub_prereq'), {
      taskId: 't_prereq',
      memberUid: 'mem2',
      taskLeaderUid: 'mem1',
      taskReviewerUids: ['mem1'],
      projectCoordinatorUids: ['mem1'],
      status: 'submitted',
      summary: 'Submitted intake dossier.',
    });
    preSubBatch.update(doc(mem2Db, 'tasks', 't_prereq'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_prereq',
      updatedAt: 't2',
    });
    await assertSucceeds(preSubBatch.commit());

    const approvePreBatch = writeBatch(mem1Db);
    approvePreBatch.update(doc(mem1Db, 'task_submissions', 'sub_prereq'), {
      status: 'approved',
      reviewedByUid: 'mem1',
      creditsAwarded: 20,
      creditTransactionId: 'task_t_prereq_mem2',
      updatedAt: 't3',
    });
    approvePreBatch.update(doc(mem1Db, 'tasks', 't_prereq'), {
      'assigneeStates.mem2.status': 'approved',
      'assigneeStates.mem2.creditsAwarded': 20,
      'assigneeStates.mem2.creditAwardedTxId': 'task_t_prereq_mem2',
      taskCompleted: true,
      updatedAt: 't3',
    });
    approvePreBatch.set(doc(mem1Db, 'credit_transactions', 'task_t_prereq_mem2'), {
      memberUid: 'mem2',
      type: 'task_reward',
      taskId: 't_prereq',
      submissionId: 'sub_prereq',
      projectId: 'proj_winter',
      amount: 20,
      issuedByUid: 'mem1',
      issuedByRole: 'member',
    });
    approvePreBatch.update(doc(mem1Db, 'members', 'mem2'), {
      stats: {
        totalCredits: 20,
        completedTasks: 1,
        pendingTasks: 0,
        overdueTasks: 0,
        completionRate: 100,
        eventsParticipated: 0,
        lastCreditTxId: 'task_t_prereq_mem2',
      },
      achievements: [],
      updatedAt: 't3',
    });
    await assertSucceeds(approvePreBatch.commit());

    // Now that t_prereq.taskCompleted == true, submission on t_dep SUCCEEDS
    const unblockedSubBatch = writeBatch(mem2Db);
    unblockedSubBatch.set(doc(mem2Db, 'task_submissions', 'sub_unblocked'), {
      taskId: 't_dep',
      memberUid: 'mem2',
      taskLeaderUid: 'mem1',
      taskReviewerUids: [],
      projectCoordinatorUids: ['mem1'],
      status: 'submitted',
      summary: 'Submitted after prerequisite approval.',
    });
    unblockedSubBatch.update(doc(mem2Db, 'tasks', 't_dep'), {
      'assigneeStates.mem2.status': 'submitted',
      'assigneeStates.mem2.latestSubmissionId': 'sub_unblocked',
      updatedAt: 't4',
    });
    await assertSucceeds(unblockedSubBatch.commit());

    // Archive proj_winter via Super Admin -> locks project, milestones, updates, AND child tasks permanently
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'projects', 'proj_winter'), {
        status: 'archived',
        archivedAt: 't5',
        archivedByUid: 'admin1',
        updatedAt: 't5',
      }),
    );
    await assertFails(updateDoc(doc(admin1Db, 'projects', 'proj_winter'), { status: 'active' }));
    await assertFails(updateDoc(doc(admin1Db, 'tasks', 't_dep'), { title: 'Tamper Archived', updatedAt: 't6' }));
    await assertFails(
      setDoc(doc(admin1Db, 'project_updates', 'upd_after_arch'), {
        id: 'upd_after_arch',
        projectId: 'proj_winter',
        kind: 'comment',
        visibility: 'all_participants',
        body: 'Blocked after archive',
        authorUid: 'admin1',
        authorName: 'admin1',
        createdAt: 't6',
      }),
    );
  });

  it('keeps task and submission access projections synchronized with Super Admin Coordinator changes', async () => {
    const adminDb = testEnv.authenticatedContext('admin1', {
      email: 'admin1@sampriti.org',
      email_verified: true,
    }).firestore();
    const oldCoordinatorDb = testEnv.authenticatedContext('coord1', {
      email: 'coord1@sampriti.org',
      email_verified: true,
    }).firestore();
    const newCoordinatorDb = testEnv.authenticatedContext('coord2', {
      email: 'coord2@sampriti.org',
      email_verified: true,
    }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin1@sampriti.org')),
        setDoc(doc(db, 'members', 'coord1'), makeMember('coord1', 'member', 'coord1@sampriti.org')),
        setDoc(doc(db, 'members', 'coord2'), makeMember('coord2', 'member', 'coord2@sampriti.org')),
        setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org')),
        setDoc(doc(db, 'projects', 'proj_coordinator_projection'), {
          id: 'proj_coordinator_projection',
          title: 'Coordinator Projection Regression',
          status: 'active',
          coordinatorUids: ['coord1'],
          participantMemberUids: ['coord1', 'mem1'],
          leaderUids: ['mem1'],
          teams: [{ teamId: 'tm1', teamName: 'Editorial', leaderUid: 'mem1', memberUids: ['mem1'] }],
          createdByUid: 'admin1',
          createdAt: 't0',
          updatedAt: 't0',
        }),
        setDoc(doc(db, 'tasks', 't_coordinator_projection'), {
          title: 'Editorial Draft',
          projectId: 'proj_coordinator_projection',
          projectCoordinatorUids: ['coord1'],
          leaderUid: 'mem1',
          reviewerUids: [],
          assignedTo: ['mem1'],
          assigneeStates: { mem1: { uid: 'mem1', status: 'submitted', creditsAwarded: 0, history: [] } },
          creditValue: 3,
          createdByUid: 'admin1',
          createdAt: 't0',
          updatedAt: 't0',
        }),
        setDoc(doc(db, 'task_submissions', 'sub_coordinator_projection'), {
          taskId: 't_coordinator_projection',
          taskTitle: 'Editorial Draft',
          projectId: 'proj_coordinator_projection',
          projectCoordinatorUids: ['coord1'],
          taskLeaderUid: 'mem1',
          taskReviewerUids: [],
          memberUid: 'mem1',
          memberName: 'Member 1',
          status: 'submitted',
          summary: 'First draft',
          submittedAt: 't0',
          updatedAt: 't0',
        }),
      ]);
    });

    const coordinatorBatch = writeBatch(adminDb);
    coordinatorBatch.update(doc(adminDb, 'projects', 'proj_coordinator_projection'), {
      coordinatorUids: ['coord2'],
      participantMemberUids: ['coord2', 'mem1'],
      updatedAt: 't1',
    });
    coordinatorBatch.update(doc(adminDb, 'tasks', 't_coordinator_projection'), {
      projectCoordinatorUids: ['coord2'],
      updatedAt: 't1',
    });
    coordinatorBatch.update(doc(adminDb, 'task_submissions', 'sub_coordinator_projection'), {
      projectCoordinatorUids: ['coord2'],
    });
    await assertSucceeds(coordinatorBatch.commit());

    await assertSucceeds(getDoc(doc(newCoordinatorDb, 'projects', 'proj_coordinator_projection')));
    await assertSucceeds(getDoc(doc(newCoordinatorDb, 'tasks', 't_coordinator_projection')));
    await assertSucceeds(getDoc(doc(newCoordinatorDb, 'task_submissions', 'sub_coordinator_projection')));
    await assertFails(getDoc(doc(oldCoordinatorDb, 'projects', 'proj_coordinator_projection')));
    await assertFails(getDoc(doc(oldCoordinatorDb, 'tasks', 't_coordinator_projection')));
    await assertFails(getDoc(doc(oldCoordinatorDb, 'task_submissions', 'sub_coordinator_projection')));

    await assertFails(
      updateDoc(doc(newCoordinatorDb, 'task_submissions', 'sub_coordinator_projection'), {
        projectCoordinatorUids: ['coord1'],
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'task_submissions', 'sub_coordinator_projection'), {
        projectCoordinatorUids: ['coord2'],
        summary: 'A metadata repair cannot rewrite submission history.',
      }),
    );

    const taskQuery = await assertSucceeds(
      getDocs(query(
        collection(newCoordinatorDb, 'tasks'),
        where('projectId', '==', 'proj_coordinator_projection'),
        where('projectCoordinatorUids', 'array-contains', 'coord2'),
      )),
    );
    expect(taskQuery.docs.map((snapshot) => snapshot.id)).toEqual(['t_coordinator_projection']);
  });

  it('18. Phase 5C.1 Regression: Standard Member Task List Queries, Missing Optional Fields & Project Aggregate Guard', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@sampriti.org')),
        setDoc(doc(db, 'members', 'rev1'), {
          ...makeMember('rev1', 'member', 'rev1@sampriti.org'),
          customRoleId: 'proofreading_lead',
        }),
        setDoc(doc(db, 'role_definitions', 'proofreading_lead'), {
          id: 'proofreading_lead',
          name: 'Proofreading Lead',
          status: 'active',
          permissions: { 'submissions.review': true, 'tasks.view_all': true },
        }),
        setDoc(doc(db, 'projects', 'proj_reg'), {
          id: 'proj_reg',
          title: 'Regression Project',
          description: 'Progress & query regression checks.',
          objectives: ['Collect entries'],
          completedObjectiveIndices: [],
          category: 'Publications',
          status: 'active',
          startDate: 't0',
          deadline: 't9',
          coordinatorUids: ['admin1'],
          leaderUids: ['mem1'],
          participantMemberUids: ['admin1', 'mem1', 'mem2'],
          teams: [{ teamId: 'tm1', teamName: 'Collection', leaderUid: 'mem1', memberUids: ['mem1', 'mem2'] }],
          createdByUid: 'admin1',
          createdAt: 't0',
          updatedAt: 't0',
        }),
        // Task 1: member assigned
        setDoc(doc(db, 'tasks', 't_mem1_assigned'), {
          title: 'Mem1 Assigned Task',
          projectId: 'proj_reg',
          projectCoordinatorUids: ['admin1'],
          assignedTo: ['mem1'],
          leaderUid: 'mem2',
          creditValue: 20,
          createdByUid: 'admin1',
          createdAt: 't0',
        }),
        // Task 2: legacy / leader-only task intentionally missing assignedTo array!
        setDoc(doc(db, 'tasks', 't_mem1_leader_legacy'), {
          title: 'Legacy Leader Task Missing Assigned Array',
          leaderUid: 'mem1',
          creditValue: 15,
          createdByUid: 'admin1',
          createdAt: 't0',
        }),
        // Task 3: unrelated task owned by mem2 only (must remain inaccessible to mem1)
        setDoc(doc(db, 'tasks', 't_mem2_private'), {
          title: 'Mem2 Only Task',
          projectId: 'proj_reg',
          projectCoordinatorUids: ['admin1'],
          assignedTo: ['mem2'],
          leaderUid: 'mem2',
          creditValue: 20,
          createdByUid: 'admin1',
          createdAt: 't0',
        }),
        setDoc(doc(db, 'task_submissions', 'sub_mem1'), {
          taskId: 't_mem1_assigned',
          memberUid: 'mem1',
          status: 'submitted',
          summary: 'Submitted work',
        }),
      ]);
    });

    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@sampriti.org', email_verified: true }).firestore();
    const rev1Db = testEnv.authenticatedContext('rev1', { email: 'rev1@sampriti.org', email_verified: true }).firestore();
    const tasksCol = collection(mem1Db, 'tasks');
    const subsCol = collection(mem1Db, 'task_submissions');

    const runLabeled = async (label: string, fn: () => Promise<any>) => {
      try {
        return await assertSucceeds(fn());
      } catch (err) {
        throw new Error(`Query "${label}" failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    const qProjects = await runLabeled('projects.participantMemberUids', () =>
      getDocs(query(collection(mem1Db, 'projects'), where('participantMemberUids', 'array-contains', 'mem1'))),
    );
    expect(qProjects.docs.map((d: any) => d.id)).toEqual(['proj_reg']);

    // Reproduce ALL 4 exact member subscription queries from subscribeTasks(false, uid)
    const qAssigned = await runLabeled('tasks.assignedTo', () => getDocs(query(tasksCol, where('assignedTo', 'array-contains', 'mem1'))));
    const qLeader = await runLabeled('tasks.leaderUid', () => getDocs(query(tasksCol, where('leaderUid', '==', 'mem1'))));
    const qReviewer = await runLabeled('tasks.reviewerUids', () => getDocs(query(tasksCol, where('reviewerUids', 'array-contains', 'mem1'))));
    const qProjCoord = await runLabeled('tasks.projectCoordinatorUids', () => getDocs(query(tasksCol, where('projectCoordinatorUids', 'array-contains', 'mem1'))));
    const qAssignedIds = qAssigned.docs.map((d: any) => d.id);
    expect(qAssignedIds).toContain('t_mem1_assigned');
    expect(qAssignedIds).not.toContain('t_mem2_private');
    expect(qLeader.docs.map((d: any) => d.id)).toEqual(['t_mem1_leader_legacy']);
    expect(qReviewer.docs).toHaveLength(0);
    expect(qProjCoord.docs).toHaveLength(0);

    // Reproduce ALL 4 exact member subscription queries from subscribeTaskSubmissions(false, uid)
    await runLabeled('subs.memberUid', () => getDocs(query(subsCol, where('memberUid', '==', 'mem1'))));
    await runLabeled('subs.taskLeaderUid', () => getDocs(query(subsCol, where('taskLeaderUid', '==', 'mem1'))));
    await runLabeled('subs.taskReviewerUids', () => getDocs(query(subsCol, where('taskReviewerUids', 'array-contains', 'mem1'))));
    await runLabeled('subs.projectCoordinatorUids', () => getDocs(query(subsCol, where('projectCoordinatorUids', 'array-contains', 'mem1'))));

    // Standard member CANNOT read unrelated project task directly
    await assertFails(getDoc(doc(mem1Db, 'tasks', 't_mem2_private')));
    await assertFails(getDocs(collection(mem1Db, 'tasks')));

    // Standard member CANNOT write/forge project progressSummary; reviewer (submissions.review) CAN write monotonic valid summary ONLY
    const validSummary = {
      revision: 1,
      totalTasks: 3,
      requiredTasks: 3,
      completedRequiredTasks: 1,
      blockedTasks: 0,
      teamAggregates: {
        tm1: { teamId: 'tm1', totalTasks: 3, requiredTasks: 3, completedRequiredTasks: 1, blockedTasks: 0 },
      },
      updatedAt: 't2',
    };
    await assertFails(updateDoc(doc(mem1Db, 'projects', 'proj_reg'), { progressSummary: validSummary, updatedAt: 't2' }));
    await assertFails(
      updateDoc(doc(rev1Db, 'projects', 'proj_reg'), {
        progressSummary: { ...validSummary, completedRequiredTasks: 99 },
        updatedAt: 't2',
      }),
    );
    await assertFails(
      updateDoc(doc(rev1Db, 'projects', 'proj_reg'), {
        title: 'Unauthorized Title Hijack',
        progressSummary: validSummary,
        updatedAt: 't2',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(rev1Db, 'projects', 'proj_reg'), {
        progressSummary: validSummary,
        updatedAt: 't2',
      }),
    );
    // Part A: Concurrent stale revision overwrite (revision <= current) MUST fail even for global reviewer
    await assertFails(
      updateDoc(doc(rev1Db, 'projects', 'proj_reg'), {
        progressSummary: { ...validSummary, revision: 1, completedRequiredTasks: 2 },
        updatedAt: 't3',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(rev1Db, 'projects', 'proj_reg'), {
        progressSummary: { ...validSummary, revision: 2, completedRequiredTasks: 2 },
        updatedAt: 't3',
      }),
    );

    // Part A: Task-specific reviewer WITHOUT submissions.review (limited task visibility) CANNOT overwrite project aggregate or read unrelated project tasks
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'scoped_rev'), makeMember('scoped_rev', 'member', 'scoped_rev@sampriti.org'));
      await setDoc(doc(db, 'tasks', 't_scoped_only'), {
        title: 'Scoped Reviewer Task',
        projectId: 'proj_reg',
        projectCoordinatorUids: ['admin1'],
        assignedTo: ['mem1'],
        reviewerUids: ['scoped_rev'],
        creditValue: 20,
        createdByUid: 'admin1',
        createdAt: 't0',
      });
    });
    const scopedRevDb = testEnv.authenticatedContext('scoped_rev', { email: 'scoped_rev@sampriti.org', email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(scopedRevDb, 'tasks', 't_scoped_only')));
    await assertFails(getDoc(doc(scopedRevDb, 'tasks', 't_mem2_private')));
    await assertFails(
      updateDoc(doc(scopedRevDb, 'projects', 'proj_reg'), {
        progressSummary: { ...validSummary, revision: 3 },
        updatedAt: 't4',
      }),
    );
  });

  it('Phase 5D.1: allows member workspacePrefs without privilege escalation and blocks Team Leader/Coordinator review bypasses & self-approval', async () => {
    const adminDb = testEnv.authenticatedContext('admin1', { email: 'admin@sampriti.org', email_verified: true }).firestore();
    const coordDb = testEnv.authenticatedContext('coord1', { email: 'coord1@sampriti.org', email_verified: true }).firestore();
    const leaderDb = testEnv.authenticatedContext('leader1', { email: 'leader1@sampriti.org', email_verified: true }).firestore();
    const scopedRevDb = testEnv.authenticatedContext('scoped_rev', { email: 'scoped_rev@sampriti.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@sampriti.org', email_verified: true }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin@sampriti.org'));
      await setDoc(doc(db, 'members', 'coord1'), makeMember('coord1', 'member', 'coord1@sampriti.org'));
      await setDoc(doc(db, 'members', 'leader1'), makeMember('leader1', 'member', 'leader1@sampriti.org'));
      await setDoc(doc(db, 'members', 'scoped_rev'), makeMember('scoped_rev', 'member', 'scoped_rev@sampriti.org'));
      await setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org'));

      await setDoc(doc(db, 'projects', 'proj_5d'), {
        id: 'proj_5d',
        title: 'Phase 5D Review Governance Project',
        status: 'active',
        coordinatorUids: ['coord1'],
        leaderUids: ['leader1'],
        participantMemberUids: ['coord1', 'leader1', 'mem1', 'scoped_rev'],
        teams: [{ teamId: 'tm1', teamName: 'Editorial', leaderUid: 'leader1', memberUids: ['mem1', 'scoped_rev'] }],
        createdByUid: 'admin1',
        createdAt: 't0',
        updatedAt: 't0',
      });
      const wf = withWorkflowRuleIndex(BUILTIN_WORKFLOW_TEMPLATES[0].definition);
      await setDoc(doc(db, 'tasks', 't_phase5d'), {
        title: 'Editorial Layout Spread',
        projectId: 'proj_5d',
        projectCoordinatorUids: ['coord1'],
        leaderUid: 'leader1',
        reviewerUids: ['scoped_rev'],
        assignedTo: ['mem1', 'scoped_rev'],
        creditValue: 20,
        assigneeStates: {
          mem1: { uid: 'mem1', status: 'submitted', creditsAwarded: 0, updatedAt: 't0', history: [] },
          scoped_rev: { uid: 'scoped_rev', status: 'submitted', creditsAwarded: 0, updatedAt: 't0', history: [] },
        },
        workflowSnapshot: wf,
        createdByUid: 'admin1',
        createdAt: 't0',
        updatedAt: 't0',
      });
      await setDoc(doc(db, 'task_submissions', 'sub_mem1'), {
        taskId: 't_phase5d',
        taskTitle: 'Editorial Layout Spread',
        projectId: 'proj_5d',
        projectCoordinatorUids: ['coord1'],
        taskLeaderUid: 'leader1',
        taskReviewerUids: ['scoped_rev'],
        memberUid: 'mem1',
        memberName: 'Member 1',
        status: 'submitted',
        summary: 'Draft completed',
        submittedAt: 't0',
        updatedAt: 't0',
      });
      await setDoc(doc(db, 'task_submissions', 'sub_self_rev'), {
        taskId: 't_phase5d',
        taskTitle: 'Editorial Layout Spread',
        projectId: 'proj_5d',
        projectCoordinatorUids: ['coord1'],
        taskLeaderUid: 'leader1',
        taskReviewerUids: ['scoped_rev'],
        memberUid: 'scoped_rev',
        memberName: 'Scoped Reviewer',
        status: 'submitted',
        summary: 'Own work attempting self approval',
        submittedAt: 't0',
        updatedAt: 't0',
      });
      await setDoc(doc(db, 'task_submissions', 'sub_unrelated'), {
        taskId: 't_other',
        taskTitle: 'Unrelated Private Task',
        taskReviewerUids: ['admin1'],
        memberUid: 'leader1',
        memberName: 'Leader 1',
        status: 'submitted',
        summary: 'Private deliverable',
        submittedAt: 't0',
        updatedAt: 't0',
      });
    });

    // Safe workspacePrefs self-update succeeds for member; privilege escalation fails
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'members', 'mem1'), {
        workspacePrefs: { preferredMyWorkLayout: 'kanban', preferredDashboardTab: 'daily' },
        updatedAt: 't1',
      }),
    );
    await assertFails(
      updateDoc(doc(mem1Db, 'members', 'mem1'), {
        workspacePrefs: { preferredMyWorkLayout: 'list' },
        role: 'super_admin',
        updatedAt: 't1',
      }),
    );

    // Project Coordinator & Team Leader WITHOUT reviewer role/uid CANNOT approve submission or forge credit tx
    const coordApproveBatch = writeBatch(coordDb);
    coordApproveBatch.update(doc(coordDb, 'task_submissions', 'sub_mem1'), {
      status: 'under_review',
      reviewedByUid: 'coord1',
      reviewedByName: 'Coord 1',
      reviewNotes: 'Coord attempt.',
      reviewedAt: 't2',
      updatedAt: 't2',
    });
    coordApproveBatch.update(doc(coordDb, 'tasks', 't_phase5d'), {
      'assigneeStates.mem1.status': 'under_review',
      updatedAt: 't2',
    });
    await assertFails(coordApproveBatch.commit());

    const leaderApproveBatch = writeBatch(leaderDb);
    leaderApproveBatch.update(doc(leaderDb, 'task_submissions', 'sub_mem1'), {
      status: 'under_review',
      reviewedByUid: 'leader1',
      reviewedByName: 'Leader 1',
      reviewNotes: 'Leader attempt.',
      reviewedAt: 't2',
      updatedAt: 't2',
    });
    leaderApproveBatch.update(doc(leaderDb, 'tasks', 't_phase5d'), {
      'assigneeStates.mem1.status': 'under_review',
      updatedAt: 't2',
    });
    await assertFails(leaderApproveBatch.commit());

    await assertFails(
      setDoc(doc(coordDb, 'credit_transactions', 'task_t_phase5d_mem1'), {
        memberUid: 'mem1',
        type: 'task_reward',
        amount: 20,
        taskId: 't_phase5d',
        submissionId: 'sub_mem1',
        issuedByUid: 'coord1',
        createdAt: 't2',
      }),
    );

    // Task-specific reviewer CAN read & atomically review non-self submission in scope, CANNOT self-approve own, CANNOT read unrelated submission
    await assertSucceeds(getDoc(doc(scopedRevDb, 'task_submissions', 'sub_mem1')));
    await assertFails(getDoc(doc(scopedRevDb, 'task_submissions', 'sub_unrelated')));

    const selfRevBatch = writeBatch(scopedRevDb);
    selfRevBatch.update(doc(scopedRevDb, 'task_submissions', 'sub_self_rev'), {
      status: 'under_review',
      reviewedByUid: 'scoped_rev',
      reviewedByName: 'Scoped Reviewer',
      reviewNotes: 'Self approval attempt.',
      reviewedAt: 't2',
      updatedAt: 't2',
    });
    selfRevBatch.update(doc(scopedRevDb, 'tasks', 't_phase5d'), {
      'assigneeStates.scoped_rev.status': 'under_review',
      updatedAt: 't2',
    });
    await assertFails(selfRevBatch.commit());

    const validRevBatch = writeBatch(scopedRevDb);
    validRevBatch.update(doc(scopedRevDb, 'task_submissions', 'sub_mem1'), {
      status: 'under_review',
      reviewedByUid: 'scoped_rev',
      reviewedByName: 'Scoped Reviewer',
      reviewNotes: 'Inspecting draft.',
      reviewedAt: 't2',
      updatedAt: 't2',
    });
    validRevBatch.update(doc(scopedRevDb, 'tasks', 't_phase5d'), {
      'assigneeStates.mem1.status': 'under_review',
      updatedAt: 't2',
    });
    await assertSucceeds(validRevBatch.commit());
    expect(adminDb).toBeDefined();
  });

  it('Phase 5D.2A: separates tasks.view_all from submissions.review, secures notifications/mentions, isolates scoped announcements, and enforces versioned acknowledgements', async () => {
    const adminDb = testEnv.authenticatedContext('admin1', { email: 'admin@sampriti.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@sampriti.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@sampriti.org', email_verified: true }).firestore();
    const revScopedDb = testEnv.authenticatedContext('rev_only', { email: 'revonly@sampriti.org', email_verified: true }).firestore();
    const outsiderDb = testEnv.authenticatedContext('outsider1', { email: 'out1@sampriti.org', email_verified: true }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin@sampriti.org')),
        setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@sampriti.org')),
        setDoc(doc(db, 'members', 'outsider1'), makeMember('outsider1', 'member', 'out1@sampriti.org')),
        setDoc(doc(db, 'role_definitions', 'review_without_view_all'), {
          id: 'review_without_view_all',
          name: 'Scoped Reviewer Only',
          status: 'active',
          permissions: { 'submissions.review': true, 'tasks.view_all': false },
        }),
        setDoc(doc(db, 'members', 'rev_only'), {
          ...makeMember('rev_only', 'member', 'revonly@sampriti.org'),
          customRoleId: 'review_without_view_all',
        }),
        setDoc(doc(db, 'projects', 'proj_5d2a'), {
          id: 'proj_5d2a',
          title: '5D2A Mention Project',
          status: 'active',
          coordinatorUids: ['admin1'],
          leaderUids: ['mem1'],
          participantMemberUids: ['admin1', 'mem1', 'mem2'],
          teams: [{ teamId: 'tm1', teamName: 'Editorial', leaderUid: 'mem1', memberUids: ['mem1', 'mem2'] }],
        }),
        setDoc(doc(db, 'tasks', 'task_unrelated_secret'), {
          title: 'Other Team Task',
          assignedTo: ['mem2'],
          reviewerUids: ['admin1'],
          projectId: 'proj_5d2a',
          creditValue: 20,
          createdByUid: 'admin1',
        }),
        setDoc(doc(db, 'tasks', 'task_scoped_for_rev'), {
          title: 'Assigned Review Task',
          assignedTo: ['mem2'],
          reviewerUids: ['rev_only'],
          projectId: 'proj_5d2a',
          creditValue: 20,
          createdByUid: 'admin1',
        }),
        setDoc(doc(db, 'credit_transactions', 'tx_other_member'), {
          memberUid: 'mem2',
          type: 'admin_bonus',
          amount: 10,
          issuedByUid: 'admin1',
          issuedByRole: 'super_admin',
          createdAt: 't0',
        }),
        setDoc(doc(db, 'announcements', 'ann_staff_secret'), {
          title: 'Staff Only Brief',
          body: 'Confidential',
          category: 'governance',
          pinned: false,
          priority: 'important',
          audienceScope: 'staff_only',
          requireAcknowledgement: true,
          announcementVersion: 1,
          authorUid: 'admin1',
        }),
        setDoc(doc(db, 'announcements', 'ann_ack_public'), {
          title: 'Member Policy Notice',
          body: 'Confirm editorial policy',
          category: 'policy',
          pinned: true,
          priority: 'urgent',
          audienceScope: 'all_members',
          requireAcknowledgement: true,
          announcementVersion: 1,
          authorUid: 'admin1',
        }),
      ]);
    });

    // Part B: submissions.review WITHOUT tasks.view_all CANNOT read unrelated task, peer credit ledger, or update progressSummary
    await assertSucceeds(getDoc(doc(revScopedDb, 'tasks', 'task_scoped_for_rev')));
    await assertFails(getDoc(doc(revScopedDb, 'tasks', 'task_unrelated_secret')));
    await assertFails(getDoc(doc(revScopedDb, 'credit_transactions', 'tx_other_member')));
    await assertFails(
      updateDoc(doc(revScopedDb, 'projects', 'proj_5d2a'), {
        progressSummary: {
          revision: 1,
          totalTasks: 1,
          requiredTasks: 1,
          completedRequiredTasks: 0,
          blockedTasks: 0,
          teamAggregates: { tm1: { teamId: 'tm1', totalTasks: 1, requiredTasks: 1, completedRequiredTasks: 0, blockedTasks: 0 } },
          updatedAt: 't2',
        },
        updatedAt: 't2',
      }),
    );

    // Part C/G: Notification anti-forgery, participant-only @mentions, self read/archive/restore
    await assertFails(
      setDoc(doc(mem1Db, 'notifications', 'forged_gov'), {
        recipientUid: 'mem2',
        type: 'governance',
        title: 'Fake Admin Notice',
        body: 'Escalation',
        actionRoute: '/admin',
        read: false,
        createdAt: 't1',
      }),
    );
    await assertFails(
      setDoc(doc(outsiderDb, 'notifications', 'cross_proj_mention'), {
        recipientUid: 'mem2',
        type: 'mention',
        sourceType: 'project',
        sourceId: 'proj_5d2a',
        actorUid: 'outsider1',
        title: 'Outsider spam',
        body: 'Ping',
        actionRoute: '/projects/proj_5d2a',
        read: false,
        createdAt: 't1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem1Db, 'notifications', 'n_mention_upd1_mem2'), {
        recipientUid: 'mem2',
        type: 'mention',
        category: 'mentions',
        priority: 'high',
        sourceType: 'project',
        sourceId: 'proj_5d2a',
        actorUid: 'mem1',
        title: 'Mem1 mentioned you',
        body: '@mem2 check layout',
        actionRoute: '/projects/proj_5d2a',
        read: false,
        archived: false,
        createdAt: 't1',
      }),
    );
    // Only recipient can read, mark read, archive, or restore; actor cannot modify or delete
    await assertFails(getDoc(doc(mem1Db, 'notifications', 'n_mention_upd1_mem2')));
    await assertSucceeds(
      updateDoc(doc(mem2Db, 'notifications', 'n_mention_upd1_mem2'), {
        read: true,
        readAt: 't2',
        archived: true,
        archivedAt: 't2',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(mem2Db, 'notifications', 'n_mention_upd1_mem2'), {
        archived: false,
        archivedAt: '',
      }),
    );
    await assertFails(
      updateDoc(doc(mem2Db, 'notifications', 'n_mention_upd1_mem2'), {
        title: 'Tampered',
      }),
    );

    // Part H: Audience isolation & immutable versioned announcement acknowledgements
    await assertFails(getDoc(doc(mem1Db, 'announcements', 'ann_staff_secret')));
    await assertSucceeds(getDoc(doc(mem1Db, 'announcements', 'ann_ack_public')));
    // Cannot forge ack for staff_only announcement, wrong uid, wrong version, or manual timestamp
    await assertFails(
      setDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_staff_secret_v1_mem1'), {
        id: 'ann_staff_secret_v1_mem1',
        announcementId: 'ann_staff_secret',
        announcementVersion: 1,
        uid: 'mem1',
        memberName: 'Mem 1',
        acknowledgedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_ack_public_v1_mem2'), {
        id: 'ann_ack_public_v1_mem2',
        announcementId: 'ann_ack_public',
        announcementVersion: 1,
        uid: 'mem2',
        memberName: 'Mem 2',
        acknowledgedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_ack_public_v1_mem1'), {
        id: 'ann_ack_public_v1_mem1',
        announcementId: 'ann_ack_public',
        announcementVersion: 1,
        uid: 'mem1',
        memberName: 'Mem 1',
        acknowledgedAt: '2020-01-01T00:00:00Z',
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_ack_public_v1_mem1'), {
        id: 'ann_ack_public_v1_mem1',
        announcementId: 'ann_ack_public',
        announcementVersion: 1,
        uid: 'mem1',
        memberName: 'Mem 1',
        acknowledgedAt: serverTimestamp(),
      }),
    );
    // Acknowledge is immutable; v1 receipt survives revision to v2
    await assertFails(deleteDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_ack_public_v1_mem1')));
    await assertSucceeds(
      updateDoc(doc(adminDb, 'announcements', 'ann_ack_public'), {
        announcementVersion: 2,
      }),
    );
    await assertSucceeds(getDoc(doc(mem1Db, 'announcement_acknowledgements', 'ann_ack_public_v1_mem1')));

    // Part I: Member can save personal notificationPrefs without privilege escalation
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'members', 'mem1'), {
        notificationPrefs: {
          taskUpdates: false,
          projectDiscussions: true,
          mentions: true,
          eventUpdates: true,
          creditUpdates: false,
          generalAnnouncements: true,
          updatedAt: 't2',
        },
        updatedAt: 't2',
      }),
    );
  });

  it('Phase 5D.2B: enforces hardened internal notification routes, scoped calendar_events, immediate revocation, and strict owner-only personal_reminders', async () => {
    const adminDb = testEnv.authenticatedContext('admin1', { email: 'admin@sampriti.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec@sampriti.org', email_verified: true }).firestore();
    const coordDb = testEnv.authenticatedContext('coord1', { email: 'coord1@sampriti.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@sampriti.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@sampriti.org', email_verified: true }).firestore();
    const calMgrDb = testEnv.authenticatedContext('cal_mgr', { email: 'calmgr@sampriti.org', email_verified: true }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin@sampriti.org')),
        setDoc(doc(db, 'members', 'sec1'), makeMember('sec1', 'secretary', 'sec@sampriti.org')),
        setDoc(doc(db, 'members', 'coord1'), makeMember('coord1', 'member', 'coord1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@sampriti.org')),
        setDoc(doc(db, 'role_definitions', 'cal_scheduler'), {
          id: 'cal_scheduler',
          name: 'Schedule Manager',
          status: 'active',
          permissions: { 'calendar.manage': true },
        }),
        setDoc(doc(db, 'members', 'cal_mgr'), {
          ...makeMember('cal_mgr', 'member', 'calmgr@sampriti.org'),
          customRoleId: 'cal_scheduler',
        }),
        setDoc(doc(db, 'projects', 'proj_active_cal'), {
          id: 'proj_active_cal',
          title: 'Active Winter Newsletter',
          status: 'active',
          coordinatorUids: ['coord1'],
          leaderUids: ['mem1'],
          participantMemberUids: ['coord1', 'mem1'],
          teams: [{ teamId: 'tm_ed', teamName: 'Editorial', leaderUid: 'mem1', memberUids: ['mem1'] }],
        }),
        setDoc(doc(db, 'projects', 'proj_arch_cal'), {
          id: 'proj_arch_cal',
          title: 'Archived Last Term Project',
          status: 'archived',
          coordinatorUids: ['coord1'],
          leaderUids: [],
          participantMemberUids: ['coord1'],
          teams: [],
        }),
        setDoc(doc(db, 'calendar_events', 'ce_draft_sec'), {
          id: 'ce_draft_sec',
          title: 'Secret Draft Meeting',
          category: 'editorial_planning',
          status: 'draft',
          visibility: 'all_members',
          priority: 'medium',
          startAt: '2026-12-22T10:00:00Z',
          endAt: '2026-12-22T11:00:00Z',
          allDay: false,
          organizerUid: 'sec1',
          participantUids: ['sec1'],
          createdByUid: 'sec1',
        }),
        setDoc(doc(db, 'calendar_events', 'ce_leader_only'), {
          id: 'ce_leader_only',
          title: 'Leadership Governance Briefing',
          category: 'society_activity',
          status: 'published',
          visibility: 'leadership_only',
          priority: 'urgent',
          startAt: '2026-12-23T10:00:00Z',
          endAt: '2026-12-23T11:00:00Z',
          allDay: false,
          organizerUid: 'admin1',
          participantUids: ['admin1', 'sec1'],
          createdByUid: 'admin1',
        }),
        setDoc(doc(db, 'calendar_events', 'ce_team_proj'), {
          id: 'ce_team_proj',
          title: 'Active Project Editorial Sync',
          category: 'editorial_planning',
          status: 'published',
          visibility: 'team_and_project',
          priority: 'high',
          projectId: 'proj_active_cal',
          startAt: '2026-12-24T10:00:00Z',
          endAt: '2026-12-24T11:00:00Z',
          allDay: false,
          organizerUid: 'coord1',
          participantUids: ['coord1', 'mem1'],
          createdByUid: 'coord1',
        }),
        setDoc(doc(db, 'calendar_events', 'ce_locked_arch'), {
          id: 'ce_locked_arch',
          title: 'Archived Term Schedule',
          category: 'society_activity',
          status: 'archived',
          visibility: 'all_members',
          priority: 'low',
          startAt: '2025-12-24T10:00:00Z',
          endAt: '2025-12-24T11:00:00Z',
          allDay: false,
          organizerUid: 'admin1',
          participantUids: [],
          createdByUid: 'admin1',
        }),
        setDoc(doc(db, 'personal_reminders', 'rem_mem2_private'), {
          id: 'rem_mem2_private',
          ownerUid: 'mem2',
          title: 'Confidential Exam Revision Note',
          priority: 'high',
          completed: false,
          startAt: '2026-12-25T18:00:00Z',
        }),
      ]);
    });

    // 1. Hardened internal notification actionRoute rejection vs safe route allowance
    for (const unsafeRoute of ['//evil.com', '/\\evil.com', 'https://evil.com/phish', '/tasks/../admin', '/calendar/%2f%2fevil.com', 'javascript:alert(1)']) {
      await assertFails(
        setDoc(doc(adminDb, 'notifications', `bad_route_${unsafeRoute.replace(/[^a-z0-9]/gi, '_')}`), {
          id: `bad_route_${unsafeRoute.replace(/[^a-z0-9]/gi, '_')}`,
          recipientUid: 'mem1',
          type: 'calendar_reminder',
          category: 'events',
          priority: 'normal',
          actorUid: 'admin1',
          actorName: 'Admin',
          title: 'Bad route test',
          body: 'Should fail validation',
          actionRoute: unsafeRoute,
          read: false,
          archived: false,
          createdAt: 't1',
        }),
      );
    }
    await assertSucceeds(
      setDoc(doc(adminDb, 'notifications', 'good_cal_route_1'), {
        id: 'good_cal_route_1',
        recipientUid: 'mem1',
        type: 'calendar_reminder',
        category: 'events',
        priority: 'normal',
        actorUid: 'admin1',
        actorName: 'Admin',
        title: 'Upcoming Editorial Sync',
        body: 'Safe route validation test',
        actionRoute: '/calendar?date=2026-12-22',
        read: false,
        archived: false,
        createdAt: 't1',
      }),
    );

    // 2. Calendar Event Draft Isolation, Leadership & Project Visibility Scoping
    await assertFails(getDoc(doc(mem1Db, 'calendar_events', 'ce_draft_sec')));
    await assertFails(getDoc(doc(coordDb, 'calendar_events', 'ce_draft_sec')));
    await assertSucceeds(getDoc(doc(secDb, 'calendar_events', 'ce_draft_sec')));
    await assertSucceeds(getDoc(doc(adminDb, 'calendar_events', 'ce_draft_sec')));

    await assertFails(getDoc(doc(mem2Db, 'calendar_events', 'ce_leader_only')));
    await assertSucceeds(getDoc(doc(secDb, 'calendar_events', 'ce_leader_only')));
    await assertSucceeds(getDoc(doc(adminDb, 'calendar_events', 'ce_leader_only')));

    await assertSucceeds(getDoc(doc(mem1Db, 'calendar_events', 'ce_team_proj')));
    await assertFails(getDoc(doc(mem2Db, 'calendar_events', 'ce_team_proj')));

    // Execute actual client subscription list queries (all_members, participant, organizer, createdBy, project) for standard member
    await assertSucceeds(
      getDocs(
        query(
          collection(mem2Db, 'calendar_events'),
          where('visibility', '==', 'all_members'),
          where('status', 'in', ['published', 'rescheduled', 'cancelled', 'archived']),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(mem2Db, 'calendar_events'),
          where('participantUids', 'array-contains', 'mem2'),
          where('status', 'in', ['published', 'rescheduled', 'cancelled', 'archived']),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(query(collection(mem2Db, 'calendar_events'), where('organizerUid', '==', 'mem2'))),
    );
    await assertSucceeds(
      getDocs(query(collection(mem2Db, 'calendar_events'), where('createdByUid', '==', 'mem2'))),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(mem1Db, 'calendar_events'),
          where('visibility', '==', 'team_and_project'),
          where('projectId', 'in', ['proj_active_cal']),
          where('status', 'in', ['published', 'rescheduled', 'cancelled', 'archived']),
        ),
      ),
    );

    // 3. Coordinator Scoped Creation & Unsafe URL Rejection
    await assertFails(
      setDoc(doc(mem2Db, 'calendar_events', 'ce_unauth_mem'), {
        id: 'ce_unauth_mem',
        title: 'Unauthorized Schedule',
        status: 'published',
        visibility: 'all_members',
        priority: 'low',
        createdByUid: 'mem2',
      }),
    );
    await assertFails(
      setDoc(doc(coordDb, 'calendar_events', 'ce_coord_wide_denied'), {
        id: 'ce_coord_wide_denied',
        title: 'Illegal Society-Wide by Coord',
        status: 'published',
        visibility: 'all_members',
        priority: 'medium',
        projectId: 'proj_active_cal',
        createdByUid: 'coord1',
      }),
    );
    await assertFails(
      setDoc(doc(coordDb, 'calendar_events', 'ce_coord_arch_denied'), {
        id: 'ce_coord_arch_denied',
        title: 'Illegal Archived Project Event',
        status: 'published',
        visibility: 'team_and_project',
        priority: 'medium',
        projectId: 'proj_arch_cal',
        createdByUid: 'coord1',
      }),
    );
    await assertFails(
      setDoc(doc(coordDb, 'calendar_events', 'ce_coord_bad_url'), {
        id: 'ce_coord_bad_url',
        title: 'Bad Meeting URL',
        status: 'published',
        visibility: 'team_and_project',
        priority: 'medium',
        projectId: 'proj_active_cal',
        meetingUrl: 'javascript:alert(1)',
        createdByUid: 'coord1',
      }),
    );
    await assertSucceeds(
      setDoc(doc(coordDb, 'calendar_events', 'ce_coord_valid'), {
        id: 'ce_coord_valid',
        title: 'Valid Project Meeting',
        status: 'published',
        visibility: 'team_and_project',
        priority: 'high',
        projectId: 'proj_active_cal',
        meetingUrl: 'https://meet.sampriti.live/winter-sync',
        createdByUid: 'coord1',
      }),
    );

    // 4. Archived Schedule Immutability + Immediate Custom Role Revocation
    await assertFails(
      updateDoc(doc(adminDb, 'calendar_events', 'ce_locked_arch'), {
        title: 'Mutated Archived Schedule',
      }),
    );
    await assertSucceeds(
      setDoc(doc(calMgrDb, 'calendar_events', 'ce_mgr_1'), {
        id: 'ce_mgr_1',
        title: 'Schedule Manager Created Event',
        status: 'published',
        visibility: 'all_members',
        priority: 'medium',
        createdByUid: 'cal_mgr',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(adminDb, 'role_definitions', 'cal_scheduler'), {
        status: 'archived',
      }),
    );
    await assertFails(
      setDoc(doc(calMgrDb, 'calendar_events', 'ce_mgr_2_revoked'), {
        id: 'ce_mgr_2_revoked',
        title: 'Should Fail After Immediate Role Archive',
        status: 'published',
        visibility: 'all_members',
        priority: 'medium',
        createdByUid: 'cal_mgr',
      }),
    );

    // 5. Strict Owner-Only Personal Reminders Isolation (Admins, Secretaries, Coordinators, Peers ALL DENIED)
    await assertSucceeds(getDoc(doc(mem2Db, 'personal_reminders', 'rem_mem2_private')));
    await assertFails(getDoc(doc(adminDb, 'personal_reminders', 'rem_mem2_private')));
    await assertFails(getDoc(doc(secDb, 'personal_reminders', 'rem_mem2_private')));
    await assertFails(getDoc(doc(coordDb, 'personal_reminders', 'rem_mem2_private')));
    await assertFails(getDoc(doc(mem1Db, 'personal_reminders', 'rem_mem2_private')));
    await assertFails(
      getDocs(query(collection(adminDb, 'personal_reminders'), where('ownerUid', '==', 'mem2'))),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'personal_reminders', 'rem_mem2_private'), { completed: true }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'personal_reminders', 'rem_mem2_private')));
    // Anti-forgery check: mem2 cannot create a reminder for admin1
    await assertFails(
      setDoc(doc(mem2Db, 'personal_reminders', 'rem_spoof_admin'), {
        id: 'rem_spoof_admin',
        ownerUid: 'admin1',
        title: 'Spoofed Reminder',
        priority: 'low',
        completed: false,
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem2Db, 'personal_reminders', 'rem_mem2_own_2'), {
        id: 'rem_mem2_own_2',
        ownerUid: 'mem2',
        title: 'Own Created Reminder',
        priority: 'medium',
        completed: false,
      }),
    );
  });

  it('Phase 5D.2C: enforces meeting proposal non-self-approval, executive isolation, QR challenge expiry, verified attendance credit ledger, and immutable minutes versions', async () => {
    const adminDb = testEnv.authenticatedContext('admin1', { email: 'admin@sampriti.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec@sampriti.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@sampriti.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@sampriti.org', email_verified: true }).firestore();
    const propAprDb = testEnv.authenticatedContext('prop_apr', { email: 'propapr@sampriti.org', email_verified: true }).firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await Promise.all([
        setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin@sampriti.org')),
        setDoc(doc(db, 'members', 'sec1'), makeMember('sec1', 'secretary', 'sec@sampriti.org')),
        setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@sampriti.org')),
        setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@sampriti.org')),
        setDoc(doc(db, 'role_definitions', 'mtg_approver_role'), {
          id: 'mtg_approver_role',
          name: 'Meeting Approver',
          status: 'active',
          permissions: { 'meetings.propose': true, 'meetings.approve': true },
        }),
        setDoc(doc(db, 'members', 'prop_apr'), {
          ...makeMember('prop_apr', 'member', 'propapr@sampriti.org'),
          customRoleId: 'mtg_approver_role',
        }),
        setDoc(doc(db, 'meetings', 'mtg_exec_secret'), {
          id: 'mtg_exec_secret',
          referenceNumber: 'SMP/2026-27/MTG/090',
          title: 'Executive Custody Meeting',
          status: 'scheduled',
          attendanceStatus: 'open',
          visibility: 'executive_only',
          invitedUids: ['admin1', 'sec1'],
          organizerUid: 'admin1',
          proposedByUid: 'admin1',
          createdByUid: 'admin1',
          attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
        }),
        setDoc(doc(db, 'meetings', 'mtg_prop_1'), {
          id: 'mtg_prop_1',
          referenceNumber: 'SMP/2026-27/MTG/091',
          title: 'Member Proposed Meeting',
          status: 'proposed',
          attendanceStatus: 'not_opened',
          visibility: 'all_members',
          invitedUids: ['prop_apr', 'mem1'],
          organizerUid: 'prop_apr',
          proposedByUid: 'prop_apr',
          createdByUid: 'prop_apr',
          attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
        }),
        setDoc(doc(db, 'meetings', 'mtg_qr_open'), {
          id: 'mtg_qr_open',
          referenceNumber: 'SMP/2026-27/MTG/092',
          title: 'Editorial Open Attendance',
          status: 'scheduled',
          attendanceStatus: 'open',
          visibility: 'all_members',
          invitedUids: ['mem1', 'mem2'],
          organizerUid: 'sec1',
          proposedByUid: 'sec1',
          createdByUid: 'sec1',
          attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
        }),
        setDoc(doc(db, 'meeting_qr_challenges', 'mtg_qr_open'), {
          id: 'mtg_qr_open',
          meetingId: 'mtg_qr_open',
          token: 'opaque_valid_token_999',
          active: true,
          expiresAtTimestamp: new Date(Date.now() + 600_000),
          createdByUid: 'sec1',
        }),
        setDoc(doc(db, 'meetings', 'mtg_cred_final'), {
          id: 'mtg_cred_final',
          referenceNumber: 'SMP/2026-27/MTG/093',
          title: 'Finalized Credits Meeting', minutesApprovalMode: 'secretary_only', minutesStatus: 'under_review',
          status: 'completed',
          attendanceStatus: 'finalized',
          visibility: 'all_members',
          invitedUids: ['mem1'],
          organizerUid: 'sec1',
          proposedByUid: 'sec1',
          createdByUid: 'sec1',
          attendanceCreditPolicy: { enabled: true, maxCredits: 15, presentCredits: 10 },
        }),
        setDoc(doc(db, 'meeting_attendance', 'mtg_cred_final__mem1'), {
          id: 'mtg_cred_final__mem1',
          meetingId: 'mtg_cred_final',
          uid: 'mem1',
          status: 'present',
          verificationStatus: 'verified',
        }),
        setDoc(doc(db, 'meeting_rsvps', 'mtg_qr_open__mem2'), {
          id: 'mtg_qr_open__mem2',
          meetingId: 'mtg_qr_open',
          uid: 'mem2',
          response: 'unable',
          absenceReason: 'Private medical ward duty',
        }),
      ]);
    });

    // 1. Executive meeting isolated from ordinary members + client list queries succeed cleanly
    await assertFails(getDoc(doc(mem1Db, 'meetings', 'mtg_exec_secret')));
    await assertSucceeds(getDoc(doc(secDb, 'meetings', 'mtg_exec_secret')));
    const nonDraft = [
      'proposed', 'awaiting_approval', 'changes_requested', 'approved', 'scheduled',
      'in_progress', 'completed', 'minutes_pending', 'minutes_under_review',
      'finalized', 'archived', 'cancelled', 'rejected',
    ];
    await assertSucceeds(
      getDocs(query(collection(mem1Db, 'meetings'), where('visibility', '==', 'all_members'), where('status', 'in', nonDraft))),
    );
    await assertSucceeds(
      getDocs(query(collection(mem1Db, 'meetings'), where('invitedUids', 'array-contains', 'mem1'), where('status', 'in', nonDraft))),
    );
    await assertSucceeds(
      getDocs(query(collection(mem1Db, 'meetings'), where('proposedByUid', '==', 'mem1'))),
    );
    await assertSucceeds(
      getDocs(query(collection(mem1Db, 'meetings'), where('organizerUid', '==', 'mem1'))),
    );

    // 2. Proposer with meetings.approve STILL cannot self-approve own proposal; separate approver (sec1) CAN
    await assertFails(
      updateDoc(doc(propAprDb, 'meetings', 'mtg_prop_1'), {
        status: 'scheduled',
      }),
    );
    await assertSucceeds(
      updateDoc(doc(secDb, 'meetings', 'mtg_prop_1'), {
        status: 'scheduled', approvedByUid: 'sec1',
      }),
    );

    // 3. Private RSVP absence explanation isolated from peer members
    await assertSucceeds(getDoc(doc(mem2Db, 'meeting_rsvps', 'mtg_qr_open__mem2')));
    await assertFails(getDoc(doc(mem1Db, 'meeting_rsvps', 'mtg_qr_open__mem2')));

    // 4. QR challenge hidden from regular members; valid token check-in succeeds into pending_verification ONLY (wrong token fails)
    await assertFails(getDoc(doc(mem1Db, 'meeting_qr_challenges', 'mtg_qr_open')));
    await assertFails(
      setDoc(doc(mem1Db, 'meeting_attendance', 'mtg_qr_open__mem1'), {
        id: 'mtg_qr_open__mem1',
        meetingId: 'mtg_qr_open',
        uid: 'mem1',
        status: 'pending_verification',
        method: 'qr_checkin',
        submittedQrToken: 'wrong_token',
        verificationStatus: 'pending_verification',
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem1Db, 'meeting_attendance', 'mtg_qr_open__mem1'), {
        id: 'mtg_qr_open__mem1',
        meetingId: 'mtg_qr_open',
        uid: 'mem1',
        status: 'pending_verification',
        method: 'qr_checkin',
        submittedQrToken: 'opaque_valid_token_999',
        verificationStatus: 'pending_verification',
      }),
    );

    // 5. Verified attendance credit ledger atomic write & duplicate/self-award rejection
    const validCredBatch = writeBatch(adminDb);
    validCredBatch.set(doc(adminDb, 'credit_transactions', 'mtg_att_mtg_cred_final_mem1'), {
      id: 'mtg_att_mtg_cred_final_mem1',
      memberUid: 'mem1',
      type: 'meeting_attendance',
      meetingId: 'mtg_cred_final',
      amount: 10,
      issuedByUid: 'admin1',
      issuedByRole: 'super_admin',
    });
    validCredBatch.update(doc(adminDb, 'members', 'mem1'), {
      'stats.totalCredits': 10,
      'stats.lastCreditTxId': 'mtg_att_mtg_cred_final_mem1',
    });
    await assertSucceeds(validCredBatch.commit());
    // Duplicate credit tx rejected
    await assertFails(
      setDoc(doc(adminDb, 'credit_transactions', 'mtg_att_mtg_cred_final_mem1'), {
        id: 'mtg_att_mtg_cred_final_mem1',
        memberUid: 'mem1',
        type: 'meeting_attendance',
        meetingId: 'mtg_cred_final',
        amount: 10,
        issuedByUid: 'admin1',
        issuedByRole: 'super_admin',
      }),
    );

    // A status-only client assertion is not a vote. The approved snapshot must bind the same body.
    const body = { meetingId: 'mtg_cred_final', preparedByUid: 'sec1', preparedByName: 'Secretary',
      summary: 'Review', discussionNotes: '', decisionsTaken: '', deferredMatters: '' };
    const slot = { slotId: 'slot_sec', label: 'Secretary', requiredRole: 'secretary', status: 'pending' };
    const minRef = doc(secDb, 'meeting_minutes', body.meetingId);
    await assertSucceeds(setDoc(minRef, { ...body, id: body.meetingId, currentVersion: 1,
      revisionToken: 1, status: 'under_review', approvalSlots: [slot], workflowMode: 'secretary_only', publishedToAudience: false }));
    await assertFails(updateDoc(minRef, { status: 'finalized', publishedToAudience: true }));
    const finalizeMinBatch = writeBatch(secDb);
    const approved = { status: 'finalized', publishedToAudience: true,
      approvalSlots: [{ ...slot, status: 'approved', actorUid: 'sec1', actorName: 'Secretary', actedAt: 'now' }] };
    finalizeMinBatch.update(minRef, { ...approved, revisionToken: 2 });
    finalizeMinBatch.set(doc(secDb, 'meeting_minutes_versions', 'mtg_cred_final_v1'), {
      ...body, ...approved, id: 'mtg_cred_final_v1', versionNumber: 1,
    });
    finalizeMinBatch.update(doc(secDb, 'meetings', 'mtg_cred_final'), {
      minutesStatus: 'finalized', status: 'finalized',
    });
    await assertSucceeds(finalizeMinBatch.commit());
    await assertFails(
      updateDoc(doc(adminDb, 'meeting_minutes_versions', 'mtg_cred_final_v1'), { status: 'draft' }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'meeting_minutes_versions', 'mtg_cred_final_v1')));
  });
});

describe('5D.2C.1: direct untrusted client writes', () => {
  const dbFor = (uid: string) => testEnv.authenticatedContext(uid, {
    role: 'super_admin', email: uid + '@example.org', email_verified: true,
  }).firestore();
  const base = (id: string, uid = 'mem1') => ({
    id, createdByUid: uid, proposedByUid: uid, organizerUid: uid, history: [{ actorUid: uid }],
    status: 'proposed', visibility: 'all_members', minutesStatus: 'not_started',
    minutesApprovalMode: 'joint_secretary_super_admin', attendanceStatus: 'not_opened',
    attendanceCreditPolicy: { enabled: false }, agendaItems: [], sessionId: 'term',
  });
  const seed = async (path: string, data: Record<string,unknown>) =>
    testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });

  it('protects creation, profile, timestamps, invitation and private contact boundaries', async () => {
    await seed('system_settings/portal_config', { registrationMode: 'open' });
    const ref = doc(dbFor('new'), 'members/new');
    const profile = { ...makeMember('new','member','new@example.org'), joinedAt: serverTimestamp(), updatedAt: serverTimestamp() };
    for (const change of [{customRoleId:'staff'}, {role:'secretary'}, {phone:'private'}, {status:'suspended'},
      {email:'another@example.org'}, {invitedByUid:'admin1'}, {joinedAt:'yesterday'}, {stats:{...profile.stats,totalCredits:1}}])
      await assertFails(setDoc(ref,{...profile,...change}));
    await assertSucceeds(setDoc(ref,profile));
    await assertSucceeds(updateDoc(ref,{preferredName:'New member',bio:'My biography'}));
    for (const change of [{role:'super_admin'}, {customRoleId:'staff'}, {customRoleName:'privileged'},
      {roleRevokedAt:null},{joinedAt:'new'},{status:'active',authority:true},{'stats.pendingTasks':3},{privateContact:'hidden'}])
      await assertFails(updateDoc(ref,change));
    await assertFails(updateDoc(doc(dbFor('admin1'),'members/new'),{phone:'private'}));
    await assertFails(setDoc(doc(dbFor('sec1'),'members/other'),{...profile,uid:'other',phone:'private'}));
    await assertFails(getDoc(doc(dbFor('mem2'),'members/mem1/private/contact')));
  });

  it('applies live proposal policy, self exception, lifecycle and organizer field limits', async () => {
    const m = doc(dbFor('mem1'),'meetings/a');
    const admin = doc(dbFor('admin1'),'meetings/b');
    const config = (allowMemberProposals:boolean,allowProposalSelfApproval:boolean) =>
      seed('config_published/sampriti',{meetingConfig:{allowMemberProposals,allowProposalSelfApproval}});
    await config(false,false);
    await assertFails(setDoc(m,base('a')));
    await config(true,false);
    for (const override of [{approvedByUid:'mem1'},{organizerUid:'mem2'},{attendanceStatus:'finalized'},
      {minutesApprovalMode:'single_approver'},{status:'scheduled'}])
      await assertFails(setDoc(m,{...base('a'),...override}));
    await assertSucceeds(setDoc(m,base('a')));
    await assertSucceeds(setDoc(admin,base('b','admin1')));
    await assertFails(updateDoc(admin,{status:'scheduled',approvedByUid:'admin1'}));
    await config(true,true);
    await assertSucceeds(updateDoc(admin,{status:'scheduled',approvedByUid:'admin1'}));
    await assertFails(updateDoc(m,{status:'scheduled',approvedByUid:'mem1'}));
    await assertSucceeds(updateDoc(doc(dbFor('sec1'),'meetings/a'),{status:'scheduled',approvedByUid:'sec1'}));
    for (const change of [{organizerUid:'mem2'},{approvedByUid:'mem1'},{status:'finalized'},
      {attendanceStatus:'finalized'},{'attendanceCreditPolicy.enabled':true},{minutesStatus:'finalized'}])
      await assertFails(updateDoc(m,change));
    await assertSucceeds(updateDoc(m,{status:'in_progress'}));
    await seed('academic_sessions/term',{status:'archived'});
    await assertFails(updateDoc(m,{status:'completed'}));
  });

  it('revokes custom authority in the same session, ignoring stale claims and designations', async () => {
    const db = dbFor('mem2');
    const role = (status:string, enabled:boolean) => seed('role_definitions/approver',
      {status,permissions:{'meetings.approve':enabled}});
    await seed('members/mem2',{...makeMember('mem2','member','mem2@example.org'),customRoleId:'approver',designation:'Secretary'});
    const ref = doc(db,'meetings/private');
    await seed('meetings/private',{...base('private'),visibility:'executive_only',invitedUids:[],status:'scheduled'});
    await role('active',true); await assertSucceeds(getDoc(ref));
    await role('active',false); await assertFails(getDoc(ref));
    await role('archived',true); await assertFails(getDoc(ref));
    await role('active',true); await assertSucceeds(getDoc(ref));
    await seed('members/mem2',makeMember('mem2','member','mem2@example.org'));
    await assertFails(getDoc(ref));
    await assertFails(getDoc(doc(dbFor('phantom'),'meetings/private')));
    await assertFails(getDoc(doc(dbFor('susp1'),'meetings/private')));
  });

  it('rejects expired, duplicate, invisible and archived check-ins and prevents verification overwrite', async () => {
    const db = dbFor('mem2');
    const meeting = {...base('qr'),status:'scheduled',attendanceStatus:'open'};
    await seed('meetings/qr',meeting);
    const challenge = (offset:number) => seed('meeting_qr_challenges/qr',
      {active:true,token:'test',expiresAtTimestamp:new Date(Date.now()+offset)});
    const ref = doc(db,'meeting_attendance/qr__mem2');
    const row = {id:ref.id,meetingId:'qr',uid:'mem2',method:'qr_checkin',submittedQrToken:'test',
      status:'pending_verification',verificationStatus:'pending_verification'};
    await challenge(-60000);
    await assertFails(getDoc(doc(db,'meeting_qr_challenges/qr')));
    await assertFails(setDoc(ref,row));
    await challenge(120000);
    await seed('meetings/qr',{...meeting,visibility:'executive_only',invitedUids:[]});
    await assertFails(setDoc(ref,row));
    await seed('meetings/qr',{...meeting,status:'archived'});
    await assertFails(setDoc(ref,row));
    await seed('meetings/qr',meeting);
    await assertSucceeds(setDoc(ref,row));
    await assertFails(setDoc(ref,row));
    await assertFails(updateDoc(ref,{status:'present',verificationStatus:'verified'}));
  });

  it('binds credit releases to finalized verified attendance and prevents self and duplicate awards', async () => {
    const db = dbFor('admin1');
    const award = (uid:string) => {
      const batch = writeBatch(db);
      const id = 'mtg_att_credit_' + uid;
      batch.set(doc(db,'credit_transactions',id),{id,memberUid:uid,meetingId:'credit',amount:5,
        type:'meeting_attendance',issuedByUid:'admin1',issuedByRole:'super_admin'});
      batch.update(doc(db,'members',uid),{'stats.totalCredits':5,'stats.lastCreditTxId':id});
      return batch.commit();
    };
    const m = {...base('credit'),status:'completed',attendanceStatus:'finalized',
      attendanceCreditPolicy:{enabled:true,maxCredits:5,presentCredits:5}};
    await seed('meetings/credit',m);
    await seed('meeting_attendance/credit__admin1',{status:'present',verificationStatus:'verified'});
    await assertFails(award('admin1'));
    await seed('meeting_attendance/credit__mem1',{status:'present',verificationStatus:'pending_verification'});
    await assertFails(award('mem1'));
    await seed('meeting_attendance/credit__mem1',{status:'present',verificationStatus:'verified'});
    await seed('meetings/credit',{...m,attendanceStatus:'closed'});
    await assertFails(award('mem1'));
    await seed('meetings/credit',m);
    await assertSucceeds(award('mem1'));
    await assertFails(award('mem1'));
  });

  for (const mode of ['secretary_only','super_admin_only','single_approver','joint_secretary_super_admin','sequential','committee'] as const) {
    it('binds approvals and amendments: '+mode, async () => {
      const committee = ['sec1','admin1','mem2'];
      await seed('members/mem2',{...makeMember('mem2','member','mem2@example.org'),customRoleId:'signer'});
      await seed('role_definitions/signer',{status:'active',permissions:{'meetings.minutes.approve':true}});
      await seed('meetings/min',{...base('min'),minutesApprovalMode:mode,minutesCommitteeUids:committee,
        status:'minutes_under_review',minutesStatus:'under_review'});
      const db = dbFor('sec1');
      const ref = doc(db,'meeting_minutes/min');
      const body = {meetingId:'min',preparedByUid:'sec1',preparedByName:'Secretary',summary:'Original',
        discussionNotes:'Notes',decisionsTaken:'Decision',deferredMatters:''};
      const slots = buildInitialApprovalSlots(mode,committee);
      const original = {...body,id:'min',workflowMode:mode,approvalSlots:slots,currentVersion:1,
        revisionToken:1,status:'under_review',publishedToAudience:false};
      const peer = doc(dbFor('legacy1'),'meeting_minutes/min');
      const anonymous = doc(testEnv.unauthenticatedContext().firestore(),'meeting_minutes/min');
      await assertFails(setDoc(peer,{...original,preparedByUid:'legacy1'}));
      await assertFails(setDoc(anonymous,original));
      await assertFails(setDoc(ref,{...original,revisionToken:2}));
      await assertFails(setDoc(ref,{...original,amendmentReason:'Correction',supersedesVersion:1}));
      await assertFails(setDoc(ref,{...original,approvalSlots:[]}));
      await assertFails(setDoc(ref,{...original,approvalSlots:[{...slots[0],status:'approved'}]}));
      await assertSucceeds(setDoc(ref,original));
      // mem1 is this meeting's organizer, not a peer. The ordinary non-organizer cannot read drafts.
      await assertSucceeds(getDoc(doc(dbFor('mem1'),'meeting_minutes/min')));
      await assertFails(getDoc(peer));
      await assertFails(updateDoc(peer,{summary:'Unauthorized',revisionToken:2}));
      await assertFails(getDoc(anonymous));
      await assertFails(updateDoc(ref,{status:'finalized',revisionToken:2}));
      const first = mode === 'super_admin_only' ? 'admin1' : 'sec1';
      const vote = (i:number,actorUid:string,status='approved') => ({...slots[i],status,actorUid,actorName:actorUid,actedAt:'now'});
      const revision = {revisionToken:2,status:'changes_requested',
        approvalSlots:[vote(0,first,'revision_requested'),...slots.slice(1)]};
      await assertFails(updateDoc(doc(dbFor('mem1'),'meeting_minutes/min'),revision));
      await assertFails(updateDoc(doc(dbFor(first),'meeting_minutes/min'),{...revision,summary:'changed'}));
      await assertSucceeds(updateDoc(doc(dbFor(first),'meeting_minutes/min'),revision));
      await assertFails(setDoc(ref,{...original,revisionToken:2}));
      await assertSucceeds(setDoc(ref,{...original,revisionToken:3}));
      if(mode === 'sequential') await assertFails(updateDoc(doc(dbFor('admin1'),'meeting_minutes/min'),
        {revisionToken:4,approvalSlots:[slots[0],vote(1,'admin1')]}));
      const order = mode === 'joint_secretary_super_admin' ? [1,0] : slots.map((_,i)=>i);
      let token = 3;
      const approvals = [...slots];
      for (const i of order) {
        const uid = mode === 'super_admin_only' ? 'admin1' : committee[i];
        const signer = dbFor(uid);
        const decisionRef = doc(signer,'meeting_minutes/min');
        const next = [...approvals];
        next[i] = vote(i,uid) as typeof slots[number];
        const final = next.every(s => s.status === 'approved');
        const decision = {revisionToken:token+1,status:final?'finalized':'under_review',
          approvalSlots:next,publishedToAudience:final};
        await assertFails(updateDoc(decisionRef,{...decision,currentVersion:2}));
        if (final) {
          await assertFails(updateDoc(decisionRef,decision));
          const finish = (summary:string) => {
            const batch = writeBatch(signer);
            batch.update(decisionRef,decision);
            batch.update(doc(signer,'meetings/min'),{status:'finalized',minutesStatus:'finalized'});
            batch.set(doc(signer,'meeting_minutes_versions/min_v1'),{...body,summary,id:'min_v1',
              versionNumber:1,status:'finalized',approvalSlots:next,publishedToAudience:true});
            return batch.commit();
          };
          await assertFails(finish('forged'));
          await assertSucceeds(finish('Original'));
        } else {
          await assertFails(updateDoc(decisionRef,{...decision,status:'finalized'}));
          await assertSucceeds(updateDoc(decisionRef,decision));
          await assertFails(updateDoc(decisionRef,{...decision,revisionToken:token+2}));
          const other = next.findIndex(s=>s.status==='pending');
          const forged = [...next]; forged[other] = vote(other,uid) as typeof slots[number];
          await assertFails(updateDoc(decisionRef,{approvalSlots:forged,revisionToken:token+2}));
        }
        approvals[i] = next[i];
        token++;
      }
      const version = doc(db,'meeting_minutes_versions/min_v1');
      await assertFails(updateDoc(version,{summary:'mutated'}));
      await assertFails(deleteDoc(version));
      const amendment = {...original,currentVersion:2,revisionToken:token+1,amendmentReason:'Correction'};
      await assertFails(setDoc(ref,amendment));
      await assertFails(setDoc(ref,{...amendment,supersedesVersion:1,amendmentReason:'Edit'}));
      await assertFails(setDoc(doc(dbFor('mem1'),'meeting_minutes/min'),
        {...amendment,supersedesVersion:1,preparedByUid:'mem1'}));
      await assertSucceeds(setDoc(ref,{...amendment,supersedesVersion:1}));
      expect((await getDoc(version)).data()?.summary).toBe('Original');
    },30000);
  }

  it('Phase 5D.2C.2: verifies multi-project meeting queries, 260-record cursor pagination, and 250-recipient credit release scale', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'mem_scale'), {
        ...makeMember('mem_scale', 'member', 'mem_scale@example.org'),
      });
      for (let i = 1; i <= 10; i += 1) {
        await setDoc(doc(db, 'projects', `proj_s_${i}`), {
          id: `proj_s_${i}`,
          title: `Project ${i}`,
          status: 'active',
          coordinatorUids: [],
          participantMemberUids: ['mem_scale'],
        });
        await setDoc(doc(db, 'meetings', `mtg_proj_${i}`), {
          id: `mtg_proj_${i}`,
          referenceNumber: `SMP/2026-27/MTG/${200 + i}`,
          title: `Project Meeting ${i}`,
          status: 'scheduled',
          visibility: 'project_and_team',
          projectId: `proj_s_${i}`,
          organizerUid: 'admin1',
          proposedByUid: 'admin1',
          invitedUids: [],
          startAt: `2026-12-${String(i).padStart(2, '0')}T10:00:00Z`,
          endAt: `2026-12-${String(i).padStart(2, '0')}T11:00:00Z`,
          attendanceStatus: 'not_opened',
          minutesStatus: 'not_started',
          attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
        });
      }
      await setDoc(doc(db, 'meetings', 'mtg_proj_unassigned'), {
        id: 'mtg_proj_unassigned',
        title: 'Unassigned Project Meeting',
        status: 'scheduled',
        visibility: 'project_and_team',
        projectId: 'proj_s_unassigned',
        organizerUid: 'admin1',
        proposedByUid: 'admin1',
        invitedUids: [],
      });

      await setDoc(doc(db, 'academic_sessions', '2026-27'), {
        id: '2026-27',
        label: '2026-27',
        status: 'active',
      });

      await setDoc(doc(db, 'meetings', 'mtg_scale_250'), {
        id: 'mtg_scale_250',
        referenceNumber: 'SMP/2026-27/MTG/999',
        title: 'Large General Body Meeting',
        status: 'completed',
        format: 'physical',
        visibility: 'all_members',
        organizerUid: 'admin1',
        proposedByUid: 'admin1',
        approvedByUid: 'admin1',
        createdByUid: 'admin1',
        invitedUids: [],
        sessionId: '2026-27',
        attendanceStatus: 'finalized',
        minutesStatus: 'not_started',
        minutesApprovalMode: 'super_admin_only',
        attendanceCreditPolicy: {
          enabled: true,
          maxCredits: 25,
          presentCredits: 10,
          lateCredits: 5,
          excusedCredits: 0,
          approvedByUid: 'admin1',
        },
        history: [],
        updatedAt: '2026-12-18T11:00:00Z',
      });

      const batch1 = writeBatch(db);
      const batch2 = writeBatch(db);
      for (let i = 1; i <= 260; i += 1) {
        const uid = `scale_u_${String(i).padStart(3, '0')}`;
        batch1.set(doc(db, 'members', uid), {
          ...makeMember(uid, 'member', `${uid}@example.org`),
          name: `Member ${i}`,
        });
        batch2.set(doc(db, 'meeting_attendance', `mtg_scale_250__${uid}`), {
          id: `mtg_scale_250__${uid}`,
          meetingId: 'mtg_scale_250',
          uid,
          memberName: `Member ${i}`,
          status: 'present',
          verificationStatus: 'verified',
          creditsAwarded: 0,
        });
      }
      await batch1.commit();
      await batch2.commit();
    });

    const memDb = dbFor('mem_scale');
    const adminDb = dbFor('admin1');

    // 1. Multi-project chunked queries (10 projects -> 5 chunks of 2)
    const nonDraft = [
      'proposed', 'awaiting_approval', 'changes_requested', 'approved', 'scheduled',
      'in_progress', 'completed', 'minutes_pending', 'minutes_under_review',
      'finalized', 'archived', 'cancelled', 'rejected',
    ];
    const seenMeetings = new Set<string>();
    for (let i = 1; i <= 10; i += 2) {
      const snap = await getDocs(
        query(
          collection(memDb, 'meetings'),
          where('visibility', '==', 'project_and_team'),
          where('projectId', 'in', [`proj_s_${i}`, `proj_s_${i + 1}`]),
          where('status', 'in', nonDraft),
          limit(50),
        ),
      );
      snap.docs.forEach((d) => seenMeetings.add(d.id));
    }
    expect(seenMeetings.size).toBe(10);
    expect(seenMeetings.has('mtg_proj_unassigned')).toBe(false);

    // 2. Cursor-based pagination over 260 attendance records (100 + 100 + 60)
    const paginatedIds = new Set<string>();
    let cursorDoc: import('firebase/firestore').QueryDocumentSnapshot | null = null;
    let pages = 0;
    while (true) {
      const q = cursorDoc
        ? query(collection(adminDb, 'meeting_attendance'), where('meetingId', '==', 'mtg_scale_250'), orderBy(documentId()), startAfter(cursorDoc), limit(101))
        : query(collection(adminDb, 'meeting_attendance'), where('meetingId', '==', 'mtg_scale_250'), orderBy(documentId()), limit(101));
      const snap = await getDocs(q);
      pages += 1;
      const hasMore = snap.docs.length > 100;
      const pageDocs = hasMore ? snap.docs.slice(0, 100) : snap.docs;
      pageDocs.forEach((d) => paginatedIds.add(d.id));
      if (!hasMore || pageDocs.length === 0) break;
      cursorDoc = pageDocs[pageDocs.length - 1];
    }
    expect(pages).toBe(3);
    expect(paginatedIds.size).toBe(260);

    // 3. 250-recipient atomic per-recipient credit release throughput & duplicate prevention
    const t0 = Date.now();
    let awarded = 0;
    for (let i = 1; i <= 250; i += 1) {
      const uid = `scale_u_${String(i).padStart(3, '0')}`;
      const txId = `mtg_att_mtg_scale_250_${uid}`;
      const didAward = await runTransaction(adminDb, async (tx) => {
        const mRef = doc(adminDb, 'meetings', 'mtg_scale_250');
        const txRef = doc(adminDb, 'credit_transactions', txId);
        const uRef = doc(adminDb, 'members', uid);
        const [mSnap, tSnap, uSnap] = await Promise.all([tx.get(mRef), tx.get(txRef), tx.get(uRef)]);
        if (tSnap.exists()) return false;
        const prev = Number(uSnap.data()?.stats?.totalCredits || 0);
        tx.set(txRef, {
          id: txId,
          memberUid: uid,
          type: 'meeting_attendance',
          meetingId: 'mtg_scale_250',
          amount: 10,
          reason: 'Verified attendance: SMP/2026-27/MTG/999',
          sessionId: '2026-27',
          issuedByUid: 'admin1',
          issuedByRole: 'super_admin',
          createdAt: '2026-12-18T12:00:00Z',
        });
        tx.update(uRef, { 'stats.totalCredits': prev + 10, 'stats.lastCreditTxId': txId });
        tx.update(doc(adminDb, 'meeting_attendance', `mtg_scale_250__${uid}`), {
          creditsAwarded: 10,
          creditTransactionId: txId,
          updatedAt: '2026-12-18T12:00:00Z',
        });
        return mSnap.exists();
      });
      if (didAward) awarded += 1;
    }
    const elapsedMs = Date.now() - t0;
    expect(awarded).toBe(250);
    expect(elapsedMs).toBeLessThan(25000);
    const sampleMember = await getDoc(doc(adminDb, 'members', 'scale_u_250'));
    expect(sampleMember.data()?.stats?.totalCredits).toBe(10);
  }, 45000);

  it('Phase 5D.3B: enforces contribution claim ownership, non-self-approval, immutable report snapshots, and no deletion', async () => {
    const mem1Db = dbFor('mem1');
    const secDb = dbFor('sec1');
    const adminDb = dbFor('admin1');
    await seed('members/mem1', makeMember('mem1', 'member', 'mem1@example.org'));
    await seed('members/sec1', makeMember('sec1', 'secretary', 'sec1@example.org'));
    await seed('members/mem2', makeMember('mem2', 'member', 'mem2@example.org'));
    await seed('academic_sessions/term', { status: 'active' });

    // Member cannot create pre-approved claim
    await assertFails(
      setDoc(doc(mem1Db, 'contribution_claims', 'clm_forged'), {
        id: 'clm_forged',
        memberUid: 'mem1',
        status: 'approved',
        creditsAwarded: 0,
        sessionId: 'term',
      }),
    );

    // Member creates valid submitted claim
    await assertSucceeds(
      setDoc(doc(mem1Db, 'contribution_claims', 'clm_valid'), {
        id: 'clm_valid',
        memberUid: 'mem1',
        status: 'submitted',
        creditsAwarded: 0,
        sessionId: 'term',
      }),
    );

    // Peer cannot read another member's claim
    await assertFails(getDoc(doc(dbFor('mem2'), 'contribution_claims', 'clm_valid')));

    // Member cannot self-approve
    await assertFails(
      updateDoc(doc(mem1Db, 'contribution_claims', 'clm_valid'), { status: 'approved' }),
    );

    // Secretary approves
    await assertSucceeds(
      updateDoc(doc(secDb, 'contribution_claims', 'clm_valid'), { status: 'approved' }),
    );

    // Silent deletion denied
    await assertFails(deleteDoc(doc(adminDb, 'contribution_claims', 'clm_valid')));

    // Revocation requires >= 5 char reason and contributions.correct
    await assertFails(
      updateDoc(doc(secDb, 'contribution_claims', 'clm_valid'), { status: 'revoked', revocationReason: 'Duplicate' }),
    );
    await assertSucceeds(
      updateDoc(doc(adminDb, 'contribution_claims', 'clm_valid'), { status: 'revoked', revocationReason: 'Confirmed duplicate entry' }),
    );

    // A client cannot create an orphan version. Existing historical snapshots stay immutable.
    const historical = { id: 'rpt_1_v1', reportId: 'rpt_1', versionNumber: 1 };
    await assertFails(setDoc(doc(adminDb, 'institutional_report_versions', 'rpt_1_v1'), historical));
    await seed('institutional_report_versions/rpt_1_v1', historical);
    await assertFails(
      updateDoc(doc(adminDb, 'institutional_report_versions', 'rpt_1_v1'), { versionNumber: 2 }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'institutional_report_versions', 'rpt_1_v1')));
  });
});

describe('26. Phase 5D.3C-A — Certification, Recognition & Official Letters Security', () => {
  it('binds committee and sequential decisions to distinct, authenticated approvers', async () => {
    const admin = testEnv.authenticatedContext('admin1', {
      email: 'official-society@example.org', email_verified: true,
    }).firestore();
    const secretary = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const slots = [0, 1, 2].map((i) => ({ slotId: String(i), status: 'pending' }));
    const adminVote = (index: number) => ({ ...slots[index], status: 'approved', actorUid: 'admin1' });
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const mode of ['committee', 'sequential']) {
        await setDoc(doc(db, 'certificates', mode), {
          id: mode, status: 'pending_approval', preparedByUid: 'mem2', recipientUid: 'mem1',
          approvalRulesVersion: 1, approvalMode: mode, approvalSlots: slots.slice(0, mode === 'committee' ? 3 : 2),
          committeeQuorum: 2, contentRevision: 2, referenceNumber: null, verificationId: null,
        });
      }
    });
    const committee = doc(admin, 'certificates', 'committee');
    await assertFails(updateDoc(committee, { status: 'approved', approvedContentRevision: 2,
      approvalSlots: [adminVote(0), { ...adminVote(1), actorUid: 'sec1' }, slots[2]] }));
    await assertFails(updateDoc(committee, { status: 'approved', approvedContentRevision: 2,
      approvalSlots: [adminVote(0), slots[1], slots[2]] }));
    await assertSucceeds(updateDoc(committee, { approvalSlots: [adminVote(0), slots[1], slots[2]] }));
    await assertFails(updateDoc(committee, { approvalSlots: [adminVote(0), adminVote(1), slots[2]] }));
    await assertSucceeds(updateDoc(doc(secretary, 'certificates', 'committee'), {
      status: 'approved', approvedContentRevision: 2,
      approvalSlots: [adminVote(0), slots[1], { ...adminVote(2), actorUid: 'sec1' }],
    }));
    const sequential = doc(admin, 'certificates', 'sequential');
    await assertFails(updateDoc(sequential, { approvalSlots: [slots[0], adminVote(1)] }));
    await assertSucceeds(updateDoc(sequential, { approvalSlots: [adminVote(0), slots[1]] }));
  });

  it('isolates vault snapshots and binds correction requests to an owned issued certificate', async () => {
    const admin = testEnv.authenticatedContext('admin1', {
      email: 'official-society@example.org', email_verified: true,
    }).firestore();
    const owner = testEnv.authenticatedContext('mem1').firestore();
    const peer = testEnv.authenticatedContext('mem2').firestore();
    const anonymous = testEnv.unauthenticatedContext().firestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'certificates', 'private-cert'), {
        id: 'private-cert', recipientUid: 'mem1', status: 'issued', reviewerInternalNote: 'Staff only',
      });
      await setDoc(doc(db, 'certificate_versions', 'private-cert__issued'), {
        id: 'private-cert__issued', recipientUid: 'mem1', eventType: 'issued', issuedAt: '2026-12-19',
      });
    });
    const vaultQuery = (db: typeof owner) => query(collection(db, 'certificate_versions'),
      where('recipientUid', '==', 'mem1'), where('eventType', '==', 'issued'), orderBy('issuedAt', 'desc'));
    expect((await assertSucceeds(getDocs(vaultQuery(owner)))).size).toBe(1);
    await assertFails(getDocs(vaultQuery(peer)));
    await assertFails(getDocs(vaultQuery(anonymous)));
    await assertFails(getDoc(doc(owner, 'certificates', 'private-cert')));
    await assertFails(updateDoc(doc(owner, 'certificate_versions', 'private-cert__issued'), { title: 'edited' }));
    const create = {
      id: 'request-vault', credentialId: 'private-cert', credentialKind: 'certificate',
      requestedByUid: 'mem1', requestedByName: 'Member One', requestedFields: ['spelling'],
      description: 'Correct my name', status: 'open', createdAt: 'now', updatedAt: 'now',
    };
    const requestRef = (db: typeof owner) => doc(db, 'credential_correction_requests', create.id);
    await assertFails(setDoc(requestRef(peer), { ...create, requestedByUid: 'mem2' }));
    await assertSucceeds(setDoc(requestRef(owner), create));
    await assertFails(getDoc(requestRef(peer)));
    await assertFails(updateDoc(requestRef(owner), { status: 'under_review' }));
    await assertFails(updateDoc(requestRef(owner), { status: 'withdrawn', description: 'Edited after submission' }));
    await assertSucceeds(updateDoc(requestRef(admin), {
      status: 'under_review', reviewedByUid: 'admin1', reviewedAt: 'review', updatedAt: 'review',
    }));
    await assertFails(updateDoc(requestRef(admin), {
      status: 'approved_superseded', replacementCredentialId: 'invented',
      resolutionNote: 'Not linked', resolvedByUid: 'admin1', resolvedAt: 'resolve', updatedAt: 'resolve',
    }));
    await assertSucceeds(updateDoc(requestRef(admin), {
      status: 'rejected', resolutionNote: 'Original is correct',
      resolvedByUid: 'admin1', resolvedAt: 'resolve', updatedAt: 'resolve',
    }));
    await assertFails(updateDoc(requestRef(owner), { status: 'withdrawn' }));
  });

  it('enforces restricted high-trust perms, non-self-approval, immutable snapshots, anti-enumeration, monotonic counters, and executive-only letter isolation', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    const secDb = testEnv
      .authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true })
      .firestore();
    const mem1Db = testEnv
      .authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true })
      .firestore();
    const mem2Db = testEnv
      .authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true })
      .firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    // Seed archived session for archived-session write rejection test
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'academic_sessions', 'sess_archived_5d3ca'), {
        id: 'sess_archived_5d3ca',
        status: 'archived',
      });
    });

    // Built-in secretary CANNOT manage certificate templates (restricted permission)
    await assertFails(
      setDoc(doc(secDb, 'certificate_templates', 'tpl_cert_1'), {
        id: 'tpl_cert_1',
        name: 'Rogue Template',
        kind: 'certificate',
        status: 'draft',
      }),
    );

    // Super Admin creates template & immutable version
    await assertSucceeds(
      setDoc(doc(adminDb, 'certificate_templates', 'tpl_cert_1'), {
        id: 'tpl_cert_1',
        name: 'SAMPRITI Participation Certificate',
        kind: 'certificate',
        status: 'active',
        currentVersion: 1,
      }),
    );
    await assertSucceeds(
      setDoc(doc(adminDb, 'certificate_template_versions', 'tpl_cert_1__v1'), {
        id: 'tpl_cert_1__v1',
        templateId: 'tpl_cert_1',
        versionNumber: 1,
        layout: {}, elements: [], signatorySlots: [], footerDisclaimer: '',
      }),
    );
    // Least privilege (Phase 5D.3C-B.3): ordinary members CANNOT read unpublished drafts or full editable source templates
    await assertFails(getDoc(doc(mem1Db, 'certificate_templates', 'tpl_cert_1')));
    await assertFails(getDoc(doc(mem1Db, 'certificate_template_versions', 'tpl_cert_1__v1')));
    await assertSucceeds(getDoc(doc(secDb, 'certificate_templates', 'tpl_cert_1')));
    await assertFails(
      updateDoc(doc(adminDb, 'certificate_template_versions', 'tpl_cert_1__v1'), { versionNumber: 2 }),
    );
    await assertFails(deleteDoc(doc(adminDb, 'certificate_template_versions', 'tpl_cert_1__v1')));

    // Draft in archived session denied
    await assertFails(
      setDoc(doc(secDb, 'certificates', 'cert_archived'), {
        id: 'cert_archived',
        sessionId: 'sess_archived_5d3ca',
        preparedByUid: 'sec1',
        recipientUid: 'mem1',
        status: 'draft',
        referenceNumber: null,
        verificationId: null,
        contentRevision: 1,
      }),
    );

    // Ordinary member CANNOT create certificate draft
    await assertFails(
      setDoc(doc(mem1Db, 'certificates', 'cert_rogue'), {
        id: 'cert_rogue',
        preparedByUid: 'mem1',
        recipientUid: 'mem1',
        status: 'draft',
        referenceNumber: null,
        verificationId: null,
        contentRevision: 1,
      }),
    );

    const slot = { slotId: 'slot_1', status: 'pending' };
    const approval = { status: 'approved', approvedContentRevision: 1,
      approvalSlots: [{ ...slot, status: 'approved', actorUid: 'admin1' }] };
    // Secretary prepares draft for mem1 and submits for approval
    await assertSucceeds(
      setDoc(doc(secDb, 'certificates', 'cert_1'), {
        id: 'cert_1',
        recipientName: 'Member One', title: 'Certificate One', citation: 'Participation',
        templateVersionId: 'tpl_cert_1__v1', history: [],
        preparedByUid: 'sec1',
        recipientUid: 'mem1',
        status: 'draft',
        referenceNumber: null,
        verificationId: null,
        contentRevision: 1,
        approvalMode: 'single', committeeQuorum: 1, approvalSlots: [slot],
      }),
    );
    // Ordinary member cannot read unpublished draft
    await assertFails(getDoc(doc(mem1Db, 'certificates', 'cert_1')));
    await assertSucceeds(
      updateDoc(doc(secDb, 'certificates', 'cert_1'), { status: 'pending_approval', approvalRulesVersion: 1 }),
    );

    // Self-approval by preparer (sec1) denied
    await assertFails(
      updateDoc(doc(secDb, 'certificates', 'cert_1'), { status: 'approved', approvedContentRevision: 1 }),
    );

    // Super Admin approves (distinct from preparer & recipient); status alone is insufficient.
    await assertFails(updateDoc(doc(adminDb, 'certificates', 'cert_1'), { status: 'approved', approvedContentRevision: 1 }));
    await assertSucceeds(updateDoc(doc(adminDb, 'certificates', 'cert_1'), approval));

    // Built-in secretary CANNOT issue (certificates.issue is restricted)
    await assertFails(
      updateDoc(doc(secDb, 'certificates', 'cert_1'), {
        status: 'issued',
        referenceNumber: 'SMP/2026-27/CERT/0001',
        verificationId: '0123456789abcdef0123456789abcdef',
        snapshotHashSha256: 'abc123',
      }),
    );

    // Monotonic counter creation & update; decrement denied
    await assertSucceeds(
      setDoc(doc(adminDb, 'certificate_counters', '2026-27__certificate'), {
        id: '2026-27__certificate',
        sessionId: '2026-27',
        prefix: 'CERT',
        kind: 'certificate',
        nextSeq: 2,
      }),
    );
    await assertFails(
      updateDoc(doc(adminDb, 'certificate_counters', '2026-27__certificate'), { nextSeq: 1 }),
    );
    await assertSucceeds(
      updateDoc(doc(adminDb, 'certificate_counters', '2026-27__certificate'), { nextSeq: 3 }),
    );

    // Super Admin issues certificate, writes immutable snapshot, dedupe lock, and verification index
    const refNumber = 'SMP/2026-27/CERT/0001';
    const verificationId = '0123456789abcdef0123456789abcdef';
    const issueEvent = { action: 'issued', actorUid: 'admin1' };
    const issued = { status: 'issued', referenceNumber: refNumber, verificationId,
      snapshotHashSha256: 'a'.repeat(64), issuedByUid: 'admin1', history: [issueEvent] };
    const snapshot = { id: 'cert_1__issued', credentialId: 'cert_1', eventType: 'issued',
      recipientUid: 'mem1', recipientName: 'Member One', title: 'Certificate One', citation: 'Participation',
      referenceNumber: refNumber, verificationId, templateVersionId: 'tpl_cert_1__v1',
      snapshotHashSha256: issued.snapshotHashSha256, layoutSnapshot: {}, elementsSnapshot: [],
      signatorySlotsSnapshot: [], footerDisclaimer: '' };
    const certRef = doc(adminDb, 'certificates', 'cert_1');
    const indexRef = doc(adminDb, 'certificate_verification_index', verificationId);
    await assertFails(updateDoc(certRef, issued));
    await assertFails(setDoc(doc(adminDb, 'certificate_versions', snapshot.id), snapshot));
    const verification = { credentialId: 'cert_1', kind: 'certificate', verificationId, referenceNumber: refNumber, status: 'valid' };
    await assertFails(setDoc(indexRef, verification));
    const mismatched = writeBatch(adminDb);
    mismatched.update(certRef, issued);
    mismatched.set(doc(adminDb, 'certificate_versions', snapshot.id), { ...snapshot, title: 'Unapproved title' });
    mismatched.set(indexRef, verification);
    await assertFails(mismatched.commit());
    const issuance = writeBatch(adminDb);
    issuance.update(certRef, issued);
    issuance.set(doc(adminDb, 'certificate_versions', snapshot.id), snapshot);
    issuance.set(indexRef, verification);
    await assertSucceeds(issuance.commit());
    await assertSucceeds(
      setDoc(doc(adminDb, 'certificate_dedupe', 'cert__part__2026__evt1__mem1'), {
        id: 'cert__part__2026__evt1__mem1',
        dedupeKey: 'cert__part__2026__evt1__mem1',
        credentialId: 'cert_1',
      }),
    );
    await assertFails(
      setDoc(doc(adminDb, 'certificate_dedupe', 'cert__part__2026__evt1__mem1'), {
        id: 'cert__part__2026__evt1__mem1',
        dedupeKey: 'cert__part__2026__evt1__mem1',
        credentialId: 'cert_2',
      }),
    );
    await assertFails(updateDoc(doc(adminDb, 'certificate_versions', 'cert_1__issued'), { referenceNumber: 'TAMPER' }));
    await assertFails(deleteDoc(doc(adminDb, 'certificate_versions', 'cert_1__issued')));

    // Recipient mem1 can read own issued cert; peer mem2 cannot
    await assertSucceeds(getDoc(doc(mem1Db, 'certificates', 'cert_1')));
    await assertFails(getDoc(doc(mem2Db, 'certificates', 'cert_1')));

    // Verification index: point get allowed for signed-in member, denied for unauth, list ALWAYS denied
    await assertSucceeds(
      getDoc(doc(mem2Db, 'certificate_verification_index', '0123456789abcdef0123456789abcdef')),
    );
    await assertFails(
      getDoc(doc(unauthDb, 'certificate_verification_index', '0123456789abcdef0123456789abcdef')),
    );
    await assertFails(getDocs(collection(mem1Db, 'certificate_verification_index')));

    // Revocation requires reason >= 5 chars and revoked cert cannot be reactivated
    await assertFails(
      updateDoc(doc(adminDb, 'certificates', 'cert_1'), { status: 'revoked', revocationReason: 'bad' }),
    );
    const revocation = writeBatch(adminDb);
    revocation.update(certRef, { status: 'revoked', revokedByUid: 'admin1',
      history: [issueEvent, { action: 'revoked', actorUid: 'admin1' }],
      revocationReason: 'Issued in error — duplicate workshop entry' });
    await assertFails(updateDoc(indexRef, { status: 'revoked' }));
    revocation.update(indexRef, { status: 'revoked' });
    await assertSucceeds(revocation.commit());
    await assertFails(updateDoc(doc(adminDb, 'certificates', 'cert_1'), { status: 'issued' }));
    await assertFails(deleteDoc(doc(adminDb, 'certificates', 'cert_1')));

    // Executive-only letter strictly isolated from both ordinary members and regular Secretary
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'official_letters', 'ltr_exec_1'), {
        id: 'ltr_exec_1',
        letterType: 'clarification_notice',
        confidentialityLevel: 'executive_only',
        recipientUid: 'mem1',
        preparedByUid: 'admin1',
        status: 'issued',
        referenceNumber: 'SMP/2026-27/LTR/0001',
      });
    });
    await assertFails(getDoc(doc(mem1Db, 'official_letters', 'ltr_exec_1')));
    await assertFails(getDoc(doc(secDb, 'official_letters', 'ltr_exec_1')));
    await assertSucceeds(getDoc(doc(adminDb, 'official_letters', 'ltr_exec_1')));

    // Phase 5D.3C-C: certificate_batches authorization & no-delete protection
    await assertFails(
      setDoc(doc(mem1Db, 'certificate_batches', 'batch_rogue'), {
        id: 'batch_rogue',
        createdByUid: 'mem1',
        status: 'prepared',
      }),
    );
    await assertSucceeds(
      setDoc(doc(secDb, 'certificate_batches', 'batch_1'), {
        id: 'batch_1',
        createdByUid: 'sec1',
        status: 'prepared',
        totalCount: 5,
      }),
    );
    await assertFails(getDoc(doc(mem1Db, 'certificate_batches', 'batch_1')));
    await assertSucceeds(getDoc(doc(adminDb, 'certificate_batches', 'batch_1')));
    await assertFails(deleteDoc(doc(adminDb, 'certificate_batches', 'batch_1')));
  });
});

describe('Phase 5D.3C-E governance', () => {
  const now = '2026-12-19T10:00:00.000Z';
  const history = (actorUid: string, action: string, note?: string) => ({
    at: now, actorUid, actorName: actorUid, action, ...(note ? { note } : {}),
  });
  const slots = (length: number) => Array.from({ length }, (_, i) => ({
    slotId: `slot_${i + 1}`, label: 'Reviewer', designationLabel: 'Officer', status: 'pending',
  }));
  const sign = (slot: ReturnType<typeof slots>[number], actorUid: string) =>
    ({ ...slot, status: 'approved', actorUid, actorName: actorUid, actedAt: now });
  const dbAs = (uid: string) => testEnv.authenticatedContext(uid, { email_verified: true }).firestore();

  it('protects team nominations, requires distinct votes, and removes the public projection on withdrawal of consent', async () => {
    const admin = dbAs('admin1');
    const secretary = dbAs('sec1');
    const owner = dbAs('mem1');
    const teammate = dbAs('mem2');
    const reviewer = dbAs('r2');
    const recused = dbAs('r3');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'r2'), { ...makeMember('r2', 'member', 'r2@example.org'), customRoleId: 'committee' });
      await setDoc(doc(db, 'members', 'r3'), { ...makeMember('r3', 'member', 'r3@example.org'), customRoleId: 'committee' });
      await setDoc(doc(db, 'role_definitions', 'committee'), { status: 'active', permissions: { 'recognition.approve': true } });
      await setDoc(doc(db, 'contribution_claims', 'claim-1'), { status: 'approved', sessionId: 'phase-e', memberUid: 'mem1' });
      await setDoc(doc(db, 'config_published', 'sampriti'), { credentialsConfig: { recognitionShowcaseEnabled: true } });
    });
    const path = (db: typeof admin) => doc(db, 'recognition_records', 'team');
    const draft = {
      id: 'team', sessionId: 'phase-e', sessionLabel: 'Phase E', categoryKey: 'research_merit', categoryLabel: 'Research Merit',
      recipientUid: 'mem1', recipientUids: ['mem1', 'mem2'], recipientName: 'Research Team', title: 'Study Recognition',
      citation: 'Completed approved research work.', evidenceRefs: [{ module: 'claim', id: 'claim-1', label: 'Claim' }],
      nominatedByUid: 'sec1', nominatedByName: 'Secretary', status: 'nominated', contentRevision: 1, approvalMode: 'committee',
      committeeQuorum: 2, approvalSlots: slots(3), publicShowcaseOptIn: false, consentUids: [], showcasePublished: false,
      history: [history('sec1', 'created')], createdAt: now, updatedAt: now,
    };
    await assertFails(setDoc(path(owner), { ...draft, nominatedByUid: 'mem1' }));
    await assertFails(setDoc(path(secretary), { ...draft, recipientUids: ['mem1', 'sec1'] }));
    await assertFails(setDoc(path(secretary), { ...draft, evidenceRefs: [{ module: 'claim', id: 'missing' }] }));
    await assertSucceeds(setDoc(path(secretary), draft));
    const certificate = doc(secretary, 'certificates', 'award-certificate');
    const certificateDraft = {
      id: certificate.id, preparedByUid: 'sec1', recipientUid: 'mem2', status: 'draft', sessionId: 'phase-e',
      referenceNumber: null, verificationId: null, dedupeKey: 'recognition__team__mem2',
      sourceRef: { module: 'recognition', id: 'team', label: draft.title },
    };
    await assertFails(setDoc(certificate, certificateDraft));
    await assertFails(getDoc(path(owner)));
    await assertFails(updateDoc(path(secretary), { status: 'approved' }));
    const recusal = { ...draft, recusedUids: ['r3'], history: [...draft.history, history('r3', 'recused')] };
    await assertSucceeds(setDoc(path(recused), recusal));
    await assertFails(setDoc(path(recused), {
      ...recusal, status: 'under_review', approvalSlots: [sign(draft.approvalSlots[0], 'r3'), ...draft.approvalSlots.slice(1)],
      history: [...recusal.history, history('r3', 'approved_slot')],
    }));
    const first = { ...recusal, status: 'under_review', approvalSlots: [sign(draft.approvalSlots[0], 'admin1'), ...draft.approvalSlots.slice(1)],
      history: [...recusal.history, history('admin1', 'approved_slot')] };
    await assertSucceeds(setDoc(path(admin), first));
    const ready = {
      ...first, status: 'approved', approvedContentRevision: 1,
      approvalSlots: [first.approvalSlots[0], sign(draft.approvalSlots[1], 'r2'), draft.approvalSlots[2]],
      history: [...first.history, history('r2', 'fully_approved')],
    };
    await assertFails(setDoc(path(admin), { ...ready, approvalSlots: [first.approvalSlots[0], sign(draft.approvalSlots[1], 'admin1'), draft.approvalSlots[2]] }));
    await assertFails(setDoc(path(reviewer), { ...ready, citation: 'Changed after voting' }));
    await assertSucceeds(setDoc(path(reviewer), ready));
    await assertFails(setDoc(certificate, { ...certificateDraft, recipientUid: 'sec1', dedupeKey: 'recognition__team__sec1' }));
    await assertSucceeds(setDoc(certificate, certificateDraft));
    await assertSucceeds(getDocs(query(collection(teammate, 'recognition_records'),
      where('recipientUids', 'array-contains', 'mem2'), where('status', 'in', ['approved', 'revoked']), orderBy('updatedAt', 'desc'))));
    await assertFails(updateDoc(path(owner), { consentUids: ['mem1', 'mem2'], history: [...ready.history, history('mem1', 'consent_given')] }));
    const firstConsent = [...ready.history, history('mem1', 'consent_given')];
    await assertSucceeds(updateDoc(path(owner), { consentUids: ['mem1'], history: firstConsent }));
    const publish = (audit: ReturnType<typeof history>[]) => {
      const batch = writeBatch(admin);
      batch.update(path(admin), { showcasePublished: true, history: [...audit, history('admin1', 'published')] });
      batch.set(doc(admin, 'public_achievements', 'recognition_team'), {
        id: 'recognition_team', title: draft.title, recipientLabel: draft.recipientName, category: draft.categoryLabel,
        description: '', sessionLabel: draft.sessionLabel, featured: false, awardedDate: now.slice(0, 10),
        createdAt: now, updatedAt: now,
      });
      return batch.commit();
    };
    await assertFails(publish(firstConsent));
    const bothConsent = [...firstConsent, history('mem2', 'consent_given')];
    await assertSucceeds(updateDoc(path(teammate), { consentUids: ['mem1', 'mem2'], history: bothConsent }));
    await assertSucceeds(publish(bothConsent));
    const anon = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anon, 'public_achievements', 'recognition_team')));
    const revocation = {
      consentUids: ['mem1'], showcasePublished: false,
      history: [...bothConsent, history('admin1', 'published'), history('mem2', 'consent_withdrawn')],
    };
    await assertFails(updateDoc(path(teammate), revocation));
    const batch = writeBatch(teammate);
    batch.update(path(teammate), revocation);
    batch.delete(doc(teammate, 'public_achievements', 'recognition_team'));
    await assertSucceeds(batch.commit());
    await assertFails(getDoc(doc(anon, 'public_achievements', 'recognition_team')));
  });

  it('keeps correspondence private, locks the approved content and requires atomic counter and snapshot issuance', async () => {
    const admin = dbAs('admin1');
    const secretary = dbAs('sec1');
    const owner = dbAs('mem1');
    const peer = dbAs('mem2');
    const officer = dbAs('r2');
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'members', 'r2'), { ...makeMember('r2', 'member', 'r2@example.org'), customRoleId: 'letters-reviewer' });
      await setDoc(doc(db, 'role_definitions', 'letters-reviewer'), { status: 'active', permissions: { 'letters.approve': true } });
    });
    const letter = (db: typeof admin, id = 'letter') => doc(db, 'official_letters', id);
    const version = (db: typeof admin, id = 'letter') => doc(db, 'official_letter_versions', `${id}__issued`);
    const draft = {
      id: 'letter', kind: 'letter', letterType: 'appointment', confidentialityLevel: 'recipient_and_officers',
      sessionId: 'phase-e', sessionLabel: 'Phase E', templateId: 'appointment', templateVersionId: 'config_1_appointment',
      recipientUid: 'mem1', recipientName: 'Member One', subject: 'Appointment', bodyParagraphs: ['Private body'],
      letterhead: { heading: 'Society', subheading: 'Institution', footer: '', color: '#102542' }, templateLabel: 'Appointment',
      referenceNumber: null, verificationId: null, status: 'draft', contentRevision: 1, approvalMode: 'joint',
      committeeQuorum: 2, approvalSlots: slots(2), signatoriesSnapshot: [], preparedByUid: 'sec1', preparedByName: 'Secretary',
      history: [history('sec1', 'created')], createdAt: now, updatedAt: now,
    };
    await assertFails(setDoc(letter(secretary, 'executive'), { ...draft, id: 'executive', confidentialityLevel: 'executive_only' }));
    await assertSucceeds(setDoc(letter(secretary), draft));
    await assertFails(getDoc(letter(owner)));
    await assertFails(getDocs(collection(owner, 'official_letters')));
    const submitted = { ...draft, status: 'pending_approval', contentRevision: 2, history: [...draft.history, history('sec1', 'submitted_for_approval')] };
    await assertSucceeds(setDoc(letter(secretary), submitted));
    const voted = {
      ...submitted, approvalSlots: [sign(draft.approvalSlots[0], 'admin1'), draft.approvalSlots[1]],
      history: [...submitted.history, history('admin1', 'approved_slot')],
    };
    await assertFails(setDoc(letter(secretary), { ...voted, approvalSlots: [sign(draft.approvalSlots[0], 'sec1'), draft.approvalSlots[1]] }));
    await assertFails(setDoc(letter(admin), { ...voted, status: 'approved', approvedContentRevision: 2 }));
    await assertSucceeds(setDoc(letter(admin), voted));
    const approved = {
      ...voted, status: 'approved', approvedContentRevision: 2,
      approvalSlots: [voted.approvalSlots[0], sign(draft.approvalSlots[1], 'r2')],
      history: [...voted.history, history('r2', 'fully_approved')],
    };
    await assertFails(setDoc(letter(officer), { ...approved, confidentialityLevel: 'officers_only' }));
    await assertSucceeds(setDoc(letter(officer), approved));
    const issued = {
      ...approved, status: 'issued', issuedAt: now, issuedByName: 'Admin', issuedByUid: 'admin1', referenceNumber: 'phase-e/LTR/1',
      sequenceNumber: 1, snapshotHashSha256: 'a'.repeat(64), history: [...approved.history, history('admin1', 'issued')],
    };
    const snapshot = {
      id: 'letter__issued', letterId: 'letter', kind: 'letter', eventType: 'issued', letterType: issued.letterType,
      confidentialityLevel: issued.confidentialityLevel, referenceNumber: issued.referenceNumber, verificationId: null,
      sessionId: issued.sessionId, sessionLabel: issued.sessionLabel, recipientUid: issued.recipientUid,
      recipientName: issued.recipientName, subject: issued.subject, bodyParagraphs: issued.bodyParagraphs, letterhead: issued.letterhead,
      templateLabel: issued.templateLabel, templateVersionId: issued.templateVersionId, signatories: issued.signatoriesSnapshot,
      approvalHistory: issued.approvalSlots, issuedAt: now, issuedByUid: 'admin1', issuedByName: 'Admin',
      snapshotHashSha256: issued.snapshotHashSha256,
    };
    await assertFails(setDoc(letter(admin), issued));
    await assertFails(setDoc(version(admin), snapshot));
    const issue = (body: string[]) => {
      const batch = writeBatch(admin);
      batch.set(letter(admin), issued);
      batch.set(version(admin), { ...snapshot, bodyParagraphs: body });
      batch.set(doc(admin, 'certificate_counters', 'phase-e__letter'), {
        id: 'phase-e__letter', kind: 'letter', prefix: 'LTR', sessionId: 'phase-e', nextSeq: 2, lastLetterId: 'letter', updatedAt: now,
      });
      return batch.commit();
    };
    await assertFails(issue(['Counterfeit snapshot']));
    await assertSucceeds(issue(snapshot.bodyParagraphs));
    await assertSucceeds(getDoc(version(owner)));
    await assertFails(getDoc(version(peer)));
    await assertFails(getDocs(collection(peer, 'official_letter_versions')));
    await assertFails(getDoc(version(testEnv.unauthenticatedContext().firestore())));
    await assertFails(updateDoc(version(admin), { bodyParagraphs: ['Historical tampering'] }));
    await assertFails(updateDoc(letter(admin), { confidentialityLevel: 'executive_only' }));
    await assertFails(setDoc(doc(admin, 'certificate_verification_index', 'letter'), { kind: 'letter', title: snapshot.subject }));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(letter(db, 'officer'), { ...issued, id: 'officer', confidentialityLevel: 'officers_only' });
      await setDoc(version(db, 'officer'), { ...snapshot, id: 'officer__issued', letterId: 'officer', confidentialityLevel: 'officers_only' });
      await setDoc(letter(db, 'executive'), { ...issued, id: 'executive', confidentialityLevel: 'executive_only' });
      await setDoc(version(db, 'executive'), { ...snapshot, id: 'executive__issued', letterId: 'executive', confidentialityLevel: 'executive_only' });
    });
    await assertFails(getDoc(version(owner, 'officer')));
    await assertFails(getDoc(version(officer, 'executive')));
    await assertSucceeds(getDoc(version(admin, 'executive')));
    const exportQuery = query(collection(admin, 'official_letter_versions'), where('confidentialityLevel', '==', 'recipient_and_officers'), orderBy(documentId()));
    expect((await assertSucceeds(getDocs(exportQuery))).docs.map((item) => item.id)).toEqual(['letter__issued']);

    const revoked = { status: 'revoked', revokedAt: now, revokedByUid: 'admin1', revocationReason: 'Correct the departure date.',
      history: [...issued.history, history('admin1', 'revoked')], updatedAt: now };
    await assertFails(updateDoc(letter(admin), { ...revoked, bodyParagraphs: ['Forbidden edit'] }));
    await assertSucceeds(updateDoc(letter(admin), revoked));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(letter(ctx.firestore(), 'replacement'), { ...approved, id: 'replacement', supersedesId: 'letter', subject: 'Corrected appointment' });
    });
    const superseded = { status: 'superseded', supersededById: 'replacement', updatedAt: now,
      history: [...revoked.history, history('admin1', 'superseded')] };
    await assertFails(updateDoc(letter(admin), superseded));
    const batch = writeBatch(admin);
    batch.update(letter(admin), superseded);
    batch.set(letter(admin, 'replacement'), {
      ...issued, id: 'replacement', supersedesId: 'letter', subject: 'Corrected appointment',
      referenceNumber: 'phase-e/LTR/2', sequenceNumber: 2,
    });
    batch.set(version(admin, 'replacement'), {
      ...snapshot, id: 'replacement__issued', letterId: 'replacement', subject: 'Corrected appointment',
      referenceNumber: 'phase-e/LTR/2',
    });
    batch.update(doc(admin, 'certificate_counters', 'phase-e__letter'), { nextSeq: 3, lastLetterId: 'replacement' });
    await assertSucceeds(batch.commit());
    const originalSnapshot = await assertSucceeds(getDoc(version(owner)));
    expect(originalSnapshot.data()?.referenceNumber).toBe('phase-e/LTR/1');
    expect((await assertSucceeds(getDoc(letter(owner)))).data()?.status).toBe('superseded');
  });
});

describe('v1 release stabilization', () => {
  const as = (uid: string) => testEnv.authenticatedContext(uid, { email_verified: true }).firestore();
  const pending = (slotId: string) => ({ slotId, status: 'pending', label: 'Officer' });
  const vote = (slot: ReturnType<typeof pending>, uid: string) =>
    ({ ...slot, status: 'approved', actorUid: uid, actorName: uid, actedAt: 'now' });

  it('uses the legacy active-session identity when protecting pointer transitions', async () => {
    const admin = as('admin1');
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'academic_sessions/legacy-term'), { id: 'legacy-term', status: 'active' });
      await setDoc(doc(db, 'academic_sessions/another-term'), { id: 'another-term', status: 'active' });
      await setDoc(doc(db, 'system_settings/active_session'), { activeSessionId: 'legacy-term', activeSessionLabel: 'Legacy term' });
    });
    const pointer = doc(admin, 'system_settings/active_session');
    await assertFails(setDoc(pointer, { sessionId: 'another-term', rolloverVersion: 2 }));
    await assertSucceeds(setDoc(pointer, { sessionId: 'legacy-term', rolloverVersion: 2 }));
  });

  it('requires independent joint report votes and a matching atomic immutable snapshot', async () => {
    const sec = as('sec1');
    const admin = as('admin1');
    const officer = as('mem1');
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'role_definitions/report-officer'), { status: 'active', permissions: { 'reports.approve': true } });
      await updateDoc(doc(db, 'members/mem1'), { customRoleId: 'report-officer' });
    });
    const reportRef = (db: typeof sec) => doc(db, 'institutional_reports/r1');
    const versionRef = (db: typeof sec) => doc(db, 'institutional_report_versions/r1_v1');
    const approvalSlots = [pending('slot_primary'), pending('slot_secondary')];
    const draft = {
      id: 'r1', referenceNumber: 'SMP/RPT/01', reportType: 'weekly_briefing', title: 'Briefing',
      visibility: 'all_members', status: 'draft', currentVersion: 1, revisionToken: 1,
      approvalMode: 'joint', approvalPolicyVersion: 1, approvalSlots, sections: [],
      createdByUid: 'sec1', createdAt: 'then', updatedAt: 'then',
    };
    await assertSucceeds(setDoc(reportRef(sec), draft));
    await assertFails(updateDoc(reportRef(sec), { approvalSlots: [vote(approvalSlots[0], 'sec1'), approvalSlots[1]], revisionToken: 2, updatedAt: 'now', status: 'under_review' }));
    const first = [vote(approvalSlots[0], 'admin1'), approvalSlots[1]];
    await assertSucceeds(updateDoc(reportRef(admin), { approvalSlots: first, revisionToken: 2, updatedAt: 'now', status: 'under_review' }));
    const final = (uid: string) => ({
      approvalSlots: [first[0], vote(approvalSlots[1], uid)], revisionToken: 3,
      status: 'finalized', approvedByUid: uid, approvedByName: uid, approvedAt: 'now', updatedAt: 'now',
    });
    const finalize = (db: typeof sec, uid: string, title = draft.title) => {
      const data = final(uid);
      const batch = writeBatch(db);
      batch.update(reportRef(db), data);
      batch.set(versionRef(db), {
        id: 'r1_v1', reportId: 'r1', referenceNumber: draft.referenceNumber, versionNumber: 1,
        reportType: draft.reportType, title, sessionId: null, sections: [], approvalSlots: data.approvalSlots,
        finalizedByUid: uid, finalizedByName: uid, finalizedAt: 'now', checksumSha256: 'a'.repeat(64),
      });
      return batch.commit();
    };
    await assertFails(finalize(admin, 'admin1'));
    await assertFails(updateDoc(reportRef(officer), final('mem1')));
    await assertFails(finalize(officer, 'mem1', 'Edited snapshot'));
    await assertSucceeds(finalize(officer, 'mem1'));
    await assertFails(updateDoc(versionRef(admin), { title: 'Rewritten' }));
    await assertFails(updateDoc(reportRef(admin), { status: 'archived', title: 'Rewritten' }));
  });

  it('keeps legacy report drafts from being finalized without a fresh approval slate', async () => {
    const admin = as('admin1');
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'institutional_reports/legacy'), {
        id: 'legacy', status: 'under_review', createdByUid: 'sec1', revisionToken: 2,
      });
    });
    await assertFails(updateDoc(doc(admin, 'institutional_reports/legacy'), { status: 'finalized' }));
  });
});


describe('Project-scoped task audit authorization', () => {
  it('allows scoped coordinators and rejects unauthorized task audits', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();

      await setDoc(doc(db, 'projects', 'audit_project'), {
        status: 'active',
        coordinatorUids: ['mem1'],
      });

      await setDoc(doc(db, 'projects', 'other_project'), {
        status: 'active',
        coordinatorUids: ['mem2'],
      });

      await setDoc(doc(db, 'projects', 'archived_project'), {
        status: 'archived',
        coordinatorUids: ['mem1'],
      });

      await setDoc(doc(db, 'tasks', 'audit_task'), {
        projectId: 'audit_project',
      });

      await setDoc(doc(db, 'tasks', 'other_task'), {
        projectId: 'other_project',
        projectCoordinatorUids: ['mem1'],
      });

      await setDoc(doc(db, 'tasks', 'archived_task'), {
        projectId: 'archived_project',
      });

      await setDoc(doc(db, 'tasks', 'orphan_task'), {
        projectId: 'missing_project',
      });
    });

    const coordinator = testEnv.authenticatedContext('mem1', {
      email: 'mem1@example.org',
      email_verified: true,
    }).firestore();

    const outsider = testEnv.authenticatedContext('mem2', {
      email: 'mem2@example.org',
      email_verified: true,
    }).firestore();

    const entry = {
      actorUid: 'mem1',
      actorRole: 'member',
      action: 'task.created',
      targetType: 'task',
      targetId: 'audit_task',
      createdAt: 'now',
      details: {},
    };

    const audit = (id: string) =>
      doc(coordinator, 'audit_logs', id);

    await assertSucceeds(setDoc(audit('scoped_create'), entry));

    await assertSucceeds(setDoc(audit('scoped_update'), {
      ...entry,
      action: 'task.updated',
    }));

    for (const targetId of [
      'other_task',
      'archived_task',
      'orphan_task',
      'missing_task',
      'task1',
    ]) {
      await assertFails(setDoc(audit('denied_' + targetId), {
        ...entry,
        targetId,
      }));
    }

    await assertFails(setDoc(audit('wrong_type'), {
      ...entry,
      targetType: 'project',
    }));

    await assertFails(setDoc(audit('forged_uid'), {
      ...entry,
      actorUid: 'mem2',
    }));

    await assertFails(setDoc(audit('forged_role'), {
      ...entry,
      actorRole: 'super_admin',
    }));

    await assertFails(setDoc(
      doc(outsider, 'audit_logs', 'outsider'),
      { ...entry, actorUid: 'mem2' }
    ));

    await assertFails(updateDoc(audit('scoped_create'), {
      action: 'task.updated',
    }));

    await assertFails(deleteDoc(audit('scoped_create')));

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(
        doc(ctx.firestore(), 'projects', 'audit_project'),
        { coordinatorUids: ['mem2'] }
      );
    });

    await assertFails(setDoc(audit('revoked_coordinator'), entry));

    // Verify academic-session archival restrictions.
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();

      await setDoc(doc(db, 'academic_sessions', 'audit_session'), {
        status: 'active',
      });

      await updateDoc(doc(db, 'projects', 'audit_project'), {
        coordinatorUids: ['mem1'],
        sessionId: 'audit_session',
      });

      await setDoc(doc(db, 'projects', 'independent_audit_project'), {
        status: 'active',
        coordinatorUids: ['mem1'],
      });

      await setDoc(doc(db, 'tasks', 'direct_session_task'), {
        projectId: 'independent_audit_project',
        sessionId: 'audit_session',
      });

      await setDoc(doc(db, 'tasks', 'unaffected_audit_task'), {
        projectId: 'independent_audit_project',
      });
    });

    await assertSucceeds(setDoc(audit('active_project_session'), entry));

    await assertSucceeds(setDoc(audit('active_direct_session'), {
      ...entry,
      targetId: 'direct_session_task',
    }));

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(
        doc(ctx.firestore(), 'academic_sessions', 'audit_session'),
        { status: 'archived' }
      );
    });

    for (const action of ['task.created', 'task.updated']) {
      await assertFails(setDoc(audit('archived_project_' + action), {
        ...entry,
        action,
      }));

      await assertFails(setDoc(audit('archived_direct_' + action), {
        ...entry,
        action,
        targetId: 'direct_session_task',
      }));

      await assertSucceeds(setDoc(audit('unaffected_' + action), {
        ...entry,
        action,
        targetId: 'unaffected_audit_task',
      }));
    }

  });
});


describe('Published meeting-minutes notification audience', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'meetings', 'mtg_public_minutes'), {
        id: 'mtg_public_minutes',
        status: 'finalized',
        minutesStatus: 'finalized',
        visibility: 'participants_only',
        invitedUids: ['mem1'],
      });
      await setDoc(doc(db, 'meeting_minutes', 'mtg_public_minutes'), {
        id: 'mtg_public_minutes',
        meetingId: 'mtg_public_minutes',
        status: 'finalized',
        publishedToAudience: true,
      });
    });
  });

  it('allows staff to notify an invited active member only after minutes are finalized and published', async () => {
    const secDb = testEnv.authenticatedContext('sec1').firestore();
    const notification = {
      recipientUid: 'mem1',
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      actorUid: 'sec1',
      title: 'Minutes Finalized',
      body: 'Published minutes are available.',
      actionRoute: '/meetings/mtg_public_minutes',
      read: false,
      archived: false,
      createdAt: 't1',
      sourceType: 'meeting',
      sourceId: 'mtg_public_minutes',
    };
    await assertSucceeds(setDoc(doc(secDb, 'notifications', 'minutes_notice_valid'), notification));
  });

  it('rejects notifications to non-invited members for a restricted meeting', async () => {
    const secDb = testEnv.authenticatedContext('sec1').firestore();
    await assertFails(setDoc(doc(secDb, 'notifications', 'minutes_notice_outsider'), {
      recipientUid: 'mem2',
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      actorUid: 'sec1',
      title: 'Minutes Finalized',
      body: 'Published minutes are available.',
      actionRoute: '/meetings/mtg_public_minutes',
      read: false,
      archived: false,
      createdAt: 't1',
      sourceType: 'meeting',
      sourceId: 'mtg_public_minutes',
    }));
  });

  it('rejects notices for unpublished minutes and rejects member senders', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'meeting_minutes', 'mtg_public_minutes'), {
        publishedToAudience: false,
      });
    });
    const secDb = testEnv.authenticatedContext('sec1').firestore();
    await assertFails(setDoc(doc(secDb, 'notifications', 'minutes_notice_unpublished'), {
      recipientUid: 'mem1',
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      actorUid: 'sec1',
      title: 'Minutes Finalized',
      body: 'Not published.',
      actionRoute: '/meetings/mtg_public_minutes',
      read: false,
      archived: false,
      createdAt: 't1',
      sourceType: 'meeting',
      sourceId: 'mtg_public_minutes',
    }));
    const memberDb = testEnv.authenticatedContext('mem1').firestore();
    await assertFails(setDoc(doc(memberDb, 'notifications', 'minutes_notice_forged'), {
      recipientUid: 'mem1',
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      actorUid: 'mem1',
      title: 'Forged notice',
      body: 'Not allowed.',
      actionRoute: '/meetings/mtg_public_minutes',
      read: false,
      archived: false,
      createdAt: 't1',
      sourceType: 'meeting',
      sourceId: 'mtg_public_minutes',
    }));
  });
});
