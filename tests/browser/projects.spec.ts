import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { login, signIn, test, type Account } from './accounts';

async function switchAccount(page: Page, account: Account, path: string) {
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await expect(page.locator('input[type=email]')).toBeVisible();
  await page.goto(path);
  await signIn(page, account);
}

async function openSection(page: Page, section: string, tabName: RegExp) {
  const menu = page.getByRole('combobox', { name: 'Switch project workspace section' });
  if (await menu.isVisible()) await menu.selectOption(section);
  else await page.getByRole('tab', { name: tabName }).click();
}

test('a new newsletter wizard starts with fresh dates, objectives and team assignments', async ({ page }) => {
  await login(page, 'secretary', '/projects');
  const open = page.getByRole('button', { name: 'New Blank Project' });
  await open.click();
  await page.getByRole('button', { name: /Add Another Team/ }).click();
  await page.getByPlaceholder('Team name').last().fill('Photography desk');
  const photographer = page.getByRole('group', { name: 'Members for Photography desk' })
    .getByRole('checkbox', { name: 'S. Dash' });
  await photographer.check();
  await expect(photographer).toBeChecked();
  await photographer.uncheck();
  await expect(photographer).not.toBeChecked();
  const wizard = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Create Blank Project' }) });
  await wizard.locator('input[type=date]').first().fill('2030-01-01');
  await wizard.locator('textarea').last().fill('Proofread the winter issue');
  await wizard.getByRole('button', { name: 'Cancel' }).click();
  await open.click();
  await expect(page.getByPlaceholder('Team name')).toHaveCount(1);
  await expect(page.getByPlaceholder('Team name')).toHaveValue('Core Execution Team');
  await expect(wizard.locator('textarea').last()).toHaveValue('');
  await expect(wizard.locator('input[type=date]').first()).not.toHaveValue('2030-01-01');
});

