import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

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
    });

    await setDoc(doc(db, 'members', 'admin1'), makeMember('admin1', 'super_admin', 'admin1@example.org'));
    await setDoc(doc(db, 'members', 'sec1'), makeMember('sec1', 'secretary', 'sec1@example.org'));
    await setDoc(doc(db, 'members', 'mem1'), makeMember('mem1', 'member', 'mem1@example.org'));
    await setDoc(doc(db, 'members', 'mem2'), makeMember('mem2', 'member', 'mem2@example.org'));
    await setDoc(doc(db, 'members', 'susp1'), makeMember('susp1', 'member', 'susp1@example.org', 'suspended'));
    // Legacy record containing root-level phone to verify non-destructive backward compatibility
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

describe('1. Unauthorized Registration, Access & Enrollment Controls', () => {
  it('denies all reads and writes to unauthenticated callers', async () => {
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'members', 'mem1')));
    await assertFails(getDoc(doc(unauthDb, 'system_settings', 'portal_config')));
    await assertFails(setDoc(doc(unauthDb, 'enrollment_requests', 'anon'), { uid: 'anon', status: 'pending' }));
  });

  it('blocks uninvited/unapproved callers from self-registering or reading portal collections in invite_only mode', async () => {
    const newcomerDb = testEnv
      .authenticatedContext('newcomer1', { email: 'newcomer@example.org', email_verified: true })
      .firestore();

    await assertFails(setDoc(doc(newcomerDb, 'members', 'newcomer1'), makeMember('newcomer1', 'member', 'newcomer@example.org')));
    await assertFails(getDoc(doc(newcomerDb, 'members', 'mem1')));
    await assertFails(getDoc(doc(newcomerDb, 'tasks', 'task1')));
    // portal_config is readable so client UI can detect invite_only gate cleanly
    await assertSucceeds(getDoc(doc(newcomerDb, 'system_settings', 'portal_config')));
  });

  it('allows uninvited user to submit an enrollment_request and allows staff to approve it', async () => {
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

describe('2. Invitation Reuse & Privilege Escalation Prevention', () => {
  it('allows invited member to claim invite strictly once and rejects replay by another UID', async () => {
    const invitedDb = testEnv.authenticatedContext('invUid1', { email: 'invited@example.org', email_verified: true }).firestore();
    await assertSucceeds(setDoc(doc(invitedDb, 'members', 'invUid1'), makeMember('invUid1', 'member', 'invited@example.org')));
    await assertSucceeds(updateDoc(doc(invitedDb, 'member_invites', 'invited@example.org'), { claimedByUid: 'invUid1', claimedAt: 'now' }));

    const replayDb = testEnv.authenticatedContext('invUid2', { email: 'invited@example.org', email_verified: true }).firestore();
    await assertFails(updateDoc(doc(replayDb, 'member_invites', 'invited@example.org'), { claimedByUid: 'invUid2', claimedAt: 'later' }));
    await assertFails(setDoc(doc(replayDb, 'members', 'invUid2'), makeMember('invUid2', 'member', 'invited@example.org')));
  });

  it('prevents secretaries from creating privileged invites', async () => {
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(secDb, 'member_invites', 'escalate@example.org'), {
        email: 'escalate@example.org',
        name: 'Escalate',
        role: 'secretary',
        designation: 'Secretary',
        invitedByUid: 'sec1',
      }),
    );
  });
});

