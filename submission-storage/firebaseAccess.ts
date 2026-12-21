import { StorageError } from './provider';

type FirestoreValue = {
  stringValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: FirestoreFields };
};
type FirestoreFields = Record<string, FirestoreValue>;

class AccessDenied extends Error {
  constructor() {
    super('You do not have access to these submission files.');
  }
}

function segment(id: string) {
  if (!id || id === '.' || id === '..' || id.includes('/') || id.length > 1500) throw new AccessDenied();
  return encodeURIComponent(id);
}

function includesUid(field: FirestoreValue | undefined, uid: string) {
  return field?.arrayValue?.values?.some((value) => value.stringValue === uid) === true;
}

export class FirebaseSubmissionAccess {
  private readonly database: string;
  private readonly lookupUrl: string;

  constructor(
    projectId: string,
    apiKey: string,
    private readonly request: typeof fetch = fetch,
  ) {
    this.database = `https://firestore.googleapis.com/v1/projects/${segment(projectId)}/databases/(default)/documents/`;
    this.lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
  }

  private async send(url: string, init: RequestInit) {
    try {
      return await this.request(url, { ...init, redirect: 'error' });
    } catch {
      throw new StorageError('unavailable', 'The portal could not confirm submission access.');
    }
  }

  private async document(token: string, collection: string, id: string) {
    const response = await this.send(`${this.database}${collection}/${segment(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if ([401, 403, 404].includes(response.status)) throw new AccessDenied();
    if (!response.ok) throw new StorageError('unavailable', 'Portal authorization data is unavailable.');
    const document = await response.json() as { fields?: FirestoreFields };
    return document.fields ?? {};
  }

  private async member(authorization: string | null) {
    const token = authorization?.match(/^Bearer ([A-Za-z0-9._-]{1,8192})$/i)?.[1];
    if (!token) throw new AccessDenied();
    const response = await this.send(this.lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
    if ([400, 401, 403].includes(response.status)) throw new AccessDenied();
    if (!response.ok) throw new StorageError('unavailable', 'Firebase Authentication is temporarily unavailable.');
    const { users } = await response.json() as { users?: { localId?: string; disabled?: boolean }[] };
    const user = users?.length === 1 ? users[0] : undefined;
    const uid = user?.localId;
    if (!uid || user?.disabled) throw new AccessDenied();
    const member = await this.document(token, 'members', uid);
    if (member.status?.stringValue !== 'active') throw new AccessDenied();
    return { uid, token };
  }

  async authorizeUpload(authorization: string | null, taskId: string) {
    const { uid, token } = await this.member(authorization);
    const task = await this.document(token, 'tasks', taskId);
    const assignees = task.assigneeStates?.mapValue?.fields;
    const status = assignees && Object.hasOwn(assignees, uid)
      ? assignees[uid]?.mapValue?.fields?.status?.stringValue
      : undefined;
    if (!includesUid(task.assignedTo, uid) || !status ||
        !['assigned', 'in_progress', 'revision_required'].includes(status)) throw new AccessDenied();
    const sessionId = task.sessionId?.stringValue || undefined;
    const projectId = task.projectId?.stringValue || undefined;
    const teamId = task.teamId?.stringValue || undefined;
    const ancestors = await Promise.all([
      sessionId ? this.document(token, 'academic_sessions', sessionId) : undefined,
      projectId ? this.document(token, 'projects', projectId) : undefined,
    ]);
    if (ancestors.some((data) => data?.status?.stringValue === 'archived')) throw new AccessDenied();
    return { uid, taskId, sessionId, projectId, teamId };
  }

  async authorizeScopedDownload(authorization: string | null, taskId: string, submissionId: string) {
    const { uid, token } = await this.member(authorization);
    const submission = await this.document(token, 'task_submissions', submissionId);
    if (submission.taskId?.stringValue !== taskId) throw new AccessDenied();
    if (submission.memberUid?.stringValue !== uid) {
      const task = await this.document(token, 'tasks', taskId);
      if (!includesUid(task.reviewerUids, uid)) throw new AccessDenied();
    }
    return { uid, taskId, submissionId };
  }
}
