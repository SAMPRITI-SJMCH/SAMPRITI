import React, { useMemo, useState } from 'react';
import {
  Archive,
  Award,
  CalendarPlus,
  Copy,
  Lock,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import {
  DEFAULT_EVENT_CREDIT_POLICY,
  STARTER_EVENT_TEMPLATES,
  STARTER_JUDGING_RUBRICS,
} from '@/config/competitionEngine';
import type {
  CompetitionRoundConfig,
  EventCreditPolicy,
  EventFormat,
  EventPublicationStatus,
  EventScheduleItem,
  EventTemplate,
  EventVisibility,
  FormDefinition,
  JudgingRubric,
  MemberProfile,
  ParticipationMode,
  PublishedPortalConfiguration,
  RoundScoringStatus,
  ScoreAggregationMethod,
  SocietyEvent,
  TieBreakerMethod,
} from '@/types/domain';

interface EventCompetitionStudioTabProps {
  events: SocietyEvent[];
  eventTemplates: EventTemplate[];
  formDefinitions: FormDefinition[];
  judgingRubrics: JudgingRubric[];
  members: MemberProfile[];
  config: PublishedPortalConfiguration;
  canManage: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

export const EventCompetitionStudioTab: React.FC<EventCompetitionStudioTabProps> = ({
  events,
  eventTemplates,
  formDefinitions,
  judgingRubrics,
  members,
  config,
  canManage,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const categories = useMemo(
    () => config.taxonomy.eventCategories.filter((c) => c.enabled),
    [config.taxonomy.eventCategories],
  );
  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);
  const publishedForms = useMemo(() => formDefinitions.filter((f) => f.status === 'published'), [formDefinitions]);
  const publishedRubrics = useMemo(() => judgingRubrics.filter((r) => r.status === 'published'), [judgingRubrics]);

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [builderMode, setBuilderMode] = useState<'quick' | 'advanced'>('quick');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(categories[0]?.id || 'competition');
  const [venue, setVenue] = useState(config.taxonomy.defaultVenues[0] || 'SJMCH Auditorium, Puri');
  const [format, setFormat] = useState<EventFormat>('hybrid');
  const [meetingLink, setMeetingLink] = useState('');
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [visibility, setVisibility] = useState<EventVisibility>('public');
  const [publicationStatus, setPublicationStatus] = useState<EventPublicationStatus>('draft');
  const [isCompetition, setIsCompetition] = useState(true);
  const [participationMode, setParticipationMode] = useState<ParticipationMode>('individual');
  const [teamSizeMin, setTeamSizeMin] = useState(1);
  const [teamSizeMax, setTeamSizeMax] = useState(1);
  const [eligibilityNotes, setEligibilityNotes] = useState('');
  const [participantLimit, setParticipantLimit] = useState<number>(100);
  const [enableWaitlist, setEnableWaitlist] = useState(true);
  const [registrationOpenAt, setRegistrationOpenAt] = useState('');
  const [registrationCloseAt, setRegistrationCloseAt] = useState('');
  const [rulesAndInstructions, setRulesAndInstructions] = useState('');
  const [startAt, setStartAt] = useState(() => new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16));
  const [endAt, setEndAt] = useState(() => new Date(Date.now() + 3 * 86_400_000 + 3 * 3_600_000).toISOString().slice(0, 16));
  const [schedule, setSchedule] = useState<EventScheduleItem[]>([]);
  const [organizerUids, setOrganizerUids] = useState<string[]>([]);
  const [registrationFormId, setRegistrationFormId] = useState('');
  const [submissionFormId, setSubmissionFormId] = useState('');
  const [feedbackFormId, setFeedbackFormId] = useState('');
  const [attendanceFormId, setAttendanceFormId] = useState('');
  const [judgingFormId, setJudgingFormId] = useState('');
  const [rounds, setRounds] = useState<CompetitionRoundConfig[]>([]);
  const [creditPolicy, setCreditPolicy] = useState<EventCreditPolicy>({ ...DEFAULT_EVENT_CREDIT_POLICY });
  const [templateSaveName, setTemplateSaveName] = useState('');

  const availableTemplates = useMemo(() => {
    const customMap = new Map(eventTemplates.map((t) => [t.id, t]));
    const merged = [...eventTemplates];
    for (const st of STARTER_EVENT_TEMPLATES) {
      if (!customMap.has(st.id)) {
        merged.push({
          id: st.id,
          name: st.definition.name,
          description: st.definition.description,
          category: st.definition.category,
          status: 'published',
          isStarterPreset: true,
          definition: st.definition,
          createdByUid: 'system',
          createdAt: '',
          updatedAt: '',
        });
      }
    }
    return merged;
  }, [eventTemplates]);

  const applyTemplate = (tpl: EventTemplate) => {
    const d = tpl.definition;
    setEditingId(undefined);
    setTitle(`${d.name} (${new Date().getFullYear()})`);
    setDescription(d.description);
    setCategory(categories.some((c) => c.id === d.category) ? d.category : categories[0]?.id || 'competition');
    setVenue(d.defaultVenue);
    setFormat(d.format);
    setIsMultiDay(d.isMultiDay);
    setVisibility(d.visibility);
    setPublicationStatus('draft');
    setIsCompetition(d.isCompetition);
    setParticipationMode(d.participationMode);
    setTeamSizeMin(d.teamSizeMin);
    setTeamSizeMax(d.teamSizeMax);
    setEligibilityNotes(d.eligibilityNotes);
    setParticipantLimit(d.participantLimit);
    setEnableWaitlist(d.enableWaitlist);
    setRulesAndInstructions(d.rulesAndInstructions);
    setRounds(structuredClone(d.defaultRounds || []));
    setCreditPolicy({ ...d.creditPolicy });
  };

  const loadExistingEvent = (ev: SocietyEvent, duplicate = false) => {
    setEditingId(duplicate ? undefined : ev.id);
    setTitle(duplicate ? `${ev.title} (Copy)` : ev.title);
    setDescription(ev.description);
    setCategory(ev.category);
    setVenue(ev.venue);
    setFormat(ev.format || 'offline');
    setMeetingLink(ev.meetingLink || '');
    setIsMultiDay(Boolean(ev.isMultiDay));
    setVisibility(ev.visibility || 'internal');
    setPublicationStatus(duplicate ? 'draft' : ev.publicationStatus || 'published');
    setIsCompetition(Boolean(ev.isCompetition));
    setParticipationMode(ev.participationMode || 'individual');
    setTeamSizeMin(ev.teamSizeMin || 1);
    setTeamSizeMax(ev.teamSizeMax || 1);
    setEligibilityNotes(ev.eligibilityNotes || '');
    setParticipantLimit(ev.participantLimit ?? 100);
    setEnableWaitlist(Boolean(ev.enableWaitlist));
    setRegistrationOpenAt(ev.registrationOpenAt ? ev.registrationOpenAt.slice(0, 16) : '');
    setRegistrationCloseAt(ev.registrationCloseAt ? ev.registrationCloseAt.slice(0, 16) : '');
    setRulesAndInstructions(ev.rulesAndInstructions || '');
    setStartAt(ev.startAt ? ev.startAt.slice(0, 16) : '');
    setEndAt(ev.endAt ? ev.endAt.slice(0, 16) : '');
    setSchedule(structuredClone(ev.schedule || []));
    setOrganizerUids(ev.organizerUids || []);
    setRegistrationFormId(ev.registrationFormId || '');
    setSubmissionFormId(ev.submissionFormId || '');
    setFeedbackFormId(ev.feedbackFormId || '');
    setAttendanceFormId(ev.attendanceFormId || '');
    setJudgingFormId(ev.judgingFormId || '');
    setRounds(structuredClone(ev.rounds || []));
    setCreditPolicy(ev.creditPolicy ? { ...ev.creditPolicy } : { ...DEFAULT_EVENT_CREDIT_POLICY });
  };

  const runAction = async (fn: () => Promise<string>) => {
    onActionStart();
    try {
      const msg = await fn();
      onSuccess(msg);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      onActionEnd();
    }
  };

  const handleSave = (targetPubStatus: EventPublicationStatus) => {
    if (!title.trim()) {
      onError('Event / Competition title is required.');
      return;
    }
    void runAction(async () => {
      const res = await backendApi.saveCompetitionEvent({
        eventId: editingId,
        title,
        description,
        category,
        venue,
        format,
        meetingLink,
        isMultiDay,
        visibility,
        publicationStatus: targetPubStatus,
        isCompetition,
        participationMode,
        teamSizeMin,
        teamSizeMax,
        eligibilityNotes,
        participantLimit,
        enableWaitlist,
        registrationOpenAt: registrationOpenAt || undefined,
        registrationCloseAt: registrationCloseAt || undefined,
        rulesAndInstructions,
        registrationFormId: registrationFormId || undefined,
        submissionFormId: submissionFormId || undefined,
        feedbackFormId: feedbackFormId || undefined,
        attendanceFormId: attendanceFormId || undefined,
        judgingFormId: judgingFormId || undefined,
        rounds,
        creditPolicy,
        startAt,
        endAt,
        schedule,
        organizerUids,
      });
      setEditingId(res.eventId);
      setPublicationStatus(targetPubStatus);
      return `Saved "${title}" (${targetPubStatus}).`;
    });
  };

  const addRound = () => {
    const idx = rounds.length + 1;
    const starterRubric = publishedRubrics[0]?.latestPublishedDefinition || STARTER_JUDGING_RUBRICS[0].definition;
    setRounds([
      ...rounds,
      {
        id: `round_${idx}_${Date.now().toString(36).slice(-3)}`,
        name: `Round ${idx}`,
        sortOrder: idx,
        submissionRequired: true,
        anonymousJudging: true,
        rubricId: publishedRubrics[0]?.id || STARTER_JUDGING_RUBRICS[0].id,
        rubricVersionId: publishedRubrics[0]?.latestPublishedVersionId || 'starter_v1',
        rubricVersionNumber: publishedRubrics[0]?.latestVersionNumber || 1,
        rubricSnapshot: starterRubric,
        assignedJudgeUids: [],
        aggregationMethod: 'weighted_sum',
        tieBreakerMethod: 'highest_weighted_criterion',
        scoringStatus: 'draft',
      },
    ]);
  };

  const updateRoundRubric = (roundIdx: number, rubricId: string) => {
    const pub = publishedRubrics.find((r) => r.id === rubricId);
    const starter = STARTER_JUDGING_RUBRICS.find((r) => r.id === rubricId);
    const snapshot = pub?.latestPublishedDefinition || starter?.definition;
    setRounds((prev) =>
      prev.map((r, i) =>
        i === roundIdx
          ? {
            ...r,
            rubricId,
            rubricVersionId: pub?.latestPublishedVersionId || `${rubricId}_v0001`,
            rubricVersionNumber: pub?.latestVersionNumber || 1,
            rubricSnapshot: snapshot,
          }
          : r,
      ),
    );
  };

  return (
    <div className="space-y-6">
      {/* Starter Templates & Quick Library */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-bold text-navy-900">
              Event &amp; Competition Blueprints
            </h3>
            <p className="text-xs text-slate-600">
              Start from reusable literary, quiz, debate, research, photography, workshop, or general blueprints—then save custom society templates.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await backendApi.initializeStarterEventTemplates();
                  return `Loaded ${res.seededCount} starter event templates into Firestore.`;
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy-200 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Sync Starter Templates
            </button>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {availableTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl)}
              className="text-left rounded-xl border border-beige-300 bg-beige-50/70 p-3 hover:border-navy-400 hover:bg-white transition"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wide text-navy-700">
                  {tpl.definition.isCompetition ? 'Competition' : 'Society Event'}
                </span>
                <span className="rounded bg-beige-200 px-1.5 py-0.5 text-[10px] text-navy-800">
                  {tpl.definition.format}
                </span>
              </div>
              <p className="mt-1 text-xs font-bold text-navy-900">{tpl.name}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{tpl.description}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Existing Events Selector */}
        <div className="xl:col-span-4 rounded-2xl border border-beige-300 bg-white p-4 space-y-3 max-h-[820px] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h4 className="font-serif text-base font-bold text-navy-900">Society Events ({events.length})</h4>
            <button
              type="button"
              onClick={() => applyTemplate(availableTemplates[0])}
              className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              <CalendarPlus className="h-3.5 w-3.5" /> New
            </button>
          </div>
          {events.map((ev) => (
            <div
              key={ev.id}
              className={`rounded-xl border p-3 transition ${
                editingId === ev.id ? 'border-navy-900 bg-navy-50/60' : 'border-beige-200 bg-beige-50/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-navy-900">{ev.title}</p>
                  <p className="text-[11px] text-slate-600">
                    {ev.isCompetition ? `${ev.rounds?.length || 0} round(s)` : 'Event'} •{' '}
                    {ev.publicationStatus || 'published'} • {ev.format || 'offline'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => loadExistingEvent(ev, false)}
                    className="rounded border border-beige-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-navy-900"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    title="Duplicate event"
                    onClick={() => loadExistingEvent(ev, true)}
                    className="rounded border border-beige-300 bg-white p-1 text-slate-700 hover:bg-beige-100"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Full Universal Event & Competition Builder */}
        <div className="xl:col-span-8 rounded-2xl border border-beige-300 bg-white p-4 sm:p-5 space-y-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-beige-200 pb-3">
            <div className="min-w-0">
              <h3 className="font-serif text-lg font-bold text-navy-900">
                {editingId ? 'Configure Selected Event / Competition' : 'Create Event / Competition'}
              </h3>
              <p className="text-xs text-slate-600">
                Status: <strong className="uppercase">{publicationStatus}</strong> • Mode:{' '}
                <strong>{builderMode === 'quick' ? 'Quick Event Setup' : 'Advanced Competition & Forms'}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-beige-300 bg-beige-50 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBuilderMode('quick')}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    builderMode === 'quick' ? 'bg-navy-900 text-white' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Quick Setup
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderMode('advanced')}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    builderMode === 'advanced' ? 'bg-navy-900 text-white' : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  Advanced &amp; Rounds
                </button>
              </div>
              {canManage && publicationStatus !== 'archived' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSave('draft')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-beige-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-beige-100"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSave('published')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    <Rocket className="h-3.5 w-3.5" /> Publish Event
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSave('archived')}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800"
                    >
                      <Archive className="h-3.5 w-3.5" /> Archive
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {publicationStatus === 'archived' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <Lock className="inline h-3.5 w-3.5 mr-1.5" />
              <strong>Archived Competition Lock:</strong> This event is archived. Its details, slots, registrations, entries, judge scores, published results, and issued credits are permanently read-only in Firestore Rules. Use <strong>Duplicate</strong> to start a new edition.
            </div>
          )}

          {builderMode === 'quick' && (
            <div className="rounded-xl border border-navy-200 bg-navy-50/60 px-3.5 py-2.5 text-[11px] text-navy-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Quick Setup:</strong> Ideal for general meetings, talks, and single-step registrations. Switch to{' '}
                <strong>Advanced &amp; Rounds</strong> whenever you need dynamic forms, multi-round blind judging, custom credit tiers, or reusable blueprints.
              </span>
              <button
                type="button"
                onClick={() => setBuilderMode('advanced')}
                className="font-bold underline hover:text-navy-700"
              >
                Open Advanced Controls
              </button>
            </div>
          )}

          {/* Core Identity & Format */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Event / Competition Title *</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs">
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Format</label>
              <select value={format} onChange={(e) => setFormat(e.target.value as EventFormat)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs">
                <option value="offline">Offline (In-Person)</option>
                <option value="online">Online (Virtual)</option>
                <option value="hybrid">Hybrid (Venue + Virtual)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Visibility</label>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as EventVisibility)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs">
                <option value="internal">Internal (Active Members Only)</option>
                <option value="public">Public Visibility Ready</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Venue / Location</label>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Virtual Meeting Link (Online/Hybrid)</label>
              <input value={meetingLink} onChange={(e) => setMeetingLink(e.target.value)} placeholder="https://meet.google.com/..." className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Starts At</label>
              <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ends At</label>
              <input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-2 text-xs" />
            </div>
          </div>

          {/* Participation, Waitlist & Windows */}
          <div className="rounded-xl border border-beige-200 bg-beige-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-navy-900">Participation, Eligibility &amp; Registration Window</p>
              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                  <input type="checkbox" checked={isMultiDay} onChange={(e) => setIsMultiDay(e.target.checked)} /> Multi-Day Schedule
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                  <input type="checkbox" checked={isCompetition} onChange={(e) => setIsCompetition(e.target.checked)} /> Graded Competition
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                  <input type="checkbox" checked={enableWaitlist} onChange={(e) => setEnableWaitlist(e.target.checked)} /> Enable Waitlist
                </label>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Participation</label>
                <select value={participationMode} onChange={(e) => setParticipationMode(e.target.value as ParticipationMode)} className="w-full rounded-xl border border-beige-300 bg-white px-2.5 py-1.5 text-xs">
                  <option value="individual">Individual</option>
                  <option value="team">Team Only</option>
                  <option value="both">Individual or Team</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Team Size (Min / Max)</label>
                <div className="flex gap-1.5">
                  <input type="number" min={1} max={15} value={teamSizeMin} onChange={(e) => setTeamSizeMin(Number(e.target.value))} className="w-full rounded-xl border border-beige-300 bg-white px-2 py-1.5 text-xs" />
                  <input type="number" min={1} max={25} value={teamSizeMax} onChange={(e) => setTeamSizeMax(Number(e.target.value))} className="w-full rounded-xl border border-beige-300 bg-white px-2 py-1.5 text-xs" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Participant Cap</label>
                <input type="number" min={1} max={5000} value={participantLimit} onChange={(e) => setParticipantLimit(Number(e.target.value))} className="w-full rounded-xl border border-beige-300 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Eligibility</label>
                <input value={eligibilityNotes} onChange={(e) => setEligibilityNotes(e.target.value)} className="w-full rounded-xl border border-beige-300 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Registration Opens (rule-enforced)</label>
                <input type="datetime-local" value={registrationOpenAt} onChange={(e) => setRegistrationOpenAt(e.target.value)} className="w-full rounded-xl border border-beige-300 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Registration Closes (rule-enforced)</label>
                <input type="datetime-local" value={registrationCloseAt} onChange={(e) => setRegistrationCloseAt(e.target.value)} className="w-full rounded-xl border border-beige-300 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rules &amp; Instructions</label>
                <textarea rows={2} value={rulesAndInstructions} onChange={(e) => setRulesAndInstructions(e.target.value)} className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5 text-xs" />
              </div>
            </div>
          </div>

          {builderMode === 'advanced' && (
            <>
              {/* Dynamic Forms Linking */}
              <div className="rounded-xl border border-beige-200 p-4 space-y-2.5">
                <p className="text-xs font-bold text-navy-900">Linked Published Dynamic Forms</p>
            <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {[
                { label: 'Registration Form', value: registrationFormId, set: setRegistrationFormId, purpose: 'registration' },
                { label: 'Submission Form', value: submissionFormId, set: setSubmissionFormId, purpose: 'submission' },
                { label: 'Feedback Form', value: feedbackFormId, set: setFeedbackFormId, purpose: 'feedback' },
                { label: 'Attendance Form', value: attendanceFormId, set: setAttendanceFormId, purpose: 'attendance' },
                { label: 'Judging Notes Form', value: judgingFormId, set: setJudgingFormId, purpose: 'judging' },
              ].map((item) => (
                <div key={item.purpose}>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">{item.label}</label>
                  <select value={item.value} onChange={(e) => item.set(e.target.value)} className="w-full rounded-lg border border-beige-300 px-2 py-1.5 text-[11px]">
                    <option value="">None</option>
                    {publishedForms.filter((f) => f.purpose === item.purpose).map((f) => (
                      <option key={f.id} value={f.id}>{f.title} (v{f.latestVersionNumber})</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Competition Rounds & Judges Builder */}
          {isCompetition && (
            <div className="rounded-xl border border-beige-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-navy-900">Competition Rounds, Rubrics, Judges &amp; Policies</p>
                  <p className="text-[11px] text-slate-600">
                    Each round pins a rubric snapshot, assigned judges, tie-breaker, and scoring window enforced by Firestore Rules.
                  </p>
                </div>
                <button type="button" onClick={addRound} className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white">
                  <Plus className="h-3.5 w-3.5" /> Add Round
                </button>
              </div>
              {rounds.map((r, rIdx) => (
                <div key={r.id} className="rounded-xl border border-beige-300 bg-beige-50/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-navy-900 px-2 py-0.5 text-[10px] font-bold text-white">R{rIdx + 1}</span>
                      <input
                        value={r.name}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, name: e.target.value } : x))}
                        className="rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-xs font-semibold"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={r.scoringStatus}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, scoringStatus: e.target.value as RoundScoringStatus } : x))}
                        className="rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px] font-semibold"
                      >
                        <option value="draft">Draft</option>
                        <option value="scoring_open">Scoring Open</option>
                        <option value="scoring_locked">Scoring Locked</option>
                        <option value="finalized">Finalized</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setRounds((prev) => prev.filter((_, i) => i !== rIdx))}
                        className="rounded p-1 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3 text-xs">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Pinned Rubric</label>
                      <select
                        value={r.rubricId || ''}
                        onChange={(e) => updateRoundRubric(rIdx, e.target.value)}
                        className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px]"
                      >
                        {publishedRubrics.map((rb) => (
                          <option key={rb.id} value={rb.id}>{rb.name} (v{rb.latestVersionNumber})</option>
                        ))}
                        {STARTER_JUDGING_RUBRICS.filter((sr) => !publishedRubrics.some((pr) => pr.id === sr.id)).map((sr) => (
                          <option key={sr.id} value={sr.id}>{sr.definition.name} (Preset)</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Score Aggregation</label>
                      <select
                        value={r.aggregationMethod}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, aggregationMethod: e.target.value as ScoreAggregationMethod } : x))}
                        className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="weighted_sum">Weighted Sum (0–100)</option>
                        <option value="average_total">Average Raw %</option>
                        <option value="weighted_average">Weighted Average</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Tie-Breaker Policy</label>
                      <select
                        value={r.tieBreakerMethod}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, tieBreakerMethod: e.target.value as TieBreakerMethod } : x))}
                        className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px]"
                      >
                        <option value="highest_weighted_criterion">Highest Weighted Criterion</option>
                        <option value="lowest_variance">Lowest Judge Variance</option>
                        <option value="earlier_submission">Earlier Submission Timestamp</option>
                        <option value="manual_tiebreak">Preserve Explicit Tie</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Qualify Min Score</label>
                      <input
                        type="number"
                        placeholder="Optional"
                        value={r.qualificationThreshold ?? ''}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, qualificationThreshold: e.target.value ? Number(e.target.value) : undefined } : x))}
                        className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">Max Qualifiers</label>
                      <input
                        type="number"
                        placeholder="Optional"
                        value={r.maxQualifiers ?? ''}
                        onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, maxQualifiers: e.target.value ? Number(e.target.value) : undefined } : x))}
                        className="w-full rounded-lg border border-beige-300 bg-white px-2 py-1 text-[11px]"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-navy-900">
                        <input
                          type="checkbox"
                          checked={r.anonymousJudging}
                          onChange={(e) => setRounds((prev) => prev.map((x, i) => i === rIdx ? { ...x, anonymousJudging: e.target.checked } : x))}
                        />
                        {r.anonymousJudging ? <Lock className="h-3 w-3 text-emerald-700" /> : <Unlock className="h-3 w-3 text-slate-500" />}
                        Anonymous Judging
                      </label>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-slate-600 mb-1">
                      Assigned Judges ({r.assignedJudgeUids.length} selected)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeMembers.map((m) => {
                        const checked = r.assignedJudgeUids.includes(m.uid);
                        return (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() =>
                              setRounds((prev) =>
                                prev.map((x, i) =>
                                  i === rIdx
                                    ? {
                                      ...x,
                                      assignedJudgeUids: checked
                                        ? x.assignedJudgeUids.filter((u) => u !== m.uid)
                                        : [...x.assignedJudgeUids, m.uid],
                                    }
                                    : x,
                                ),
                              )
                            }
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                              checked
                                ? 'border-navy-900 bg-navy-900 text-white'
                                : 'border-beige-300 bg-white text-slate-700 hover:bg-beige-100'
                            }`}
                          >
                            {m.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Attendance & Competition Credit Policy */}
          <div className="rounded-xl border border-beige-200 bg-beige-50/50 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <Award className="h-4 w-4 text-navy-800" /> Attendance &amp; Competition Credit Policy
            </div>
            <div className="grid gap-2.5 sm:grid-cols-5">
              {[
                { label: 'Participation', key: 'participationCredits' as const },
                { label: 'Attendance', key: 'attendanceCredits' as const },
                { label: 'Winner', key: 'winnerCredits' as const },
                { label: 'Runner-Up', key: 'runnerUpCredits' as const },
                { label: 'Third Place', key: 'thirdPlaceCredits' as const },
              ].map((f) => (
                <div key={f.key}>
                  <label className="block text-[10px] font-semibold text-slate-600 mb-1">{f.label} Credits</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={creditPolicy[f.key]}
                    onChange={(e) => setCreditPolicy({ ...creditPolicy, [f.key]: Number(e.target.value) })}
                    className="w-full rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Organizers & Multi-Day Schedule + Save Reusable Template */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-beige-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-navy-900">Schedule Items</p>
                <button
                  type="button"
                  onClick={() =>
                    setSchedule([...schedule, { id: `sch_${Date.now()}`, dayLabel: isMultiDay ? 'Day 1' : '', timeLabel: '10:00 AM', title: '', speakerOrLead: '' }])
                  }
                  className="text-[11px] font-semibold text-navy-800 hover:underline"
                >
                  + Add Slot
                </button>
              </div>
              {schedule.map((s, idx) => (
                <div key={s.id} className="grid grid-cols-3 gap-1.5">
                  {isMultiDay && (
                    <input placeholder="Day 1" value={s.dayLabel || ''} onChange={(e) => setSchedule((prev) => prev.map((x, i) => i === idx ? { ...x, dayLabel: e.target.value } : x))} className="rounded border border-beige-300 px-2 py-1 text-[11px]" />
                  )}
                  <input placeholder="Time" value={s.timeLabel} onChange={(e) => setSchedule((prev) => prev.map((x, i) => i === idx ? { ...x, timeLabel: e.target.value } : x))} className="rounded border border-beige-300 px-2 py-1 text-[11px]" />
                  <input placeholder="Session title" value={s.title} onChange={(e) => setSchedule((prev) => prev.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} className="rounded border border-beige-300 px-2 py-1 text-[11px]" />
                </div>
              ))}
            </div>

            {canManage && (
              <div className="rounded-xl border border-beige-200 p-3 space-y-2">
                <p className="text-xs font-bold text-navy-900">Save Current Setup as Reusable Template</p>
                <div className="flex gap-2">
                  <input
                    value={templateSaveName}
                    onChange={(e) => setTemplateSaveName(e.target.value)}
                    placeholder="e.g., Annual Debate Format"
                    className="flex-1 rounded-lg border border-beige-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !templateSaveName.trim()}
                    onClick={() =>
                      void runAction(async () => {
                        const res = await backendApi.saveEventTemplate({
                          templateId: templateSaveName,
                          status: 'published',
                          definition: {
                            name: templateSaveName.trim(),
                            description,
                            category,
                            format,
                            isMultiDay,
                            isCompetition,
                            visibility,
                            participationMode,
                            teamSizeMin,
                            teamSizeMax,
                            participantLimit,
                            enableWaitlist,
                            defaultVenue: venue,
                            eligibilityNotes,
                            rulesAndInstructions,
                            defaultRounds: rounds,
                            creditPolicy,
                          },
                        });
                        setTemplateSaveName('');
                        return `Saved reusable event template "${res.templateId}".`;
                      })
                    }
                    className="rounded-lg border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
                  >
                    Save Template
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  <ShieldCheck className="inline h-3.5 w-3.5 text-emerald-700 mr-1" />
                  Registration dates, round scoring state &amp; blind entries are protected by Firestore Security Rules.
                </p>
              </div>
            )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
