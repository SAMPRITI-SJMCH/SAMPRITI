import { verifyFirebaseToken, type VerifyFirebaseToken } from './firebaseToken';
import { StorageError } from './provider';
import { readStoragePolicy, ROLLOUT_PATH } from './policy';

type FirestoreValue = {
  stringValue?: string;
  arrayValue?: { values?: FirestoreValue[] };
  booleanValue?: boolean;
  integerValue?: string;
  mapValue?: { fields?: FirestoreFields };
};
type FirestoreFields = Record<string, FirestoreValue>;

class AccessDenied extends Error {
  constructor() {
    super('You do not have access to these submission files.'); this.name = 'AccessDenied';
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
  private readonly projectId: string;

  constructor(
    projectId: string,
    apiKey: string,
    private readonly request: typeof fetch = fetch,
    private readonly verify: VerifyFirebaseToken = verifyFirebaseToken,
  ) {
    this.projectId = projectId;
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
    const identity = await this.verify(token, this.projectId).catch(() => { throw new AccessDenied(); });
    // Check the current account as well as the signed token and membership document.
    const response = await this.send(this.lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    });
    if ([400, 401, 403].includes(response.status)) throw new AccessDenied();
    if (!response.ok) throw new StorageError('unavailable', 'Firebase Authentication is temporarily unavailable.');
    const { users } = await response.json() as { users?: { localId?: string; disabled?: boolean; validSince?: string }[] };
    const user = users?.length === 1 ? users[0] : undefined;
    const uid = user?.localId;
    const validSince = Number(user?.validSince ?? 0);
    if (!uid || uid !== identity.uid || user?.disabled || !Number.isFinite(validSince) ||
        identity.authTime < validSince) throw new AccessDenied();
    const member = await this.document(token, 'members', uid);
    if (member.status?.stringValue !== 'active') throw new AccessDenied();
    return { uid, token, role: member.role?.stringValue, customRoleId: member.customRoleId?.stringValue };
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
    const [session, project] = await Promise.all([
      sessionId ? this.document(token, 'academic_sessions', sessionId) : undefined,
      projectId ? this.document(token, 'projects', projectId) : undefined,
    ]);
    if (session?.status?.stringValue === 'archived' || project?.status?.stringValue === 'archived') {
      throw new AccessDenied();
    }
    const fields = await this.document(token, ROLLOUT_PATH, 'policy');
    const policy = readStoragePolicy({
      mode: fields.mode?.stringValue,
      revision: fields.revision?.stringValue,
      maxFileBytes: Number(fields.maxFileBytes?.integerValue),
      maxFiles: Number(fields.maxFiles?.integerValue),
      formats: fields.formats?.arrayValue?.values?.map((entry) => entry.stringValue),
    });
    if (policy.mode === 'disabled') throw new AccessDenied();
    if (policy.mode === 'pilot') {
      // Firestore Rules authorize this read using the Firebase token's UID.
      const gate = await this.document(token, ROLLOUT_PATH, 'pilot_gate');
      if (gate.revision?.stringValue !== policy.revision) throw new AccessDenied();
    }
    const labels = [
      session?.label?.stringValue ?? task.sessionLabel?.stringValue,
      project?.title?.stringValue ?? project?.name?.stringValue,
      task.teamName?.stringValue,
      task.title?.stringValue,
    ];
    return { uid, taskId, sessionId, projectId, teamId, policy, labels };
  }

  async authorizeScopedDownload(authorization: string | null, taskId: string, submissionId: string) {
    const { uid, token, role, customRoleId } = await this.member(authorization);
    const submission = await this.document(token, 'task_submissions', submissionId);
    if (submission.taskId?.stringValue !== taskId) throw new AccessDenied();
    const ownerUid = submission.memberUid?.stringValue;
    if (!ownerUid) throw new AccessDenied();
    if (ownerUid !== uid && role !== 'secretary' && role !== 'super_admin') {
      const task = await this.document(token, 'tasks', taskId);
      const scoped = includesUid(task.reviewerUids, uid) ||
        includesUid(task.projectCoordinatorUids, uid) || task.leaderUid?.stringValue === uid;
      if (!scoped) {
        if (!customRoleId || task.reviewerUids?.arrayValue?.values?.length) throw new AccessDenied();
        const customRole = await this.document(token, 'role_definitions', customRoleId);
        if (customRole.status?.stringValue !== 'active' ||
            customRole.permissions?.mapValue?.fields?.['submissions.review']?.booleanValue !== true) {
          throw new AccessDenied();
        }
      }
    }
    const attachmentIds = (submission.attachments?.arrayValue?.values ?? []).flatMap((entry) => {
      const fields = entry.mapValue?.fields;
      const id = fields?.storagePath?.stringValue;
      return fields?.provider?.stringValue === 'drive' && id ? [id] : [];
    });
    return { uid, taskId, submissionId, ownerUid, attachmentIds };
  }
}
