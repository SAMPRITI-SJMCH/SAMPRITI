import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Filter,
  Lock,
  MapPin,
  Plus,
  Repeat,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CALENDAR_CONFIG } from '@/config/defaultPortalConfig';
import { backendApi } from '@/services/functions/backendApi';
import type { RecurrenceEditMode } from '@/services/functions/stage5d2bCalendarApi';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import {
  ALLOWED_REMINDER_INTERVALS,
  buildIcsExport,
  daysInMonth,
  deriveUnifiedCalendarItems,
  detectScheduleConflicts,
  filterUnifiedCalendarItems,
  getDateKeyInTimezone,
  shiftDateKeyDays,
  zonedDateTimeToIso,
} from '@/utils/calendarEngine';
import { deriveMeetingCalendarItems } from '@/utils/meetingEngine';
import { formatFriendlyError } from '@/utils/errorMessages';
import type {
  CalendarEventStatus,
  CalendarEventVisibility,
  CalendarScope,
  CalendarViewMode,
  RecurrenceFrequency,
  RecurrenceRule,
  TaskPriority,
  UnifiedCalendarItem,
} from '@/types/domain';

const SCOPE_LABELS: Array<{ id: CalendarScope; label: string; restricted?: boolean }> = [
  { id: 'my_calendar', label: 'My Calendar' },
  { id: 'society_calendar', label: 'Society Calendar' },
  { id: 'project_calendar', label: 'Project Calendar' },
  { id: 'team_calendar', label: 'Team Calendar' },
  { id: 'leadership_calendar', label: 'Leadership Calendar', restricted: true },
];

