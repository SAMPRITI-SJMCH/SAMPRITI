import { formatDisplayDate } from '@/utils/dateFormat';
import type { TaskWorkflowStatus } from '@/types/domain';

export const DEFAULT_OPERATIONAL_TIMEZONE = 'Asia/Kolkata';

export type DeadlineStatusBucket =
  | 'no_deadline'
  | 'completed_on_time'
  | 'completed_late'
  | 'closed'
  | 'awaiting_review'
  | 'blocked'
  | 'overdue'
  | 'due_today'
  | 'due_tomorrow'
  | 'upcoming';

export interface DeadlineEvaluation {
  bucket: DeadlineStatusBucket;
  label: string;
  formattedDate: string;
  tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'navy' | 'slate';
  isOverdueForMember: boolean;
  isDueToday: boolean;
  isDueSoon: boolean;
  dayDiff: number | null;
  timeZone: string;
}

export interface ReviewAttentionEvaluation {
  label: string;
  formattedSubmittedDate: string;
  ageDays: number;
  isEscalated: boolean;
  tone: 'rose' | 'amber' | 'navy' | 'slate';
}

export function isValidTimezone(tz: string | undefined | null): boolean {
  if (!tz || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function resolveOperationalTimezone(tz?: string | null): string {
  return isValidTimezone(tz) ? tz!.trim() : DEFAULT_OPERATIONAL_TIMEZONE;
}

/**
 * Converts a timestamp to an integer day index in the specified operational timezone
 * so "Due Today" / "Due Tomorrow" / "Overdue by X Days" transitions at midnight in that zone.
 */
export function getCalendarDayNumber(
  value: string | number | Date,
  timeZone = DEFAULT_OPERATIONAL_TIMEZONE,
): number | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const tz = resolveOperationalTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  if (!year || !month || !day) return null;
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function formatDateInTimezone(
  value: string | number | Date | undefined | null,
  timeZone = DEFAULT_OPERATIONAL_TIMEZONE,
): string {
  if (value === undefined || value === null || value === '') return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const tz = resolveOperationalTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).formatToParts(date);
  const day = parts.find((p) => p.type === 'day')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const year = parts.find((p) => p.type === 'year')?.value;
  if (!day || !month || !year) return formatDisplayDate(date);
  return `${day} ${month} ${year}`;
}

export function getTimeAppropriateGreeting(
  timeZone = DEFAULT_OPERATIONAL_TIMEZONE,
  nowMs = Date.now(),
): 'Good morning' | 'Good afternoon' | 'Good evening' | 'Welcome back' {
  const tz = resolveOperationalTimezone(timeZone);
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    hour12: false,
  }).format(new Date(nowMs));
  const hour = Number(hourStr) % 24;
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 22) return 'Good evening';
  return 'Welcome back';
}

/**
 * Evaluates submission deadlines cleanly:
 * - Never marks approved tasks as currently overdue.
 * - Never penalizes members for pending review latency (`submitted`, `under_review`) or unmet prerequisite locks.
 */
