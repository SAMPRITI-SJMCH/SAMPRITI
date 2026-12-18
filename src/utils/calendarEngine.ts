import { formatDateInTimezone, getCalendarDayNumber, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import type {
  AcademicRestrictionPolicy,
  AcademicSession,
  CalendarCategoryConfig,
  CalendarConfigSettings,
  CalendarConflictWarning,
  CalendarEventRecord,
  CalendarScope,
  MemberProfile,
  PersonalReminder,
  PortalNotification,
  ProjectMilestone,
  RecurrenceRule,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyProject,
  SocietyPublication,
  SocietyTask,
  SocietyTeam,
  TaskSubmission,
  UnifiedCalendarItem,
  UserRole,
} from '@/types/domain';
import { sanitizeInternalRoute, sanitizeMeetingUrl } from '@/utils/notificationEngine';
import type { EffectivePermissionMap } from '@/config/permissionCatalog';

export const MAX_RECURRENCE_EXPANSION = 120;

export const ALLOWED_REMINDER_INTERVALS: Array<{ minutes: number; label: string }> = [
  { minutes: 0, label: 'At scheduled time' },
  { minutes: 15, label: '15 minutes before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
  { minutes: 4320, label: '3 days before' },
  { minutes: 10080, label: '7 days before' },
];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, monthIndexZero: number): number {
  const table = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return table[((monthIndexZero % 12) + 12) % 12] ?? 30;
}

export function getDateKeyInTimezone(
  isoOrMs: string | number | Date,
  timeZone: string,
): string {
  const d = isoOrMs instanceof Date ? isoOrMs : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '';
  const tz = resolveOperationalTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return y && m && day ? `${y}-${m}-${day}` : '';
}

function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function formatDateKeyParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  const p = parseDateKeyParts(dateKey);
  if (!p) return dateKey;
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + deltaDays));
  return formatDateKeyParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Computes timezone offset minutes at `utcMs` for an IANA timezone so local date+time inputs convert cleanly.
 */
function getTimezoneOffsetMs(utcMs: number, timeZone: string): number {
  const tz = resolveOperationalTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(utcMs));
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  const mo = Number(parts.find((p) => p.type === 'month')?.value);
  const da = Number(parts.find((p) => p.type === 'day')?.value);
  const h = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
  const mi = Number(parts.find((p) => p.type === 'minute')?.value);
  const s = Number(parts.find((p) => p.type === 'second')?.value);
  const zonedAsUtc = Date.UTC(y, mo - 1, da, h, mi, s);
  return zonedAsUtc - Math.floor(utcMs / 1000) * 1000;
}

export function zonedDateTimeToIso(
  dateKey: string,
  timeHHMM: string,
  timeZone: string,
): string {
  const p = parseDateKeyParts(dateKey);
  const [hhRaw, mmRaw] = (timeHHMM || '09:00').split(':');
  const hh = Number.isFinite(Number(hhRaw)) ? Math.min(23, Math.max(0, Number(hhRaw))) : 9;
  const mm = Number.isFinite(Number(mmRaw)) ? Math.min(59, Math.max(0, Number(mmRaw))) : 0;
  if (!p) return new Date().toISOString();
  const guess = Date.UTC(p.year, p.month - 1, p.day, hh, mm, 0);
  const off1 = getTimezoneOffsetMs(guess, timeZone);
  const pass1 = guess - off1;
  const off2 = getTimezoneOffsetMs(pass1, timeZone);
  return new Date(guess - off2).toISOString();
}

export interface ExpandedOccurrence {
  occurrenceIndex: number;
  dateKey: string;
  startAt: string;
  endAt: string;
  titleOverride?: string;
  locationOverride?: string;
  isModified?: boolean;
}

/**
 * Bounded, deterministic recurrence expander supporting daily, weekly (weekdays),
 * monthly (clamping e.g. Jan 31 -> Feb 28/29), yearly (Feb 29 -> Feb 28), intervals,
 * endDate/maxOccurrences caps, and cancelled/modified per-date exceptions.
 */
