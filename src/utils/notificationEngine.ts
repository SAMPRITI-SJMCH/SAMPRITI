import type {
  AnnouncementAcknowledgement,
  CreditTransaction,
  MemberNotificationPreferences,
  MemberProfile,
  NotificationCategory,
  NotificationPriority,
  NotificationType,
  PortalActivityItem,
  PortalNotification,
  ProjectMilestone,
  ProjectUpdate,
  ProjectUpdateVisibility,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyProject,
  SocietyTask,
  TaskSubmission,
} from '../types/domain';
import type { EffectivePermissionMap } from '../config/permissionCatalog';
import { formatDisplayDate } from './dateFormat';

export const DEFAULT_NOTIFICATION_PREFS: MemberNotificationPreferences = {
  taskUpdates: true,
  projectDiscussions: true,
  mentions: true,
  eventUpdates: true,
  creditUpdates: true,
  generalAnnouncements: true,
};

export function resolveNotificationPrefs(
  prefs?: Partial<MemberNotificationPreferences> | null,
): MemberNotificationPreferences {
  return {
    taskUpdates: prefs?.taskUpdates !== false,
    projectDiscussions: prefs?.projectDiscussions !== false,
    mentions: prefs?.mentions !== false,
    eventUpdates: prefs?.eventUpdates !== false,
    creditUpdates: prefs?.creditUpdates !== false,
    generalAnnouncements: prefs?.generalAnnouncements !== false,
    updatedAt: prefs?.updatedAt,
  };
}

const ALLOWED_INTERNAL_PREFIXES = new Set([
  '',
  'my-work',
  'reviews',
  'events',
  'tasks',
  'projects',
  'members',
  'profile',
  'credits',
  'leaderboard',
  'announcements',
  'notifications',
  'calendar',
  'admin',
  'website-preview',
]);

/**
 * Validates and sanitizes internal application navigation routes, rejecting protocol-relative URLs (`//...`),
 * backslashes (`/\...`), external origins, unsafe schemes, path traversal (`..`), control characters, and unknown prefixes.
 */
export function sanitizeInternalRoute(rawRoute: unknown, fallback = '/'): string {
  if (typeof rawRoute !== 'string') return fallback;
  const trimmed = rawRoute.trim();
  if (!trimmed || !trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\x00-\x1f\s\\]/.test(trimmed)) return fallback;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('..') ||
    lower.includes('%2f') ||
    lower.includes('%5c') ||
    lower.includes('javascript:') ||
    lower.includes('data:') ||
    lower.includes('@')
  ) {
    return fallback;
  }
  const [pathOnly, queryPart] = trimmed.split('?');
  if (queryPart && !/^[a-zA-Z0-9_=&.-]+$/.test(queryPart)) return fallback;
  if (pathOnly === '/') return trimmed;
  if (!/^\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/.test(pathOnly)) return fallback;
  const firstSegment = pathOnly.slice(1).split('/')[0] || '';
  if (!ALLOWED_INTERNAL_PREFIXES.has(firstSegment)) return fallback;
  return trimmed;
}

/**
 * Validates optional external meeting links (`https://` only) or internal routes.
 */
export function sanitizeMeetingUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) {
    const clean = sanitizeInternalRoute(trimmed, '');
    return clean || undefined;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' && parsed.hostname) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function inferNotificationCategory(
  type: NotificationType | string,
  explicitCategory?: NotificationCategory,
): NotificationCategory {
  if (explicitCategory) return explicitCategory;
  switch (type) {
    case 'mention':
      return 'mentions';
    case 'announcement':
    case 'announcement_required':
      return 'announcements';
    case 'event_update':
    case 'competition_result':
    case 'calendar_reminder':
    case 'schedule_updated':
    case 'schedule_cancelled':
    case 'schedule_invited':
      return 'events';
    case 'reminder_due':
      return 'tasks';
    case 'credit_adjusted':
      return 'credits';
    case 'role_changed':
    case 'governance':
      return 'administration';
    case 'submission_received':
    case 'submission_under_review':
    case 'submission_approved':
    case 'submission_revision':
    case 'submission_rejected':
    case 'review_requested':
    case 'review_reassigned':
    case 'review_escalated':
      return 'reviews';
    case 'project_created':
    case 'project_status_changed':
    case 'project_milestone_completed':
    case 'project_team_assigned':
    case 'project_blocker':
    case 'project_announcement':
    case 'project_completed':
      return 'projects';
    default:
      return 'tasks';
  }
}

