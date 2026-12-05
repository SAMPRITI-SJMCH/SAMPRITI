import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Scale, Unlock } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { computeWeightedJudgeScore } from '@/config/competitionEngine';
import type { CompetitionEntry, JudgeScore, SocietyEvent } from '@/types/domain';

interface JudgeEvaluationDeskProps {
  uid: string;
  events: SocietyEvent[];
  competitionEntries: CompetitionEntry[];
  judgeScores: JudgeScore[];
}

export const JudgeEvaluationDesk: React.FC<JudgeEvaluationDeskProps> = ({
  uid,
  events,
  competitionEntries,
  judgeScores,
}) => {
  const assignedEntries = useMemo(
    () => competitionEntries.filter((e) => e.assignedJudgeUids.includes(uid)),
    [competitionEntries, uid],
  );

  const [selectedEntryId, setSelectedEntryId] = useState<string>('');
  const activeEntry = assignedEntries.find((e) => e.id === selectedEntryId) || assignedEntries[0] || null;
  const activeEvent = activeEntry ? events.find((ev) => ev.id === activeEntry.eventId) || null : null;
  const activeRound = activeEntry && activeEvent
    ? activeEvent.rounds?.find((r) => r.id === activeEntry.roundId) || null
    : null;
  const existingScore = activeEntry
    ? judgeScores.find(
        (s) =>
          s.eventId === activeEntry.eventId &&
          s.roundId === activeEntry.roundId &&
          s.entryId === activeEntry.id &&
          s.judgeUid === uid,
      ) || null
    : null;

  const [criteriaScores, setCriteriaScores] = useState<Record<string, number>>({});
  const [comments, setComments] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (assignedEntries.length === 0) return null;

  const rubric = activeRound?.rubricSnapshot;
  const mergedCriteriaScores: Record<string, number> = {};
  for (const c of rubric?.criteria || []) {
    mergedCriteriaScores[c.id] =
      criteriaScores[c.id] ?? existingScore?.criteriaScores[c.id] ?? 0;
  }
  const preview = rubric
    ? computeWeightedJudgeScore(rubric, mergedCriteriaScores, activeRound?.aggregationMethod || 'weighted_sum')
    : { rawTotal: 0, weightedTotal: 0 };

  const scoringOpen = activeRound?.scoringStatus === 'scoring_open';

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry || !activeRound) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await backendApi.submitJudgeScore({
        eventId: activeEntry.eventId,
        roundId: activeEntry.roundId,
        entryId: activeEntry.id,
        criteriaScores: mergedCriteriaScores,
        comments,
        correctionReason: existingScore ? correctionReason : undefined,
      });
      setMsg(`Saved evaluation for ${activeEntry.displayLabel}: ${res.weightedTotal} weighted points.`);
      setCorrectionReason('');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to submit judge score.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="portal-card-warm p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-navy-900 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
            <Scale className="h-3 w-3" /> Judge Evaluation Desk
          </span>
          <h2 className="mt-1 font-serif text-xl font-bold text-navy-900">
            Assigned Competition Entries ({assignedEntries.length})
          </h2>
          <p className="text-xs text-slate-600">
            Data-isolated evaluation workspace: only your assigned entries are visible; anonymous entries conceal participant identity at database level.
          </p>
        </div>
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{err}</div>}

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-2 max-h-[380px] overflow-y-auto">
          {assignedEntries.map((ent) => {
            const scored = judgeScores.some((s) => s.entryId === ent.id && s.judgeUid === uid);
            return (
              <button
                key={ent.id}
                type="button"
                onClick={() => { setSelectedEntryId(ent.id); setCriteriaScores({}); setMsg(null); setErr(null); }}
                className={`w-full text-left rounded-xl border p-3 transition ${
                  activeEntry?.id === ent.id
                    ? 'border-navy-900 bg-white shadow-sm'
                    : 'border-beige-300 bg-beige-50/70 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-navy-900">{ent.displayLabel}</span>
                  {scored ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                      <CheckCircle2 className="h-3 w-3" /> Scored
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      Pending
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs font-semibold text-navy-800">{ent.submissionTitle}</p>
                <p className="text-[11px] text-slate-600">{ent.roundName} • {ent.anonymousJudging ? 'Blind Review' : 'Named Entry'}</p>
              </button>
            );
          })}
        </div>

        {activeEntry && activeRound && (
          <form onSubmit={handleSubmitScore} className="lg:col-span-7 rounded-xl border border-beige-300 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-2">
              <div>
                <p className="text-sm font-bold text-navy-900">{activeEntry.submissionTitle}</p>
                <p className="text-[11px] text-slate-600">
                  {activeEntry.displayLabel} • {activeEvent?.title} ({activeRound.name})
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-beige-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-900">
                {scoringOpen ? <Unlock className="h-3 w-3 text-emerald-700" /> : <Lock className="h-3 w-3 text-amber-700" />}
                {activeRound.scoringStatus.replace('_', ' ')}
              </span>
            </div>

            <p className="text-xs text-slate-700 whitespace-pre-line">{activeEntry.submissionSummary}</p>

            {activeEntry.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activeEntry.attachments.map((att, idx) => (
                  <a key={idx} href={att.url} target="_blank" rel="noreferrer" className="rounded-lg border border-beige-300 bg-beige-50 px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:underline">
                    {att.name}
                  </a>
                ))}
              </div>
            )}

            {rubric && (
              <div className="space-y-2 pt-2 border-t border-beige-200">
                <p className="text-xs font-bold text-navy-900">Pinned Rubric: {rubric.name}</p>
                {rubric.criteria.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-navy-900">{c.title}</p>
                      <p className="text-[10px] text-slate-500">Max {c.maxMarks} marks • Weight {c.weightPercent}%</p>
                    </div>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={c.maxMarks}
                      disabled={!scoringOpen}
                      value={mergedCriteriaScores[c.id]}
                      onChange={(e) => setCriteriaScores({ ...criteriaScores, [c.id]: Number(e.target.value) })}
                      className="w-24 rounded-lg border border-beige-300 px-2.5 py-1 text-right font-semibold"
                    />
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-lg bg-navy-50 px-3 py-2 text-xs font-bold text-navy-900">
                  <span>Computed Deterministic Score</span>
                  <span><Award className="inline h-3.5 w-3.5 mr-1" />{preview.weightedTotal} weighted pts ({preview.rawTotal} raw)</span>
                </div>
              </div>
            )}

            <textarea
              rows={2}
              disabled={!scoringOpen}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Evaluation feedback comments (optional)..."
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
            />

            {existingScore && scoringOpen && (
              <input
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Correction reason (required when updating submitted score)..."
                className="w-full rounded-xl border border-amber-300 bg-amber-50/50 px-3 py-1.5 text-xs"
              />
            )}

            <button
              type="submit"
              disabled={busy || !scoringOpen}
              className="btn-primary text-xs disabled:opacity-50"
            >
              {existingScore ? 'Save Controlled Score Correction' : 'Submit Verified Evaluation'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