export function expandRecurringOccurrences(params: {
  startAt: string;
  endAt: string;
  recurrence?: RecurrenceRule | null;
  exceptions?: CalendarEventRecord['exceptions'];
  timeZone: string;
  rangeStartMs: number;
  rangeEndMs: number;
  hardCap?: number;
}): ExpandedOccurrence[] {
  const tz = resolveOperationalTimezone(params.timeZone);
  const baseStartMs = new Date(params.startAt).getTime();
  const baseEndMs = new Date(params.endAt).getTime();
  if (Number.isNaN(baseStartMs)) return [];
  const durationMs = Math.max(0, Number.isNaN(baseEndMs) ? 3_600_000 : baseEndMs - baseStartMs);
  const baseDateKey = getDateKeyInTimezone(baseStartMs, tz);
  const baseTimeParts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(baseStartMs));
  const hh = String(Number(baseTimeParts.find((p) => p.type === 'hour')?.value) % 24).padStart(2, '0');
  const mi = String(Number(baseTimeParts.find((p) => p.type === 'minute')?.value)).padStart(2, '0');
  const baseTimeHHMM = `${hh}:${mi}`;

  const rule = params.recurrence;
  const hardCap = Math.min(MAX_RECURRENCE_EXPANSION, Math.max(1, params.hardCap ?? MAX_RECURRENCE_EXPANSION));

  if (!rule) {
    const ex = params.exceptions?.[baseDateKey];
    if (ex?.action === 'cancelled') return [];
    const sAt = ex?.action === 'modified' && ex.startAt ? ex.startAt : params.startAt;
    const eAt =
      ex?.action === 'modified' && ex.endAt
        ? ex.endAt
        : new Date(new Date(sAt).getTime() + durationMs).toISOString();
    const sMs = new Date(sAt).getTime();
    const eMs = new Date(eAt).getTime();
    if (eMs < params.rangeStartMs || sMs > params.rangeEndMs) return [];
    return [
      {
        occurrenceIndex: 0,
        dateKey: baseDateKey,
        startAt: sAt,
        endAt: eAt,
        titleOverride: ex?.title,
        locationOverride: ex?.location,
        isModified: ex?.action === 'modified',
      },
    ];
  }

  const interval = Math.max(1, Math.min(52, Math.floor(rule.interval || 1)));
  const maxByRule =
    rule.endType === 'count' && rule.maxOccurrences
      ? Math.min(hardCap, Math.max(1, rule.maxOccurrences))
      : hardCap;
  const endLimitMs =
    rule.endType === 'date' && rule.endDate
      ? new Date(`${rule.endDate.slice(0, 10)}T23:59:59.999Z`).getTime()
      : params.rangeEndMs;
  const effectiveHorizonMs = Math.min(params.rangeEndMs, Number.isNaN(endLimitMs) ? params.rangeEndMs : endLimitMs);

  const baseParts = parseDateKeyParts(baseDateKey);
  if (!baseParts) return [];

  const candidateKeys: string[] = [];
  if (rule.freq === 'daily') {
    let idx = 0;
    while (candidateKeys.length < maxByRule && idx < 1000) {
      const key = shiftDateKeyDays(baseDateKey, idx * interval);
      const startMs = new Date(zonedDateTimeToIso(key, baseTimeHHMM, tz)).getTime();
      if (startMs > effectiveHorizonMs) break;
      candidateKeys.push(key);
      idx += 1;
    }
  } else if (rule.freq === 'weekly') {
    const weekdays =
      Array.isArray(rule.weekdays) && rule.weekdays.length > 0
        ? Array.from(new Set(rule.weekdays.map((w) => ((w % 7) + 7) % 7))).sort((a, b) => a - b)
        : [new Date(Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day)).getUTCDay()];
    const baseDow = new Date(Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day)).getUTCDay();
    const weekStartKey = shiftDateKeyDays(baseDateKey, -baseDow);
    let weekIdx = 0;
    while (candidateKeys.length < maxByRule && weekIdx < 400) {
      for (const wd of weekdays) {
        const key = shiftDateKeyDays(weekStartKey, weekIdx * interval * 7 + wd);
        if (key < baseDateKey) continue;
        const startMs = new Date(zonedDateTimeToIso(key, baseTimeHHMM, tz)).getTime();
        if (startMs > effectiveHorizonMs) {
          weekIdx = 9999;
          break;
        }
        candidateKeys.push(key);
        if (candidateKeys.length >= maxByRule) break;
      }
      weekIdx += 1;
    }
  } else if (rule.freq === 'monthly') {
    let mIdx = 0;
    while (candidateKeys.length < maxByRule && mIdx < 240) {
      const totalMonths = baseParts.year * 12 + (baseParts.month - 1) + mIdx * interval;
      const y = Math.floor(totalMonths / 12);
      const mZero = totalMonths % 12;
      const clampedDay = Math.min(baseParts.day, daysInMonth(y, mZero));
      const key = formatDateKeyParts(y, mZero + 1, clampedDay);
      const startMs = new Date(zonedDateTimeToIso(key, baseTimeHHMM, tz)).getTime();
      if (startMs > effectiveHorizonMs) break;
      candidateKeys.push(key);
      mIdx += 1;
    }
  } else if (rule.freq === 'yearly') {
    let yIdx = 0;
    while (candidateKeys.length < maxByRule && yIdx < 30) {
      const y = baseParts.year + yIdx * interval;
      const mZero = baseParts.month - 1;
      const clampedDay = Math.min(baseParts.day, daysInMonth(y, mZero));
      const key = formatDateKeyParts(y, mZero + 1, clampedDay);
      const startMs = new Date(zonedDateTimeToIso(key, baseTimeHHMM, tz)).getTime();
      if (startMs > effectiveHorizonMs) break;
      candidateKeys.push(key);
      yIdx += 1;
    }
  }

  const out: ExpandedOccurrence[] = [];
  for (let i = 0; i < candidateKeys.length; i += 1) {
    const dk = candidateKeys[i];
    const ex = params.exceptions?.[dk];
    if (ex?.action === 'cancelled') continue;
    const defaultStart = zonedDateTimeToIso(dk, baseTimeHHMM, tz);
    const defaultEnd = new Date(new Date(defaultStart).getTime() + durationMs).toISOString();
    const sAt = ex?.action === 'modified' && ex.startAt ? ex.startAt : defaultStart;
    const eAt =
      ex?.action === 'modified' && ex.endAt
        ? ex.endAt
        : ex?.action === 'modified' && ex.startAt
          ? new Date(new Date(ex.startAt).getTime() + durationMs).toISOString()
          : defaultEnd;
    const sMs = new Date(sAt).getTime();
    const eMs = new Date(eAt).getTime();
    if (eMs < params.rangeStartMs || sMs > params.rangeEndMs) continue;
    out.push({
      occurrenceIndex: i,
      dateKey: dk,
      startAt: sAt,
      endAt: eAt,
      titleOverride: ex?.title,
      locationOverride: ex?.location,
      isModified: ex?.action === 'modified',
    });
  }
  return out;
}

export function memberMatchesAcademicPolicy(
  policy: AcademicRestrictionPolicy,
  memberBatchOrDepartment?: string | null,
): boolean {
  if (!policy.targetBatches || policy.targetBatches.length === 0) return true;
  if (!memberBatchOrDepartment) return true;
  const normalized = memberBatchOrDepartment.trim().toLowerCase();
  return policy.targetBatches.some((b) => normalized.includes(b.trim().toLowerCase()));
}

function getCategoryColor(categories: CalendarCategoryConfig[], idOrLabel: string, fallback = '#102542'): string {
  const hit = categories.find((c) => c.id === idOrLabel || c.label.toLowerCase() === idOrLabel.toLowerCase());
  return hit?.color || fallback;
}

/**
 * Derives a unified, duplicate-free calendar model strictly from ALREADY-authorized scoped records
 * in PortalDataContext, custom `calendar_events`, and owner-isolated `personal_reminders`.
 */