test('newsletter settings preserve objective completion and publication references', async ({ page, request }, info) => {
  test.setTimeout(120000);
  await login(page, 'secretary', '/projects');
  await expect(page.getByRole('heading', { name: 'Projects & Editions' })).toBeVisible();
  const title = `Winter Newsletter Publication Rehearsal (${info.project.name})`;
  const created = await page.evaluate(async (projectTitle) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateProject({
      title: projectTitle,
      description: 'Synthetic editorial and photography handoff.',
      category: 'Publications & Newsletter',
      objectives: ['Clear photography permissions', 'Proofread the final PDF'],
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_member_1', memberUids: ['demo_member_1'] },
        { teamId: 'photography', teamName: 'Photography', leaderUid: 'demo_coordinator_1', memberUids: ['demo_coordinator_1'] },
      ],
      linkedPublicationId: 'synthetic_winter_newsletter',
    });
  }, title);
  expect(created.warnings).toEqual([]);
  const creationLogs = await queryDemoDocuments(request, 'audit_logs', 'targetId', created.projectId);
  const projectCreated = creationLogs.filter(
    (row: { fields: { action?: { stringValue?: string } } }) => row.fields.action?.stringValue === 'project.created',
  );
  expect(projectCreated).toHaveLength(1);
  expect(projectCreated[0].fields).toMatchObject({
    actorUid: { stringValue: 'demo_secretary_1' },
    actorRole: { stringValue: 'secretary' },
    targetType: { stringValue: 'project' },
  });
  const path = `/projects/${created.projectId}`;
  await switchAccount(page, 'coordinator', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Mark objective 1 completed' }).click();
  await expect(page.getByRole('button', { name: 'Mark objective 1 incomplete' })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  await page.getByLabel('Objectives', { exact: true }).fill('Proofread the final PDF\nClear photography permissions\nConfirm print schedule');
  await page.getByRole('button', { name: 'Save Project Settings' }).click();
  await expect(page.getByText('Project details & lifecycle status updated.')).toBeVisible();
  await openSection(page, 'overview', /Overview/);
  await expect(page.getByRole('button', { name: 'Mark objective 1 completed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark objective 2 incomplete' })).toBeVisible();
  const savedPublicationId = await page.evaluate(async projectId => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    const token = await getFirebaseClient().auth.currentUser?.getIdToken();
    const response = await fetch(
      `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/projects/${projectId}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) throw new Error(`Could not read synthetic project: ${response.status}`);
    return (await response.json()).fields?.linkedPublicationId?.stringValue;
  }, created.projectId);
  expect(savedPublicationId).toBe('synthetic_winter_newsletter');
  await switchAccount(page, 'member', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'teams', /Teams/);
  await expect(page.getByText('Editorial', { exact: true })).toBeVisible();
  await expect(page.getByText('Photography', { exact: true })).toBeVisible();
  await switchAccount(page, 'ordinary', path);
  await expect(page.getByText('Project not found or outside your access scope.')).toBeVisible();
  await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
});

test('a task-wide reviewer retains participant-scoped projects and milestones', async ({ page, request }) => {
  const roleUrl = 'http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/role_definitions/proofreading_lead';
  const headers = { Authorization: 'Bearer owner' };
  const fixture = await request.get(roleUrl, { headers, maxRedirects: 0 });
  expect(fixture.ok()).toBe(true);
  const original = (await fixture.json()).fields;
  const changed = structuredClone(original);
  changed.permissions.mapValue.fields['tasks.view_all'] = { booleanValue: true };
  const writeFixture = async (fields: typeof original) => {
    const response = await request.patch(roleUrl, { headers, data: { fields }, maxRedirects: 0 });
    expect(response.ok()).toBe(true);
  };
  try {
    await writeFixture(changed);
    await login(page, 'reviewer', '/projects/proj_winter_newsletter_2026');
    await expect(page.getByRole('heading', { name: 'Winter Edition Newsletter 2026' })).toBeVisible();
    await openSection(page, 'timeline', /Milestones/);
    await expect(page.getByText(/M1: Content Collection, Photography/).first()).toBeVisible();
  } finally {
    await writeFixture(original);
  }
});

test('a scoped Coordinator can add dependent tasks and sync complete project progress', { tag: '@save-regression' }, async ({
  page, request,
}) => {
  test.setTimeout(120000);

  await login(page, 'secretary', '/projects');
  await expect(page.getByRole('heading', { name: 'Projects & Editions' })).toBeVisible();
  const title = `Scoped Newsletter Progress (${Date.now()})`;
  const { projectId } = await page.evaluate(async projectTitle => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateProject({
      title: projectTitle,
      description: 'Synthetic project for scoped task and progress authorization.',
      objectives: [],
      category: 'Publications & Newsletter',
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_member_1', memberUids: ['demo_member_1'] },
      ],
    });
  }, title);

  await switchAccount(page, 'coordinator', `/projects/${projectId}`);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const firstTask = await page.evaluate(async project => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateTask({
      title: 'Collect editorial copy',
      description: 'Prepare the first copy draft.',
      projectId: project,
      teamId: 'editorial',
      teamName: 'Editorial',
      assignedTo: ['demo_member_1'],
      priority: 'medium',
      deadline: '2026-12-26T12:00:00Z',
      creditValue: 3,
    });
  }, projectId);
  expect(firstTask.notificationWarning).toBe(true);
  expect(firstTask.warnings).toEqual(['notifications']);

  const dependentTask = await page.evaluate(async ({ project, prerequisite }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateTask({
      title: 'Proofread editorial copy',
      description: 'Review the approved first copy draft.',
      projectId: project,
      dependsOnTaskIds: [prerequisite],
      teamId: 'editorial',
      teamName: 'Editorial',
      assignedTo: ['demo_member_1'],
      priority: 'medium',
      deadline: '2026-12-26T12:00:00Z',
      creditValue: 3,
    });
  }, { project: projectId, prerequisite: firstTask.taskId });
  expect(dependentTask.taskId).toBeTruthy();
  expect(dependentTask.notificationWarning).toBe(true);
  expect(dependentTask.warnings).toEqual(['notifications']);

  for (const taskId of [firstTask.taskId, dependentTask.taskId]) {
    const audit = await queryDemoDocuments(request, 'audit_logs', 'targetId', taskId);
    expect(audit).toHaveLength(1);
    expect(audit[0].fields.action.stringValue).toBe('task.created');
    expect(audit[0].fields.actorUid.stringValue).toBe('demo_coordinator_1');
    expect(audit[0].fields.targetType.stringValue).toBe('task');
  }

  const summary = await page.evaluate(async id => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    const token = await getFirebaseClient().auth.currentUser?.getIdToken();
    const response = await fetch(
      `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/projects/${id}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!response.ok) throw new Error(`Could not read synthetic project: ${response.status}`);
    return (await response.json()).fields.progressSummary.mapValue.fields;
  }, projectId);
  expect(Number(summary.totalTasks.integerValue)).toBe(2);
  expect(Number(summary.requiredTasks.integerValue)).toBe(2);
});

