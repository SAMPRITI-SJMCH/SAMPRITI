import { collection, onSnapshot, orderBy, query, where, type Unsubscribe } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  CompetitionEntry,
  CompetitionResult,
  EventEntryLink,
  EventRegistration,
  EventTemplate,
  FormDefinition,
  FormResponse,
  FormVersion,
  JudgeScore,
  JudgingRubric,
  RubricVersion,
} from '@/types/domain';

export function subscribeEventTemplates(
  onData: (items: EventTemplate[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EVENT_TEMPLATES), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ...(data as unknown as EventTemplate),
            id: d.id,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeFormDefinitions(
  onData: (items: FormDefinition[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.FORM_DEFINITIONS), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ...(data as unknown as FormDefinition),
            id: d.id,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
            publishedAt: data.publishedAt ? toIsoString(data.publishedAt) : undefined,
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeFormVersions(
  onData: (items: FormVersion[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.FORM_VERSIONS), orderBy('versionNumber', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ...(data as unknown as FormVersion),
            id: d.id,
            publishedAt: toIsoString(data.publishedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeFormResponses(
  canManageEvents: boolean,
  uid: string,
  onData: (items: FormResponse[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageEvents
    ? query(collection(db, COLLECTIONS.FORM_RESPONSES), orderBy('createdAt', 'desc'))
    : query(collection(db, COLLECTIONS.FORM_RESPONSES), where('respondentUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as FormResponse),
          id: d.id,
          createdAt: toIsoString(data.createdAt),
        };
      });
      mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(mapped);
    },
    (err) => onError?.(err),
  );
}

export function subscribeEventRegistrations(
  canManageEvents: boolean,
  uid: string,
  onData: (items: EventRegistration[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageEvents
    ? query(collection(db, COLLECTIONS.EVENT_REGISTRATIONS), orderBy('createdAt', 'desc'))
    : query(collection(db, COLLECTIONS.EVENT_REGISTRATIONS), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as EventRegistration),
          id: d.id,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      mapped.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(mapped);
    },
    (err) => onError?.(err),
  );
}

export function subscribeCompetitionEntries(
  canManageEvents: boolean,
  uid: string,
  onData: (items: CompetitionEntry[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageEvents
    ? query(collection(db, COLLECTIONS.COMPETITION_ENTRIES), orderBy('submittedAt', 'desc'))
    : query(collection(db, COLLECTIONS.COMPETITION_ENTRIES), where('assignedJudgeUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ...(data as unknown as CompetitionEntry),
          id: d.id,
          submittedAt: toIsoString(data.submittedAt),
          updatedAt: toIsoString(data.updatedAt),
        };
      });
      mapped.sort((a, b) => a.entryCode.localeCompare(b.entryCode));
      onData(mapped);
    },
    (err) => onError?.(err),
  );
}

export function subscribeEventEntryLinks(
  canManageEvents: boolean,
  onData: (items: EventEntryLink[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  if (!canManageEvents) {
    onData([]);
    return () => {};
  }
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EVENT_ENTRY_LINKS), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as EventEntryLink),
          id: d.id,
          createdAt: toIsoString(d.data().createdAt),
        })),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeJudgingRubrics(
  onData: (items: JudgingRubric[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.JUDGING_RUBRICS), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            ...(data as unknown as JudgingRubric),
            id: d.id,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeRubricVersions(
  onData: (items: RubricVersion[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.RUBRIC_VERSIONS), orderBy('versionNumber', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as RubricVersion),
          id: d.id,
          publishedAt: toIsoString(d.data().publishedAt),
        })),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeJudgeScores(
  canManageEvents: boolean,
  uid: string,
  onData: (items: JudgeScore[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageEvents
    ? query(collection(db, COLLECTIONS.JUDGE_SCORES), orderBy('updatedAt', 'desc'))
    : query(collection(db, COLLECTIONS.JUDGE_SCORES), where('judgeUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          ...(d.data() as JudgeScore),
          id: d.id,
          submittedAt: toIsoString(d.data().submittedAt),
          updatedAt: toIsoString(d.data().updatedAt),
        })),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeCompetitionResults(
  canManageEvents: boolean,
  onData: (items: CompetitionResult[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageEvents
    ? query(collection(db, COLLECTIONS.COMPETITION_RESULTS), orderBy('updatedAt', 'desc'))
    : query(collection(db, COLLECTIONS.COMPETITION_RESULTS), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs.map((d) => ({
        ...(d.data() as CompetitionResult),
        id: d.id,
        createdAt: toIsoString(d.data().createdAt),
        updatedAt: toIsoString(d.data().updatedAt),
      }));
      mapped.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(mapped);
    },
    (err) => onError?.(err),
  );
}
