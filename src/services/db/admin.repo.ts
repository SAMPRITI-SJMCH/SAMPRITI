import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  AuditLogEntry,
  BootstrapConfigInfo,
  CreditPolicySettings,
  PortalConfigSettings,
  SuperAdminSuccessionRecord,
} from '@/types/domain';

export const DEFAULT_CREDIT_POLICY: CreditPolicySettings = {
  secretaryMaxAwardPerAction: 50,
  defaultLowPriorityCredits: 10,
  defaultMediumPriorityCredits: 20,
  defaultHighPriorityCredits: 35,
  defaultUrgentPriorityCredits: 50,
  deadlineReminderHoursBefore: 24,
  achievementMilestones: [
    {
      badgeCode: 'first_contribution',
      title: 'Inaugural Contributor',
      description: 'Completed and gained approval for your first SAMPRITI task.',
      minCompletedTasks: 1,
    },
    {
      badgeCode: 'editorial_fellow',
      title: 'Editorial Fellow',
      description: 'Earned 100 verified SAMPRITI contribution credits.',
      minCredits: 100,
    },
    {
      badgeCode: 'society_pillar',
      title: 'Pillar of SAMPRITI',
      description: 'Completed 10 verified tasks for the Journal Society.',
      minCompletedTasks: 10,
    },
    {
      badgeCode: 'laureate_scribe',
      title: 'Laureate Scribe',
      description: 'Accumulated 300+ verified contribution credits.',
      minCredits: 300,
    },
  ],
};

export const DEFAULT_PORTAL_CONFIG: PortalConfigSettings = {
  societyName: 'SAMPRITI – Journal Society',
  institutionName: 'Shri Jagannath Medical College and Hospital, Puri',
  academicCycle: '2026–2027',
  registrationMode: 'invite_only',
  allowSelfProfileEdit: true,
  enablePushNotifications: true,
};

export function subscribeAuditLogs(
  onData: (logs: AuditLogEntry[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.AUDIT_LOGS), orderBy('createdAt', 'desc'), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            actorUid: String(data.actorUid || ''),
            actorEmail: data.actorEmail ? String(data.actorEmail) : undefined,
            actorRole: (data.actorRole as AuditLogEntry['actorRole']) || 'super_admin',
            action: String(data.action || ''),
            targetType: (data.targetType as AuditLogEntry['targetType']) || 'settings',
            targetId: String(data.targetId || ''),
            details: (data.details as Record<string, unknown>) || {},
            createdAt: toIsoString(data.createdAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeSystemSettings(
  onData: (settings: { creditPolicy: CreditPolicySettings; portalConfig: PortalConfigSettings }) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  let creditPolicy = DEFAULT_CREDIT_POLICY;
  let portalConfig = DEFAULT_PORTAL_CONFIG;

  const emit = () => onData({ creditPolicy, portalConfig });

  const unsubPolicy = onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'credit_policy'),
    (snap) => {
      if (snap.exists()) {
        creditPolicy = { ...DEFAULT_CREDIT_POLICY, ...(snap.data() as Partial<CreditPolicySettings>) };
      }
      emit();
    },
    (err) => onError?.(err),
  );

  const unsubPortal = onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'portal_config'),
    (snap) => {
      if (snap.exists()) {
        portalConfig = { ...DEFAULT_PORTAL_CONFIG, ...(snap.data() as Partial<PortalConfigSettings>) };
      }
      emit();
    },
    (err) => onError?.(err),
  );

  return () => {
    unsubPolicy();
    unsubPortal();
  };
}

export function subscribeBootstrapInfo(
  onData: (info: BootstrapConfigInfo | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'bootstrap'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onData({
        superAdminEmail: data.superAdminEmail ? String(data.superAdminEmail) : undefined,
        claimedByUid: data.claimedByUid ? String(data.claimedByUid) : undefined,
        bootstrapLocked: Boolean(data.bootstrapLocked),
        transferredFromUid: data.transferredFromUid ? String(data.transferredFromUid) : undefined,
        claimedAt: data.claimedAt ? toIsoString(data.claimedAt) : undefined,
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
      });
    },
    (err) => onError?.(err),
  );
}

export function subscribeSuccessionRecord(
  onData: (record: SuperAdminSuccessionRecord | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'succession'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onData({
        incomingUid: String(data.incomingUid || ''),
        incomingEmail: String(data.incomingEmail || ''),
        outgoingUid: String(data.outgoingUid || ''),
        demoteOutgoingTo:
          (data.demoteOutgoingTo as SuperAdminSuccessionRecord['demoteOutgoingTo']) || 'keep',
        status: (data.status as SuperAdminSuccessionRecord['status']) || 'cancelled',
        nominatedAt: toIsoString(data.nominatedAt),
        expiresAtMs: Number(data.expiresAtMs || 0),
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
        acceptedByUid: data.acceptedByUid ? String(data.acceptedByUid) : undefined,
        acceptedAt: data.acceptedAt ? toIsoString(data.acceptedAt) : undefined,
        cancelledByUid: data.cancelledByUid ? String(data.cancelledByUid) : undefined,
        cancelledAt: data.cancelledAt ? toIsoString(data.cancelledAt) : undefined,
      });
    },
    (err) => onError?.(err),
  );
}
