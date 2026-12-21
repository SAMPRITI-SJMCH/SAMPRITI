import { describe, expect, it, vi } from 'vitest';
import { DriveStorageProvider } from '../../submission-storage/driveProvider';
import { FirebaseSubmissionAccess } from '../../submission-storage/firebaseAccess';
import { MockStorageProvider } from '../../submission-storage/mockProvider';
import { readStoragePolicy, validateFileDeclaration, validateFilePrefix } from '../../submission-storage/policy';
import { CHUNK_BYTES, externalAttachment, submissionFolderNames } from '../../submission-storage/provider';

describe('Submission storage policy', () => {
  const policy = readStoragePolicy({ enabled: true, maxFileBytes: 1000, maxFiles: 2, formats: ['pdf', 'jpg'] });

  it('fails closed and applies configured size, format and file-name limits', () => {
    expect(readStoragePolicy({ ...policy, maxFiles: 30 }).enabled).toBe(false);
    expect(validateFileDeclaration(policy, 'Report.PDF', 1000).contentType).toBe('application/pdf');
    expect(validateFileDeclaration(policy, 'edit.jpeg', 8).format).toBe('jpg');
    expect(() => validateFileDeclaration(policy, 'Report.pdf', 1001)).toThrow();
    expect(() => validateFileDeclaration(policy, '../Report.pdf', 1000)).toThrow();
    expect(() => validateFileDeclaration(policy, 'draft.docx', 10)).toThrow();
    expect(() => validateFilePrefix('pdf', new Uint8Array([0x50, 0x4b, 3, 4]))).toThrow();
    expect(() => validateFilePrefix('pdf', new TextEncoder().encode('%PDF-1.7'))).not.toThrow();
  });

  it('uses stable folder names and only accepts HTTPS external locations', () => {
    const identity = { taskId: 'task/a', memberUid: 'uid', versionId: 'rev2' };
    expect(submissionFolderNames(identity)).toEqual([
      'session_none', 'project_none', 'team_none', 'task_id_task%2Fa', 'member_id_uid', 'version_id_rev2',
    ]);
    expect(submissionFolderNames({ ...identity, teamId: 'none' })[2]).toBe('team_id_none');
    expect(externalAttachment('https://example.com/edit')).toEqual({ provider: 'external', url: 'https://example.com/edit' });
    expect(() => externalAttachment('https://name:password@example.com/')).toThrow();
    expect(() => externalAttachment('javascript:alert(1)')).toThrow();
  });
});

describe('Mock binary storage', () => {
  it('resumes after interruption, rejects duplicates and withholds incomplete files', async () => {
    const provider = new MockStorageProvider(2 * CHUNK_BYTES);
    const folderId = await provider.reserveId();
    await provider.createFolder(folderId, 'version');
    const file = { id: await provider.reserveId(), name: 'work.pdf', contentType: 'application/pdf', sizeBytes: CHUNK_BYTES + 1 };
    const session = await provider.start(file, folderId);
    await provider.append(session, 0, new Uint8Array(CHUNK_BYTES));
    await expect(provider.start(file, folderId)).rejects.toMatchObject({ code: 'conflict' });
    await expect(provider.stat(file.id)).resolves.toBeNull();
    await expect(provider.download(file.id)).rejects.toMatchObject({ code: 'missing' });
    provider.setAvailable(false);
    await expect(provider.progress(session)).rejects.toMatchObject({ code: 'unavailable' });
    provider.setAvailable(true);
    await expect(provider.progress(session)).resolves.toEqual({ committedBytes: CHUNK_BYTES, complete: false });
    await expect(provider.append(session, 0, new Uint8Array(CHUNK_BYTES))).rejects.toMatchObject({ code: 'conflict' });
    await expect(provider.append(session, CHUNK_BYTES, new Uint8Array([7]))).resolves.toMatchObject({ complete: true });
    const bytes = new Uint8Array(await new Response(await provider.download(file.id)).arrayBuffer());
    expect(bytes.length).toBe(file.sizeBytes);
    expect(bytes.at(-1)).toBe(7);
  });

  it('accounts for multiple objects and releases capacity after cleanup', async () => {
    const provider = new MockStorageProvider(2);
    const folder = await provider.reserveId();
    await provider.createFolder(folder, 'version');
    const start = async (sizeBytes: number) => provider.start({
      id: await provider.reserveId(), name: 'notes.txt', contentType: 'text/plain', sizeBytes,
    }, folder);
    const first = await start(1);
    await provider.append(first, 0, new Uint8Array([1]));
    const second = await start(2);
    await expect(provider.append(second, 0, new Uint8Array([1, 2]))).rejects.toMatchObject({ code: 'quota' });
    await provider.trash(first.file.id);
    await provider.append(second, 0, new Uint8Array([1, 2]));
    await expect(provider.quota()).resolves.toEqual({ usedBytes: 2, limitBytes: 2 });
  });
});