describe('3. Super Admin Succession, Bootstrap Lock & Last-Admin Protection', () => {
  it('allows bootstrap Super Admin claim only once for verified email', async () => {
    const unverifiedBoot = testEnv
      .authenticatedContext('boot1', { email: 'official-society@example.org', email_verified: false })
      .firestore();
    await assertFails(setDoc(doc(unverifiedBoot, 'members', 'boot1'), makeMember('boot1', 'super_admin', 'official-society@example.org')));

    const verifiedBoot = testEnv
      .authenticatedContext('boot1', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    await assertSucceeds(setDoc(doc(verifiedBoot, 'members', 'boot1'), makeMember('boot1', 'super_admin', 'official-society@example.org')));
    await assertSucceeds(updateDoc(doc(verifiedBoot, 'system_settings', 'bootstrap'), { claimedByUid: 'boot1', claimedAt: 'now', updatedAt: 'now' }));

    const hijackerDb = testEnv
      .authenticatedContext('boot2', { email: 'official-society@example.org', email_verified: true })
      .firestore();
    await assertFails(setDoc(doc(hijackerDb, 'members', 'boot2'), makeMember('boot2', 'super_admin', 'official-society@example.org')));
  });

  it('supports verified Super Admin succession while preventing member deletions and self-escalation', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'admin1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

    // Non-super-admin cannot self-promote or delete member records
    await assertFails(updateDoc(doc(mem1Db, 'members', 'mem1'), { role: 'super_admin' }));
    await assertFails(deleteDoc(doc(admin1Db, 'members', 'admin1')));

    // Succession step 1: promote incoming verified active member first
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'mem1'), { role: 'super_admin', updatedAt: 'now' }));
    // Succession step 2: outgoing super_admin updates bootstrap lock
    await assertSucceeds(
      updateDoc(doc(admin1Db, 'system_settings', 'bootstrap'), {
        superAdminEmail: 'mem1@example.org',
        claimedByUid: 'mem1',
        updatedAt: 'now',
      }),
    );
    // Succession step 3: outgoing super_admin can step down cleanly
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'admin1'), { role: 'secretary', updatedAt: 'now' }));
  });
});

describe('4. Revocation of Outgoing Secretary Privileges', () => {
  it('immediately revokes secretary write/review privileges upon demotion even with a stale token claim', async () => {
    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'admin1@example.org', email_verified: true }).firestore();
    await assertSucceeds(updateDoc(doc(admin1Db, 'members', 'sec1'), { role: 'member', updatedAt: 'now' }));

    // Simulate sec1 still holding an unrefreshed JWT claim { role: 'secretary' }
    const staleSecDb = testEnv
      .authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true, role: 'secretary' })
      .firestore();

    await assertFails(
      setDoc(doc(staleSecDb, 'tasks', 'task_new'), {
        title: 'Unauthorized Task',
        description: 'Should fail',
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
});

describe('5. Private Member PII Protection & Legacy Compatibility', () => {
  it('protects members/{uid}/private/contact from peers while preserving legacy member compatibility', async () => {
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
    const mem2Db = testEnv.authenticatedContext('mem2', { email: 'mem2@example.org', email_verified: true }).firestore();
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const legacyDb = testEnv.authenticatedContext('legacy1', { email: 'legacy1@example.org', email_verified: true }).firestore();

    await assertSucceeds(getDoc(doc(mem1Db, 'members', 'mem1', 'private', 'contact')));
    await assertSucceeds(getDoc(doc(secDb, 'members', 'mem1', 'private', 'contact')));
    await assertFails(getDoc(doc(mem2Db, 'members', 'mem1', 'private', 'contact')));

    await assertSucceeds(setDoc(doc(mem1Db, 'members', 'mem1', 'private', 'contact'), { phone: '+91-8888888888' }));
    await assertFails(updateDoc(doc(mem1Db, 'members', 'mem1'), { phone: '+91-8888888888' }));

    // Existing legacy doc with phone remains readable & self-updatable on allowed fields without migration
    await assertSucceeds(getDoc(doc(mem1Db, 'members', 'legacy1')));
    await assertSucceeds(updateDoc(doc(legacyDb, 'members', 'legacy1'), { bio: 'Editorial Fellow', updatedAt: 'now' }));
  });
});

describe('6. Cross-Member Task Modification & Credit Ledger Enforcement', () => {
  it('restricts assigneeStates updates strictly to caller UID and blocks modifying approved tasks', async () => {
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();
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
  });

  it('enforces credit caps, non-deduction, actor accuracy, and deterministic task reward IDs', async () => {
    const secDb = testEnv.authenticatedContext('sec1', { email: 'sec1@example.org', email_verified: true }).firestore();
    const mem1Db = testEnv.authenticatedContext('mem1', { email: 'mem1@example.org', email_verified: true }).firestore();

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
});

describe('7. Notifications, Audit Log Integrity & Suspended Accounts', () => {
  it('blocks suspended accounts and enforces strict notification and audit_log rules', async () => {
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

    const admin1Db = testEnv.authenticatedContext('admin1', { email: 'admin1@example.org', email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(admin1Db, 'audit_logs', 'log_valid')));
    await assertFails(getDoc(doc(mem1Db, 'audit_logs', 'log_valid')));
  });
});