const WEEKDAY_NAMES_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_NAMES_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function triggerIcsDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const CalendarPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, effectiveRole, gateState } = useAuth();
  const { config } = useConfiguration();
  const {
    members,
    scopedTasks,
    submissions,
    scopedProjects,
    projects,
    visibleMilestones,
    scopedEvents,
    publications,
    scopedAnnouncements,
    sessions,
    teams,
    calendarEvents,
    personalReminders,
    meetings,
    selectedSessionId,
    setSelectedSessionId,
    legacyBaselineSessionId,
    myPermissions,
    hasPermission,
    isViewingHistoricalSession,
  } = usePortalData();

  const uid = profile?.uid || '';
  const timeZone = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);
  const calCfg = config.calendarConfig || DEFAULT_CALENDAR_CONFIG;

  const [viewMode, setViewMode] = useState<CalendarViewMode>(
    profile?.workspacePrefs?.preferredCalendarView || calCfg.defaultView || 'month',
  );
  const [scope, setScope] = useState<CalendarScope>(
    profile?.workspacePrefs?.preferredCalendarScope || 'my_calendar',
  );
  const [firstDayOfWeek, setFirstDayOfWeek] = useState<0 | 1>(
    profile?.workspacePrefs?.preferredCalendarFirstDay !== undefined
      ? profile.workspacePrefs.preferredCalendarFirstDay
      : calCfg.firstDayOfWeek,
  );
  const [anchorDateKey, setAnchorDateKey] = useState<string>(() =>
    getDateKeyInTimezone(Date.now(), timeZone) || new Date().toISOString().slice(0, 10),
  );

  // Sync persisted personal preferences cleanly on account change
  useEffect(() => {
    setViewMode(profile?.workspacePrefs?.preferredCalendarView || calCfg.defaultView || 'month');
    setScope(profile?.workspacePrefs?.preferredCalendarScope || 'my_calendar');
    setFirstDayOfWeek(
      profile?.workspacePrefs?.preferredCalendarFirstDay !== undefined
        ? profile.workspacePrefs.preferredCalendarFirstDay
        : calCfg.firstDayOfWeek,
    );
  }, [uid, profile?.workspacePrefs?.preferredCalendarView, profile?.workspacePrefs?.preferredCalendarScope, profile?.workspacePrefs?.preferredCalendarFirstDay, calCfg.defaultView, calCfg.firstDayOfWeek]);

  // Filters
  const [projectFilter, setProjectFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(true);
  const [showCancelled, setShowCancelled] = useState(true);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  // Detail & Export & Modals
  const [selectedItem, setSelectedItem] = useState<UnifiedCalendarItem | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Custom Schedule Modal State
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<string | undefined>(undefined);
  const [editingOccKey, setEditingOccKey] = useState<string | undefined>(undefined);
  const [editRecurrenceMode, setEditRecurrenceMode] = useState<RecurrenceEditMode>('entire_series');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDesc, setSchedDesc] = useState('');
  const [schedCategory, setSchedCategory] = useState(calCfg.categories[0]?.id || 'society_activity');
  const [schedStartDate, setSchedStartDate] = useState(anchorDateKey);
  const [schedStartTime, setSchedStartTime] = useState('10:00');
  const [schedEndDate, setSchedEndDate] = useState(anchorDateKey);
  const [schedEndTime, setSchedEndTime] = useState('11:30');
  const [schedAllDay, setSchedAllDay] = useState(false);
  const [schedLocation, setSchedLocation] = useState('');
  const [schedMeetingUrl, setSchedMeetingUrl] = useState('');
  const [schedPriority, setSchedPriority] = useState<TaskPriority>('medium');
  const [schedVisibility, setSchedVisibility] = useState<CalendarEventVisibility>(calCfg.defaultVisibility);
  const [schedStatus, setSchedStatus] = useState<CalendarEventStatus>('published');
  const [schedProjectId, setSchedProjectId] = useState('');
  const [schedTeamId, setSchedTeamId] = useState('');
  const [schedParticipants, setSchedParticipants] = useState<string[]>([]);
  const [schedReminders, setSchedReminders] = useState<number[]>(calCfg.defaultReminderIntervals);
  const [schedRecEnabled, setSchedRecEnabled] = useState(false);
  const [schedRecFreq, setSchedRecFreq] = useState<RecurrenceFrequency>('weekly');
  const [schedRecInterval, setSchedRecInterval] = useState(1);
  const [schedRecWeekdays, setSchedRecWeekdays] = useState<number[]>([1]);
  const [schedRecEndType, setSchedRecEndType] = useState<'never' | 'date' | 'count'>('count');
  const [schedRecEndDate, setSchedRecEndDate] = useState('');
  const [schedRecCount, setSchedRecCount] = useState(6);

  // Personal Reminder Modal State
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [editingReminderId, setEditingReminderId] = useState<string | undefined>(undefined);
  const [remTitle, setRemTitle] = useState('');
  const [remNotes, setRemNotes] = useState('');
  const [remDueDate, setRemDueDate] = useState(anchorDateKey);
  const [remDueTime, setRemDueTime] = useState('18:00');
  const [remAllDay, setRemAllDay] = useState(false);
  const [remPriority, setRemPriority] = useState<TaskPriority>('medium');
  const [remRecEnabled, setRemRecEnabled] = useState(false);
  const [remRecFreq, setRemRecFreq] = useState<RecurrenceFrequency>('weekly');
  const [remRecInterval, setRemRecInterval] = useState(1);
  const [remRecCount, setRemRecCount] = useState(4);

  const canAccessLeadership = Boolean(
    effectiveRole === 'super_admin' ||
      effectiveRole === 'secretary' ||
      hasPermission('calendar.manage') ||
      hasPermission('projects.manage') ||
      hasPermission('tasks.manage') ||
      projects.some((p) => p.coordinatorUids.includes(uid) || p.leaderUids.includes(uid)) ||
      teams.some((t) => t.leaderUid === uid),
  );

  const canCreateSocietySchedule = Boolean(
    !isViewingHistoricalSession &&
      (hasPermission('calendar.manage') ||
        (calCfg.allowCoordinatorProjectScheduling &&
          projects.some((p) => p.coordinatorUids.includes(uid) && p.status !== 'archived'))),
  );

  const anchorParts = useMemo(() => {
    const [y, m, d] = anchorDateKey.split('-').map(Number);
    return {
      year: y || new Date().getFullYear(),
      month: m || new Date().getMonth() + 1,
      day: d || new Date().getDate(),
    };
  }, [anchorDateKey]);

  // Bounded view window (+/- 45 days around current month) so recurrence expansion never blows memory
  const { rangeStartMs, rangeEndMs } = useMemo(() => {
    const startMs = Date.UTC(anchorParts.year, anchorParts.month - 2, 1, 0, 0, 0);
    const endMs = Date.UTC(anchorParts.year, anchorParts.month + 2, 0, 23, 59, 59);
    return { rangeStartMs: startMs, rangeEndMs: endMs };
  }, [anchorParts.year, anchorParts.month]);

  const derivedAllItems = useMemo(() => {
    const base = deriveUnifiedCalendarItems({
      uid,
      role: effectiveRole,
      permissions: myPermissions,
      memberBatchOrDepartment: profile?.batchOrDepartment,
      tasks: scopedTasks,
      submissions,
      projects: scopedProjects,
      milestones: visibleMilestones,
      events: scopedEvents,
      publications,
      announcements: scopedAnnouncements,
      sessions,
      teams,
      customEvents: calendarEvents,
      personalReminders,
      calendarConfig: calCfg,
      timeZone,
      rangeStartMs,
      rangeEndMs,
    });
    const mtgItems = deriveMeetingCalendarItems({
      uid,
      role: effectiveRole,
      meetings,
      timeZone,
    });
    return [...base, ...mtgItems].sort((a, b) => a.startAt.localeCompare(b.startAt));
  }, [
    uid,
    effectiveRole,
    myPermissions,
    profile?.batchOrDepartment,
    scopedTasks,
    submissions,
    scopedProjects,
    visibleMilestones,
    scopedEvents,
    publications,
    scopedAnnouncements,
    sessions,
    teams,
    calendarEvents,
    personalReminders,
    meetings,
    calCfg,
    timeZone,
    rangeStartMs,
    rangeEndMs,
  ]);

  const visibleItems = useMemo(
    () =>
      filterUnifiedCalendarItems(derivedAllItems, {
        scope,
        canAccessLeadership,
        projectId: projectFilter,
        teamId: teamFilter,
        eventId: eventFilter,
        category: categoryFilter,
        priority: priorityFilter,
        sessionId: selectedSessionId,
        legacyBaselineSessionId,
        search: searchQuery,
        showCompleted,
        showCancelled,
      }),
    [
      derivedAllItems,
      scope,
      canAccessLeadership,
      projectFilter,
      teamFilter,
      eventFilter,
      categoryFilter,
      priorityFilter,
      selectedSessionId,
      legacyBaselineSessionId,
      searchQuery,
      showCompleted,
      showCancelled,
    ],
  );

  const itemsByDateKey = useMemo(() => {
    const map = new Map<string, UnifiedCalendarItem[]>();
    for (const item of visibleItems) {
      const startKey = getDateKeyInTimezone(item.startAt, timeZone);
      const endKey = item.isMultiDay ? getDateKeyInTimezone(item.endAt, timeZone) : startKey;
      if (!startKey) continue;
      let cursor = startKey;
      let guard = 0;
      while (cursor && cursor <= (endKey || startKey) && guard < 45) {
        const list = map.get(cursor) || [];
        list.push(item);
        map.set(cursor, list);
        if (cursor === endKey) break;
        cursor = shiftDateKeyDays(cursor, 1);
        guard += 1;
      }
    }
    return map;
  }, [visibleItems, timeZone]);

  const activePoliciesToday = useMemo(() => {
    const todayKey = getDateKeyInTimezone(Date.now(), timeZone);
    return (calCfg.academicPolicies || []).filter(
      (p) => p.enabled && todayKey >= p.startDate.slice(0, 10) && todayKey <= p.endDate.slice(0, 10),
    );
  }, [calCfg.academicPolicies, timeZone]);

  const persistPref = async (patch: {
    preferredCalendarView?: CalendarViewMode;
    preferredCalendarScope?: CalendarScope;
    preferredCalendarFirstDay?: 0 | 1;
  }) => {
    await backendApi.saveMyWorkspacePrefs(patch).catch(() => {});
  };

  const handleStepDate = (direction: -1 | 1) => {
    if (viewMode === 'month') {
      const targetMonthZero = anchorParts.month - 1 + direction;
      const d = new Date(Date.UTC(anchorParts.year, targetMonthZero, 1));
      setAnchorDateKey(
        `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`,
      );
    } else if (viewMode === 'week') {
      setAnchorDateKey(shiftDateKeyDays(anchorDateKey, direction * 7));
    } else {
      setAnchorDateKey(shiftDateKeyDays(anchorDateKey, direction));
    }
  };

  const openScheduleCreator = (seedDateKey?: string, existingItem?: UnifiedCalendarItem) => {
    setBanner(null);
    if (existingItem?.editableCustomEvent) {
      const ce = existingItem.editableCustomEvent;
      setEditingScheduleId(ce.id);
      setEditingOccKey(existingItem.occurrenceDateKey);
      setEditRecurrenceMode(ce.recurrence ? 'this_occurrence' : 'entire_series');
      setSchedTitle(existingItem.title);
      setSchedDesc(ce.description);
      setSchedCategory(ce.category);
      setSchedStartDate(getDateKeyInTimezone(existingItem.startAt, timeZone));
      setSchedEndDate(getDateKeyInTimezone(existingItem.endAt, timeZone));
      setSchedStartTime(new Date(existingItem.startAt).toTimeString().slice(0, 5));
      setSchedEndTime(new Date(existingItem.endAt).toTimeString().slice(0, 5));
      setSchedAllDay(ce.allDay);
      setSchedLocation(existingItem.location || '');
      setSchedMeetingUrl(ce.meetingUrl || '');
      setSchedPriority(ce.priority);
      setSchedVisibility(ce.visibility);
      setSchedStatus(ce.status);
      setSchedProjectId(ce.projectId || '');
      setSchedTeamId(ce.teamId || '');
      setSchedParticipants(ce.participantUids || []);
      setSchedReminders(ce.reminderIntervalsMinutes || calCfg.defaultReminderIntervals);
      setSchedRecEnabled(Boolean(ce.recurrence));
      setSchedRecFreq(ce.recurrence?.freq || 'weekly');
      setSchedRecInterval(ce.recurrence?.interval || 1);
      setSchedRecWeekdays(ce.recurrence?.weekdays || [1]);
      setSchedRecEndType(ce.recurrence?.endType || 'count');
      setSchedRecEndDate(ce.recurrence?.endDate || '');
      setSchedRecCount(ce.recurrence?.maxOccurrences || 6);
    } else {
      const dKey = seedDateKey || anchorDateKey;
      const defaultProj = !hasPermission('calendar.manage')
        ? projects.find((p) => p.coordinatorUids.includes(uid) && p.status !== 'archived')
        : undefined;
      setEditingScheduleId(undefined);
      setEditingOccKey(undefined);
      setEditRecurrenceMode('entire_series');
      setSchedTitle('');
      setSchedDesc('');
      setSchedCategory(calCfg.categories[0]?.id || 'society_activity');
      setSchedStartDate(dKey);
      setSchedEndDate(dKey);
      setSchedStartTime('10:00');
      setSchedEndTime('11:30');
      setSchedAllDay(false);
      setSchedLocation('');
      setSchedMeetingUrl('');
      setSchedPriority('medium');
      setSchedVisibility(defaultProj ? 'team_and_project' : calCfg.defaultVisibility);
      setSchedStatus('published');
      setSchedProjectId(defaultProj?.id || '');
      setSchedTeamId('');
      setSchedParticipants([]);
      setSchedReminders(calCfg.defaultReminderIntervals);
      setSchedRecEnabled(false);
      setSchedRecFreq('weekly');
      setSchedRecInterval(1);
      setSchedRecWeekdays([1]);
      setSchedRecEndType('count');
      setSchedRecEndDate('');
      setSchedRecCount(6);
    }
    setShowScheduleModal(true);
  };

  const openReminderCreator = (seedDateKey?: string, existingItem?: UnifiedCalendarItem) => {
    setBanner(null);
    if (existingItem?.editableReminder) {
      const rem = existingItem.editableReminder;
      setEditingReminderId(rem.id);
      setRemTitle(rem.title);
      setRemNotes(rem.notes || '');
      setRemDueDate(rem.dueDate);
      setRemDueTime(rem.dueTime || '18:00');
      setRemAllDay(rem.allDay);
      setRemPriority(rem.priority);
      setRemRecEnabled(Boolean(rem.recurrence));
      setRemRecFreq(rem.recurrence?.freq || 'weekly');
      setRemRecInterval(rem.recurrence?.interval || 1);
      setRemRecCount(rem.recurrence?.maxOccurrences || 4);
    } else {
      setEditingReminderId(undefined);
      setRemTitle('');
      setRemNotes('');
      setRemDueDate(seedDateKey || anchorDateKey);
      setRemDueTime('18:00');
      setRemAllDay(false);
      setRemPriority('medium');
      setRemRecEnabled(false);
      setRemRecFreq('weekly');
      setRemRecInterval(1);
      setRemRecCount(4);
    }
    setShowReminderModal(true);
  };

  // Live conflict check inside schedule composer
  const scheduleCandidateWarnings = useMemo(() => {
    if (!showScheduleModal) return [];
    const sAt = zonedDateTimeToIso(schedStartDate, schedAllDay ? '00:00' : schedStartTime, timeZone);
    const eAt = zonedDateTimeToIso(schedEndDate, schedAllDay ? '23:59' : schedEndTime, timeZone);
    return detectScheduleConflicts({
      candidate: {
        id: editingScheduleId,
        title: schedTitle || 'Draft Schedule',
        startAt: sAt,
        endAt: eAt,
        allDay: schedAllDay,
        location: schedLocation,
        projectId: schedProjectId || undefined,
        teamId: schedTeamId || undefined,
      },
      existingItems: derivedAllItems,
      academicPolicies: calCfg.academicPolicies || [],
      projects,
      tasks: scopedTasks,
      timeZone,
    });
  }, [
    showScheduleModal,
    schedTitle,
    schedStartDate,
    schedStartTime,
    schedEndDate,
    schedEndTime,
    schedAllDay,
    schedLocation,
    schedProjectId,
    schedTeamId,
    editingScheduleId,
    derivedAllItems,
    calCfg.academicPolicies,
    projects,
    scopedTasks,
    timeZone,
  ]);

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const sAt = zonedDateTimeToIso(schedStartDate, schedAllDay ? '00:00' : schedStartTime, timeZone);
      const eAt = zonedDateTimeToIso(schedEndDate, schedAllDay ? '23:59' : schedEndTime, timeZone);
      const catColor =
        calCfg.categories.find((c) => c.id === schedCategory)?.color || '#102542';
      const proj = projects.find((p) => p.id === schedProjectId);
      const tm = teams.find((t) => t.id === schedTeamId) || proj?.teams.find((t) => t.teamId === schedTeamId);
      const rec: RecurrenceRule | null = schedRecEnabled
        ? {
            freq: schedRecFreq,
            interval: Math.max(1, schedRecInterval),
            weekdays: schedRecFreq === 'weekly' ? schedRecWeekdays : undefined,
            endType: schedRecEndType,
            endDate: schedRecEndType === 'date' ? schedRecEndDate : undefined,
            maxOccurrences: schedRecEndType === 'count' ? schedRecCount : undefined,
          }
        : null;

      await backendApi.saveCalendarEvent({
        eventId: editingScheduleId,
        title: schedTitle,
        description: schedDesc,
        category: schedCategory,
        color: catColor,
        startAt: sAt,
        endAt: eAt,
        allDay: schedAllDay,
        timezone: timeZone,
        location: schedLocation,
        meetingUrl: schedMeetingUrl,
        priority: schedPriority,
        participantUids: schedParticipants,
        projectId: proj?.id,
        projectTitle: proj?.title,
        teamId: tm ? ('teamId' in tm ? tm.teamId : tm.id) : undefined,
        teamName: tm ? ('teamName' in tm ? tm.teamName : tm.name) : undefined,
        visibility: schedVisibility,
        status: schedStatus,
        reminderIntervalsMinutes: schedReminders,
        recurrence: rec,
        editMode: editingScheduleId && editingOccKey ? editRecurrenceMode : 'entire_series',
        occurrenceDateKey: editingOccKey,
      });
      setShowScheduleModal(false);
      setSelectedItem(null);
      setBanner({ type: 'ok', text: 'Calendar schedule saved.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: formatFriendlyError(err, 'Unable to save schedule entry.', 'Calendar.saveSchedule').friendlyMessage,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const rec: RecurrenceRule | null = remRecEnabled
        ? {
            freq: remRecFreq,
            interval: Math.max(1, remRecInterval),
            endType: 'count',
            maxOccurrences: remRecCount,
          }
        : null;
      await backendApi.savePersonalReminder({
        reminderId: editingReminderId,
        title: remTitle,
        notes: remNotes,
        dueDate: remDueDate,
        dueTime: remDueTime,
        allDay: remAllDay,
        timezone: timeZone,
        priority: remPriority,
        recurrence: rec,
      });
      setShowReminderModal(false);
      setSelectedItem(null);
      setBanner({ type: 'ok', text: 'Private personal reminder saved.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: formatFriendlyError(err, 'Unable to save personal reminder.', 'Calendar.saveReminder').friendlyMessage,
      });
    } finally {
      setBusy(false);
    }
  };

  // Build grid cells for Month View
  const monthGridCells = useMemo(() => {
    const firstKey = `${anchorParts.year}-${String(anchorParts.month).padStart(2, '0')}-01`;
    const firstDow = new Date(Date.UTC(anchorParts.year, anchorParts.month - 1, 1)).getUTCDay();
    const offset = firstDayOfWeek === 1 ? (firstDow === 0 ? 6 : firstDow - 1) : firstDow;
    const totalDays = daysInMonth(anchorParts.year, anchorParts.month - 1);
    const totalCells = offset + totalDays > 35 ? 42 : 35;
    const startCellKey = shiftDateKeyDays(firstKey, -offset);
    return Array.from({ length: totalCells }, (_, i) => {
      const dateKey = shiftDateKeyDays(startCellKey, i);
      const [y, m, d] = dateKey.split('-').map(Number);
      return {
        dateKey,
        dayNum: d,
        inCurrentMonth: y === anchorParts.year && m === anchorParts.month,
      };
    });
  }, [anchorParts.year, anchorParts.month, firstDayOfWeek]);

  // Build 7 days for Week View
  const weekDays = useMemo(() => {
    const [y, m, d] = anchorDateKey.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const back = firstDayOfWeek === 1 ? (dow === 0 ? 6 : dow - 1) : dow;
    const startKey = shiftDateKeyDays(anchorDateKey, -back);
    return Array.from({ length: 7 }, (_, i) => shiftDateKeyDays(startKey, i));
  }, [anchorDateKey, firstDayOfWeek]);

  const todayKey = getDateKeyInTimezone(Date.now(), timeZone);
  const weekdayHeaders = firstDayOfWeek === 1 ? WEEKDAY_NAMES_MON : WEEKDAY_NAMES_SUN;

  const handleExportScopeIcs = (exportMode: 'my_calendar' | 'society_calendar' | 'filtered' | 'single', singleItem?: UnifiedCalendarItem) => {
    let itemsToExport: UnifiedCalendarItem[] = [];
    let label = 'SAMPRITI Calendar';
    let filename = 'sampriti-calendar.ics';

    if (exportMode === 'single' && singleItem) {
      itemsToExport = [singleItem];
      label = singleItem.title;
      filename = `sampriti-${singleItem.sourceId}.ics`;
    } else if (exportMode === 'my_calendar') {
      itemsToExport = derivedAllItems.filter((i) => i.scopeTags.includes('my_calendar'));
      label = 'SAMPRITI My Calendar';
      filename = 'sampriti-my-calendar.ics';
    } else if (exportMode === 'society_calendar') {
      itemsToExport = derivedAllItems.filter((i) => i.scopeTags.includes('society_calendar'));
      label = 'SAMPRITI Society Calendar';
      filename = 'sampriti-society-calendar.ics';
    } else {
      itemsToExport = visibleItems;
      label = projectFilter !== 'all' ? 'SAMPRITI Project Calendar' : 'SAMPRITI Filtered Calendar';
      filename = 'sampriti-filtered-calendar.ics';
    }

    const ics = buildIcsExport({
      calendarName: label,
      items: itemsToExport,
      callerUid: uid,
      portalBaseUrl: window.location.origin,
    });
    triggerIcsDownload(filename, ics);
    setShowExportMenu(false);
    setBanner({
      type: 'ok',
      text: `Downloaded ${filename} (${itemsToExport.length} visible items). Note: .ics files are point-in-time snapshots and do not auto-sync future updates.`,
    });
  };

  if (gateState !== 'authenticated') return null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Unified Planning &amp; Schedules
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Society Calendar &amp; Personal Reminders
          </h1>
          <p className="text-sm text-slate-600">
            Authoritative tasks, project milestones, events, competitions, academic policies, and private reminders ({timeZone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openReminderCreator(anchorDateKey)}
            className="btn-secondary text-xs"
          >
            <Bell className="h-4 w-4" />
            New Personal Reminder
          </button>
          {canCreateSocietySchedule && (
            <button
              type="button"
              onClick={() => openScheduleCreator(anchorDateKey)}
              className="btn-primary text-xs"
            >
              <Plus className="h-4 w-4" />
              Schedule Activity
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((prev) => !prev)}
              className="btn-secondary text-xs"
              aria-expanded={showExportMenu}
            >
              <Download className="h-4 w-4" />
              Add to Calendar (.ics)
            </button>
            {showExportMenu && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-beige-300 bg-white shadow-xl z-40 p-2 space-y-1 text-xs">
                <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Export Snapshot (.ics)
                </p>
                <button
                  type="button"
                  onClick={() => handleExportScopeIcs('my_calendar')}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-beige-100 font-semibold text-navy-900"
                >
                  My Calendar
                </button>
                <button
                  type="button"
                  onClick={() => handleExportScopeIcs('society_calendar')}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-beige-100 font-semibold text-navy-900"
                >
                  Authorized Society Calendar
                </button>
                <button
                  type="button"
                  onClick={() => handleExportScopeIcs('filtered')}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-beige-100 font-semibold text-navy-900"
                >
                  Current Scope / Filtered Range
                </button>
                <p className="px-2.5 pt-1 text-[10px] text-slate-500 border-t border-beige-200">
                  Downloaded files are static snapshots and do not auto-sync future portal updates.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {activePoliciesToday.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-950 flex flex-wrap items-center gap-3">
          <AlertTriangle className="h-4 w-4 text-rose-700 shrink-0" />
          <span>
            <strong>Active Academic Window:</strong>{' '}
            {activePoliciesToday.map((p) => `${p.title} (${p.startDate} to ${p.endDate})`).join(' • ')}
          </span>
        </div>
      )}

      {/* Scope Switcher */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Calendar scopes">
        {SCOPE_LABELS.filter((s) => !s.restricted || canAccessLeadership).map((s) => {
          const active = scope === s.id;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setScope(s.id);
                void persistPref({ preferredCalendarScope: s.id });
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                active
                  ? 'bg-navy-900 border-navy-900 text-white shadow-sm'
                  : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Navigation Bar: Today / Prev / Next / Date Jump / Search / View Switcher */}
      <div className="portal-card p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAnchorDateKey(todayKey)}
              className="btn-secondary text-xs px-3 py-1.5"
            >
              Today
            </button>
            <div className="inline-flex rounded-xl border border-beige-300 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => handleStepDate(-1)}
                className="p-2 hover:bg-beige-100 text-navy-800"
                aria-label="Previous period"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleStepDate(1)}
                className="p-2 hover:bg-beige-100 text-navy-800 border-l border-beige-200"
                aria-label="Next period"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <h2 className="font-serif text-xl font-bold text-navy-900 px-1">
              {MONTH_NAMES[anchorParts.month - 1]} {anchorParts.year}
              {viewMode === 'day' && ` • Day ${anchorParts.day}`}
            </h2>
            <input
              type="date"
              value={anchorDateKey}
              onChange={(e) => {
                if (e.target.value) setAnchorDateKey(e.target.value);
              }}
              aria-label="Jump to date"
              className="input-field text-xs py-1.5 w-36"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-beige-300 bg-white p-1 text-xs font-semibold">
              {(['month', 'week', 'day', 'agenda'] as CalendarViewMode[]).map((vm) => (
                <button
                  key={vm}
                  type="button"
                  onClick={() => {
                    setViewMode(vm);
                    void persistPref({ preferredCalendarView: vm });
                  }}
                  className={`rounded-lg px-3 py-1 capitalize transition ${
                    viewMode === vm
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  {vm}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                const next: 0 | 1 = firstDayOfWeek === 1 ? 0 : 1;
                setFirstDayOfWeek(next);
                void persistPref({ preferredCalendarFirstDay: next });
              }}
              className="btn-secondary text-xs px-2.5 py-1.5"
              title="Toggle first day of week"
            >
              Week: {firstDayOfWeek === 1 ? 'Mon' : 'Sun'}
            </button>
          </div>
        </div>

        {/* Search & Core Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-beige-200 text-xs">
          <div className="md:col-span-4 relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search schedules, projects, venues, reminders..."
              className="input-field pl-8 text-xs"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by project"
            >
              <option value="all">All Projects</option>
              {scopedProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {calCfg.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
              <option value="personal_reminder">Personal Reminder</option>
            </select>
          </div>
          <div className="md:col-span-3 flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setShowMoreFilters((prev) => !prev)}
              className="btn-secondary text-xs px-3 py-1.5"
            >
              <Filter className="h-3.5 w-3.5" />
              {showMoreFilters ? 'Fewer Filters' : 'More Filters'}
            </button>
            <button
              type="button"
              onClick={() => {
                setProjectFilter('all');
                setTeamFilter('all');
                setEventFilter('all');
                setCategoryFilter('all');
                setPriorityFilter('all');
                setSearchQuery('');
                setShowCompleted(true);
                setShowCancelled(true);
              }}
              className="btn-secondary text-xs px-2.5 py-1.5"
            >
              Reset
            </button>
          </div>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 text-xs">
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by team"
            >
              <option value="all">All Teams</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by event"
            >
              <option value="all">All Events</option>
              {scopedEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="input-field"
              aria-label="Filter by priority"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="input-field"
              aria-label="Academic session filter"
            >
              <option value="all">All Sessions</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.status})
                </option>
              ))}
            </select>
            <div className="flex items-center gap-3 px-2">
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => setShowCompleted(e.target.checked)}
                />
                Completed
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={showCancelled}
                  onChange={(e) => setShowCancelled(e.target.checked)}
                />
                Cancelled
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Main Layout: Calendar Surface + Optional Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className={selectedItem ? 'xl:col-span-8' : 'xl:col-span-12'}>
          {/* VIEW 1: MONTH VIEW */}
          {viewMode === 'month' && (
            <div className="portal-card overflow-hidden">
              <div className="hidden md:grid grid-cols-7 border-b border-beige-200 bg-beige-50 text-[11px] font-bold uppercase tracking-wider text-navy-800">
                {weekdayHeaders.map((wd) => (
                  <div key={wd} className="px-3 py-2.5 text-center border-r border-beige-200 last:border-r-0">
                    {wd}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0">
                {monthGridCells.map((cell) => {
                  const dayItems = itemsByDateKey.get(cell.dateKey) || [];
                  const isToday = cell.dateKey === todayKey;
                  const isSelected = cell.dateKey === anchorDateKey;
                  return (
                    <div
                      key={cell.dateKey}
                      onClick={() => setAnchorDateKey(cell.dateKey)}
                      className={`min-h-[112px] p-2 border-b border-r border-beige-200 transition cursor-pointer ${
                        !cell.inCurrentMonth ? 'bg-beige-50/50 text-slate-400' : 'bg-white'
                      } ${isSelected ? 'ring-2 ring-inset ring-navy-800/40' : ''}`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                            isToday
                              ? 'bg-navy-900 text-white'
                              : cell.inCurrentMonth
                                ? 'text-navy-900'
                                : 'text-slate-400'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {dayItems.length > 0 && (
                          <span className="md:hidden text-[10px] font-semibold text-navy-700">
                            {dayItems.length} item{dayItems.length === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {dayItems.slice(0, 3).map((item) => (
                          <button
                            key={`${cell.dateKey}_${item.id}`}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedItem(item);
                            }}
                            style={{ borderLeftColor: item.color }}
                            className={`w-full text-left rounded border border-beige-200 border-l-4 px-1.5 py-0.5 text-[11px] font-semibold truncate hover:bg-beige-50 ${
                              item.isCancelledOrArchived
                                ? 'line-through opacity-60 bg-slate-50 text-slate-500'
                                : item.isCompleted
                                  ? 'opacity-70 bg-emerald-50/40 text-navy-800'
                                  : 'bg-beige-50/70 text-navy-900'
                            }`}
                          >
                            {item.title}
                          </button>
                        ))}
                        {dayItems.length > 3 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnchorDateKey(cell.dateKey);
                              setViewMode('day');
                            }}
                            className="text-[10px] font-bold text-navy-700 hover:underline pl-1"
                          >
                            +{dayItems.length - 3} more
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW 2: WEEK VIEW */}
          {viewMode === 'week' && (
            <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
              {weekDays.map((dk) => {
                const dayItems = itemsByDateKey.get(dk) || [];
                const isToday = dk === todayKey;
                return (
                  <div
                    key={dk}
                    className={`portal-card p-3 space-y-2 min-h-[260px] ${
                      isToday ? 'border-navy-800 ring-1 ring-navy-700' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-beige-200 pb-2">
                      <span className={`text-xs font-bold ${isToday ? 'text-navy-900' : 'text-slate-600'}`}>
                        {formatDateInTimezone(`${dk}T12:00:00Z`, timeZone)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openReminderCreator(dk)}
                        className="text-navy-700 hover:text-navy-900"
                        title="Add reminder on this date"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {dayItems.map((item) => (
                        <button
                          key={`${dk}_${item.id}`}
                          type="button"
                          onClick={() => setSelectedItem(item)}
                          style={{ borderLeftColor: item.color }}
                          className={`w-full text-left rounded-lg border border-beige-200 border-l-4 p-2 text-xs hover:bg-beige-50 ${
                            item.isCancelledOrArchived ? 'line-through opacity-60' : ''
                          }`}
                        >
                          <p className="font-bold text-navy-900 line-clamp-2">{item.title}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {item.allDay
                              ? 'All day'
                              : new Date(item.startAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                          </p>
                        </button>
                      ))}
                      {dayItems.length === 0 && (
                        <p className="text-[11px] italic text-slate-400">Clear</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* VIEW 3: DAY VIEW */}
          {viewMode === 'day' && (
            <div className="portal-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
                <div>
                  <h3 className="font-serif text-xl font-bold text-navy-900">
                    {formatDateInTimezone(`${anchorDateKey}T12:00:00Z`, timeZone)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {(itemsByDateKey.get(anchorDateKey) || []).length} scheduled item(s)
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openReminderCreator(anchorDateKey)}
                    className="btn-secondary text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Reminder
                  </button>
                  {canCreateSocietySchedule && (
                    <button
                      type="button"
                      onClick={() => openScheduleCreator(anchorDateKey)}
                      className="btn-primary text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Schedule
                    </button>
                  )}
                </div>
              </div>

              {(itemsByDateKey.get(anchorDateKey) || []).length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No schedules or deadlines fall on this date under your active filters.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(itemsByDateKey.get(anchorDateKey) || []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedItem(item)}
                      style={{ borderLeftColor: item.color }}
                      className="w-full text-left rounded-xl border border-beige-200 border-l-4 bg-white p-4 hover:bg-beige-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                          <span className="rounded-full bg-beige-100 px-2 py-0.5 text-navy-800">
                            {item.sourceType.replace(/_/g, ' ')}
                          </span>
                          <span className="rounded-full bg-navy-50 px-2 py-0.5 text-navy-800">
                            {item.statusLabel}
                          </span>
                          {item.isRecurringInstance && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-800">
                              <Repeat className="h-2.5 w-2.5" /> Recurring
                            </span>
                          )}
                        </div>
                        <p className={`text-sm font-bold text-navy-900 ${item.isCancelledOrArchived ? 'line-through text-slate-500' : ''}`}>
                          {item.title}
                        </p>
                        {item.location && (
                          <p className="text-xs text-slate-600 flex items-center gap-1">
                            <MapPin className="h-3 w-3" /> {item.location}
                          </p>
                        )}
                      </div>
                      <span className="text-xs font-mono font-semibold text-navy-800 shrink-0">
                        {item.allDay
                          ? 'All Day'
                          : new Date(item.startAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 4: AGENDA VIEW */}
          {viewMode === 'agenda' && (
            <div className="portal-card p-6 space-y-4">
              {visibleItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 space-y-1">
                  <CalendarIcon className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="font-semibold text-navy-900">No upcoming schedule items match these filters.</p>
                  <p>Switch calendar scope or adjust project/category filters to view additional entries.</p>
                </div>
              ) : (
                <div className="divide-y divide-beige-100">
                  {visibleItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedItem(item)}
                      className="py-3.5 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-beige-50/70 rounded-xl transition"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className="mt-1 h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase">
                            <span className="text-navy-700">{item.sourceType.replace(/_/g, ' ')}</span>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-600">{item.visibilityLabel}</span>
                          </div>
                          <p className={`text-sm font-bold text-navy-900 truncate ${item.isCancelledOrArchived ? 'line-through text-slate-500' : ''}`}>
                            {item.title}
                          </p>
                          {item.description && (
                            <p className="text-xs text-slate-600 line-clamp-1">{item.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <div className="text-right">
                          <p className="font-semibold text-navy-900">
                            {formatDateInTimezone(item.startAt, timeZone)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {item.allDay
                              ? 'All Day'
                              : new Date(item.startAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Contextual Detail Drawer */}
        {selectedItem && (
          <aside className="xl:col-span-4 portal-card p-5 space-y-4 sticky top-6">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <span
                  className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase text-white"
                  style={{ backgroundColor: selectedItem.color }}
                >
                  {selectedItem.sourceType.replace(/_/g, ' ')}
                </span>
                <h3 className="font-serif text-xl font-bold text-navy-900">
                  {selectedItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-beige-100"
                aria-label="Close detail panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-700 border-t border-b border-beige-200 py-3">
              <p className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-navy-700 shrink-0" />
                <span>
                  {formatDateInTimezone(selectedItem.startAt, timeZone)}{' '}
                  {selectedItem.allDay
                    ? '(All Day)'
                    : `${new Date(selectedItem.startAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`}
                </span>
              </p>
              {selectedItem.location && (
                <p className="flex items-center gap-2">
                  <MapPin className="h-3.5 w-3.5 text-navy-700 shrink-0" />
                  <span>{selectedItem.location}</span>
                </p>
              )}
              {selectedItem.meetingUrl && (
                <p className="flex items-center gap-2">
                  <ExternalLink className="h-3.5 w-3.5 text-navy-700 shrink-0" />
                  <a
                    href={selectedItem.meetingUrl}
                    target={selectedItem.meetingUrl.startsWith('http') ? '_blank' : undefined}
                    rel={selectedItem.meetingUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
                    className="text-navy-800 font-semibold hover:underline truncate"
                  >
                    Open Session Link
                  </a>
                </p>
              )}
              <p className="flex items-center gap-2">
                <Lock className="h-3.5 w-3.5 text-navy-700 shrink-0" />
                <span>
                  Scope: <strong>{selectedItem.visibilityLabel}</strong> • Status:{' '}
                  <strong className="capitalize">{selectedItem.statusLabel}</strong>
                </span>
              </p>
              {selectedItem.participantUids && selectedItem.participantUids.length > 0 && (
                <p className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-navy-700 shrink-0" />
                  <span>{selectedItem.participantUids.length} invited participant(s)</span>
                </p>
              )}
            </div>

            {selectedItem.description && (
              <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                {selectedItem.description}
              </p>
            )}

            <div className="space-y-2 pt-1">
              {selectedItem.actionRoute && selectedItem.actionRoute !== '/calendar' && (
                <button
                  type="button"
                  onClick={() => navigate(selectedItem.actionRoute)}
                  className="btn-primary w-full text-xs"
                >
                  Open Source Record
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => handleExportScopeIcs('single', selectedItem)}
                className="btn-secondary w-full text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download Single .ics Event
              </button>

              {/* Personal Reminder Actions */}
              {selectedItem.editableReminder && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await backendApi.togglePersonalReminderComplete({
                        reminderId: selectedItem.editableReminder!.id,
                        completed: !selectedItem.editableReminder!.completed,
                      });
                      setSelectedItem(null);
                      setBusy(false);
                    }}
                    className="btn-secondary text-xs"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {selectedItem.editableReminder.completed ? 'Reopen' : 'Complete'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await backendApi.snoozePersonalReminder({
                        reminderId: selectedItem.editableReminder!.id,
                        snoozeMinutes: 60,
                      });
                      setBanner({ type: 'ok', text: 'Reminder snoozed for 1 hour.' });
                      setBusy(false);
                    }}
                    className="btn-secondary text-xs"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Snooze 1h
                  </button>
                  <button
                    type="button"
                    onClick={() => openReminderCreator(undefined, selectedItem)}
                    className="btn-secondary text-xs"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await backendApi.deletePersonalReminder({
                        reminderId: selectedItem.editableReminder!.id,
                      });
                      setSelectedItem(null);
                      setBusy(false);
                    }}
                    className="btn-secondary text-xs text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              )}

              {/* Custom Schedule Organizer Actions */}
              {selectedItem.editableCustomEvent &&
                !selectedItem.isCancelledOrArchived &&
                (hasPermission('calendar.manage') ||
                  selectedItem.editableCustomEvent.createdByUid === uid) && (
                  <div className="space-y-2 pt-2 border-t border-beige-200">
                    <button
                      type="button"
                      onClick={() => openScheduleCreator(undefined, selectedItem)}
                      className="btn-secondary w-full text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit / Reschedule
                    </button>
                    {selectedItem.editableCustomEvent.recurrence && selectedItem.occurrenceDateKey && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          const ce = selectedItem.editableCustomEvent!;
                          await backendApi.saveCalendarEvent({
                            eventId: ce.id,
                            title: ce.title,
                            description: ce.description,
                            category: ce.category,
                            color: ce.color,
                            startAt: selectedItem.startAt,
                            endAt: selectedItem.endAt,
                            allDay: ce.allDay,
                            timezone: ce.timezone,
                            priority: ce.priority,
                            participantUids: ce.participantUids,
                            visibility: ce.visibility,
                            status: ce.status,
                            reminderIntervalsMinutes: ce.reminderIntervalsMinutes,
                            editMode: 'this_occurrence',
                            occurrenceDateKey: selectedItem.occurrenceDateKey,
                            cancelOccurrenceOnly: true,
                          });
                          setSelectedItem(null);
                          setBusy(false);
                          setBanner({ type: 'ok', text: `Cancelled occurrence on ${selectedItem.occurrenceDateKey}.` });
                        }}
                        className="btn-secondary w-full text-xs text-rose-700"
                      >
                        Cancel This Occurrence Only
                      </button>
                    )}
                  </div>
                )}
            </div>
          </aside>
        )}
      </div>

      {/* Create / Edit Custom Schedule Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 overflow-y-auto">
          <div className="portal-card w-full max-w-2xl p-6 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {editingScheduleId ? 'Edit / Reschedule Calendar Activity' : 'Schedule Society Activity'}
              </h2>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editingScheduleId && editingOccKey && (
              <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3 text-xs space-y-1.5">
                <p className="font-bold text-navy-900">Recurring Series Edit Scope ({editingOccKey}):</p>
                <div className="flex flex-wrap gap-3">
                  {(
                    [
                      ['this_occurrence', 'This occurrence only'],
                      ['this_and_future', 'This and future occurrences'],
                      ['entire_series', 'Entire series'],
                    ] as const
                  ).map(([mode, label]) => (
                    <label key={mode} className="inline-flex items-center gap-1.5 font-semibold">
                      <input
                        type="radio"
                        name="recEditMode"
                        checked={editRecurrenceMode === mode}
                        onChange={() => setEditRecurrenceMode(mode)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Live Conflict & Academic Restriction Detection */}
            {scheduleCandidateWarnings.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2 text-xs text-amber-950">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Schedule &amp; Workload Advisory Warnings ({scheduleCandidateWarnings.length})
                </p>
                <ul className="space-y-1">
                  {scheduleCandidateWarnings.map((w) => (
                    <li key={w.id}>
                      <strong>[{w.kind.replace(/_/g, ' ')}] {w.title}:</strong> {w.details}
                    </li>
                  ))}
                </ul>
                <p className="text-[10px] text-amber-800">
                  Visibility notice: Conflict detection checks only schedules visible to your role; other members&apos; private reminders and restricted leadership calendars remain confidential. You may still proceed if authorized.
                </p>
              </div>
            )}

            <form onSubmit={handleSaveSchedule} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold uppercase text-navy-800">Title</label>
                <input
                  required
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="e.g., Editorial Board Copyfreeze Review"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Category</label>
                  <select
                    value={schedCategory}
                    onChange={(e) => setSchedCategory(e.target.value)}
                    className="input-field mt-1"
                  >
                    {calCfg.categories.filter((c) => c.enabled).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Priority</label>
                  <select
                    value={schedPriority}
                    onChange={(e) => setSchedPriority(e.target.value as TaskPriority)}
                    className="input-field mt-1"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Status</label>
                  <select
                    value={schedStatus}
                    onChange={(e) => setSchedStatus(e.target.value as CalendarEventStatus)}
                    className="input-field mt-1"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                    <option value="rescheduled">Rescheduled</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="archived">Archived (Locks Edits)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Start Date</label>
                  <input
                    type="date"
                    required
                    value={schedStartDate}
                    onChange={(e) => {
                      setSchedStartDate(e.target.value);
                      if (e.target.value > schedEndDate) setSchedEndDate(e.target.value);
                    }}
                    className="input-field mt-1"
                  />
                </div>
                {!schedAllDay && (
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Start Time</label>
                    <input
                      type="time"
                      value={schedStartTime}
                      onChange={(e) => setSchedStartTime(e.target.value)}
                      className="input-field mt-1"
                    />
                  </div>
                )}
                <div>
                  <label className="font-semibold uppercase text-navy-800">End Date</label>
                  <input
                    type="date"
                    required
                    value={schedEndDate}
                    onChange={(e) => setSchedEndDate(e.target.value)}
                    className="input-field mt-1"
                  />
                </div>
                {!schedAllDay && (
                  <div>
                    <label className="font-semibold uppercase text-navy-800">End Time</label>
                    <input
                      type="time"
                      value={schedEndTime}
                      onChange={(e) => setSchedEndTime(e.target.value)}
                      className="input-field mt-1"
                    />
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
                <input
                  type="checkbox"
                  checked={schedAllDay}
                  onChange={(e) => setSchedAllDay(e.target.checked)}
                />
                All-Day Schedule
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Location / Venue</label>
                  <input
                    list="sampriti_cal_locations"
                    value={schedLocation}
                    onChange={(e) => setSchedLocation(e.target.value)}
                    className="input-field mt-1"
                    placeholder="Select registered hall or enter venue"
                  />
                  <datalist id="sampriti_cal_locations">
                    {calCfg.locations.map((loc) => (
                      <option key={loc} value={loc} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Validated Meeting Link (Optional)</label>
                  <input
                    value={schedMeetingUrl}
                    onChange={(e) => setSchedMeetingUrl(e.target.value)}
                    className="input-field mt-1"
                    placeholder="https://..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Visibility</label>
                  <select
                    value={schedVisibility}
                    disabled={!hasPermission('calendar.manage')}
                    onChange={(e) => setSchedVisibility(e.target.value as CalendarEventVisibility)}
                    className="input-field mt-1 disabled:opacity-60"
                  >
                    <option value="all_members">All Active Members</option>
                    <option value="team_and_project">Team / Project Participants</option>
                    <option value="leadership_only">Leadership Only</option>
                    <option value="selected_participants">Selected Participants</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Linked Project</label>
                  <select
                    value={schedProjectId}
                    onChange={(e) => setSchedProjectId(e.target.value)}
                    className="input-field mt-1"
                  >
                    <option value="">None</option>
                    {scopedProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Linked Team</label>
                  <select
                    value={schedTeamId}
                    onChange={(e) => setSchedTeamId(e.target.value)}
                    className="input-field mt-1"
                  >
                    <option value="">None</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Recurrence Builder */}
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2">
                <label className="inline-flex items-center gap-2 font-bold text-navy-900">
                  <input
                    type="checkbox"
                    checked={schedRecEnabled}
                    onChange={(e) => setSchedRecEnabled(e.target.checked)}
                  />
                  Repeat Schedule (Bounded Recurrence)
                </label>
                {schedRecEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <select
                      value={schedRecFreq}
                      onChange={(e) => setSchedRecFreq(e.target.value as RecurrenceFrequency)}
                      className="input-field"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={52}
                      value={schedRecInterval}
                      onChange={(e) => setSchedRecInterval(Number(e.target.value) || 1)}
                      className="input-field"
                      placeholder="Every N"
                    />
                    <div className="flex gap-1.5">
                      <select
                        value={schedRecEndType}
                        onChange={(e) => setSchedRecEndType(e.target.value as 'never' | 'date' | 'count')}
                        className="input-field"
                      >
                        <option value="count">After N times</option>
                        <option value="date">Until Date</option>
                        <option value="never">Horizon Bounded</option>
                      </select>
                      {schedRecEndType === 'count' && (
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={schedRecCount}
                          onChange={(e) => setSchedRecCount(Number(e.target.value) || 6)}
                          className="input-field w-20"
                        />
                      )}
                      {schedRecEndType === 'date' && (
                        <input
                          type="date"
                          value={schedRecEndDate}
                          onChange={(e) => setSchedRecEndDate(e.target.value)}
                          className="input-field"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold uppercase text-navy-800">Participants (Optional)</label>
                <div className="mt-1 max-h-28 overflow-y-auto rounded-xl border border-beige-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {members
                    .filter((m) => m.status === 'active')
                    .map((m) => (
                      <label key={m.uid} className="inline-flex items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={schedParticipants.includes(m.uid)}
                          onChange={(e) =>
                            setSchedParticipants((prev) =>
                              e.target.checked ? [...prev, m.uid] : prev.filter((x) => x !== m.uid),
                            )
                          }
                        />
                        {m.name} ({m.designation})
                      </label>
                    ))}
                </div>
              </div>

              <div>
                <label className="font-semibold uppercase text-navy-800">Reminder Lead Times (Spark Tier-2)</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  {ALLOWED_REMINDER_INTERVALS.map((opt) => {
                    const checked = schedReminders.includes(opt.minutes);
                    return (
                      <label
                        key={opt.minutes}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          checked ? 'border-navy-700 bg-navy-50 text-navy-900' : 'border-beige-200 bg-white text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSchedReminders((prev) =>
                              e.target.checked
                                ? [...prev, opt.minutes]
                                : prev.filter((x) => x !== opt.minutes),
                            )
                          }
                        />
                        {opt.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-semibold uppercase text-navy-800">Description</label>
                <textarea
                  rows={3}
                  value={schedDesc}
                  onChange={(e) => setSchedDesc(e.target.value)}
                  className="input-field mt-1"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowScheduleModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? 'Saving...' : 'Save Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Private Personal Reminder Modal */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 overflow-y-auto">
          <div className="portal-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-navy-900">
                {editingReminderId ? 'Edit Personal Reminder' : 'New Private Personal Reminder'}
              </h2>
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-950">
              Private reminders are strictly readable only by your own account (`ownerUid == uid`). Administrators, coordinators, and team leaders cannot view them.
            </p>
            <form onSubmit={handleSaveReminder} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold uppercase text-navy-800">Reminder Title</label>
                <input
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="e.g., Proofread editorial bibliography notes"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Due Date</label>
                  <input
                    type="date"
                    required
                    value={remDueDate}
                    onChange={(e) => setRemDueDate(e.target.value)}
                    className="input-field mt-1"
                  />
                </div>
                {!remAllDay && (
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Time</label>
                    <input
                      type="time"
                      value={remDueTime}
                      onChange={(e) => setRemDueTime(e.target.value)}
                      className="input-field mt-1"
                    />
                  </div>
                )}
                <div>
                  <label className="font-semibold uppercase text-navy-800">Priority</label>
                  <select
                    value={remPriority}
                    onChange={(e) => setRemPriority(e.target.value as TaskPriority)}
                    className="input-field mt-1"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
                <input
                  type="checkbox"
                  checked={remAllDay}
                  onChange={(e) => setRemAllDay(e.target.checked)}
                />
                All-Day Reminder
              </label>

              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2">
                <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
                  <input
                    type="checkbox"
                    checked={remRecEnabled}
                    onChange={(e) => setRemRecEnabled(e.target.checked)}
                  />
                  Repeat Reminder
                </label>
                {remRecEnabled && (
                  <div className="grid grid-cols-3 gap-2">
                    <select
                      value={remRecFreq}
                      onChange={(e) => setRemRecFreq(e.target.value as RecurrenceFrequency)}
                      className="input-field"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={remRecInterval}
                      onChange={(e) => setRemRecInterval(Number(e.target.value) || 1)}
                      className="input-field"
                    />
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={remRecCount}
                      onChange={(e) => setRemRecCount(Number(e.target.value) || 4)}
                      className="input-field"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold uppercase text-navy-800">Private Notes (Optional)</label>
                <textarea
                  rows={3}
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  className="input-field mt-1"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowReminderModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? 'Saving...' : 'Save Private Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