export function inferNotificationPriority(
  n: Pick<PortalNotification, 'type' | 'priority' | 'isMandatory'>,
): NotificationPriority {
  if (n.priority) return n.priority;
  if (
    n.isMandatory ||
    n.type === 'announcement_required' ||
    n.type === 'task_overdue' ||
    n.type === 'review_escalated' ||
    n.type === 'submission_revision' ||
    n.type === 'project_blocker' ||
    n.type === 'governance' ||
    n.type === 'role_changed'
  ) {
    return 'urgent';
  }
  if (
    n.type === 'task_assigned' ||
    n.type === 'task_reassigned' ||
    n.type === 'deadline_reminder' ||
    n.type === 'deadline_changed' ||
    n.type === 'review_requested' ||
    n.type === 'submission_received' ||
    n.type === 'mention' ||
    n.type === 'project_announcement' ||
    n.type === 'schedule_updated' ||
    n.type === 'schedule_cancelled' ||
    n.type === 'schedule_invited' ||
    n.type === 'reminder_due'
  ) {
    return 'high';
  }
  return 'normal';
}

export function isMandatoryNotification(n: Pick<PortalNotification, 'type' | 'isMandatory'>): boolean {
  if (n.isMandatory) return true;
  return (
    n.type === 'announcement_required' ||
    n.type === 'role_changed' ||
    n.type === 'governance' ||
    n.type === 'submission_revision' ||
    n.type === 'review_escalated'
  );
}

/**
 * Checks whether a persisted or derived notification should be surfaced given member opt-out preferences.
 * Mandatory security, governance, revision-required, review-escalation, and required-acknowledgement notices
 * remain enabled regardless of optional category preferences.
 */
export function notificationMatchesPreferences(
  notification: PortalNotification,
  prefs?: Partial<MemberNotificationPreferences> | null,
): boolean {
  if (isMandatoryNotification(notification)) return true;
  const resolved = resolveNotificationPrefs(prefs);
  const category = inferNotificationCategory(notification.type, notification.category);
  if (category === 'mentions') return resolved.mentions;
  if (category === 'events') return resolved.eventUpdates;
  if (category === 'credits') return resolved.creditUpdates;
  if (category === 'announcements') return resolved.generalAnnouncements;
  if (category === 'projects') return resolved.projectDiscussions;
  if (category === 'tasks') return resolved.taskUpdates;
  return true;
}

export type ChronologicalBucket =
  | 'Today'
  | 'Yesterday'
  | 'Earlier This Week'
  | 'Earlier This Month'
  | 'Older';

export const CHRONOLOGICAL_BUCKET_ORDER: ChronologicalBucket[] = [
  'Today',
  'Yesterday',
  'Earlier This Week',
  'Earlier This Month',
  'Older',
];

export function getChronologicalBucket(isoDate: string, now = new Date()): ChronologicalBucket {
  const target = new Date(isoDate);
  if (Number.isNaN(target.getTime())) return 'Older';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const diffDays = Math.floor((startOfToday - startOfTarget) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return 'Earlier This Week';
  if (target.getFullYear() === now.getFullYear() && target.getMonth() === now.getMonth()) {
    return 'Earlier This Month';
  }
  return 'Older';
}

export function groupNotificationsChronologically(
  items: PortalNotification[],
  now = new Date(),
): Array<{ bucket: ChronologicalBucket; items: PortalNotification[] }> {
  const buckets = new Map<ChronologicalBucket, PortalNotification[]>();
  for (const key of CHRONOLOGICAL_BUCKET_ORDER) buckets.set(key, []);
  for (const item of items) {
    const b = getChronologicalBucket(item.createdAt, now);
    buckets.get(b)!.push(item);
  }
  return CHRONOLOGICAL_BUCKET_ORDER.map((bucket) => ({
    bucket,
    items: buckets.get(bucket)!,
  })).filter((entry) => entry.items.length > 0);
}

/**
 * Generates deterministic notification document IDs for idempotent Spark batch dispatches.
 */
export function buildDeterministicNotificationDocId(dedupeKey: string, recipientUid: string): string {
  const cleanKey = dedupeKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72);
  const cleanUid = recipientUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  return `n_${cleanKey}_${cleanUid}`;
}