describe('Drive adapter with mocked HTTP', () => {
  it('keeps credentials server-side and verifies completion after a lost final response', async () => {
    const file = { id: 'reserved', name: 'notes.txt', contentType: 'text/plain', sizeBytes: 4 };
    const handle = 'https://www.googleapis.com/upload/drive/v3/files?upload_id=opaque';
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: 'oauth-access', expires_in: 3600 }))
      .mockResolvedValueOnce(new Response(null, { headers: { Location: handle } }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ id: file.id, name: file.name, mimeType: file.contentType, size: '4' }));
    const provider = new DriveStorageProvider({ clientId: 'test', clientSecret: 'server', refreshToken: 'server' }, request);
    const session = await provider.start(file, 'folder');
    await expect(provider.progress(session)).resolves.toEqual({ committedBytes: 4, complete: true });
    expect(new Headers(request.mock.calls[2]?.[1]?.headers).get('Content-Range')).toBe('bytes */4');
    expect(request.mock.calls[2]?.[1]?.redirect).toBe('manual');
    await expect(provider.progress({ ...session, handle: 'https://example.com/?upload_id=opaque' })).rejects.toMatchObject({ code: 'invalid' });
    expect(request).toHaveBeenCalledTimes(4);
  });
});

describe('Firebase storage access with mocked HTTP', () => {
  const string = (stringValue: string) => ({ stringValue });
  const members = (...uids: string[]) => ({ arrayValue: { values: uids.map(string) } });
  const task = {
    assignedTo: members('member'),
    assigneeStates: { mapValue: { fields: { member: { mapValue: { fields: { status: string('in_progress') } } } } } },
    projectId: string('project'),
    reviewerUids: members('reviewer'),
  };

  function access(uid: string, data: Record<string, unknown> = {}) {
    const documents: Record<string, unknown> = {
      [`members/${uid}`]: { status: string('active') },
      'tasks/task': task,
      'projects/project': { status: string('active') },
      'config_published/sampriti': {},
      'task_submissions/version': { taskId: string('task'), memberUid: string('member'), taskReviewerUids: members('former') },
      ...data,
    };
    const request = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('accounts:lookup')) {
        return Response.json({ users: [{ localId: uid }] });
      }
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer demo-token');
      const key = url.split('/documents/')[1];
      return documents[key] ? Response.json({ fields: documents[key] }) : new Response(null, { status: 404 });
    });
    return { service: new FirebaseSubmissionAccess('demo-storage', 'api-key', request, async () => ({ uid, authTime: 100 })), request };
  }

  it('requires Firebase authentication and current assignment for uploads', async () => {
    const { service, request } = access('member');
    await expect(service.authorizeUpload(null, 'task')).rejects.toThrow('access');
    expect(request).not.toHaveBeenCalled();
    await expect(service.authorizeUpload('Bearer demo-token', 'task')).resolves.toMatchObject({
      uid: 'member', taskId: 'task', projectId: 'project',
    });
    await expect(access('reviewer').service.authorizeUpload('Bearer demo-token', 'task')).rejects.toThrow('access');
    await expect(access('member', {
      'projects/project': { status: string('archived') },
    }).service.authorizeUpload('Bearer demo-token', 'task')).rejects.toThrow('access');
  });

  it('allows a current global reviewer only when the task has no scoped reviewers', async () => {
    const records = {
      'members/global': { status: string('active'), customRoleId: string('global-reviewer') },
      'role_definitions/global-reviewer': {
        status: string('active'),
        permissions: { mapValue: { fields: { 'submissions.review': { booleanValue: true } } } },
      },
    };
    await expect(access('global', {
      ...records, 'tasks/task': { ...task, reviewerUids: members() },
    }).service.authorizeScopedDownload('Bearer demo-token', 'task', 'version')).resolves.toMatchObject({ uid: 'global' });
    await expect(access('global', records).service.authorizeScopedDownload('Bearer demo-token', 'task', 'version'))
      .rejects.toThrow('access');
  });

  it('checks current reviewer scope and rejects revoked membership', async () => {
    await expect(access('reviewer').service.authorizeScopedDownload('Bearer demo-token', 'task', 'version')).resolves.toMatchObject({ uid: 'reviewer' });
    await expect(access('former').service.authorizeScopedDownload('Bearer demo-token', 'task', 'version')).rejects.toThrow('access');
    await expect(access('member', {
      'members/member': { status: string('suspended'), role: string('super_admin') },
    }).service.authorizeScopedDownload('Bearer demo-token', 'task', 'version')).rejects.toThrow('access');
  });
});