export function deriveUnifiedCalendarItems(params: {
  uid: string;
  role: UserRole;
  permissions: EffectivePermissionMap;
  memberBatchOrDepartment?: string | null;
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  projects: SocietyProject[];
  milestones: ProjectMilestone[];
  events: SocietyEvent[];
  publications: SocietyPublication[];
  announcements: SocietyAnnouncement[];
  sessions: AcademicSession[];
  teams: SocietyTeam[];
  customEvents: CalendarEventRecord[];
  personalReminders: PersonalReminder[];
  calendarConfig: CalendarConfigSettings;
  timeZone: string;
  rangeStartMs: number;
  rangeEndMs: number;
}): UnifiedCalendarItem[] {
  const tz = resolveOperationalTimezone(params.timeZone);
  const items: UnifiedCalendarItem[] = [];
  const projectMap = new Map(params.projects.map((p) => [p.id, p]));
  const cats = params.calendarConfig.categories;
  const isLeadership =
    params.role === 'super_admin' ||
    params.role === 'secretary' ||
    params.permissions['calendar.manage'] ||
    params.permissions['projects.manage'] ||
    params.permissions['tasks.manage'] ||
    params.projects.some((p) => p.coordinatorUids.includes(params.uid) || p.leaderUids.includes(params.uid)) ||
    params.teams.some((t) => t.leaderUid === params.uid);

  const inRange = (startIso: string, endIso: string) => {
    const s = new Date(startIso).getTime();
    const e = new Date(endIso).getTime();
    if (Number.isNaN(s)) return false;
    const effE = Number.isNaN(e) ? s : e;
    return effE >= params.rangeStartMs && s <= params.rangeEndMs;
  };

  // 1. Task Deadlines & Revision Deadlines
  for (const t of params.tasks) {
    if (!t.deadline) continue;
    const p = t.projectId ? projectMap.get(t.projectId) : undefined;
    const myState = t.assignedTo.includes(params.uid) ? t.assigneeStates[params.uid] : undefined;
    const isMyTask = Boolean(myState);
    const isReviewer = (t.reviewerUids || []).includes(params.uid);
    const isLeaderOrCoord =
      t.leaderUid === params.uid || Boolean(p && (p.coordinatorUids.includes(params.uid) || p.leaderUids.includes(params.uid)));
    const isTeamTask = Boolean(t.teamId) || Boolean(t.projectId);
    const allApproved =
      t.taskCompleted ||
      (t.assignedTo.length > 0 && t.assignedTo.every((u) => t.assigneeStates[u]?.status === 'approved'));
    const status = myState?.status || (allApproved ? 'approved' : 'assigned');
    const isRev = status === 'revision_required';
    const isCompleted = isMyTask ? myState?.status === 'approved' : allApproved;
    const scopeTags: CalendarScope[] = [];
    if (isMyTask || isReviewer || t.leaderUid === params.uid) scopeTags.push('my_calendar');
    if (t.projectId) scopeTags.push('project_calendar');
    if (isTeamTask) scopeTags.push('team_calendar');
    if (params.permissions['tasks.view_all'] || params.permissions['tasks.manage']) {
      scopeTags.push('society_calendar');
    }
    if (isLeaderOrCoord || params.permissions['tasks.manage'] || params.permissions['submissions.review']) {
      scopeTags.push('leadership_calendar');
    }

    if (inRange(t.deadline, t.deadline)) {
      items.push({
        id: `cal_task_${t.id}`,
        sourceId: t.id,
        sourceType: isRev ? 'revision_deadline' : 'task_deadline',
        title: isRev ? `Revision Due: ${t.title}` : t.title,
        description: t.description,
        category: isRev ? 'internal_deadline' : 'editorial_planning',
        color: isRev ? '#c2410c' : getCategoryColor(cats, 'editorial_planning', '#102542'),
        startAt: t.deadline,
        endAt: t.deadline,
        allDay: false,
        isMultiDay: false,
        timezone: tz,
        priority: t.priority,
        statusLabel: status.replace(/_/g, ' '),
        isCompleted,
        isCancelledOrArchived: false,
        visibilityLabel: t.projectId ? `Project: ${p?.title || t.projectId}` : 'Society Task',
        scopeTags: scopeTags.length > 0 ? Array.from(new Set(scopeTags)) : ['society_calendar'],
        projectId: t.projectId || undefined,
        projectTitle: p?.title,
        teamId: t.teamId || undefined,
        teamName: t.teamName || undefined,
        eventId: t.eventId || undefined,
        sessionId: t.sessionId,
        sessionLabel: t.sessionLabel,
        actionRoute: sanitizeInternalRoute(t.projectId ? `/projects/${t.projectId}` : isMyTask ? '/my-work' : '/tasks'),
      });
    }
  }

  // 2. Scoped Pending Review Attention Dates (for reviewers only, derived without duplicate task cards unless distinct)
  for (const sub of params.submissions) {
    if (sub.memberUid === params.uid) continue;
    if (sub.status !== 'submitted' && sub.status !== 'under_review') continue;
    const isScopedRev =
      Array.isArray(sub.taskReviewerUids) && sub.taskReviewerUids.length > 0
        ? sub.taskReviewerUids.includes(params.uid)
        : Boolean(params.permissions['submissions.review']);
    if (!isScopedRev || !sub.submittedAt) continue;
    const targetIso = new Date(new Date(sub.submittedAt).getTime() + 3 * 86_400_000).toISOString();
    if (!inRange(targetIso, targetIso)) continue;
    items.push({
      id: `cal_rev_${sub.id}`,
      sourceId: sub.id,
      sourceType: 'review_responsibility',
      title: `Review Target: ${sub.taskTitle} (${sub.memberName})`,
      description: `Submitted ${formatDateInTimezone(sub.submittedAt, tz)} — 3-day SLA review target.`,
      category: 'editorial_planning',
      color: '#4338ca',
      startAt: targetIso,
      endAt: targetIso,
      allDay: false,
      isMultiDay: false,
      timezone: tz,
      priority: 'high',
      statusLabel: sub.status.replace(/_/g, ' '),
      isCompleted: false,
      isCancelledOrArchived: false,
      visibilityLabel: 'Assigned Reviewer Scope',
      scopeTags: ['my_calendar', 'leadership_calendar'],
      projectId: sub.projectId,
      actionRoute: '/reviews',
    });
  }

  // 3. Projects (Start & Target Deadlines) & Project Milestones
  for (const p of params.projects) {
    const isParticipant = p.coordinatorUids.includes(params.uid) || p.participantMemberUids.includes(params.uid);
    const archived = p.status === 'archived';
    const completed = p.status === 'completed';
    const scopeTags: CalendarScope[] = ['project_calendar'];
    if (isParticipant) scopeTags.push('my_calendar', 'team_calendar');
    if (params.permissions['projects.manage'] || params.permissions['tasks.view_all']) scopeTags.push('society_calendar');
    if (p.coordinatorUids.includes(params.uid) || p.leaderUids.includes(params.uid) || params.permissions['projects.manage']) {
      scopeTags.push('leadership_calendar');
    }

    if (p.deadline && inRange(p.deadline, p.deadline)) {
      items.push({
        id: `cal_proj_due_${p.id}`,
        sourceId: p.id,
        sourceType: 'project_target',
        title: `Project Target: ${p.title}`,
        description: p.description,
        category: 'society_activity',
        color: '#0f172a',
        startAt: p.deadline,
        endAt: p.deadline,
        allDay: true,
        isMultiDay: false,
        timezone: tz,
        priority: 'high',
        statusLabel: p.status.replace(/_/g, ' '),
        isCompleted: completed,
        isCancelledOrArchived: archived,
        visibilityLabel: archived ? 'Archived Project' : 'Project Workspace',
        scopeTags: Array.from(new Set(scopeTags)),
        projectId: p.id,
        projectTitle: p.title,
        sessionId: p.sessionId,
        sessionLabel: p.sessionLabel,
        actionRoute: sanitizeInternalRoute(`/projects/${p.id}`),
      });
    }
  }

  for (const m of params.milestones) {
    if (!m.dueDate || !inRange(m.dueDate, m.dueDate)) continue;
    const p = projectMap.get(m.projectId);
    const scopeTags: CalendarScope[] = ['project_calendar'];
    if (p && (p.coordinatorUids.includes(params.uid) || p.participantMemberUids.includes(params.uid))) {
      scopeTags.push('my_calendar', 'team_calendar');
    }
    if (params.permissions['projects.manage'] || params.permissions['tasks.view_all']) {
      scopeTags.push('society_calendar');
    }
    items.push({
      id: `cal_ms_${m.id}`,
      sourceId: m.id,
      sourceType: 'project_milestone',
      title: `Milestone: ${m.title}`,
      description: p ? `Project: ${p.title}` : undefined,
      category: 'editorial_planning',
      color: '#1e3a8a',
      startAt: m.dueDate,
      endAt: m.dueDate,
      allDay: true,
      isMultiDay: false,
      timezone: tz,
      priority: 'high',
      statusLabel: m.status.replace(/_/g, ' '),
      isCompleted: m.status === 'completed',
      isCancelledOrArchived: p?.status === 'archived',
      visibilityLabel: p ? `Project: ${p.title}` : 'Milestone',
      scopeTags: Array.from(new Set(scopeTags)),
      projectId: m.projectId,
      projectTitle: p?.title,
      actionRoute: sanitizeInternalRoute(`/projects/${m.projectId}`),
    });
  }

  // 4. Events, Registration Windows, Competition Rounds, Judging Periods
  for (const ev of params.events) {
    if (ev.publicationStatus === 'draft' && !params.permissions['events.manage']) continue;
    const archived = ev.publicationStatus === 'archived';
    const isOrganizer = ev.organizerUids.includes(params.uid);
    const scopeTags: CalendarScope[] = ['society_calendar'];
    if (isOrganizer) scopeTags.push('my_calendar', 'leadership_calendar');

    if (inRange(ev.startAt, ev.endAt)) {
      items.push({
        id: `cal_evt_${ev.id}`,
        sourceId: ev.id,
        sourceType: 'society_event',
        title: ev.title,
        description: ev.description,
        category: 'workshop',
        color: getCategoryColor(cats, 'workshop', '#b45309'),
        startAt: ev.startAt,
        endAt: ev.endAt,
        allDay: false,
        isMultiDay: Boolean(ev.isMultiDay || getDateKeyInTimezone(ev.startAt, tz) !== getDateKeyInTimezone(ev.endAt, tz)),
        timezone: tz,
        location: ev.venue,
        meetingUrl: sanitizeMeetingUrl(ev.meetingLink),
        priority: ev.isCompetition ? 'high' : 'medium',
        statusLabel: archived ? 'archived' : ev.status,
        isCompleted: ev.status === 'completed',
        isCancelledOrArchived: archived,
        visibilityLabel: ev.visibility === 'public' ? 'Public & Members' : 'Internal Members',
        scopeTags: Array.from(new Set(scopeTags)),
        eventId: ev.id,
        sessionId: ev.sessionId,
        sessionLabel: ev.sessionLabel,
        actionRoute: '/events',
      });
    }

    if (ev.registrationOpenAt && inRange(ev.registrationOpenAt, ev.registrationOpenAt)) {
      items.push({
        id: `cal_reg_open_${ev.id}`,
        sourceId: ev.id,
        sourceType: 'registration_window',
        title: `Registration Opens: ${ev.title}`,
        category: 'workshop',
        color: '#047857',
        startAt: ev.registrationOpenAt,
        endAt: ev.registrationOpenAt,
        allDay: false,
        isMultiDay: false,
        timezone: tz,
        priority: 'medium',
        statusLabel: 'registration open',
        isCompleted: new Date(ev.registrationOpenAt).getTime() < Date.now(),
        isCancelledOrArchived: archived,
        visibilityLabel: 'Event Registration',
        scopeTags: Array.from(new Set(scopeTags)),
        eventId: ev.id,
        sessionId: ev.sessionId,
        actionRoute: '/events',
      });
    }

    if (ev.registrationCloseAt && inRange(ev.registrationCloseAt, ev.registrationCloseAt)) {
      items.push({
        id: `cal_reg_close_${ev.id}`,
        sourceId: ev.id,
        sourceType: 'registration_window',
        title: `Registration Closes: ${ev.title}`,
        category: 'internal_deadline',
        color: '#9f1239',
        startAt: ev.registrationCloseAt,
        endAt: ev.registrationCloseAt,
        allDay: false,
        isMultiDay: false,
        timezone: tz,
        priority: 'high',
        statusLabel: 'registration deadline',
        isCompleted: new Date(ev.registrationCloseAt).getTime() < Date.now(),
        isCancelledOrArchived: archived,
        visibilityLabel: 'Event Registration',
        scopeTags: Array.from(new Set(scopeTags)),
        eventId: ev.id,
        sessionId: ev.sessionId,
        actionRoute: '/events',
      });
    }

    for (const rnd of ev.rounds || []) {
      const ruleIdx = ev.roundRules?.[rnd.id];
      const amJudge = Boolean(rnd.assignedJudgeUids?.includes(params.uid) || ruleIdx?.assignedJudges?.[params.uid]);
      if (rnd.submissionDeadline && inRange(rnd.submissionDeadline, rnd.submissionDeadline)) {
        items.push({
          id: `cal_rnd_${ev.id}_${rnd.id}`,
          sourceId: ev.id,
          sourceType: 'competition_round',
          title: `${ev.title} — ${rnd.name} Deadline`,
          description: rnd.description,
          category: 'internal_deadline',
          color: '#7c2d12',
          startAt: rnd.submissionDeadline,
          endAt: rnd.submissionDeadline,
          allDay: false,
          isMultiDay: false,
          timezone: tz,
          priority: 'high',
          statusLabel: ruleIdx?.scoringStatus?.replace(/_/g, ' ') || 'round active',
          isCompleted: ruleIdx?.scoringStatus === 'finalized',
          isCancelledOrArchived: archived,
          visibilityLabel: 'Competition Round',
          scopeTags: amJudge ? ['society_calendar', 'my_calendar'] : ['society_calendar'],
          eventId: ev.id,
          sessionId: ev.sessionId,
          actionRoute: '/events',
        });
      }
      if (amJudge && ruleIdx?.scoringStatus === 'scoring_open' && inRange(ev.endAt, ev.endAt)) {
        items.push({
          id: `cal_judge_${ev.id}_${rnd.id}`,
          sourceId: ev.id,
          sourceType: 'judging_window',
          title: `Judging Active: ${ev.title} (${rnd.name})`,
          category: 'editorial_planning',
          color: '#4338ca',
          startAt: ev.startAt,
          endAt: ev.endAt,
          allDay: false,
          isMultiDay: true,
          timezone: tz,
          priority: 'high',
          statusLabel: 'scoring open',
          isCompleted: false,
          isCancelledOrArchived: archived,
          visibilityLabel: 'Assigned Judge',
          scopeTags: ['my_calendar', 'leadership_calendar'],
          eventId: ev.id,
          sessionId: ev.sessionId,
          actionRoute: '/events',
        });
      }
    }
  }

  // 5. Publications Schedule
  for (const pub of params.publications) {
    if (pub.status !== 'published' && !params.permissions['cms.publications.manage']) continue;
    if (!pub.publicationDate || !inRange(pub.publicationDate, pub.publicationDate)) continue;
    items.push({
      id: `cal_pub_${pub.id}`,
      sourceId: pub.id,
      sourceType: 'publication_release',
      title: `Publication Release: ${pub.title}`,
      description: pub.description,
      category: 'publication_release',
      color: getCategoryColor(cats, 'publication_release', '#065f46'),
      startAt: pub.publicationDate,
      endAt: pub.publicationDate,
      allDay: true,
      isMultiDay: false,
      timezone: tz,
      priority: 'high',
      statusLabel: pub.status,
      isCompleted: pub.status === 'published',
      isCancelledOrArchived: pub.status === 'archived',
      visibilityLabel: pub.status === 'published' ? 'Published Issue' : 'CMS Draft Issue',
      scopeTags: pub.status === 'published' ? ['society_calendar'] : ['leadership_calendar'],
      sessionId: pub.sessionId,
      sessionLabel: pub.sessionLabel,
      actionRoute: '/admin',
    });
  }

  // 6. Mandatory Announcement Acknowledgement Deadlines
  for (const ann of params.announcements) {
    if (!ann.requireAcknowledgement || !ann.acknowledgementDeadline) continue;
    if (!inRange(ann.acknowledgementDeadline, ann.acknowledgementDeadline)) continue;
    items.push({
      id: `cal_ann_ack_${ann.id}`,
      sourceId: ann.id,
      sourceType: 'announcement_deadline',
      title: `Notice Confirmation Due: ${ann.title}`,
      description: ann.body.slice(0, 140),
      category: 'internal_deadline',
      color: '#be123c',
      startAt: ann.acknowledgementDeadline,
      endAt: ann.acknowledgementDeadline,
      allDay: false,
      isMultiDay: false,
      timezone: tz,
      priority: ann.priority === 'urgent' ? 'urgent' : 'high',
      statusLabel: 'acknowledgement due',
      isCompleted: false,
      isCancelledOrArchived: false,
      visibilityLabel: ann.audienceScope === 'staff_only' ? 'Staff Only Notice' : 'Society Notice',
      scopeTags: ann.audienceScope === 'staff_only' ? ['leadership_calendar', 'my_calendar'] : ['my_calendar', 'society_calendar'],
      sessionId: ann.sessionId,
      actionRoute: '/announcements',
    });
  }

  // 7. Academic Policies (Exams, Holidays, College Events, Restricted Windows)
  for (const pol of params.calendarConfig.academicPolicies || []) {
    if (!pol.enabled) continue;
    const polStart = `${pol.startDate.slice(0, 10)}T00:00:00.000Z`;
    const polEnd = `${pol.endDate.slice(0, 10)}T23:59:59.000Z`;
    if (!inRange(polStart, polEnd)) continue;
    const appliesToMe = memberMatchesAcademicPolicy(pol, params.memberBatchOrDepartment);
    items.push({
      id: `cal_pol_${pol.id}`,
      sourceId: pol.id,
      sourceType: 'academic_policy',
      title: pol.title,
      description: pol.notes || `${pol.kind.replace(/_/g, ' ')}${pol.targetBatches.length ? ` • Batches: ${pol.targetBatches.join(', ')}` : ''}`,
      category: pol.kind === 'exam_period' ? 'exam_period' : 'academic_holiday',
      color: pol.severity === 'restricted' || pol.kind === 'exam_period' ? '#be123c' : '#475569',
      startAt: polStart,
      endAt: polEnd,
      allDay: true,
      isMultiDay: pol.startDate.slice(0, 10) !== pol.endDate.slice(0, 10),
      timezone: tz,
      priority: pol.severity === 'restricted' ? 'urgent' : 'medium',
      statusLabel: pol.severity === 'restricted' ? 'restricted window' : 'academic notice',
      isCompleted: false,
      isCancelledOrArchived: false,
      visibilityLabel: 'Academic Calendar Policy',
      scopeTags: appliesToMe ? ['society_calendar', 'my_calendar'] : ['society_calendar'],
      actionRoute: '/calendar',
    });
  }

  // 8. Custom Scheduled Society / Project Events (`calendar_events`, expanded bounded)
  for (const ce of params.customEvents) {
    const canSeeLeadership = isLeadership && (params.permissions['calendar.manage'] || params.role === 'super_admin' || params.role === 'secretary' || ce.organizerUid === params.uid || ce.participantUids.includes(params.uid));
    if (ce.status === 'draft' && ce.createdByUid !== params.uid && !params.permissions['calendar.manage']) continue;
    if (ce.visibility === 'leadership_only' && !canSeeLeadership) continue;

    const expanded = expandRecurringOccurrences({
      startAt: ce.startAt,
      endAt: ce.endAt,
      recurrence: ce.recurrence,
      exceptions: ce.exceptions,
      timeZone: ce.timezone || tz,
      rangeStartMs: params.rangeStartMs,
      rangeEndMs: params.rangeEndMs,
    });

    const scopeTags: CalendarScope[] = [];
    if (
      ce.visibility === 'all_members' &&
      (ce.status === 'published' || ce.status === 'rescheduled' || ce.status === 'cancelled')
    ) {
      scopeTags.push('society_calendar');
    }
    if (ce.projectId) scopeTags.push('project_calendar');
    if (ce.teamId || ce.projectId) scopeTags.push('team_calendar');
    if (
      ce.organizerUid === params.uid ||
      ce.participantUids.includes(params.uid) ||
      (ce.projectId &&
        projectMap.get(ce.projectId)?.participantMemberUids.includes(params.uid))
    ) {
      scopeTags.push('my_calendar');
    }
    if (ce.visibility === 'leadership_only' || ce.organizerUid === params.uid || params.permissions['calendar.manage']) {
      scopeTags.push('leadership_calendar');
    }

    for (const occ of expanded) {
      items.push({
        id: `cal_custom_${ce.id}_${occ.dateKey}`,
        sourceId: ce.id,
        occurrenceDateKey: occ.dateKey,
        isRecurringInstance: Boolean(ce.recurrence),
        sourceType: 'custom_schedule',
        title: occ.titleOverride || ce.title,
        description: ce.description,
        category: ce.category,
        color: ce.status === 'cancelled' ? '#64748b' : ce.color || getCategoryColor(cats, ce.category),
        startAt: occ.startAt,
        endAt: occ.endAt,
        allDay: ce.allDay,
        isMultiDay: ce.isMultiDay,
        timezone: ce.timezone || tz,
        location: occ.locationOverride || ce.location,
        meetingUrl: sanitizeMeetingUrl(ce.meetingUrl),
        priority: ce.priority,
        statusLabel: ce.status,
        isCompleted: ce.status === 'archived',
        isCancelledOrArchived: ce.status === 'cancelled' || ce.status === 'archived',
        visibilityLabel:
          ce.visibility === 'leadership_only'
            ? 'Leadership Only'
            : ce.visibility === 'team_and_project'
              ? `Project / Team (${ce.projectTitle || ce.teamName || 'Scoped'})`
              : ce.visibility === 'selected_participants'
                ? 'Invited Participants'
                : 'Society-Wide',
        scopeTags: scopeTags.length > 0 ? Array.from(new Set(scopeTags)) : ['society_calendar'],
        projectId: ce.projectId,
        projectTitle: ce.projectTitle,
        teamId: ce.teamId,
        teamName: ce.teamName,
        sessionId: ce.sessionId,
        sessionLabel: ce.sessionLabel,
        organizerName: ce.organizerName,
        participantUids: ce.participantUids,
        actionRoute: '/calendar',
        editableCustomEvent: ce,
      });
    }
  }

  // 9. Strictly Private Personal Reminders (`personal_reminders` owned ONLY by current user)
  for (const rem of params.personalReminders) {
    if (rem.ownerUid !== params.uid) continue;
    const expanded = expandRecurringOccurrences({
      startAt: rem.startAt,
      endAt: rem.startAt,
      recurrence: rem.recurrence,
      exceptions: rem.exceptions,
      timeZone: tz,
      rangeStartMs: params.rangeStartMs,
      rangeEndMs: params.rangeEndMs,
    });
    for (const occ of expanded) {
      items.push({
        id: `cal_rem_${rem.id}_${occ.dateKey}`,
        sourceId: rem.id,
        occurrenceDateKey: occ.dateKey,
        isRecurringInstance: Boolean(rem.recurrence),
        sourceType: 'personal_reminder',
        title: rem.title,
        description: rem.notes,
        category: 'personal_reminder',
        color: '#0f766e',
        startAt: occ.startAt,
        endAt: occ.endAt,
        allDay: rem.allDay,
        isMultiDay: false,
        timezone: tz,
        priority: rem.priority,
        statusLabel: rem.completed ? 'completed' : rem.snoozedUntil ? 'snoozed' : 'personal reminder',
        isCompleted: rem.completed,
        isCancelledOrArchived: false,
        visibilityLabel: 'Private to You Only',
        scopeTags: ['my_calendar'],
        sessionId: rem.sessionId,
        actionRoute: '/calendar',
        editableReminder: rem,
      });
    }
  }

  // Deduplicate exact IDs and sort chronologically
  const uniqueMap = new Map<string, UnifiedCalendarItem>();
  for (const item of items) {
    uniqueMap.set(item.id, item);
  }
  return Array.from(uniqueMap.values()).sort((a, b) => a.startAt.localeCompare(b.startAt));
}