export function evaluateTaskDeadlineStatus(params: {
  deadline?: string | null;
  status?: TaskWorkflowStatus;
  blockedByDependencies?: boolean;
  completedAt?: string | null;
  timeZone?: string | null;
  upcomingWindowDays?: number;
  nowMs?: number;
}): DeadlineEvaluation {
  const timeZone = resolveOperationalTimezone(params.timeZone);
  const nowMs = params.nowMs ?? Date.now();
  const upcomingWindowDays = Math.max(1, params.upcomingWindowDays ?? 7);
  const formattedDate = params.deadline ? formatDateInTimezone(params.deadline, timeZone) : '—';
  const deadlineDay = params.deadline ? getCalendarDayNumber(params.deadline, timeZone) : null;
  const todayDay = getCalendarDayNumber(nowMs, timeZone)!;

  if (params.status === 'approved') {
    const completedDay = params.completedAt
      ? getCalendarDayNumber(params.completedAt, timeZone)
      : null;
    const isLate =
      deadlineDay !== null && completedDay !== null && completedDay > deadlineDay;
    return {
      bucket: isLate ? 'completed_late' : 'completed_on_time',
      label: isLate ? 'Completed After Deadline' : 'Completed On Time',
      formattedDate,
      tone: isLate ? 'amber' : 'emerald',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: false,
      dayDiff: deadlineDay !== null && completedDay !== null ? deadlineDay - completedDay : null,
      timeZone,
    };
  }

  if (params.status === 'rejected') {
    return {
      bucket: 'closed',
      label: 'Closed',
      formattedDate,
      tone: 'slate',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: false,
      dayDiff: null,
      timeZone,
    };
  }

  if (params.status === 'submitted' || params.status === 'under_review') {
    return {
      bucket: 'awaiting_review',
      label: 'Pending Review',
      formattedDate,
      tone: 'indigo',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: false,
      dayDiff: deadlineDay !== null ? deadlineDay - todayDay : null,
      timeZone,
    };
  }

  if (params.blockedByDependencies) {
    return {
      bucket: 'blocked',
      label: 'Waiting Prerequisite',
      formattedDate,
      tone: 'amber',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: false,
      dayDiff: deadlineDay !== null ? deadlineDay - todayDay : null,
      timeZone,
    };
  }

  if (deadlineDay === null) {
    return {
      bucket: 'no_deadline',
      label: 'No Deadline',
      formattedDate: 'No Deadline',
      tone: 'slate',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: false,
      dayDiff: null,
      timeZone,
    };
  }

  const dayDiff = deadlineDay - todayDay;
  if (dayDiff < 0) {
    const absDays = Math.abs(dayDiff);
    return {
      bucket: 'overdue',
      label: `Overdue by ${absDays} ${absDays === 1 ? 'Day' : 'Days'}`,
      formattedDate,
      tone: 'rose',
      isOverdueForMember: true,
      isDueToday: false,
      isDueSoon: false,
      dayDiff,
      timeZone,
    };
  }

  if (dayDiff === 0) {
    return {
      bucket: 'due_today',
      label: 'Due Today',
      formattedDate,
      tone: 'amber',
      isOverdueForMember: false,
      isDueToday: true,
      isDueSoon: true,
      dayDiff: 0,
      timeZone,
    };
  }

  if (dayDiff === 1) {
    return {
      bucket: 'due_tomorrow',
      label: 'Due Tomorrow',
      formattedDate,
      tone: 'amber',
      isOverdueForMember: false,
      isDueToday: false,
      isDueSoon: true,
      dayDiff: 1,
      timeZone,
    };
  }

  return {
    bucket: 'upcoming',
    label: `Due in ${dayDiff} Days`,
    formattedDate,
    tone: dayDiff <= upcomingWindowDays ? 'navy' : 'slate',
    isOverdueForMember: false,
    isDueToday: false,
    isDueSoon: dayDiff <= upcomingWindowDays,
    dayDiff,
    timeZone,
  };
}

/**
 * Separates reviewer response latency from member submission deadlines.
 */
export function evaluateReviewAttentionStatus(params: {
  submittedAt?: string | null;
  slaDays?: number;
  timeZone?: string | null;
  nowMs?: number;
}): ReviewAttentionEvaluation {
  const tz = resolveOperationalTimezone(params.timeZone);
  const nowMs = params.nowMs ?? Date.now();
  const slaDays = Math.max(1, params.slaDays ?? 3);
  const formattedSubmittedDate = params.submittedAt
    ? formatDateInTimezone(params.submittedAt, tz)
    : '—';
  const submittedDay = params.submittedAt ? getCalendarDayNumber(params.submittedAt, tz) : null;
  const todayDay = getCalendarDayNumber(nowMs, tz)!;

  if (submittedDay === null) {
    return {
      label: 'Awaiting Review',
      formattedSubmittedDate,
      ageDays: 0,
      isEscalated: false,
      tone: 'navy',
    };
  }

  const ageDays = Math.max(0, todayDay - submittedDay);
  if (ageDays >= slaDays) {
    return {
      label: `Review Due (${ageDays}d waiting)`,
      formattedSubmittedDate,
      ageDays,
      isEscalated: true,
      tone: 'rose',
    };
  }
  if (ageDays === 0) {
    return {
      label: 'Submitted Today',
      formattedSubmittedDate,
      ageDays: 0,
      isEscalated: false,
      tone: 'navy',
    };
  }
  return {
    label: `Submitted ${ageDays}d ago`,
    formattedSubmittedDate,
    ageDays,
    isEscalated: false,
    tone: ageDays >= slaDays - 1 ? 'amber' : 'slate',
  };
}
