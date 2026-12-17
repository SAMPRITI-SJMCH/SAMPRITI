import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type { CreditTransaction } from '@/types/domain';

function mapTransactionDoc(id: string, data: Record<string, unknown>): CreditTransaction {
  return {
    id,
    memberUid: String(data.memberUid || ''),
    memberName: data.memberName ? String(data.memberName) : undefined,
    type: (data.type as CreditTransaction['type']) || 'task_reward',
    amount: Number(data.amount || 0),
    taskId: data.taskId ? String(data.taskId) : undefined,
    submissionId: data.submissionId ? String(data.submissionId) : undefined,
    eventId: data.eventId ? String(data.eventId) : undefined,
    projectId: data.projectId ? String(data.projectId) : undefined,
    milestoneId: data.milestoneId ? String(data.milestoneId) : undefined,
    reason: String(data.reason || ''),
    issuedByUid: String(data.issuedByUid || ''),
    issuedByRole: (data.issuedByRole as CreditTransaction['issuedByRole']) || 'secretary',
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    createdAt: toIsoString(data.createdAt),
  };
}

export function subscribeCreditTransactions(
  options: { memberUid?: string; maxItems?: number },
  onData: (transactions: CreditTransaction[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.CREDIT_TRANSACTIONS);
  const max = options.maxItems || 100;

  const q = options.memberUid
    ? query(
        baseRef,
        where('memberUid', '==', options.memberUid),
        orderBy('createdAt', 'desc'),
        limit(max),
      )
    : query(baseRef, orderBy('createdAt', 'desc'), limit(max));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapTransactionDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}
