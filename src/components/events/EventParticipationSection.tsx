import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Lock, Send, Trophy, Users } from 'lucide-react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import { backendApi } from '@/services/functions/backendApi';
import type {
  AttachmentRef,
  CompetitionResult,
  EventRegistration,
  FormDefinition,
  SocietyEvent,
} from '@/types/domain';

interface EventParticipationSectionProps {
  event: SocietyEvent;
  uid: string;
  userName: string;
  userEmail: string;
  myRegistration: EventRegistration | null;
  formDefinitions: FormDefinition[];
  publishedResults: CompetitionResult[];
}

export const EventParticipationSection: React.FC<EventParticipationSectionProps> = ({
  event,
  uid,
  userName,
  userEmail,
  myRegistration,
  formDefinitions,
  publishedResults,
}) => {
  const regForm = event.registrationFormId
    ? formDefinitions.find((f) => f.id === event.registrationFormId && f.status === 'published') || null
    : null;
  const feedbackForm = event.feedbackFormId
    ? formDefinitions.find((f) => f.id === event.feedbackFormId && f.status === 'published') || null
    : null;

  const [regType, setRegType] = useState<'individual' | 'team'>(
    event.participationMode === 'team' ? 'team' : 'individual',
  );
  const [teamName, setTeamName] = useState('');
  const [teamRosterText, setTeamRosterText] = useState(`${userName} (${userEmail})`);
  const [regAnswers, setRegAnswers] = useState<Record<string, unknown>>({});

  // Round Entry state
  const [selectedRoundId, setSelectedRoundId] = useState<string>(event.rounds?.[0]?.id || '');
  const [entryTitle, setEntryTitle] = useState('');
  const [entrySummary, setEntrySummary] = useState('');
  const [entryFile, setEntryFile] = useState<File | null>(null);
  const [externalLink, setExternalLink] = useState('');

  // Feedback form state
  const [feedbackAnswers, setFeedbackAnswers] = useState<Record<string, unknown>>({});

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const eventResults = useMemo(
    () => publishedResults.filter((r) => r.eventId === event.id && r.status === 'published'),
    [publishedResults, event.id],
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const parsedTeam = teamRosterText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((name, i) => ({
          ...(i === 0 ? { uid, email: userEmail } : {}),
          name,
        }));
      const res = await backendApi.registerForEvent({
        eventId: event.id,
        registrationType: regType,
        teamName: regType === 'team' ? teamName : undefined,
        teamMembers: regType === 'team' ? parsedTeam : undefined,
        formAnswers: regAnswers,
      });
      setMsg(
        `Registration recorded (${res.status.toUpperCase()}). Unique Participant ID: ${res.participantCode}.`,
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to register.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoundId) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const attachments: AttachmentRef[] = [];
      const activeRound = (event.rounds || []).find((r) => r.id === selectedRoundId);
      const isBlindRound = Boolean(activeRound?.anonymousJudging);
      if (entryFile) {
        if (!STORAGE_UPLOADS_ENABLED) {
          throw new Error(
            'Binary file uploads are currently disabled on this Spark deployment (Storage bucket not provisioned). Submit an https:// external link instead.',
          );
        }
        const { storage } = getFirebaseClient();
        const ownerKey = myRegistration?.uploadKey || uid;
        const ext = entryFile.name.includes('.') ? entryFile.name.split('.').pop() : 'bin';
        const cleanFileName = isBlindRound
          ? `blind_submission_${Date.now()}.${ext}`
          : `${Date.now()}_${entryFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const path = `competition_entries/${event.id}/${selectedRoundId}/${ownerKey}/${cleanFileName}`;
        const snap = await uploadBytes(ref(storage, path), entryFile, {
          contentType: entryFile.type || 'application/octet-stream',
        });
        const url = await getDownloadURL(snap.ref);
        attachments.push({
          name: isBlindRound ? cleanFileName : entryFile.name,
          storagePath: path,
          url,
          contentType: entryFile.type || 'application/octet-stream',
          sizeBytes: entryFile.size,
          ...(isBlindRound ? {} : { uploadedByUid: uid }),
          uploadedAt: new Date().toISOString(),
        });
      }
      const res = await backendApi.createCompetitionRoundEntry({
        eventId: event.id,
        roundId: selectedRoundId,
        submissionTitle: entryTitle,
        submissionSummary: entrySummary,
        externalLinks: externalLink.trim() ? [externalLink.trim()] : [],
        attachments,
      });
      setEntryTitle('');
      setEntrySummary('');
      setEntryFile(null);
      setExternalLink('');
      setMsg(`Round entry submitted! Reference Code: ${res.entryCode}.`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to submit round entry.');
    } finally {
      setBusy(false);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackForm) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await backendApi.submitFormResponse({
        formId: feedbackForm.id,
        eventId: event.id,
        participantCode: myRegistration?.participantCode,
        answers: feedbackAnswers,
      });
      setMsg(`Feedback recorded cleanly (Form Version: ${res.versionId}).`);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to submit feedback.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 space-y-5 border-t border-beige-200 pt-5">
      {/* Metadata Badges */}
      <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
        {event.format && <span className="rounded-full bg-beige-100 px-2.5 py-0.5 text-navy-900 uppercase">{event.format}</span>}
        {event.isCompetition && <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-white">Graded Competition ({event.rounds?.length || 0} rounds)</span>}
        {event.participationMode && <span className="rounded-full bg-beige-100 px-2.5 py-0.5 text-navy-900 capitalize">Mode: {event.participationMode}</span>}
        {event.participantLimit && <span className="rounded-full bg-beige-100 px-2.5 py-0.5 text-slate-700">Capacity: {event.participantLimit}{event.enableWaitlist ? ' (Waitlist enabled)' : ''}</span>}
      </div>

      {event.rulesAndInstructions && (
        <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 text-xs text-slate-700">
          <p className="font-bold text-navy-900 mb-1">Rules &amp; Instructions</p>
          <p className="whitespace-pre-line">{event.rulesAndInstructions}</p>
        </div>
      )}

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{err}</div>}

      {/* My Registration Status OR Registration Form */}
      {myRegistration ? (
        <div className="rounded-xl border border-navy-200 bg-navy-50/50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-navy-900 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                My Registration Status: <span className="uppercase">{myRegistration.status}</span>
              </p>
              <p className="text-[11px] text-slate-600">
                Unique ID: <strong>{myRegistration.participantCode}</strong> • Attendance: <strong className="uppercase">{myRegistration.attendanceStatus}</strong>
                {myRegistration.teamName ? ` • Team: ${myRegistration.teamName}` : ''}
              </p>
            </div>
            {['pending', 'approved', 'waitlisted'].includes(myRegistration.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    setBusy(true);
                    try {
                      await backendApi.withdrawEventRegistration({ eventId: event.id });
                      setMsg('Registration withdrawn.');
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700"
              >
                Withdraw
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={handleRegister} className="rounded-xl border border-beige-300 bg-beige-50/50 p-4 space-y-3">
          <p className="text-xs font-bold text-navy-900 flex items-center gap-1.5">
            <Users className="h-4 w-4" /> Register for this {event.isCompetition ? 'Competition' : 'Event'}
          </p>
          {event.participationMode === 'both' && (
            <div className="flex gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input type="radio" checked={regType === 'individual'} onChange={() => setRegType('individual')} /> Individual
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold">
                <input type="radio" checked={regType === 'team'} onChange={() => setRegType('team')} /> Team ({event.teamSizeMin}–{event.teamSizeMax} members)
              </label>
            </div>
          )}
          {regType === 'team' && (
            <div className="space-y-2">
              <input required value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team Name *" className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
              <textarea rows={2} value={teamRosterText} onChange={(e) => setTeamRosterText(e.target.value)} placeholder="One team member name per line..." className="w-full rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs" />
            </div>
          )}
          {regForm?.latestPublishedSchema && (
            <div className="space-y-2 border-t border-beige-200 pt-2">
              <p className="text-[11px] font-semibold text-slate-600">{regForm.title} (v{regForm.latestVersionNumber})</p>
              {regForm.latestPublishedSchema.fields.map((f) => {
                if (f.type === 'section_heading') return <p key={f.id} className="text-xs font-bold text-navy-900 pt-1">{f.label}</p>;
                if (f.type === 'consent') {
                  return (
                    <label key={f.id} className="flex items-start gap-2 text-xs text-navy-900">
                      <input type="checkbox" checked={Boolean(regAnswers[f.id])} onChange={(e) => setRegAnswers({ ...regAnswers, [f.id]: e.target.checked })} />
                      <span>{f.label} {f.required && '*'}</span>
                    </label>
                  );
                }
                if (f.type === 'dropdown' || f.type === 'multiple_choice') {
                  return (
                    <div key={f.id}>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">{f.label} {f.required && '*'}</label>
                      <select value={String(regAnswers[f.id] || '')} onChange={(e) => setRegAnswers({ ...regAnswers, [f.id]: e.target.value })} className="w-full rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 text-xs">
                        <option value="">Select...</option>
                        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  );
                }
                return (
                  <div key={f.id}>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">{f.label} {f.required && '*'}</label>
                    <input
                      type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'}
                      value={String(regAnswers[f.id] || '')}
                      onChange={(e) => setRegAnswers({ ...regAnswers, [f.id]: e.target.value })}
                      className="w-full rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                );
              })}
            </div>
          )}
          <button type="submit" disabled={busy} className="btn-primary text-xs">
            <Send className="h-3.5 w-3.5" /> Submit Registration
          </button>
        </form>
      )}

      {/* Submit Competition Round Entry */}
      {event.isCompetition && myRegistration?.status === 'approved' && (event.rounds || []).length > 0 && (
        <form onSubmit={handleSubmitEntry} className="rounded-xl border border-beige-300 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-navy-900">Submit Competition Round Entry</p>
            <select value={selectedRoundId} onChange={(e) => setSelectedRoundId(e.target.value)} className="rounded-lg border border-beige-300 px-2.5 py-1 text-xs">
              {(event.rounds || []).map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          {event.rounds?.find((r) => r.id === selectedRoundId)?.anonymousJudging && (
            <p className="text-[11px] text-emerald-800 flex items-center gap-1">
              <Lock className="h-3 w-3" /> Blind evaluation enabled — judges will see only your anonymous entry code.
            </p>
          )}
          <input required value={entryTitle} onChange={(e) => setEntryTitle(e.target.value)} placeholder="Entry / Work Title *" className="w-full rounded-lg border border-beige-300 px-3 py-1.5 text-xs" />
          <textarea required rows={2} value={entrySummary} onChange={(e) => setEntrySummary(e.target.value)} placeholder="Abstract, caption, or submission notes..." className="w-full rounded-lg border border-beige-300 px-3 py-1.5 text-xs" />
          <div className="grid gap-2 sm:grid-cols-2">
            {STORAGE_UPLOADS_ENABLED ? (
              <input type="file" onChange={(e) => setEntryFile(e.target.files?.[0] || null)} className="text-[11px]" />
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                File upload disabled on Spark (Storage unprovisioned). Provide a secure <code>https://</code> link.
              </div>
            )}
            <input value={externalLink} onChange={(e) => setExternalLink(e.target.value)} placeholder="Optional external URL" className="rounded-lg border border-beige-300 px-2.5 py-1 text-xs" />
          </div>
          <button type="submit" disabled={busy} className="btn-primary text-xs">Submit Round Entry</button>
        </form>
      )}

      {/* Feedback Form */}
      {feedbackForm?.latestPublishedSchema && (
        <form onSubmit={handleFeedbackSubmit} className="rounded-xl border border-beige-200 bg-beige-50/40 p-4 space-y-2.5">
          <p className="text-xs font-bold text-navy-900">{feedbackForm.title}</p>
          {feedbackForm.latestPublishedSchema.fields.map((f) => (
            <div key={f.id}>
              <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">{f.label} {f.required && '*'}</label>
              <input
                type={f.type === 'number' ? 'number' : 'text'}
                value={String(feedbackAnswers[f.id] || '')}
                onChange={(e) => setFeedbackAnswers({ ...feedbackAnswers, [f.id]: e.target.value })}
                className="w-full rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-xs"
              />
            </div>
          ))}
          <button type="submit" disabled={busy} className="rounded-lg border border-navy-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900">
            Submit Feedback
          </button>
        </form>
      )}

      {/* Published Competition Results */}
      {eventResults.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
            <Trophy className="h-4 w-4 text-emerald-700" /> Official Published Standings
          </p>
          {eventResults.map((res) => (
            <div key={res.id} className="space-y-1 text-xs">
              <p className="font-semibold text-navy-900">{res.scope === 'overall' ? 'Overall Winners' : res.roundName}</p>
              {res.rows.slice(0, 5).map((row) => (
                <div key={row.entryId} className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 border border-emerald-100">
                  <span><strong>#{row.rank}</strong> {row.displayName} <span className="text-[10px] text-slate-500">({row.entryCode})</span></span>
                  <span className="font-bold text-navy-900"><Award className="inline h-3 w-3 mr-0.5" />{row.aggregatedScore} pts • {row.placement}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
