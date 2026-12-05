import {
  collection,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type { EventStatus, SocietyEvent } from '@/types/domain';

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
  const raw: SocietyEvent = {
    id,
    title: String(data.title || ''),
    description: String(data.description || ''),
    category: (data.category as SocietyEvent['category']) || 'general',
    venue: String(data.venue || ''),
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
