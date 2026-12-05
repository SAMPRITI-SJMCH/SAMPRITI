import {
  collection,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import { buildEventRoundRulesMap } from '@/config/competitionEngine';
import type {
  CompetitionRoundConfig,
  EventCreditPolicy,
  EventFormat,
  EventPublicationStatus,
  EventStatus,
  EventVisibility,
  ParticipationMode,
  SocietyEvent,
} from '@/types/domain';

export function computeEffectiveEventStatus(event: Pick<SocietyEvent, 'startAt' | 'endAt' | 'status' | 'manualStatusOverride'>): EventStatus {
  if (event.manualStatusOverride) {
    return event.status;
  }
  const now = Date.now();
  const start = new Date(event.startAt).getTime();
  const end = new Date(event.endAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return event.status;
  }
  if (now < start) return 'upcoming';
  if (now >= start && now <= end) return 'ongoing';
  return 'completed';
}

function mapEventDoc(id: string, data: Record<string, unknown>): SocietyEvent {
  const rounds = Array.isArray(data.rounds) ? (data.rounds as CompetitionRoundConfig[]) : [];
  const raw: SocietyEvent = {
    id,
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: (data.category as SocietyEvent['category']) || 'general',
    venue: String(data.venue || ''),
    format: (data.format as EventFormat) || 'offline',
    meetingLink: data.meetingLink ? String(data.meetingLink) : undefined,
    isMultiDay: Boolean(data.isMultiDay),
    visibility: (data.visibility as EventVisibility) || 'internal',
    publicationStatus: (data.publicationStatus as EventPublicationStatus) || 'published',
    isCompetition: Boolean(data.isCompetition),
    participationMode: (data.participationMode as ParticipationMode) || 'individual',
    teamSizeMin: typeof data.teamSizeMin === 'number' ? data.teamSizeMin : 1,
    teamSizeMax: typeof data.teamSizeMax === 'number' ? data.teamSizeMax : 1,
    eligibilityNotes: data.eligibilityNotes ? String(data.eligibilityNotes) : undefined,
    participantLimit: typeof data.participantLimit === 'number' ? data.participantLimit : undefined,
    enableWaitlist: Boolean(data.enableWaitlist),
    registrationOpenAt: data.registrationOpenAt ? String(data.registrationOpenAt) : undefined,
    registrationCloseAt: data.registrationCloseAt ? String(data.registrationCloseAt) : undefined,
    registrationOpenMs: typeof data.registrationOpenMs === 'number' ? data.registrationOpenMs : undefined,
    registrationCloseMs: typeof data.registrationCloseMs === 'number' ? data.registrationCloseMs : undefined,
    rulesAndInstructions: data.rulesAndInstructions ? String(data.rulesAndInstructions) : undefined,
    templateId: data.templateId ? String(data.templateId) : undefined,
    registrationFormId: data.registrationFormId ? String(data.registrationFormId) : undefined,
    submissionFormId: data.submissionFormId ? String(data.submissionFormId) : undefined,
    feedbackFormId: data.feedbackFormId ? String(data.feedbackFormId) : undefined,
    attendanceFormId: data.attendanceFormId ? String(data.attendanceFormId) : undefined,
    judgingFormId: data.judgingFormId ? String(data.judgingFormId) : undefined,
    rounds,
    roundRules:
      data.roundRules && typeof data.roundRules === 'object'
        ? (data.roundRules as SocietyEvent['roundRules'])
        : buildEventRoundRulesMap(rounds),
    creditPolicy:
      data.creditPolicy && typeof data.creditPolicy === 'object'
        ? (data.creditPolicy as EventCreditPolicy)
        : undefined,
    startAt: toIsoString(data.startAt),
    endAt: toIsoString(data.endAt),
    status: (data.status as EventStatus) || 'upcoming',
    manualStatusOverride: Boolean(data.manualStatusOverride),
    schedule: Array.isArray(data.schedule) ? (data.schedule as SocietyEvent['schedule']) : [],
    organizerUids: Array.isArray(data.organizerUids) ? (data.organizerUids as string[]) : [],
    attachments: Array.isArray(data.attachments) ? (data.attachments as SocietyEvent['attachments']) : [],
    photoUrls: Array.isArray(data.photoUrls) ? (data.photoUrls as string[]) : [],
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
  return {
    ...raw,
    status: computeEffectiveEventStatus(raw),
  };
}

export function subscribeEvents(
  onData: (events: SocietyEvent[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EVENTS), orderBy('startAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapEventDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}
