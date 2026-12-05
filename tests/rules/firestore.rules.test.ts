import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { DEFAULT_PUBLISHED_CONFIG, createInitialDraftFromPublished } from '../../src/config/defaultPortalConfig';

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
});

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
    await assertSucceeds(setDoc(doc(secDb, 'members', 'newcomer1'), makeMember('newcomer1', 'member', 'newcomer@example.org')));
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
    await assertSucceeds(setDoc(doc(invitedDb, 'members', 'invUid1'), makeMember('invUid1', 'member', 'invited@example.org')));
    await assertSucceeds(updateDoc(doc(invitedDb, 'member_invites', 'invited@example.org'), { claimedByUid: 'invUid1', claimedAt: 'now' }));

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
    await assertSucceeds(setDoc(doc(openUserDb, 'members', 'openUser1'), makeMember('openUser1', 'member', 'openuser@example.org')));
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
    await assertSucceeds(
      setDoc(doc(secDb, 'credit_transactions', 'task_task1_mem1'), {
        memberUid: 'mem1',
        type: 'task_reward',
        taskId: 'task1',
        amount: 30,
        issuedByUid: 'sec1',
        issuedByRole: 'secretary',
      }),
    );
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

    // Historical credit ledger entry created under '2026-2027'
    await assertSucceeds(
      setDoc(doc(admin1Db, 'credit_transactions', 'hist_tx_26'), {
        memberUid: 'mem1',
        type: 'event_contribution',
        amount: 60,
        sessionId: '2026-2027',
        issuedByUid: 'admin1',
        issuedByRole: 'super_admin',
      }),
    );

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

    // Prepare peer submission by mem2 on task1 (mem2 and mem1 are both assigned)
    await assertSucceeds(
      setDoc(doc(mem2Db, 'task_submissions', 'sub_mem2'), {
        taskId: 'task1',
        memberUid: 'mem2',
        status: 'submitted',
        summary: 'Submitted proofed copy',
      }),
    );

    // mem1 (Proofreading Lead) CANNOT create events because events.manage == false
    await assertFails(
      setDoc(doc(mem1Db, 'events', 'unauth_evt'), {
        title: 'Unauthorized Event',
        status: 'upcoming',
      }),
    );

    // mem1 CAN review mem2's submission and award deterministic task_reward credit within cap
    await assertSucceeds(
      updateDoc(doc(mem1Db, 'task_submissions', 'sub_mem2'), {
        status: 'approved',
        reviewedByUid: 'mem1',
        creditsAwarded: 20,
      }),
    );
    await assertSucceeds(
      setDoc(doc(mem1Db, 'credit_transactions', 'task_task1_mem2'), {
        memberUid: 'mem2',
        type: 'task_reward',
        taskId: 'task1',
        amount: 20,
        issuedByUid: 'mem1',
        issuedByRole: 'member',
      }),
    );

    // Duplicate credit award for the same task & member is rejected by already-existing deterministic ID or cap rules
    await assertFails(
      setDoc(doc(mem1Db, 'credit_transactions', 'task_task1_mem2_dup'), {
        memberUid: 'mem2',
        type: 'task_reward',
        taskId: 'task1',
        amount: 20,
        issuedByUid: 'mem1',
        issuedByRole: 'member',
      }),
    );

    // Prepare second submission by mem2 before role archival
    await assertSucceeds(
      setDoc(doc(mem2Db, 'task_submissions', 'sub_mem2_second'), {
        taskId: 'task1',
        memberUid: 'mem2',
        status: 'submitted',
        summary: 'Second submission',
      }),
    );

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

    // Super Admin publishes workflow_versions/journal_v0001 atomically with workflow_templates/journal
    const wfBatch = writeBatch(admin1Db);
    wfBatch.set(doc(admin1Db, 'workflow_templates', 'journal'), {
      id: 'journal',
      name: 'Journal Publication',
      status: 'published',
      latestVersionNumber: 1,
      latestPublishedVersionId: 'journal_v0001',
      draft: { name: 'Journal Publication' },
    });
    wfBatch.set(doc(admin1Db, 'workflow_versions', 'journal_v0001'), {
      templateId: 'journal',
      templateName: 'Journal Publication',
      versionNumber: 1,
      publishedByUid: 'admin1',
      definition: { name: 'Journal Publication' },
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

    await assertSucceeds(
      setDoc(doc(admin1Db, 'tasks', 'wf_task_1'), {
        title: 'Peer Review Manuscript',
        assignedTo: ['mem1', 'sec1'],
        creditValue: 25,
        workflowTemplateId: 'journal',
        workflowVersionId: 'journal_v0001',
        workflowVersionNumber: 1,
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

    // Secretary CANNOT self-approve their own submission (reviewer isolation)
    await assertSucceeds(
      setDoc(doc(secDb, 'task_submissions', 'sub_sec1'), {
        taskId: 'wf_task_1',
        memberUid: 'sec1',
        status: 'submitted',
        summary: 'Secretary manuscript draft',
      }),
    );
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
    await assertFails(
      setDoc(doc(mem1Db, 'task_submissions', 'sub_after_archive'), {
        taskId: 'wf_task_1',
        memberUid: 'mem1',
        status: 'submitted',
        summary: 'Late submission to archived term',
      }),
    );
    await assertFails(
      updateDoc(doc(admin1Db, 'tasks', 'wf_task_1'), {
        title: 'Retroactive Edit After Archive',
      }),
    );
  });
});
