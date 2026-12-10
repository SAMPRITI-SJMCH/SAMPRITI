import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  History,
  Lock,
  Plus,
  Rocket,
  Scale,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react';
import { USE_CLOUD_FUNCTIONS } from '@/config/firebase.config';
import { backendApi } from '@/services/functions/backendApi';
import { STARTER_JUDGING_RUBRICS, buildJudgingRubricDefinition } from '@/config/competitionEngine';
import type {
  AttendanceStatus,
  CompetitionEntry,
  CompetitionRankingRow,
  CompetitionResult,
  EventRegistration,
  JudgeScore,
  JudgingCriterion,
  JudgingRubric,
  RegistrationStatus,
  SocietyEvent,
} from '@/types/domain';

interface JudgingResultsStudioTabProps {
  events: SocietyEvent[];
  eventRegistrations: EventRegistration[];
  competitionEntries: CompetitionEntry[];
  judgingRubrics: JudgingRubric[];
  judgeScores: JudgeScore[];
  competitionResults: CompetitionResult[];
  canManage: boolean;
  canAwardCredits: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

export const JudgingResultsStudioTab: React.FC<JudgingResultsStudioTabProps> = ({
  events,
  eventRegistrations,
  competitionEntries,
  judgingRubrics,
  judgeScores,
  competitionResults,
  canManage,
  canAwardCredits,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const [selectedEventId, setSelectedEventId] = useState<string>(() => events[0]?.id || '');
  const activeEvent = events.find((e) => e.id === selectedEventId) || events[0] || null;
  const activeEventKey = activeEvent?.id || '';

  // Participant filtering
  const [partSearch, setPartSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RegistrationStatus>('all');
  const [selectedRoundId, setSelectedRoundId] = useState<string>('');

  // Rubric builder state
  const [rubricId, setRubricId] = useState('custom_rubric');
  const [rubricName, setRubricName] = useState(STARTER_JUDGING_RUBRICS[0].definition.name);
  const [rubricDesc, setRubricDesc] = useState(STARTER_JUDGING_RUBRICS[0].definition.description);
  const [criteria, setCriteria] = useState<JudgingCriterion[]>(() =>
    structuredClone(STARTER_JUDGING_RUBRICS[0].definition.criteria),
  );
  const [rubricSummary, setRubricSummary] = useState('');

  // Controlled result correction modal state
  const [correctingResult, setCorrectingResult] = useState<CompetitionResult | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctedRows, setCorrectedRows] = useState<CompetitionRankingRow[]>([]);

  const eventRegs = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    return eventRegistrations.filter((r) => {
      if (r.eventId !== activeEventKey) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.memberName.toLowerCase().includes(q) ||
        r.participantCode.toLowerCase().includes(q) ||
        (r.teamName || '').toLowerCase().includes(q)
      );
    });
  }, [eventRegistrations, activeEventKey, statusFilter, partSearch]);

  const eventResults = useMemo(
    () => competitionResults.filter((r) => r.eventId === activeEventKey),
    [competitionResults, activeEventKey],
  );
  const eventEntries = useMemo(
    () => competitionEntries.filter((e) => e.eventId === activeEventKey),
    [competitionEntries, activeEventKey],
  );
  const eventScores = useMemo(
    () => judgeScores.filter((s) => s.eventId === activeEventKey),
    [judgeScores, activeEventKey],
  );

  const effectiveRoundId = selectedRoundId || activeEvent?.rounds?.[0]?.id || '';

  const runAction = async (fn: () => Promise<string>) => {
    onActionStart();
    try {
      const msg = await fn();
      onSuccess(msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      onActionEnd();
    }
  };

  const exportParticipantsCsv = () => {
    const escape = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
    const headers = ['Participant ID', 'Name', 'Email', 'Type', 'Team', 'Status', 'Attendance', 'Qualified Rounds'];
    const lines = [
      headers.map(escape).join(','),
      ...eventRegs.map((r) =>
        [
          r.participantCode,
          r.memberName,
          r.memberEmail,
          r.registrationType,
          r.teamName || '',
          r.status,
          r.attendanceStatus,
          (r.qualifiedRoundIds || []).join('; '),
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeEventKey || 'participants'}_roster.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Event / Competition Selector */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg font-bold text-navy-900">
            Participants, Judging Rubrics, Results &amp; Competition Credits
          </h3>
          <p className="text-xs text-slate-600">
            Manage registrations, waitlists, attendance, scoring windows, deterministic rankings, and verified competition credit release.
          </p>
        </div>
        <select
          value={activeEventKey}
          onChange={(e) => { setSelectedEventId(e.target.value); setSelectedRoundId(''); }}
          className="rounded-xl border border-beige-300 bg-beige-50 px-3 py-2 text-xs font-semibold text-navy-900 min-w-[260px]"
        >
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.title} ({ev.isCompetition ? 'Competition' : 'Event'})
            </option>
          ))}
        </select>
      </div>

      {/* Part D: Participant Roster, Waitlist, Attendance & Exports */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="flex items-center gap-1.5 font-serif text-base font-bold text-navy-900">
              <Users className="h-4 w-4" /> Participants &amp; Team Management ({eventRegs.length})
            </h4>
            <p className="text-[11px] text-slate-600">
              Unique participant IDs, waitlist promotions, round qualification, attendance check-in &amp; authorized exports.
            </p>
          </div>
          <button
            type="button"
            disabled={eventRegs.length === 0}
            onClick={exportParticipantsCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Export Roster CSV
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <input
            value={partSearch}
            onChange={(e) => setPartSearch(e.target.value)}
            placeholder="Search name, participant code, or team..."
            className="sm:col-span-2 rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | RegistrationStatus)}
            className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="waitlisted">Waitlisted</option>
            <option value="rejected">Rejected</option>
            <option value="eliminated">Eliminated</option>
            <option value="withdrawn">Withdrawn</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-beige-200 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Participant</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Attendance</th>
                <th className="py-2 pr-3">Rounds</th>
                <th className="py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {eventRegs.map((reg) => (
                <tr key={reg.id}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-navy-900">
                      {reg.teamName ? `${reg.teamName} (${reg.memberName})` : reg.memberName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {reg.participantCode} • {reg.registrationType}
                      {reg.teamMembers && reg.teamMembers.length > 0 ? ` (${reg.teamMembers.length} members)` : ''}
                    </p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="rounded-full bg-beige-100 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-900">
                      {reg.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span className="text-[11px] font-semibold uppercase text-slate-700">{reg.attendanceStatus}</span>
                  </td>
                  <td className="py-2.5 pr-3 text-[11px] text-slate-600">
                    {reg.qualifiedRoundIds.length > 0 ? reg.qualifiedRoundIds.join(', ') : '—'}
                  </td>
                  <td className="py-2.5 flex flex-wrap gap-1.5">
                    {canManage && reg.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.reviewEventRegistration({ registrationId: reg.id, decision: 'approved' });
                            return `Approved registration for ${reg.memberName}.`;
                          })
                        }
                        className="rounded-lg bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white"
                      >
                        Approve
                      </button>
                    )}
                    {canManage && reg.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.reviewEventRegistration({ registrationId: reg.id, decision: 'waitlisted' });
                            return `Moved ${reg.memberName} to waitlist.`;
                          })
                        }
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900"
                      >
                        Waitlist
                      </button>
                    )}
                    {canManage && effectiveRoundId && reg.status === 'approved' && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await backendApi.reviewEventRegistration({
                                registrationId: reg.id,
                                decision: 'approved',
                                qualifiedRoundId: effectiveRoundId,
                              });
                              return `Marked ${reg.memberName} qualified for ${effectiveRoundId}.`;
                            })
                          }
                          className="rounded-lg border border-navy-200 bg-navy-50 px-2 py-1 text-[10px] font-semibold text-navy-900"
                        >
                          Qualify
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await backendApi.reviewEventRegistration({
                                registrationId: reg.id,
                                decision: 'eliminated',
                                eliminatedInRoundId: effectiveRoundId,
                              });
                              return `Marked ${reg.memberName} eliminated in ${effectiveRoundId}.`;
                            })
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-800"
                        >
                          Eliminate
                        </button>
                      </>
                    )}
                    {canManage && reg.attendanceStatus !== 'present' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            const res = await backendApi.recordEventAttendance({
                              registrationId: reg.id,
                              attendanceStatus: 'present' as AttendanceStatus,
                              awardAttendanceCredits: canAwardCredits,
                            });
                            return `Marked ${reg.memberName} Present${res.creditsAwarded > 0 ? ` (+${res.creditsAwarded} attendance credits)` : ''}.`;
                          })
                        }
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-900"
                      >
                        Mark Present
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {eventRegs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-slate-500">
                    No participant registrations for this filter yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Part E & F: Round Scoring Windows, Anonymous Entries, Draft Results -> Approve -> Publish -> Credits */}
      {activeEvent?.isCompetition && (
        <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="flex items-center gap-1.5 font-serif text-base font-bold text-navy-900">
                <Trophy className="h-4 w-4" /> Judging Progress, Rankings &amp; Publication
              </h4>
              <p className="text-[11px] text-slate-600">
                {eventEntries.length} round entries • {eventScores.length} submitted judge evaluations.
              </p>
            </div>
            {canManage && activeEvent.publicationStatus !== 'archived' && (
              <div className="flex flex-wrap gap-2">
                <select
                  value={effectiveRoundId}
                  onChange={(e) => setSelectedRoundId(e.target.value)}
                  className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs font-semibold"
                >
                  {(activeEvent.rounds || []).map((r) => (
                    <option key={r.id} value={r.id}>{r.name} ({r.scoringStatus})</option>
                  ))}
                </select>
                {effectiveRoundId && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.updateRoundScoringStatus({
                            eventId: activeEvent.id,
                            roundId: effectiveRoundId,
                            scoringStatus: 'scoring_open',
                          });
                          return `Opened scoring for ${effectiveRoundId}.`;
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Open Scoring
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          await backendApi.updateRoundScoringStatus({
                            eventId: activeEvent.id,
                            roundId: effectiveRoundId,
                            scoringStatus: 'scoring_locked',
                          });
                          return `Locked scoring for ${effectiveRoundId}.`;
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                    >
                      <Lock className="h-3.5 w-3.5" /> Lock Scoring
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(async () => {
                          const res = await backendApi.generateDraftCompetitionResult({
                            eventId: activeEvent.id,
                            scope: 'round',
                            roundId: effectiveRoundId,
                          });
                          return `Generated deterministic draft rankings (${res.resultId}).`;
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> Compute Round Results
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      const res = await backendApi.generateDraftCompetitionResult({
                        eventId: activeEvent.id,
                        scope: 'overall',
                      });
                      return `Generated overall multi-round standings (${res.resultId}).`;
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
                >
                  Compute Overall Results
                </button>
              </div>
            )}
          </div>

          {/* Authoritative vs Client-Preview Clarification Banner */}
          <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3 text-[11px] text-navy-900 space-y-1">
            <p className="font-bold">
              Official Standings vs Spark Client Aggregation Preview
            </p>
            <p>
              Rankings computed below via <strong>Compute Round / Overall Results</strong> aggregate judge scores using your rubric weights and tie-breakers inside the signed-in coordinator browser and store a snapshotted record in{' '}
              <code>competition_results</code>. Only results explicitly <strong>Published</strong> here unlock rule-verified{' '}
              <code>competition_award</code> credit issuance. Unsaved or <code>draft</code> calculations remain provisional previews until approved and published.
            </p>
            {activeEvent.publicationStatus === 'archived' && (
              <p className="font-semibold text-amber-900">
                This competition is Archived: published standings, scores, and credit awards are permanently locked in Firestore Rules.
              </p>
            )}
          </div>

          {/* Competition Result Cards */}
          {eventResults.map((res) => (
            <div key={res.id} className="rounded-xl border border-beige-300 bg-beige-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-navy-900">
                    {res.scope === 'overall' ? 'Overall Competition Standings' : `Round Results: ${res.roundName || res.roundId}`}
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-navy-800 border border-beige-300">
                      {res.status}
                    </span>
                    {res.correctionVersion > 0 && (
                      <span className="ml-1.5 text-[10px] text-amber-800 font-semibold">
                        Correction v{res.correctionVersion}
                      </span>
                    )}
                  </p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    {res.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.approveAndPublishCompetitionResult({ resultId: res.id, action: 'approve' });
                            return 'Approved draft competition results.';
                          })
                        }
                        className="rounded-lg border border-navy-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900"
                      >
                        Approve Results
                      </button>
                    )}
                    {res.status !== 'published' && (
                      <button
                        type="button"
                        disabled={busy || !USE_CLOUD_FUNCTIONS}
                        title={
                          USE_CLOUD_FUNCTIONS
                            ? 'Publish verified official competition results'
                            : 'Database-restricted on Spark: official result publication requires Blaze Cloud Functions server verification'
                        }
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.approveAndPublishCompetitionResult({ resultId: res.id, action: 'publish' });
                            return 'Published competition results to participants.';
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold text-white ${
                          USE_CLOUD_FUNCTIONS ? 'bg-navy-900' : 'bg-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <Rocket className="h-3 w-3" />{' '}
                        {USE_CLOUD_FUNCTIONS ? 'Publish Results' : 'Publish Restricted (Blaze Required)'}
                      </button>
                    )}
                    {res.status === 'published' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingResult(res);
                            setCorrectedRows(structuredClone(res.rows));
                            setCorrectionReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          <Edit3 className="h-3 w-3" /> Controlled Correction
                        </button>
                        {canAwardCredits && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(async () => {
                                const rel = await backendApi.releaseCompetitionCredits({
                                  eventId: res.eventId,
                                  resultId: res.id,
                                });
                                return `Released verified competition credits for ${rel.awardedCount} participants.`;
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white"
                          >
                            <Award className="h-3 w-3" /> Release Credits
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-beige-300 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-2">Rank</th>
                      <th className="py-1.5 pr-2">Entry</th>
                      <th className="py-1.5 pr-2">Participant / Team</th>
                      <th className="py-1.5 pr-2">Score</th>
                      <th className="py-1.5 pr-2">Judges</th>
                      <th className="py-1.5">Designation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-beige-200">
                    {res.rows.map((row) => (
                      <tr key={row.entryId}>
                        <td className="py-1.5 pr-2 font-bold text-navy-900">#{row.rank}</td>
                        <td className="py-1.5 pr-2 text-slate-600">{row.entryCode}</td>
                        <td className="py-1.5 pr-2 font-semibold text-navy-900">{row.displayName}</td>
                        <td className="py-1.5 pr-2 font-bold text-navy-900">{row.aggregatedScore}</td>
                        <td className="py-1.5 pr-2">{row.judgeCount}</td>
                        <td className="py-1.5">
                          <span className="rounded bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-navy-900 border border-beige-300">
                            {row.placement || (row.qualified ? 'Qualified' : 'Evaluated')}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {res.correctionHistory.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-[11px] text-amber-900">
                  <p className="font-bold flex items-center gap-1"><History className="h-3.5 w-3.5" /> Result Correction Log</p>
                  {res.correctionHistory.map((ch) => (
                    <p key={ch.version}>v{ch.version}: {ch.reason} — {ch.editedByName}</p>
                  ))}
                </div>
              )}
            </div>
          ))}

          {correctingResult && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-3">
              <p className="text-xs font-bold text-navy-900">
                Record Controlled Correction on "{correctingResult.eventTitle}"
              </p>
              <input
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Mandatory audit reason (minimum 5 characters)..."
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      const out = await backendApi.correctPublishedCompetitionResult({
                        resultId: correctingResult.id,
                        rows: correctedRows,
                        reason: correctionReason,
                      });
                      setCorrectingResult(null);
                      return `Recorded controlled result correction v${out.correctionVersion}.`;
                    })
                  }
                  className="rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Save Audited Correction
                </button>
                <button
                  type="button"
                  onClick={() => setCorrectingResult(null)}
                  className="rounded-xl border border-beige-300 bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Part E: Reusable Judging Rubric Designer */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="flex items-center gap-1.5 font-serif text-base font-bold text-navy-900">
              <Scale className="h-4 w-4" /> Judging Rubrics Designer &amp; Version Snapshots
            </h4>
            <p className="text-[11px] text-slate-600">
              Weighted criteria with normalized max marks pinned immutably per competition round.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await backendApi.initializeStarterRubrics();
                  return `Loaded ${res.seededCount} starter evaluation rubrics cleanly.`;
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
            >
              <Sparkles className="h-3.5 w-3.5" /> Initialize Starter Rubrics
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {judgingRubrics.map((rb) => (
            <button
              key={rb.id}
              type="button"
              onClick={() => {
                setRubricId(rb.id);
                setRubricName(rb.draft.name);
                setRubricDesc(rb.draft.description);
                setCriteria(structuredClone(rb.draft.criteria));
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                rubricId === rb.id ? 'border-navy-900 bg-navy-900 text-white' : 'border-beige-300 bg-beige-50 text-navy-900'
              }`}
            >
              {rb.name} (v{rb.latestVersionNumber})
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <input value={rubricId} onChange={(e) => setRubricId(e.target.value)} placeholder="Rubric ID" className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs" />
          <input value={rubricName} onChange={(e) => setRubricName(e.target.value)} placeholder="Rubric Name" className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs" />
          <input value={rubricDesc} onChange={(e) => setRubricDesc(e.target.value)} placeholder="Description" className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs" />
        </div>

        <div className="space-y-2">
          {criteria.map((c, idx) => (
            <div key={c.id} className="grid gap-2 sm:grid-cols-4 rounded-xl border border-beige-200 bg-beige-50/50 p-2.5 text-xs">
              <input value={c.title} onChange={(e) => setCriteria((prev) => prev.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} placeholder="Criterion title" className="sm:col-span-2 rounded-lg border border-beige-300 bg-white px-2.5 py-1" />
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-500">Max:</span>
                <input type="number" min={1} max={1000} value={c.maxMarks} onChange={(e) => setCriteria((prev) => prev.map((x, i) => i === idx ? { ...x, maxMarks: Number(e.target.value) } : x))} className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1" />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-500">Wt%:</span>
                <input type="number" min={0} max={100} value={c.weightPercent} onChange={(e) => setCriteria((prev) => prev.map((x, i) => i === idx ? { ...x, weightPercent: Number(e.target.value) } : x))} className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1" />
                <button type="button" onClick={() => setCriteria((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-700 p-1"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setCriteria([...criteria, { id: `crit_${criteria.length + 1}`, title: 'New Criterion', maxMarks: 25, weightPercent: 25 }])}
            className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" /> Add Judging Criterion
          </button>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-beige-200">
            <input
              value={rubricSummary}
              onChange={(e) => setRubricSummary(e.target.value)}
              placeholder="Rubric publish note..."
              className="flex-1 min-w-[200px] rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const def = buildJudgingRubricDefinition({ name: rubricName, description: rubricDesc, criteria });
                  const res = await backendApi.publishJudgingRubric({ rubricId, definition: def, changeSummary: rubricSummary });
                  setRubricSummary('');
                  return `Published rubric v${res.versionNumber} (${res.versionId}).`;
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Publish Immutable Rubric
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