/**
 * Computes Spark Tier-2 live derived notifications (due soon, overdue, pending escalated reviews,
 * and unacknowledged mandatory announcements) without extra Firestore writes or duplicate noise.
 */
export function buildDerivedNotifications(params: {
  uid: string;
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  announcements: SocietyAnnouncement[];
  acknowledgements: AnnouncementAcknowledgement[];
  isStaffReviewer: boolean;
  now?: Date;
}): PortalNotification[] {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const derived: PortalNotification[] = [];

  for (const task of params.tasks) {
    if (!task.assignedTo.includes(params.uid)) continue;
    const state = task.assigneeStates[params.uid];
    const st = state?.status || 'assigned';
    if (st === 'approved' || st === 'submitted' || st === 'under_review' || st === 'rejected') continue;
    const dueMs = new Date(task.deadline).getTime();
    if (Number.isNaN(dueMs)) continue;
    const hoursLeft = (dueMs - nowMs) / (60 * 60 * 1000);
    if (hoursLeft < 0) {
      derived.push({
        id: `derived_overdue_${task.id}`,
        recipientUid: params.uid,
        type: 'task_overdue',
        category: 'tasks',
        priority: 'urgent',
        title: `Overdue Task: ${task.title}`,
        body: `Deadline ${formatDisplayDate(task.deadline)} has passed. Submit deliverable or notify your team leader.`,
        actionRoute: task.projectId ? `/projects/${task.projectId}` : '/my-work',
        read: false,
        derived: true,
        isMandatory: true,
        sourceType: 'task',
        sourceId: task.id,
        createdAt: task.deadline,
      });
    } else if (hoursLeft <= 48) {
      derived.push({
        id: `derived_due_soon_${task.id}`,
        recipientUid: params.uid,
        type: 'deadline_reminder',
        category: 'tasks',
        priority: 'high',
        title: `Due Soon: ${task.title}`,
        body: `Due ${formatDisplayDate(task.deadline)} (${Math.max(1, Math.round(hoursLeft))}h remaining).`,
        actionRoute: task.projectId ? `/projects/${task.projectId}` : '/my-work',
        read: false,
        derived: true,
        sourceType: 'task',
        sourceId: task.id,
        createdAt: now.toISOString(),
      });
    }
  }

  for (const sub of params.submissions) {
    if (sub.memberUid === params.uid) continue;
    if (sub.status !== 'submitted' && sub.status !== 'under_review') continue;
    const isTaskScopedReviewer =
      Array.isArray(sub.taskReviewerUids) && sub.taskReviewerUids.length > 0
        ? sub.taskReviewerUids.includes(params.uid)
        : params.isStaffReviewer;
    if (!isTaskScopedReviewer) continue;
    const subMs = new Date(sub.submittedAt || '').getTime();
    if (Number.isNaN(subMs)) continue;
    const ageHours = (nowMs - subMs) / (60 * 60 * 1000);
    if (ageHours >= 72) {
      derived.push({
        id: `derived_review_escalated_${sub.id}`,
        recipientUid: params.uid,
        type: 'review_escalated',
        category: 'reviews',
        priority: 'urgent',
        title: `Aged Review Pending (${Math.floor(ageHours / 24)}d): ${sub.memberName}`,
        body: `Submission awaiting review since ${formatDisplayDate(sub.submittedAt)}.`,
        actionRoute: '/reviews',
        read: false,
        derived: true,
        isMandatory: true,
        sourceType: 'submission',
        sourceId: sub.id,
        createdAt: sub.submittedAt,
      });
    }
  }

  const ackedSet = new Set(
    params.acknowledgements
      .filter((a) => a.uid === params.uid)
      .map((a) => `${a.announcementId}_v${a.announcementVersion}`),
  );
  for (const ann of params.announcements) {
    if (!ann.requireAcknowledgement) continue;
    const ver = ann.announcementVersion || 1;
    if (ackedSet.has(`${ann.id}_v${ver}`)) continue;
    derived.push({
      id: `derived_ack_${ann.id}_v${ver}`,
      recipientUid: params.uid,
      type: 'announcement_required',
      category: 'announcements',
      priority: ann.priority === 'urgent' ? 'urgent' : 'high',
      title: `Acknowledgement Required: ${ann.title}`,
      body: ann.acknowledgementDeadline
        ? `Please review and acknowledge by ${formatDisplayDate(ann.acknowledgementDeadline)}.`
        : 'Please review this notice and record your explicit acknowledgement.',
      actionRoute: '/announcements',
      read: false,
      derived: true,
      isMandatory: true,
      sourceType: 'announcement',
      sourceId: ann.id,
      createdAt: ann.publishedAt,
    });
  }

  return derived.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Returns ONLY active members eligible to be @mentioned inside a project update for the active visibility.
 * Enforces coordinator/leader isolation when visibility == 'coordinators_and_leaders'.
 */
export function getEligibleMentionMembers(
  project: SocietyProject,
  members: MemberProfile[],
  visibility: ProjectUpdateVisibility,
  excludeUid?: string,
): MemberProfile[] {
  const allowedSet =
    visibility === 'coordinators_and_leaders'
      ? new Set([...(project.coordinatorUids || []), ...(project.leaderUids || [])])
      : new Set(project.participantMemberUids || []);

  return members
    .filter((m) => m.status === 'active' && m.uid !== excludeUid && allowedSet.has(m.uid))
    .sort((a, b) => (a.preferredName || a.name).localeCompare(b.preferredName || b.name));
}

export function extractMentionedUidsFromBody(
  body: string,
  eligibleMembers: MemberProfile[],
  maxMentions = 15,
): string[] {
  const found = new Set<string>();
  const lowerBody = body.toLowerCase();
  // Match longest names first so partial prefix names do not shadow longer full names.
  const sorted = [...eligibleMembers].sort((a, b) => {
    const la = (a.preferredName || a.name).length;
    const lb = (b.preferredName || b.name).length;
    return lb - la;
  });
  for (const m of sorted) {
    const candidates = [m.preferredName, m.name].filter(Boolean) as string[];
    const hit = candidates.some((label) => {
      const needle = `@${label.toLowerCase()}`;
      return lowerBody.includes(needle);
    });
    if (hit) {
      found.add(m.uid);
      if (found.size >= maxMentions) break;
    }
  }
  return Array.from(found);
}

/**
 * Computes mention recipients that were NOT previously mentioned in an earlier version of the update.
 */
export function diffNewMentionUids(previousUids: string[] | undefined, nextUids: string[]): string[] {
  const prev = new Set(previousUids || []);
  return nextUids.filter((u) => !prev.has(u));
}

export function isAnnouncementVisibleToMember(
  announcement: SocietyAnnouncement,
  member: Pick<MemberProfile, 'uid' | 'role' | 'status'> | null,
  projects: SocietyProject[],
  canManageAnnouncements: boolean,
): boolean {
  if (!member || member.status !== 'active') return false;
  if (canManageAnnouncements) return true;
  const scope = announcement.audienceScope || 'all_members';
  if (scope === 'all_members') return true;
  if (scope === 'staff_only') {
    return member.role === 'super_admin' || member.role === 'secretary';
  }
  if (scope === 'project_participants' && announcement.audienceProjectId) {
    const proj = projects.find((p) => p.id === announcement.audienceProjectId);
    return Boolean(
      proj &&
        (proj.coordinatorUids.includes(member.uid) || proj.participantMemberUids.includes(member.uid)),
    );
  }
  return false;
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildAnnouncementComplianceCsv(params: {
  announcement: SocietyAnnouncement;
  audienceMembers: MemberProfile[];
  acknowledgements: AnnouncementAcknowledgement[];
}): string {
  const ver = params.announcement.announcementVersion || 1;
  const ackByUid = new Map<string, AnnouncementAcknowledgement>();
  for (const ack of params.acknowledgements) {
    if (ack.announcementId === params.announcement.id && ack.announcementVersion === ver) {
      ackByUid.set(ack.uid, ack);
    }
  }
  const header = ['Member Name', 'Designation', 'Role Tier', 'Announcement Version', 'Status', 'Acknowledged At'];
  const rows = params.audienceMembers.map((m) => {
    const ack = ackByUid.get(m.uid);
    return [
      sanitizeCsvCell(m.name),
      sanitizeCsvCell(m.designation),
      sanitizeCsvCell(m.customRoleName || m.role),
      sanitizeCsvCell(`v${ver}`),
      sanitizeCsvCell(ack ? 'Acknowledged' : 'Pending'),
      sanitizeCsvCell(ack ? ack.acknowledgedAt : ''),
    ].join(',');
  });
  return [header.map(sanitizeCsvCell).join(','), ...rows].join('\n');
}

/**
 * Builds a strictly scoped operational Activity Feed for Dashboard & Project Workspaces.
 * NEVER reads privileged audit_logs, unpublished competition scores, private contact docs,
 * or confidential peer submission summaries/reviewer notes unless already authorized for the caller.
 */
export function buildPersonalizedActivityFeed(params: {
  uid: string;
  permissions: EffectivePermissionMap;
  projects: SocietyProject[];
  tasks: SocietyTask[];
  milestones?: ProjectMilestone[];
  updates?: ProjectUpdate[];
  announcements: SocietyAnnouncement[];
  events: SocietyEvent[];
  creditTransactions: CreditTransaction[];
  scopeProjectId?: string;
  limit?: number;
}): PortalActivityItem[] {
  const items: PortalActivityItem[] = [];
  const projectMap = new Map(params.projects.map((p) => [p.id, p]));
  const filterPid = params.scopeProjectId;

  const canAccessProject = (p: SocietyProject) =>
    params.permissions['projects.manage'] ||
    params.permissions['tasks.manage'] ||
    params.permissions['tasks.view_all'] ||
    p.coordinatorUids.includes(params.uid) ||
    p.participantMemberUids.includes(params.uid);

  for (const p of params.projects) {
    if (filterPid && p.id !== filterPid) continue;
    if (!canAccessProject(p)) continue;
    if (p.updatedAt) {
      items.push({
        id: `act_proj_${p.id}_${p.updatedAt}`,
        scope: filterPid ? 'project' : 'society',
        category: 'projects',
        title: `Project: ${p.title} (${p.status.replace(/_/g, ' ')})`,
        description: `${p.progressSummary?.completedRequiredTasks ?? 0}/${p.progressSummary?.requiredTasks ?? 0} required tasks completed`,
        projectId: p.id,
        projectTitle: p.title,
        actionRoute: `/projects/${p.id}`,
        timestamp: p.updatedAt,
      });
    }
  }

  for (const m of params.milestones || []) {
    if (filterPid && m.projectId !== filterPid) continue;
    const p = projectMap.get(m.projectId);
    if (!p || !canAccessProject(p)) continue;
    items.push({
      id: `act_ms_${m.id}`,
      scope: 'project',
      category: 'projects',
      title: `Milestone ${m.status === 'completed' ? 'completed' : 'updated'}: ${m.title}`,
      description: `${p.title} • Due ${formatDisplayDate(m.dueDate)}`,
      projectId: p.id,
      projectTitle: p.title,
      actionRoute: `/projects/${p.id}`,
      timestamp: m.updatedAt || m.createdAt,
    });
  }

  for (const u of params.updates || []) {
    if (filterPid && u.projectId !== filterPid) continue;
    const p = projectMap.get(u.projectId);
    if (!p || !canAccessProject(p)) continue;
    const isCoordOrLeader =
      p.coordinatorUids.includes(params.uid) || p.leaderUids.includes(params.uid);
    if (
      u.visibility === 'coordinators_and_leaders' &&
      !isCoordOrLeader &&
      !params.permissions['projects.manage']
    ) {
      continue;
    }
    items.push({
      id: `act_upd_${u.id}`,
      scope: 'project',
      category: 'projects',
      title: `${u.authorName} posted ${u.kind === 'blocker' ? 'a blocker alert' : `a ${u.kind}`}${u.title ? `: ${u.title}` : ''}`,
      description: u.body.slice(0, 110),
      actorName: u.authorName,
      projectId: p.id,
      projectTitle: p.title,
      actionRoute: `/projects/${p.id}`,
      timestamp: u.editedAt || u.createdAt,
    });
  }

  for (const t of params.tasks) {
    if (filterPid && t.projectId !== filterPid) continue;
    const p = t.projectId ? projectMap.get(t.projectId) : undefined;
    const st = t.assigneeStates[params.uid];
    const isRelevantTask =
      Boolean(st) ||
      t.leaderUid === params.uid ||
      (t.reviewerUids || []).includes(params.uid) ||
      (p ? p.coordinatorUids.includes(params.uid) : false) ||
      (filterPid && p && canAccessProject(p));
    if (!isRelevantTask) continue;
    items.push({
      id: `act_task_${t.id}_${t.updatedAt}`,
      scope: filterPid ? 'project' : 'personal',
      category: 'tasks',
      title: `Task update: ${t.title}`,
      description: st
        ? `Your status: ${st.status.replace(/_/g, ' ')} • Due ${formatDisplayDate(t.deadline)}`
        : `Deadline: ${formatDisplayDate(t.deadline)}`,
      projectId: t.projectId || undefined,
      projectTitle: p?.title,
      actionRoute: t.projectId ? `/projects/${t.projectId}` : '/my-work',
      timestamp: t.updatedAt || t.createdAt,
    });
  }

  if (!filterPid) {
    for (const ann of params.announcements) {
      items.push({
        id: `act_ann_${ann.id}_${ann.publishedAt}`,
        scope: 'society',
        category: 'announcements',
        title: `Announcement: ${ann.title}`,
        description: `${ann.authorName} • ${ann.priority === 'urgent' ? 'Urgent' : ann.category}`,
        actorName: ann.authorName,
        actionRoute: '/announcements',
        timestamp: ann.lastRevisedAt || ann.publishedAt,
      });
    }

    for (const ev of params.events) {
      if (ev.publicationStatus === 'draft') continue;
      items.push({
        id: `act_evt_${ev.id}_${ev.updatedAt}`,
        scope: 'society',
        category: 'events',
        title: `Event: ${ev.title}`,
        description: `${formatDisplayDate(ev.startAt)} • ${ev.venue}`,
        actionRoute: '/events',
        timestamp: ev.updatedAt || ev.createdAt,
      });
    }

    for (const tx of params.creditTransactions) {
      if (tx.memberUid !== params.uid) continue;
      items.push({
        id: `act_tx_${tx.id}`,
        scope: 'personal',
        category: 'credits',
        title: `Credits ${tx.amount >= 0 ? '+' : ''}${tx.amount}`,
        description: tx.reason,
        actorName: undefined,
        actionRoute: '/leaderboard',
        timestamp: tx.createdAt,
      });
    }
  }

  const deduped = new Map<string, PortalActivityItem>();
  for (const item of items) {
    if (!deduped.has(item.id)) deduped.set(item.id, item);
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, params.limit ?? 15);
}