test('legacy Coordinator task access is reviewable, idempotent and preserves task history', async ({ page, request }) => {
  test.setTimeout(120000);
  await login(page, 'secretary', '/projects');
  await expect(page.getByRole('heading', { name: 'Projects & Editions' })).toBeVisible();
  const projectTitle = `Legacy Projection Review (${Date.now()})`;
  const { projectId, taskIds } = await page.evaluate(async title => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    const project = await backendApi.createOrUpdateProject({
      title,
      description: 'Synthetic legacy task projection repair.',
      objectives: [],
      category: 'Publications & Newsletter',
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_member_1', memberUids: ['demo_member_1'] },
      ],
    });
    const createTask = (taskTitle: string) => backendApi.createOrUpdateTask({
      title: taskTitle,
      description: 'Keep existing assignment and workflow state unchanged.',
      projectId: project.projectId,
      teamId: 'editorial',
      teamName: 'Editorial',
      assignedTo: ['demo_member_1'],
      priority: 'medium',
      deadline: '2026-12-26T12:00:00Z',
      creditValue: 3,
    });
    const first = await createTask('Legacy access task one');
    const second = await createTask('Legacy access task two');
    return { projectId: project.projectId, taskIds: [first.taskId, second.taskId] };
  }, projectTitle);
  const unauthorizedReview = await page.evaluate(async project => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.inspectProjectCoordinatorProjection({ projectId: project })
      .then(() => 'reviewed', error => String(error));
  }, projectId);
  expect(unauthorizedReview).toContain('Only an active Super Admin');

  await switchAccount(page, 'member', '/my-work');
  await expect(page.getByRole('heading', { name: 'My Work & Assignments' })).toBeVisible();
  const { submissionId } = await page.evaluate(async taskId => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.submitTaskWork({
      taskId,
      summary: 'Submit the legacy task for coordinator projection repair.',
      externalLinks: [],
      attachments: [],
    });
  }, taskIds[0]);
  await switchAccount(page, 'superadmin', `/projects/${projectId}`);

  const taskUrl = (taskId: string) =>
    `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/tasks/${taskId}`;
  const submissionUrl = (id: string) =>
    `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/task_submissions/${id}`;
  const headers = { Authorization: 'Bearer owner' };
  const removeCoordinatorProjection = async (url: string) => {
    const response = await request.patch(url, {
      headers,
      params: { 'updateMask.fieldPaths': 'projectCoordinatorUids' },
      data: { fields: {} },
    });
    expect(response.ok()).toBe(true);
  };
  const readTask = async (taskId: string) => {
    const response = await request.get(taskUrl(taskId), { headers });
    expect(response.ok()).toBe(true);
    return (await response.json()).fields;
  };
  const readSubmission = async (id: string) => {
    const response = await request.get(submissionUrl(id), { headers });
    expect(response.ok()).toBe(true);
    return (await response.json()).fields;
  };

  const initialTask = await readTask(taskIds[0]);
  await removeCoordinatorProjection(taskUrl(taskIds[0]));
  await removeCoordinatorProjection(submissionUrl(submissionId));
  await expect(page.getByRole('heading', { name: projectTitle })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  await page.getByRole('button', { name: 'Review Projections' }).click();
  await expect(page.getByRole('status')).toContainText('2 tasks');
  await expect(page.getByRole('status')).toContainText('1 task and 1 submission access projections need repair');

  await removeCoordinatorProjection(taskUrl(taskIds[1]));
  const staleReviewResult = await page.evaluate(async ({ project, taskCount, updateCount }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.reconcileProjectCoordinatorProjection({
      projectId: project,
      expectedCoordinatorUids: ['demo_coordinator_1'],
      expectedTaskCount: taskCount,
      expectedUpdateCount: updateCount,
      expectedSubmissionCount: 1,
      expectedSubmissionUpdateCount: 1,
    }).then(() => 'reconciled', error => String(error));
  }, { project: projectId, taskCount: 2, updateCount: 1 });
  expect(staleReviewResult).toContain('Project coordinators, tasks, or submissions changed after review');

  await page.getByRole('button', { name: 'Review Projections' }).click();
  await expect(page.getByRole('status')).toContainText('2 task and 1 submission access projections need repair');
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Repair Reviewed Projections' }).click();
  await expect(page.getByText('Repaired 2 task and 1 submission access projections and refreshed project progress.')).toBeVisible();

  const repairedFirst = await readTask(taskIds[0]);
  const repairedSecond = await readTask(taskIds[1]);
  const repairedSubmission = await readSubmission(submissionId);
  expect(repairedFirst.projectCoordinatorUids.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_coordinator_1']);
  expect(repairedFirst.assignedTo).toEqual(initialTask.assignedTo);
  expect(repairedFirst.assigneeStates).toEqual(initialTask.assigneeStates);
  expect(repairedFirst.creditValue).toEqual(initialTask.creditValue);
  expect(repairedSecond.projectCoordinatorUids.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_coordinator_1']);
  expect(repairedSubmission.projectCoordinatorUids.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_coordinator_1']);
  const projectResponse = await request.get(
    `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/projects/${projectId}`,
    { headers },
  );
  expect(projectResponse.ok()).toBe(true);
  const projectFields = (await projectResponse.json()).fields;
  expect(Number(projectFields.progressSummary.mapValue.fields.totalTasks.integerValue)).toBe(2);

  await page.getByRole('button', { name: 'Review Projections' }).click();
  await expect(page.getByRole('status')).toContainText('0 task and 0 submission access projections need repair');
  await expect(page.getByRole('button', { name: 'Repair Reviewed Projections' })).toHaveCount(0);
});

test('post-creation roster changes require task reassignment and preserve submissions and Coordinator scope', async ({ page, request }) => {
  test.setTimeout(180000);
  const headers = { Authorization: 'Bearer owner' };
  const memberName = async (uid: string) => {
    const response = await request.get(
      `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/members/${uid}`,
      { headers },
    );
    expect(response.ok()).toBe(true);
    return (await response.json()).fields.name.stringValue as string;
  };
  const [memberOneName, reviewerName] = await Promise.all([
    memberName('demo_member_1'),
    memberName('demo_reviewer_1'),
  ]);
  const title = `Post-Creation Roster Transfer (${Date.now()})`;
  await login(page, 'secretary', '/projects');
  await expect(page.getByRole('heading', { name: 'Projects & Editions' })).toBeVisible();
  const { projectId } = await page.evaluate(async projectTitle => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateProject({
      title: projectTitle,
      description: 'Exercise authorized post-creation team and coordinator changes.',
      objectives: [],
      category: 'Publications & Newsletter',
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_member_1', memberUids: ['demo_member_1'] },
        { teamId: 'design', teamName: 'Design', leaderUid: 'demo_scoped_reviewer_1', memberUids: ['demo_scoped_reviewer_1'] },
      ],
    });
  }, title);
  const path = `/projects/${projectId}`;

  await switchAccount(page, 'coordinator', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const { taskId } = await page.evaluate(async project => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateTask({
      title: 'Collect winter issue copy',
      description: 'Prepare and hand off the first editorial draft.',
      projectId: project,
      teamId: 'editorial',
      teamName: 'Editorial',
      leaderUid: 'demo_member_1',
      assignedTo: ['demo_member_1'],
      priority: 'medium',
      deadline: '2026-12-26T12:00:00Z',
      creditValue: 3,
    });
  }, projectId);

  await switchAccount(page, 'member', '/my-work');
  await expect(page.getByRole('heading', { name: 'My Work & Assignments' })).toBeVisible();
  await page.evaluate(async id => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    await backendApi.updateOwnTaskStatus({ taskId: id, status: 'in_progress', note: 'Started copy review.' });
  }, taskId);

  await switchAccount(page, 'coordinator', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Project' }).click();
  await expect(page.getByRole('heading', { name: 'Teams & Membership' })).toBeVisible();
  const editorial = page.getByTestId('project-team-editor-editorial');
  await editorial.getByRole('checkbox', { name: memberOneName }).uncheck();
  await editorial.getByLabel('Team leader 1').selectOption('demo_reviewer_1');
  const blockedRosterChange = await page.evaluate(async ({ id, projectTitle }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateProject({
      projectId: id,
      title: projectTitle,
      description: 'Exercise authorized post-creation team and coordinator changes.',
      objectives: [],
      category: 'Publications & Newsletter',
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_reviewer_1', memberUids: ['demo_reviewer_1'] },
        { teamId: 'design', teamName: 'Design', leaderUid: 'demo_scoped_reviewer_1', memberUids: ['demo_scoped_reviewer_1'] },
      ],
    }).then(() => 'saved', error => String(error));
  }, { id: projectId, projectTitle: title });
  expect(blockedRosterChange).toContain('Reassign or complete open tasks involving members who are leaving this project');

  await page.evaluate(async ({ id, project }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    await backendApi.createOrUpdateTask({
      taskId: id,
      title: 'Collect winter issue copy',
      description: 'Reassigned editorial draft while retaining the former assignee history.',
      projectId: project,
      teamId: 'editorial',
      teamName: 'Editorial',
      leaderUid: 'demo_reviewer_1',
      assignedTo: ['demo_reviewer_1'],
      priority: 'medium',
      deadline: '2026-12-26T12:00:00Z',
      creditValue: 3,
    });
  }, { id: taskId, project: projectId });

  await page.goto(path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  await page.getByRole('button', { name: 'Remove Design' }).click();
  const updatedEditorial = page.getByTestId('project-team-editor-editorial');
  await updatedEditorial.getByLabel('Team name 1').fill('Editorial Desk');
  await updatedEditorial.getByLabel('Workstream description 1').fill('Review winter copy and citations.');
  await updatedEditorial.getByRole('checkbox', { name: memberOneName }).uncheck();
  await updatedEditorial.getByLabel('Team leader 1').selectOption('demo_reviewer_1');
  await page.getByRole('button', { name: 'Add Team' }).click();
  await page.getByLabel('Team name 2').fill('Submission Collection');
  await page.getByLabel('Team leader 2').selectOption('demo_reviewer_1');
  const collectionTeam = page.locator('[data-testid^="project-team-editor-"]').nth(1);
  for (const checkbox of await collectionTeam.getByRole('checkbox').all()) {
    const label = (await checkbox.locator('xpath=..').innerText()).trim();
    const checked = await checkbox.isChecked();
    if (label.startsWith(reviewerName) && !checked) await checkbox.check();
    if (!label.startsWith(reviewerName) && checked) await checkbox.uncheck();
  }
  await page.getByRole('button', { name: 'Save Project Settings' }).click();
  await expect(page.getByText('Project details & lifecycle status updated.')).toBeVisible();

  const projectResponse = await request.get(
    `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/projects/${projectId}`,
    { headers },
  );
  expect(projectResponse.ok()).toBe(true);
  const projectFields = (await projectResponse.json()).fields;
  const teams = projectFields.teams.arrayValue.values.map((entry: {
    mapValue: { fields: Record<string, { stringValue?: string; arrayValue?: { values: Array<{ stringValue: string }> } }> };
  }) => ({
    teamName: entry.mapValue.fields.teamName.stringValue,
    roleDescription: entry.mapValue.fields.roleDescription.stringValue,
    leaderUid: entry.mapValue.fields.leaderUid.stringValue,
    memberUids: entry.mapValue.fields.memberUids.arrayValue?.values.map((uid) => uid.stringValue) || [],
  }));
  const participantMemberUids = projectFields.participantMemberUids.arrayValue.values
    .map((entry: { stringValue: string }) => entry.stringValue);
  expect(teams.map((team: { teamName: string | undefined }) => team.teamName)).toEqual(['Editorial Desk', 'Submission Collection']);
  expect(teams[0].roleDescription).toBe('Review winter copy and citations.');
  expect(teams[0].leaderUid).toBe('demo_reviewer_1');
  expect(teams[0].memberUids).toContain('demo_reviewer_1');
  expect(teams[0].memberUids).not.toContain('demo_member_1');
  expect(participantMemberUids).not.toContain('demo_member_1');

  const taskUrl = `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/tasks/${taskId}`;
  const readTask = async () => {
    const response = await request.get(taskUrl, { headers });
    expect(response.ok()).toBe(true);
    return (await response.json()).fields;
  };
  const reassignedTask = await readTask();
  expect(reassignedTask.assignedTo.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_reviewer_1']);
  expect(reassignedTask.assigneeStates.mapValue.fields.demo_member_1.mapValue.fields.status.stringValue).toBe('in_progress');
  expect(reassignedTask.assigneeStates.mapValue.fields.demo_reviewer_1.mapValue.fields.status.stringValue).toBe('assigned');
  expect(Number(reassignedTask.creditValue.integerValue)).toBe(3);

  await switchAccount(page, 'reviewer', '/my-work');
  await expect(page.getByRole('heading', { name: 'My Work & Assignments' })).toBeVisible();
  const { submissionId } = await page.evaluate(async id => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.submitTaskWork({
      taskId: id,
      summary: 'Submit the reassigned editorial copy.',
      externalLinks: [],
      attachments: [],
    });
  }, taskId);

  await switchAccount(page, 'superadmin', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  const coordinators = page.getByRole('group', { name: 'Project Coordinators' });
  const scopedReviewerName = await memberName('demo_scoped_reviewer_1');
  const oldCoordinatorName = await memberName('demo_coordinator_1');
  await coordinators.getByRole('checkbox', { name: oldCoordinatorName }).uncheck();
  await coordinators.getByRole('checkbox', { name: scopedReviewerName }).check();
  await page.getByRole('button', { name: 'Save Project Settings' }).click();
  await expect(page.getByText('Project details & lifecycle status updated.')).toBeVisible();

  const taskAfterCoordinatorChange = await readTask();
  expect(taskAfterCoordinatorChange.projectCoordinatorUids.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_scoped_reviewer_1']);
  const submissionResponse = await request.get(
    `http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/task_submissions/${submissionId}`,
    { headers },
  );
  expect(submissionResponse.ok()).toBe(true);
  const submission = (await submissionResponse.json()).fields;
  expect(submission.projectCoordinatorUids.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue))
    .toEqual(['demo_scoped_reviewer_1']);
  expect(submission.status.stringValue).toBe('submitted');
  expect(submission.summary.stringValue).toBe('Submit the reassigned editorial copy.');

  await switchAccount(page, 'scoped_reviewer', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'submissions', /Reviews/);
  await expect(page.getByText('Submit the reassigned editorial copy.')).toBeVisible();
  await switchAccount(page, 'coordinator', path);
  await expect(page.getByText('Project not found or outside your access scope.')).toBeVisible();
  await switchAccount(page, 'member', path);
  await expect(page.getByText('Project not found or outside your access scope.')).toBeVisible();
});

test('Winter Newsletter progresses from assignment to independent review and read-only archive', async ({ page }, info) => {
  test.setTimeout(180000);
  const title = `Winter Newsletter Final Proof (${info.project.name})`;
  await login(page, 'secretary', '/projects');
  await expect(page.getByRole('heading', { name: 'Projects & Editions' })).toBeVisible();
  const { projectId } = await page.evaluate(async projectTitle => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateProject({
      title: projectTitle,
      description: 'Prepare a winter issue with an editorial desk and a photography desk.',
      objectives: ['Approve the final proof'],
      category: 'Publications & Newsletter',
      status: 'active',
      startDate: '2026-12-20',
      deadline: '2026-12-26',
      coordinatorUids: ['demo_coordinator_1'],
      teams: [
        { teamId: 'editorial', teamName: 'Editorial', leaderUid: 'demo_scoped_reviewer_1', memberUids: ['demo_member_1'] },
        { teamId: 'photography', teamName: 'Photography', leaderUid: 'demo_reviewer_1', memberUids: ['demo_reviewer_1'] },
      ],
    });
  }, title);
  const path = `/projects/${projectId}`;

  await switchAccount(page, 'coordinator', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const { milestoneId } = await page.evaluate(async project => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.saveProjectMilestone({
      projectId: project, title: 'Editorial sign-off', dueDate: '2026-12-26', sortOrder: 1,
      status: 'in_progress', teamIds: ['editorial'], dependsOnMilestoneIds: [],
    });
  }, projectId);
  await openSection(page, 'timeline', /Milestones/);
  await expect(page.getByText('Editorial sign-off', { exact: true })).toBeVisible();

  await switchAccount(page, 'secretary', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  await expect(page.getByRole('button', { name: 'Approve Final Completion' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Completed', exact: true })).toHaveCount(0);
  const { taskId } = await page.evaluate(async ({ project, milestone }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateTask({
      title: 'Check references and approve final proofs',
      description: 'Check captions, article references and print margins.',
      projectId: project, milestoneId: milestone, teamId: 'editorial', teamName: 'Editorial',
      assignedTo: ['demo_member_1'], reviewerUids: ['demo_reviewer_1'],
      priority: 'medium', deadline: '2026-12-26T12:00:00Z', creditValue: 7,
      isRequiredForCompletion: true,
    });
  }, { project: projectId, milestone: milestoneId });
  await page.evaluate(async id => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    await backendApi.createOrUpdateTask({
      taskId: id, title: 'Check references and approve final proofs',
      description: 'Check captions, references and print margins against the updated style guide.',
      teamId: 'editorial', teamName: 'Editorial', assignedTo: ['demo_member_1'],
      reviewerUids: ['demo_reviewer_1'], priority: 'medium', deadline: '2026-12-26T12:00:00Z', creditValue: 7,
    });
  }, taskId);
  const earlyApproval = await page.evaluate(async id => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.approveAndCompleteProject({ projectId: id, notes: '' })
      .then(() => 'approved', error => String(error));
  }, projectId);
  expect(earlyApproval).toMatch(/requires 100% of required tasks/);

  await switchAccount(page, 'coordinator', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'tasks', /Tasks/);
  await expect(page.getByText('Check references and approve final proofs', { exact: true })).toBeVisible();

  await switchAccount(page, 'scoped_reviewer', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'teams', /Teams/);
  await expect(page.getByText('Editorial', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Project Task' })).toHaveCount(0);

  await switchAccount(page, 'member', '/notifications');
  await expect(page.getByText(/Team Leader Assignment: Check references and approve final proofs/).first()).toBeVisible();
  async function submit(summary: string) {
    return page.evaluate(async ({ id, notes }) => {
      const { backendApi } = await import('/src/services/functions/backendApi.ts');
      return backendApi.submitTaskWork({ taskId: id, summary: notes, externalLinks: [], attachments: [] });
    }, { id: taskId, notes: summary });
  }
  const first = await submit('Checked article references and all captions in the winter newsletter.');

  async function review(submissionId: string, decision: 'revision_required' | 'approved') {
    return page.evaluate(async ({ id, outcome }) => {
      const { backendApi } = await import('/src/services/functions/backendApi.ts');
      return backendApi.reviewTaskSubmission({
        submissionId: id, decision: outcome, reviewNotes: 'Check the printed page references.',
      });
    }, { id: submissionId, outcome: decision });
  }
  await switchAccount(page, 'reviewer', '/reviews');
  await expect(page.getByRole('heading', { name: 'Review Inbox', exact: true })).toBeVisible();
  await review(first.submissionId, 'revision_required');
  await switchAccount(page, 'member', '/my-work');
  await expect(page.getByRole('heading', { name: 'My Work & Assignments' })).toBeVisible();
  const revised = await submit('Corrected the printed page references and rechecked the press proof.');
  expect(revised.submissionId).not.toBe(first.submissionId);
  await switchAccount(page, 'reviewer', '/reviews');
  await expect(page.getByRole('heading', { name: 'Review Inbox', exact: true })).toBeVisible();
  await expect(review(first.submissionId, 'approved')).rejects.toThrow(/superseded/);
  const award = await review(revised.submissionId, 'approved');
  expect(award.creditsAwarded).toBe(7);
  expect(award.transactionId).toBe(`task_${taskId}_demo_member_1`);
  await expect(review(revised.submissionId, 'approved')).rejects.toThrow(/already been approved/);

  await switchAccount(page, 'superadmin', path);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await openSection(page, 'settings', /Project Settings/);
  await expect(page.getByText(/1 of 1 completed, 100%/)).toBeVisible();
  await page.getByRole('button', { name: 'Approve Final Completion' }).click();
  await expect(page.getByText('Project final completion approved cleanly.')).toBeVisible();
  await page.evaluate(async id => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    await backendApi.archiveProject({ projectId: id });
  }, projectId);
  await expect(page.getByRole('button', { name: 'Save Project Settings' })).toHaveCount(0);
});

const demoDocuments = 'http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents';
const emulatorOwner = { Authorization: 'Bearer owner' };

async function queryDemoDocuments(request: APIRequestContext, collectionId: string, fieldPath: string, value: string) {
  const response = await request.post(`${demoDocuments}:runQuery`, {
    headers: emulatorOwner,
    data: { structuredQuery: {
      from: [{ collectionId }],
      where: { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue: value } } },
    } },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()).flatMap((row: { document?: unknown }) => row.document ? [row.document] : []);
}

async function readDemoDocument(request: APIRequestContext, path: string) {
  const response = await request.get(`${demoDocuments}/${path}`, { headers: emulatorOwner });
  expect(response.ok()).toBe(true);
  return (await response.json()).fields;
}

async function submitProjectTaskTwice(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add Project Task' }).click();
  const form = page.locator('form').filter({
    has: page.getByRole('heading', { name: 'Add Project Task & Subtasks' }),
  });
  await form.locator('input[required][type="datetime-local"]').fill('2030-06-01T12:00');
  await form.locator('input[required]:not([type])').fill(title);
  await form.locator('textarea[required]').fill('Verify task creation and post-save effects.');
  await form.evaluate((element: HTMLFormElement) => {
    element.requestSubmit();
    element.requestSubmit();
  });
  return form;
}

test('Super Admin task creation completes once and survives a full reload', { tag: '@save-regression' }, async ({ page, request }, info) => {
  const projectId = 'proj_winter_newsletter_2026';
  await login(page, 'superadmin', `/projects/${projectId}`);
  const title = `Save regression: archive editorial proofs (${info.project.name})`;
  const form = await submitProjectTaskTwice(page, title);
  await expect(page.getByText('Task linked to project successfully.')).toBeVisible();
  await expect(page.getByText(/could not be/)).toHaveCount(0);
  await expect(form).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Winter Edition Newsletter 2026' })).toBeVisible();
  await openSection(page, 'tasks', /Tasks/);
  await expect(page.getByText(title, { exact: true })).toHaveCount(1);
  const createdTasks = await queryDemoDocuments(request, 'tasks', 'title', title);
  expect(createdTasks).toHaveLength(1);
  const [created] = createdTasks;
  const taskId = created.name.split('/').pop();
  const recipients = created.fields.assignedTo.arrayValue.values.map((entry: { stringValue: string }) => entry.stringValue);
  const projectTasks = await queryDemoDocuments(request, 'tasks', 'projectId', projectId);
  const project = await readDemoDocument(request, `projects/${projectId}`);
  expect(Number(project.progressSummary.mapValue.fields.totalTasks.integerValue)).toBe(projectTasks.length);
  expect(created.fields.sessionId?.stringValue).toBe(project.sessionId?.stringValue);
  const notices = await queryDemoDocuments(request, 'notifications', 'sourceId', taskId);
  expect(notices.map((notice: typeof created) => notice.fields.recipientUid.stringValue).sort())
    .toEqual(recipients.filter((uid: string) => uid !== 'demo_super_admin_1').sort());
  const audit = await queryDemoDocuments(request, 'audit_logs', 'targetId', taskId);
  expect(audit.map((entry: typeof created) => entry.fields.action.stringValue)).toEqual(['task.created']);

  const memberBefore = await readDemoDocument(request, `members/${recipients[0]}`);
  const edited = await page.evaluate(async ({ taskId, title, projectId, uid }) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    return backendApi.createOrUpdateTask({
      taskId, projectId, title: `${title} (revised)`,
      description: 'Verify reassignment and deadline updates.',
      teamId: 'pteam_sub_collection', teamName: 'Submission Collection',
      leaderUid: uid, assignedTo: [uid], priority: 'medium', creditValue: 2,
      deadline: '2030-06-03T12:00:00.000Z',
    });
  }, { taskId, title, projectId, uid: 'demo_coordinator_1' });
  expect(edited).toMatchObject({ taskId, warnings: [] });
  const memberAfter = await readDemoDocument(request, `members/${recipients[0]}`);
  expect(Number(memberAfter.stats.mapValue.fields.pendingTasks.integerValue))
    .toBe(Number(memberBefore.stats.mapValue.fields.pendingTasks.integerValue) - 1);
  expect(memberAfter.stats.mapValue.fields.totalCredits).toEqual(memberBefore.stats.mapValue.fields.totalCredits);
  expect(memberAfter.achievements).toEqual(memberBefore.achievements);
  const editNotices = await queryDemoDocuments(request, 'notifications', 'sourceId', taskId);
  expect(editNotices.filter((notice: typeof created) => notice.fields.recipientUid.stringValue === 'demo_coordinator_1')
    .map((notice: typeof created) => notice.fields.type.stringValue).sort())
    .toEqual(['deadline_changed', 'task_reassigned']);
  const editedAudit = await queryDemoDocuments(request, 'audit_logs', 'targetId', taskId);
  expect(editedAudit.map((entry: typeof created) => entry.fields.action.stringValue).sort())
    .toEqual(['task.created', 'task.updated']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Winter Edition Newsletter 2026' })).toBeVisible();
  await openSection(page, 'tasks', /Tasks/);
  await expect(page.getByText(`${title} (revised)`, { exact: true })).toHaveCount(1);
});

test('a legacy project task stays saved when follow-ups fail', { tag: '@save-regression' }, async ({
  page, request, expectedFirestoreCommitDenials,
}, info) => {
  expectedFirestoreCommitDenials.push('projects');
  await login(page, 'superadmin', '/projects');
  await page.getByRole('button', { name: 'New Blank Project' }).click();
  const projectTitle = `Legacy Society Archive (${info.project.name})`;
  const wizard = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Create Blank Project' }) });
  await wizard.getByPlaceholder('e.g., Winter Edition Newsletter 2026').fill(projectTitle);
  await wizard.locator('textarea[required]').fill('Synthetic record for legacy project saves.');
  await wizard.getByPlaceholder('Team name').fill('Archive');
  await wizard.getByRole('combobox').selectOption('demo_member_1');
  await wizard.getByRole('button', { name: 'Create Project' }).click();
  await expect(page.getByText('Project created successfully.')).toBeVisible();
  const projectId = new URL(page.url()).pathname.split('/').pop()!;
  const assigned = await queryDemoDocuments(request, 'notifications', 'sourceId', projectId);
  expect(assigned.map((entry: typeof assigned[number]) => entry.fields.recipientUid.stringValue))
    .toEqual(['demo_member_1']);

  const projectUrl = `${demoDocuments}/projects/${projectId}`;
  const originalProject = await readDemoDocument(request, `projects/${projectId}`);
  const orphanedUid = { stringValue: 'deleted-legacy-member' };
  originalProject.teams.arrayValue.values[0].mapValue.fields.memberUids.arrayValue.values.push(orphanedUid);
  originalProject.participantMemberUids.arrayValue.values.push(orphanedUid);
  const legacyProject = await request.patch(projectUrl, {
    headers: emulatorOwner,
    params: new URLSearchParams(['progressSummary', 'leaderUids', 'sessionId', 'sessionLabel', 'teams', 'participantMemberUids']
      .map((field) => ['updateMask.fieldPaths', field])),
    data: { fields: { teams: originalProject.teams, participantMemberUids: originalProject.participantMemberUids } },
  });
  expect(legacyProject.ok()).toBe(true);
  await page.reload();
  const title = `Save regression: do not repeat partial save (${info.project.name})`;
  const form = await submitProjectTaskTwice(page, title);
  await expect(page.getByText('Task linked to project successfully.')).toBeVisible();
  await expect(page.getByText('Some member statistics could not be updated.')).toBeVisible();
  await expect(page.getByText('Project progress could not be refreshed.')).toBeVisible();
  await expect(page.getByText('Some notifications could not be sent.')).toBeVisible();
  await expect(page.getByText(/You do not have permission for this specific item/)).toHaveCount(0);
  await expect(form).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: projectTitle })).toBeVisible();
  await openSection(page, 'tasks', /Tasks/);
  await expect(page.getByText(title, { exact: true })).toHaveCount(1);
  const saved = await queryDemoDocuments(request, 'tasks', 'title', title);
  expect(saved).toHaveLength(1);
  expect(saved[0].fields.sessionId).toBeUndefined();
  const taskId = saved[0].name.split('/').pop();
  const audit = await queryDemoDocuments(request, 'audit_logs', 'targetId', taskId);
  expect(audit.map((entry: typeof saved[number]) => entry.fields.action.stringValue)).toEqual(['task.created']);
  const sent = await queryDemoDocuments(request, 'notifications', 'sourceId', taskId);
  expect(sent.map((entry: typeof saved[number]) => entry.fields.recipientUid.stringValue)).toEqual(['demo_member_1']);

  await page.getByRole('button', { name: 'Edit Project' }).click();
  const addedMember = await readDemoDocument(request, 'members/demo_coordinator_1');
  await page.getByTestId('project-team-editor-pteam_1')
    .getByRole('checkbox', { name: addedMember.name.stringValue, exact: true }).check();
  await page.getByRole('button', { name: 'Save Project Settings' }).click();
  await expect(page.getByText('Project details & lifecycle status updated.')).toBeVisible();
  await page.reload();
  const repaired = await readDemoDocument(request, `projects/${projectId}`);
  expect(Number(repaired.progressSummary.mapValue.fields.totalTasks.integerValue)).toBe(1);
  expect(repaired.sessionId).toBeUndefined();
  expect(repaired.participantMemberUids.arrayValue.values).toContainEqual({ stringValue: 'demo_coordinator_1' });
  const rosterNotifications = await queryDemoDocuments(request, 'notifications', 'sourceId', projectId);
  expect(rosterNotifications.map((entry: typeof rosterNotifications[number]) => entry.fields.recipientUid.stringValue).sort())
    .toEqual(['demo_coordinator_1', 'demo_member_1']);
  const projectAudit = await queryDemoDocuments(request, 'audit_logs', 'targetId', projectId);
  expect(projectAudit.map((entry: typeof repaired) => entry.fields.action.stringValue).sort())
    .toEqual(['project.created', 'project.updated']);
});
