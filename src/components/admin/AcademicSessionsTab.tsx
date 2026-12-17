import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Info,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import {
  computeRolloverPreflight,
  computeSessionLeaderboard,
} from '@/services/db/sessions.repo';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type {
  AcademicSession,
  RolloverOngoingEventAction,
  RolloverUnfinishedTaskAction,
} from '@/types/domain';

interface AcademicSessionsTabProps {
  isSuperAdmin: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

export const AcademicSessionsTab: React.FC<AcademicSessionsTabProps> = ({
  isSuperAdmin,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const navigate = useNavigate();
  const {
    sessions,
    activeSession,
    activeSessionPointer,
    legacyBaselineSessionId,
    setSelectedSessionId,
    members,
    events,
    tasks,
    creditTransactions,
    announcements,
    successionRecord,
  } = usePortalData();

  // New session form
  const [newLabel, setNewLabel] = useState('2027–2028');
  const [newTitle, setNewTitle] = useState('Academic Session 2027–2028 (Volume 5)');
  const [newStartDate, setNewStartDate] = useState('2027-07-01');
  const [newEndDate, setNewEndDate] = useState('2028-06-30');
  const [newDescription, setNewDescription] = useState('');

  // Rollover controls (rehydrate from saved activeSession.rollover when available)
  const savedRollover = activeSession?.rollover;
  const upcomingSessions = useMemo(
    () => sessions.filter((s) => s.status === 'upcoming'),
    [sessions],
  );
  const archivedSessions = useMemo(
    () => sessions.filter((s) => s.status === 'archived'),
    [sessions],
  );

  const [targetNextSessionId, setTargetNextSessionId] = useState<string>(
    () => savedRollover?.targetNextSessionId || '',
  );
  const [unfinishedTaskAction, setUnfinishedTaskAction] = useState<RolloverUnfinishedTaskAction>(
    () => savedRollover?.unfinishedTaskAction || 'carry_forward',
  );
  const [ongoingEventAction, setOngoingEventAction] = useState<RolloverOngoingEventAction>(
    () => savedRollover?.ongoingEventAction || 'mark_completed',
  );
  const [confirmExecuteRollover, setConfirmExecuteRollover] = useState(false);
  const [inspectedArchive, setInspectedArchive] = useState<AcademicSession | null>(null);

  const effectiveTargetId =
    targetNextSessionId && upcomingSessions.some((s) => s.id === targetNextSessionId)
      ? targetNextSessionId
      : savedRollover?.targetNextSessionId &&
          upcomingSessions.some((s) => s.id === savedRollover.targetNextSessionId)
        ? savedRollover.targetNextSessionId
        : upcomingSessions[0]?.id || '';

  const preflight = useMemo(() => {
    if (!activeSession) return null;
    return computeRolloverPreflight({
      closingSessionId: activeSession.id,
      legacyBaselineSessionId,
      events,
      tasks,
      creditTransactions,
      announcements,
    });
  }, [activeSession, legacyBaselineSessionId, events, tasks, creditTransactions, announcements]);

  const previewLeaderboard = useMemo(() => {
    if (!activeSession) return [];
    return computeSessionLeaderboard({
      members,
      creditTransactions,
      tasks,
      sessionId: activeSession.id,
      legacyBaselineSessionId,
    }).slice(0, 5);
  }, [activeSession, members, creditTransactions, tasks, legacyBaselineSessionId]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    onActionStart();
    try {
      const slug = newLabel
        .trim()
        .toLowerCase()
        .replace(/[–—\s]+/g, '-')
        .replace(/[^a-z0-9_-]/g, '');
      const activateImmediately = !activeSession && !activeSessionPointer;
      const res = await backendApi.createAcademicSession({
        sessionId: slug,
        label: newLabel,
        title: newTitle,
        startDate: new Date(newStartDate).toISOString(),
        endDate: new Date(newEndDate).toISOString(),
        description: newDescription,
        activateImmediately,
      });
      onSuccess(
        activateImmediately
          ? `Academic session "${res.sessionId}" created and set as the active session.`
          : `Upcoming academic session "${res.sessionId}" scheduled cleanly.`,
      );
      setTargetNextSessionId(res.sessionId);
      setNewDescription('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to create academic session.');
    } finally {
      onActionEnd();
    }
  };

  const handleSaveRolloverStep = async (phase: 'preflight_reviewed' | 'snapshots_captured') => {
    if (!activeSession || !effectiveTargetId || !preflight) return;
    onActionStart();
    try {
      await backendApi.saveAnnualRolloverProgress({
        closingSessionId: activeSession.id,
        targetNextSessionId: effectiveTargetId,
        unfinishedTaskAction,
        ongoingEventAction,
        phase,
        preflightCounts: {
          unfinishedTasksCount: preflight.unfinishedTasks.length,
          ongoingEventsCount: preflight.ongoingEvents.length,
        },
        snapshots:
          phase === 'snapshots_captured'
            ? {
                members,
                events,
                tasks,
                creditTransactions,
                announcements,
                legacyBaselineSessionId,
              }
            : undefined,
      });
      onSuccess(
        phase === 'preflight_reviewed'
          ? 'Rollover Step 1 checkpoint saved. You can safely close the browser and resume later.'
          : 'Rollover Step 2 snapshots (office bearers, session leaderboard & stats) captured safely.',
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save rollover checkpoint.');
    } finally {
      onActionEnd();
    }
  };

  const handleExecuteRollover = async () => {
    if (!activeSession || !effectiveTargetId || !activeSessionPointer) return;
    onActionStart();
    try {
      const res = await backendApi.executeAnnualRollover({
        closingSessionId: activeSession.id,
        nextSessionId: effectiveTargetId,
        unfinishedTaskAction,
        ongoingEventAction,
        expectedRolloverVersion: activeSessionPointer.rolloverVersion,
        members,
        events,
        tasks,
        creditTransactions,
        announcements,
        legacyBaselineSessionId,
      });
      setConfirmExecuteRollover(false);
      setSelectedSessionId(res.activatedSessionId);
      onSuccess(
        `Annual Rollover complete: "${res.archivedSessionId}" archived cleanly and "${res.activatedSessionId}" is now live (${res.carriedForwardCount} tasks carried forward, ${res.completedEventsCount} ongoing events marked completed). Lifetime credits preserved intact.`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Annual Rollover could not be completed.');
    } finally {
      onActionEnd();
    }
  };

  const currentPhase = activeSession?.rollover?.phase || 'not_started';
  const rolloverInProgress = activeSession?.rollover?.status === 'in_progress';
  const successionCompletedRecently = successionRecord?.status === 'completed';

  return (
    <div className="space-y-6">
      {/* Contextual Help Banner */}
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex items-start gap-3 text-xs text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <div className="space-y-1">
          <p className="font-semibold">
            How Academic Sessions &amp; Annual Rollover work without losing society history:
          </p>
          <p className="text-slate-700 leading-relaxed">
            Each academic cycle maintains its own active events, tasks, and session leaderboard while
            never deleting historical records or resetting member lifetime credit totals. Only one
            session may be active at any time (enforced by database security rules). Annual Session
            Rollover is independent from Two-Step Super Admin Custody Succession.
          </p>
        </div>
      </div>

      {/* Active Session Overview & Schedule Next Session */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="portal-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-navy-800" />
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Current Active Session
              </h2>
            </div>
            {activeSession ? (
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold uppercase text-emerald-800">
                Active Cycle
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-bold uppercase text-amber-800">
                Not Initialized
              </span>
            )}
          </div>

          {activeSession ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                <p className="font-serif text-lg font-bold text-navy-900">{activeSession.title}</p>
                <p className="text-slate-600">
                  Label: <strong className="text-navy-900">{activeSession.label}</strong> •{' '}
                  {new Date(activeSession.startDate).toLocaleDateString('en-IN')} –{' '}
                  {new Date(activeSession.endDate).toLocaleDateString('en-IN')}
                </p>
                {activeSession.configVersionNumber && (
                  <p className="text-[11px] text-slate-500">
                    Configuration Reference: Live Config v{activeSession.configVersionNumber}
                  </p>
                )}
              </div>

              {preflight && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="rounded-xl border border-beige-200 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Events</p>
                    <p className="font-mono text-base font-bold text-navy-900">
                      {preflight.totalSessionEvents}
                    </p>
                  </div>
                  <div className="rounded-xl border border-beige-200 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Tasks</p>
                    <p className="font-mono text-base font-bold text-navy-900">
                      {preflight.totalSessionTasks}
                    </p>
                  </div>
                  <div className="rounded-xl border border-beige-200 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Session Credits</p>
                    <p className="font-mono text-base font-bold text-emerald-700">
                      {preflight.totalSessionCredits}
                    </p>
                  </div>
                  <div className="rounded-xl border border-beige-200 bg-white p-3">
                    <p className="text-[11px] text-slate-500">Unfinished Tasks</p>
                    <p className="font-mono text-base font-bold text-amber-800">
                      {preflight.unfinishedTasks.length}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No active academic session document has been initialized yet. Create your first session
              on the right to activate full session tracking.
            </p>
          )}
        </div>

        {/* Schedule New Academic Session */}
        <form onSubmit={handleCreateSession} className="portal-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-bold text-navy-900">
              {activeSession ? 'Schedule Upcoming Session' : 'Initialize First Active Session'}
            </h2>
            {!isSuperAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                <Lock className="h-3 w-3" />
                Super Admin Only
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-semibold uppercase text-navy-800">Academic Cycle Label</label>
              <input
                required
                disabled={!isSuperAdmin || busy}
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. 2027–2028"
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="font-semibold uppercase text-navy-800">Session Title</label>
              <input
                required
                disabled={!isSuperAdmin || busy}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Academic Session 2027–2028"
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="font-semibold uppercase text-navy-800">Start Date</label>
              <input
                required
                type="date"
                disabled={!isSuperAdmin || busy}
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="font-semibold uppercase text-navy-800">End Date</label>
              <input
                required
                type="date"
                disabled={!isSuperAdmin || busy}
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="input-field mt-1"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold uppercase text-navy-800">Session Notes (Optional)</label>
              <input
                disabled={!isSuperAdmin || busy}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Editorial board theme, volume target, or handover notes..."
                className="input-field mt-1"
              />
            </div>
          </div>

          {isSuperAdmin && (
            <button type="submit" disabled={busy} className="btn-primary text-xs">
              <Plus className="h-4 w-4" />
              {activeSession ? 'Schedule Upcoming Session' : 'Create & Activate Initial Session'}
            </button>
          )}
        </form>
      </div>

      {/* Resumable Annual Rollover Workflow */}
      {activeSession && (
        <div className="portal-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <RefreshCw className="h-5 w-5 text-navy-800" />
                <h2 className="font-serif text-xl font-bold text-navy-900">
                  Annual Session Rollover &amp; Archival Wizard
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Resumable, atomic transition from <strong>{activeSession.label}</strong> to an upcoming
                session. Historical credit ledgers and lifetime contribution totals are never deleted
                or altered.
              </p>
            </div>
            {rolloverInProgress && (
              <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
                Saved Progress: {currentPhase.replace('_', ' ')} (Safe to Resume)
              </span>
            )}
          </div>

          {upcomingSessions.length === 0 ? (
            <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-700">
              Schedule an <strong>Upcoming Session</strong> above before starting Annual Rollover.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Stepper options */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Next Session to Activate
                  </label>
                  <select
                    disabled={!isSuperAdmin || busy}
                    value={effectiveTargetId}
                    onChange={(e) => setTargetNextSessionId(e.target.value)}
                    className="input-field mt-1"
                  >
                    {upcomingSessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Unfinished Tasks ({preflight?.unfinishedTasks.length ?? 0})
                  </label>
                  <select
                    disabled={!isSuperAdmin || busy}
                    value={unfinishedTaskAction}
                    onChange={(e) =>
                      setUnfinishedTaskAction(e.target.value as RolloverUnfinishedTaskAction)
                    }
                    className="input-field mt-1"
                  >
                    <option value="carry_forward">
                      Carry forward unfinished tasks into next session
                    </option>
                    <option value="leave_in_archive">
                      Keep tasks inside archived session read-only
                    </option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Ongoing / Upcoming Events ({preflight?.ongoingEvents.length ?? 0})
                  </label>
                  <select
                    disabled={!isSuperAdmin || busy}
                    value={ongoingEventAction}
                    onChange={(e) =>
                      setOngoingEventAction(e.target.value as RolloverOngoingEventAction)
                    }
                    className="input-field mt-1"
                  >
                    <option value="mark_completed">
                      Mark ongoing closing-session events as completed
                    </option>
                    <option value="keep_linked">Keep event statuses untouched in archive</option>
                  </select>
                </div>
              </div>

              {/* Checkpoint status cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div
                  className={`rounded-xl border p-3.5 ${
                    currentPhase !== 'not_started'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-beige-200 bg-beige-50'
                  }`}
                >
                  <p className="font-semibold text-navy-900">1. Save Preflight Choices</p>
                  <p className="mt-1 text-slate-600">
                    Records how {preflight?.unfinishedTasks.length ?? 0} open tasks and{' '}
                    {preflight?.ongoingEvents.length ?? 0} ongoing events will be handled.
                  </p>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busy || !effectiveTargetId}
                      onClick={() => void handleSaveRolloverStep('preflight_reviewed')}
                      className="btn-secondary mt-3 text-xs py-1.5"
                    >
                      Save Step 1 Checkpoint
                    </button>
                  )}
                </div>

                <div
                  className={`rounded-xl border p-3.5 ${
                    currentPhase === 'snapshots_captured'
                      ? 'border-emerald-200 bg-emerald-50/70'
                      : 'border-beige-200 bg-beige-50'
                  }`}
                >
                  <p className="font-semibold text-navy-900">2. Capture Archive Snapshots</p>
                  <p className="mt-1 text-slate-600">
                    Freezes {members.filter((m) => m.status === 'active').length} member rankings
                    &amp; office bearers onto {activeSession.label}.
                  </p>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busy || !effectiveTargetId}
                      onClick={() => void handleSaveRolloverStep('snapshots_captured')}
                      className="btn-secondary mt-3 text-xs py-1.5"
                    >
                      Capture Snapshots Now
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-navy-200 bg-beige-100/70 p-3.5">
                  <p className="font-semibold text-navy-900">3. Archive &amp; Activate Next</p>
                  <p className="mt-1 text-slate-700">
                    Atomically archives <strong>{activeSession.label}</strong> and activates{' '}
                    <strong>{effectiveTargetId || 'next session'}</strong>.
                  </p>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={busy || !effectiveTargetId}
                      onClick={() => setConfirmExecuteRollover(true)}
                      className="btn-primary mt-3 text-xs py-1.5"
                    >
                      Complete Annual Rollover
                    </button>
                  )}
                </div>
              </div>

              {previewLeaderboard.length > 0 && (
                <div className="rounded-xl border border-beige-200 bg-white p-3 text-xs">
                  <p className="font-semibold text-navy-800 mb-2">
                    Snapshot Preview — Top Contributors in {activeSession.label} (Lifetime totals remain intact)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {previewLeaderboard.map((entry) => (
                      <span
                        key={entry.uid}
                        className="rounded-lg border border-beige-200 bg-beige-50 px-2.5 py-1 font-medium text-navy-900"
                      >
                        #{entry.rank} {entry.name}: {entry.sessionCredits} session cr ({entry.lifetimeCredits}{' '}
                        lifetime)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Coordinated Annual Handover Checklist */}
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Coordinated Annual Handover Checklist
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Session Rollover &amp; Super Admin Succession are independent steps
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  upcomingSessions.length > 0 ? 'text-emerald-600' : 'text-slate-300'
                }`}
              />
              <div>
                <p className="font-semibold text-navy-900">1. Schedule Next Academic Session</p>
                <p className="text-slate-600">
                  {upcomingSessions.length > 0
                    ? `Scheduled: ${upcomingSessions.map((s) => s.label).join(', ')}`
                    : 'Create an upcoming session before closing the current cycle.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  successionCompletedRecently ? 'text-emerald-600' : 'text-amber-600'
                }`}
              />
              <div>
                <p className="font-semibold text-navy-900">
                  2. Two-Step Super Admin Custody Handover
                </p>
                <p className="text-slate-600">
                  {successionCompletedRecently
                    ? 'Latest Super Admin custody handover completed atomically.'
                    : 'Optionally nominate any eligible, active, verified successor when transferring Super Admin custody.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/members')}
              className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
            >
              Open Governance
            </button>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  archivedSessions.length > 0 ? 'text-emerald-600' : 'text-slate-300'
                }`}
              />
              <div>
                <p className="font-semibold text-navy-900">3. Archive Outgoing Session &amp; Snapshots</p>
                <p className="text-slate-600">
                  Preserve office bearers, session rankings, events, and credit history cleanly.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-start justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-navy-400" />
              <div>
                <p className="font-semibold text-navy-900">
                  4. Review Society Branding &amp; Policies for New Term
                </p>
                <p className="text-slate-600">
                  Update masthead subtitle, categories, venues, or credit milestones if needed.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/admin/branding')}
              className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
            >
              Open Branding
            </button>
          </div>
        </div>
      </div>

      {/* Historical Session Archives */}
      <div className="portal-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Archive className="h-5 w-5 text-navy-800" />
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Historical Session Archives ({archivedSessions.length})
          </h2>
        </div>

        {archivedSessions.length === 0 ? (
          <p className="rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-600">
            No archived academic sessions recorded yet. Completed rollovers appear here permanently.
          </p>
        ) : (
          <div className="space-y-3">
            {archivedSessions.map((arch) => (
              <div
                key={arch.id}
                className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-serif text-base font-bold text-navy-900">
                      {arch.title}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                      Archived
                    </span>
                    {arch.configVersionNumber && (
                      <span className="rounded-full border border-beige-300 bg-white px-2 py-0.5 font-mono text-[10px] text-navy-700">
                        Config v{arch.configVersionNumber}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-600">
                    {arch.summaryStats
                      ? `${arch.summaryStats.totalEvents} events • ${arch.summaryStats.totalTasks} tasks • ${arch.summaryStats.totalCreditsAwarded} session credits • ${arch.officeBearersSnapshot?.length ?? 0} office bearers preserved`
                      : `Cycle ${arch.label}`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setInspectedArchive(inspectedArchive?.id === arch.id ? null : arch)
                    }
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    {inspectedArchive?.id === arch.id ? 'Hide Snapshot' : 'Inspect Snapshot'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSessionId(arch.id);
                      navigate('/');
                    }}
                    className="btn-primary py-1.5 px-3 text-xs"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Browse in Portal
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {inspectedArchive && (
          <div className="rounded-2xl border border-navy-200 bg-white p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-beige-200 pb-3">
              <div>
                <h3 className="font-serif text-lg font-bold text-navy-900">
                  Frozen Archive Snapshot — {inspectedArchive.label}
                </h3>
                <p className="text-slate-500">
                  Archived{' '}
                  {inspectedArchive.archivedAt
                    ? new Date(inspectedArchive.archivedAt).toLocaleString('en-IN')
                    : 'cleanly'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="font-semibold uppercase text-navy-800 mb-2">
                  Office Bearers ({inspectedArchive.officeBearersSnapshot?.length ?? 0})
                </p>
                <div className="space-y-1.5">
                  {(inspectedArchive.officeBearersSnapshot || []).map((ob) => (
                    <div
                      key={ob.uid}
                      className="flex items-center justify-between rounded-lg border border-beige-200 bg-beige-50 px-3 py-1.5"
                    >
                      <span className="font-semibold text-navy-900">{ob.name}</span>
                      <span className="text-slate-600">{ob.designation}</span>
                    </div>
                  ))}
                  {(!inspectedArchive.officeBearersSnapshot ||
                    inspectedArchive.officeBearersSnapshot.length === 0) && (
                    <p className="text-slate-400">No office bearer snapshot recorded.</p>
                  )}
                </div>
              </div>

              <div>
                <p className="font-semibold uppercase text-navy-800 mb-2">
                  Session Contributors ({inspectedArchive.leaderboardSnapshot?.length ?? 0})
                </p>
                <div className="space-y-1.5">
                  {(inspectedArchive.leaderboardSnapshot || []).slice(0, 6).map((lb) => (
                    <div
                      key={lb.uid}
                      className="flex items-center justify-between rounded-lg border border-beige-200 bg-beige-50 px-3 py-1.5"
                    >
                      <span className="font-semibold text-navy-900">
                        #{lb.rank} {lb.name}
                      </span>
                      <span className="font-mono text-navy-800">
                        {lb.sessionCredits} cr ({lb.lifetimeCredits} lifetime)
                      </span>
                    </div>
                  ))}
                  {(!inspectedArchive.leaderboardSnapshot ||
                    inspectedArchive.leaderboardSnapshot.length === 0) && (
                    <p className="text-slate-400">No leaderboard snapshot recorded.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={confirmExecuteRollover}
        title="Confirm Annual Session Rollover"
        description={`You are about to archive "${activeSession?.label}" cleanly and make "${effectiveTargetId}" the single active session. Historical credit transactions and member lifetime totals are preserved untouched.`}
        confirmLabel="Archive & Activate Next Session"
        tone="amber"
        busy={busy}
        onCancel={() => setConfirmExecuteRollover(false)}
        onConfirm={() => void handleExecuteRollover()}
      />
    </div>
  );
};