export function filterUnifiedCalendarItems(
  items: UnifiedCalendarItem[],
  filters: {
    scope: CalendarScope;
    canAccessLeadership: boolean;
    projectId?: string;
    teamId?: string;
    eventId?: string;
    category?: string;
    priority?: string;
    sessionId?: string;
    legacyBaselineSessionId?: string;
    search?: string;
    showCompleted?: boolean;
    showCancelled?: boolean;
  },
): UnifiedCalendarItem[] {
  const effectiveScope: CalendarScope =
    filters.scope === 'leadership_calendar' && !filters.canAccessLeadership
      ? 'my_calendar'
      : filters.scope;
  const q = (filters.search || '').trim().toLowerCase();

  return items.filter((item) => {
    if (!item.scopeTags.includes(effectiveScope)) return false;
    if (!filters.showCompleted && item.isCompleted) return false;
    if (!filters.showCancelled && item.isCancelledOrArchived) return false;
    if (filters.projectId && filters.projectId !== 'all' && item.projectId !== filters.projectId) return false;
    if (filters.teamId && filters.teamId !== 'all' && item.teamId !== filters.teamId) return false;
    if (filters.eventId && filters.eventId !== 'all' && item.eventId !== filters.eventId) return false;
    if (filters.category && filters.category !== 'all' && item.category !== filters.category) return false;
    if (filters.priority && filters.priority !== 'all' && item.priority !== filters.priority) return false;
    if (filters.sessionId && filters.sessionId !== 'all' && item.sessionId) {
      if (item.sessionId !== filters.sessionId) return false;
    }
    if (q) {
      const hay = `${item.title} ${item.description || ''} ${item.location || ''} ${item.projectTitle || ''} ${item.teamName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Evaluates schedule overlap conflicts, academic restriction warnings, workload warnings,
 * and task/milestone dependency deadline mismatches across items visible to the caller.
 */
export function detectScheduleConflicts(params: {
  candidate: {
    id?: string;
    title: string;
    startAt: string;
    endAt: string;
    allDay?: boolean;
    location?: string;
    projectId?: string;
    teamId?: string;
  };
  existingItems: UnifiedCalendarItem[];
  academicPolicies: AcademicRestrictionPolicy[];
  projects: SocietyProject[];
  tasks: SocietyTask[];
  timeZone: string;
}): CalendarConflictWarning[] {
  const tz = resolveOperationalTimezone(params.timeZone);
  const warnings: CalendarConflictWarning[] = [];
  const candStart = new Date(params.candidate.startAt).getTime();
  const candEndRaw = new Date(params.candidate.endAt).getTime();
  const candEnd = Number.isNaN(candEndRaw) || candEndRaw < candStart ? candStart + 3_600_000 : candEndRaw;
  if (Number.isNaN(candStart)) return [];
  const candDateKey = getDateKeyInTimezone(candStart, tz);
  const candDayNum = getCalendarDayNumber(candStart, tz);

  // 1. Academic restriction & exam period checks
  for (const pol of params.academicPolicies) {
    if (!pol.enabled) continue;
    const polStartKey = pol.startDate.slice(0, 10);
    const polEndKey = pol.endDate.slice(0, 10);
    if (candDateKey >= polStartKey && candDateKey <= polEndKey) {
      warnings.push({
        id: `conf_pol_${pol.id}`,
        kind: 'academic_restriction',
        severity: pol.severity === 'restricted' || pol.kind === 'exam_period' ? 'critical' : 'warning',
        title: `Overlaps Academic Policy: ${pol.title}`,
        details: `${pol.kind.replace(/_/g, ' ')} (${formatDateInTimezone(pol.startDate, tz)} – ${formatDateInTimezone(pol.endDate, tz)}).`,
      });
    }
  }

  let sameDayDeadlineCount = 0;

  for (const item of params.existingItems) {
    if (item.sourceId === params.candidate.id || item.isCancelledOrArchived) continue;
    if (item.sourceType === 'academic_policy') continue;
    const itemStart = new Date(item.startAt).getTime();
    const itemEndRaw = new Date(item.endAt).getTime();
    const itemEnd = Number.isNaN(itemEndRaw) || itemEndRaw < itemStart ? itemStart + 3_600_000 : itemEndRaw;
    if (Number.isNaN(itemStart)) continue;

    const itemDayNum = getCalendarDayNumber(itemStart, tz);
    if (itemDayNum !== null && candDayNum !== null && itemDayNum === candDayNum) {
      if (item.sourceType === 'task_deadline' || item.sourceType === 'revision_deadline' || item.sourceType === 'project_milestone') {
        sameDayDeadlineCount += 1;
      }
    }

    const overlapsTime =
      !params.candidate.allDay &&
      !item.allDay &&
      candStart < itemEnd &&
      candEnd > itemStart;

    if (overlapsTime) {
      if (
        params.candidate.location &&
        item.location &&
        params.candidate.location.trim().toLowerCase() === item.location.trim().toLowerCase()
      ) {
        warnings.push({
          id: `conf_room_${item.id}`,
          kind: 'schedule_overlap',
          severity: 'critical',
          title: `Location Overlap: ${item.location}`,
          details: `Concurrent booking with "${item.title}" (advisory check — hard room locks are not enforced transactionally).`,
          conflictingItemId: item.id,
        });
      } else if (
        item.sourceType === 'society_event' ||
        item.sourceType === 'personal_reminder' ||
        (params.candidate.teamId && item.teamId === params.candidate.teamId) ||
        item.scopeTags.includes('my_calendar')
      ) {
        warnings.push({
          id: `conf_time_${item.id}`,
          kind: 'schedule_overlap',
          severity: 'warning',
          title: `Schedule Overlap: ${item.title}`,
          details: `Overlaps on ${formatDateInTimezone(item.startAt, tz)} (${item.visibilityLabel}).`,
          conflictingItemId: item.id,
        });
      }
    }
  }

  // 2. Workload warning when >= 2 competing deadlines land on same day
  if (sameDayDeadlineCount >= 2) {
    warnings.push({
      id: `workload_${candDateKey}`,
      kind: 'workload_warning',
      severity: 'warning',
      title: `Competing Deadlines (${sameDayDeadlineCount} existing items on ${formatDateInTimezone(candStart, tz)})`,
      details: 'Multiple visible deadlines fall on this date; confirm team bandwidth before finalizing.',
    });
  }

  // 3. Project target & prerequisite deadline coherence check
  if (params.candidate.projectId) {
    const proj = params.projects.find((p) => p.id === params.candidate.projectId);
    if (proj?.deadline && candStart > new Date(proj.deadline).getTime()) {
      warnings.push({
        id: `proj_target_${proj.id}`,
        kind: 'dependency_warning',
        severity: 'critical',
        title: `Falls After Project Target (${formatDateInTimezone(proj.deadline, tz)})`,
        details: `Scheduled later than "${proj.title}" target completion date.`,
      });
    }
    const projTasks = params.tasks.filter((t) => t.projectId === params.candidate.projectId);
    for (const pt of projTasks) {
      if ((pt.dependsOnTaskIds || []).length > 0 && new Date(pt.deadline).getTime() < candStart) {
        const prereq = projTasks.find((x) => pt.dependsOnTaskIds?.includes(x.id));
        if (prereq && new Date(prereq.deadline).getTime() > new Date(pt.deadline).getTime()) {
          warnings.push({
            id: `dep_${pt.id}`,
            kind: 'dependency_warning',
            severity: 'warning',
            title: `Prerequisite Timing Mismatch: ${pt.title}`,
            details: `Dependent task due before prerequisite "${prereq.title}".`,
          });
          break;
        }
      }
    }
  }

  return warnings;
}

/**
 * Spark Tier-2 Calendar Reminders: calculates due/approaching schedule & personal reminder alerts
 * using configurable intervals cleanly without extra Firestore writes or duplicate alerts.
 */
export function buildDerivedCalendarNotifications(params: {
  uid: string;
  items: UnifiedCalendarItem[];
  defaultIntervalsMinutes: number[];
  nowMs?: number;
}): PortalNotification[] {
  const nowMs = params.nowMs ?? Date.now();
  const out: PortalNotification[] = [];

  for (const item of params.items) {
    if (item.isCompleted || item.isCancelledOrArchived) continue;
    if (!item.scopeTags.includes('my_calendar')) continue;
    if (item.editableReminder?.snoozedUntil) {
      const snoozeMs = new Date(item.editableReminder.snoozedUntil).getTime();
      if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) continue;
    }

    const startMs = new Date(item.startAt).getTime();
    if (Number.isNaN(startMs)) continue;

    if (item.sourceType !== 'custom_schedule' && item.sourceType !== 'personal_reminder') {
      // Avoid duplicating task_deadline & announcement_ack notices already emitted by notificationEngine
      continue;
    }

    const intervals =
      item.editableCustomEvent?.reminderIntervalsMinutes?.length
        ? item.editableCustomEvent.reminderIntervalsMinutes
        : item.editableReminder?.reminderIntervalsMinutes?.length
          ? item.editableReminder.reminderIntervalsMinutes
          : params.defaultIntervalsMinutes;

    const maxWindowMs = Math.max(15 * 60_000, ...intervals.map((m) => m * 60_000));
    const diffMs = startMs - nowMs;

    if (item.sourceType === 'personal_reminder' && diffMs <= 0 && diffMs >= -48 * 3_600_000) {
      out.push({
        id: `derived_cal_rem_due_${item.id}`,
        recipientUid: params.uid,
        type: 'reminder_due',
        category: 'tasks',
        priority: item.priority === 'urgent' ? 'urgent' : 'high',
        title: `Reminder Due: ${item.title}`,
        body: item.description || `Personal reminder scheduled for ${formatDateInTimezone(item.startAt, item.timezone)}.`,
        actionRoute: '/calendar',
        read: false,
        derived: true,
        sourceType: 'system',
        sourceId: item.sourceId,
        createdAt: item.startAt,
      });
    } else if (diffMs > 0 && diffMs <= maxWindowMs) {
      const minsLeft = Math.max(1, Math.round(diffMs / 60_000));
      const label = minsLeft >= 1440 ? `${Math.round(minsLeft / 1440)}d` : minsLeft >= 60 ? `${Math.round(minsLeft / 60)}h` : `${minsLeft}m`;
      out.push({
        id: `derived_cal_up_${item.id}`,
        recipientUid: params.uid,
        type: 'calendar_reminder',
        category: 'events',
        priority: minsLeft <= 60 ? 'high' : 'normal',
        title: `Upcoming Schedule (${label}): ${item.title}`,
        body: `${item.location ? `${item.location} • ` : ''}${formatDateInTimezone(item.startAt, item.timezone)}`,
        actionRoute: item.actionRoute,
        read: false,
        derived: true,
        sourceType: 'system',
        sourceId: item.sourceId,
        createdAt: new Date(nowMs).toISOString(),
      });
    }
  }

  return out;
}

function escapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatIcsUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '19700101T000000Z';
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${day}T${hh}${mi}${ss}Z`;
}

function formatIcsDateOnly(iso: string, tz: string): string {
  return getDateKeyInTimezone(iso, tz).replace(/-/g, '') || '19700101';
}

function buildIcsRrule(rule: RecurrenceRule): string {
  const freqMap: Record<RecurrenceRule['freq'], string> = {
    daily: 'DAILY',
    weekly: 'WEEKLY',
    monthly: 'MONTHLY',
    yearly: 'YEARLY',
  };
  const parts = [`FREQ=${freqMap[rule.freq]}`, `INTERVAL=${Math.max(1, rule.interval || 1)}`];
  if (rule.freq === 'weekly' && Array.isArray(rule.weekdays) && rule.weekdays.length > 0) {
    const codes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
    parts.push(`BYDAY=${rule.weekdays.map((d) => codes[((d % 7) + 7) % 7]).join(',')}`);
  }
  if (rule.endType === 'count' && rule.maxOccurrences) {
    parts.push(`COUNT=${Math.min(MAX_RECURRENCE_EXPANSION, rule.maxOccurrences)}`);
  } else if (rule.endType === 'date' && rule.endDate) {
    parts.push(`UNTIL=${rule.endDate.slice(0, 10).replace(/-/g, '')}T235959Z`);
  }
  return `RRULE:${parts.join(';')}`;
}

/**
 * Exports authorized UnifiedCalendarItem entries into a compliant RFC 5545 `.ics` file snapshot.
 * Private reminders belonging to other accounts never enter this array and are additionally guarded by `callerUid`.
 */
export function buildIcsExport(params: {
  calendarName: string;
  items: UnifiedCalendarItem[];
  callerUid: string;
  portalBaseUrl?: string;
}): string {
  const nowStamp = formatIcsUtcTimestamp(new Date().toISOString());
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//SAMPRITI Society Management Portal//Calendar Export//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(params.calendarName)}`,
    'X-WR-CALDESC:Static snapshot exported from SAMPRITI Portal (future edits do not auto-sync)',
  ];

  // Collapse recurring custom/reminder instances back to one series VEVENT when unmodified recurrence exists
  const seenSeries = new Set<string>();

  for (const item of params.items) {
    if (item.editableReminder && item.editableReminder.ownerUid !== params.callerUid) {
      continue;
    }
    if (item.isCancelledOrArchived) continue;

    if (item.isRecurringInstance && (item.editableCustomEvent?.recurrence || item.editableReminder?.recurrence)) {
      const seriesKey = `${item.sourceType}_${item.sourceId}`;
      if (seenSeries.has(seriesKey)) continue;
      seenSeries.add(seriesKey);
    }

    const baseStart = item.editableCustomEvent?.startAt || item.editableReminder?.startAt || item.startAt;
    const baseEnd = item.editableCustomEvent?.endAt || item.editableReminder?.startAt || item.endAt;
    const rec = item.editableCustomEvent?.recurrence || item.editableReminder?.recurrence;
    const safeLink = item.meetingUrl || (params.portalBaseUrl ? `${params.portalBaseUrl}${sanitizeInternalRoute(item.actionRoute)}` : '');

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:sampriti-${item.sourceType}-${item.sourceId}@portal.sampriti.live`);
    lines.push(`DTSTAMP:${nowStamp}`);
    if (item.allDay) {
      const startD = formatIcsDateOnly(baseStart, item.timezone);
      const endKey = shiftDateKeyDays(getDateKeyInTimezone(baseEnd, item.timezone) || getDateKeyInTimezone(baseStart, item.timezone), 1).replace(/-/g, '');
      lines.push(`DTSTART;VALUE=DATE:${startD}`);
      lines.push(`DTEND;VALUE=DATE:${endKey}`);
    } else {
      lines.push(`DTSTART:${formatIcsUtcTimestamp(baseStart)}`);
      lines.push(`DTEND:${formatIcsUtcTimestamp(baseEnd === baseStart ? new Date(new Date(baseStart).getTime() + 3_600_000).toISOString() : baseEnd)}`);
    }
    if (rec) {
      lines.push(buildIcsRrule(rec));
    }
    lines.push(`SUMMARY:${escapeIcsText(item.title)}`);
    if (item.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(item.description)}`);
    }
    if (item.location) {
      lines.push(`LOCATION:${escapeIcsText(item.location)}`);
    }
    if (safeLink && /^https?:\/\//i.test(safeLink)) {
      lines.push(`URL:${safeLink}`);
    }
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function getMemberScheduleProfileMap(members: MemberProfile[]): Map<string, MemberProfile> {
  return new Map(members.map((m) => [m.uid, m]));
}
