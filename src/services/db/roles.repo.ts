import { collection, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type { CustomRoleDefinition, PermissionKey } from '@/types/domain';

function mapCustomRoleDoc(id: string, data: Record<string, unknown>): CustomRoleDefinition {
  const rawPerms =
    data.permissions && typeof data.permissions === 'object'
      ? (data.permissions as Record<string, unknown>)
      : {};
  const permissions: Partial<Record<PermissionKey, boolean>> = {};
  for (const [k, v] of Object.entries(rawPerms)) {
    if (v === true) {
      permissions[k as PermissionKey] = true;
    }
  }

  return {
    id,
    name: String(data.name || id),
    description: String(data.description || ''),
    badgeColor: (data.badgeColor as CustomRoleDefinition['badgeColor']) || 'indigo',
    defaultDesignation: data.defaultDesignation ? String(data.defaultDesignation) : undefined,
    status: data.status === 'archived' ? 'archived' : 'active',
    permissions,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    archivedAt: data.archivedAt ? toIsoString(data.archivedAt) : undefined,
    archivedByUid: data.archivedByUid ? String(data.archivedByUid) : undefined,
  };
}

export function subscribeRoleDefinitions(
  onData: (roles: CustomRoleDefinition[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.ROLE_DEFINITIONS), orderBy('name', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapCustomRoleDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

