import { expect, type Page } from '@playwright/test';
import { login, signIn, test } from './accounts';

test.skip(process.env.SAMPRITI_SUBMISSION_BROWSER !== 'isolated',
  'Select submissionFiles.spec.ts to seed the isolated storage rehearsal.');

async function signOut(page: Page) {
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
}

async function openStorageSettings(page: Page) {
  await login(page, 'superadmin', '/admin/policy');
  await page.getByRole('button', { name: 'Credit Limits, Access & Leaderboard' }).click();
  const settings = page.getByRole('group', { name: 'Task submission storage' });
  await expect(settings.getByLabel('Upload rollout')).toBeEnabled();
  return settings;
}

test('publishes a restricted pilot, preserves link submissions and downloads after disabling', async ({ page }, info) => {
  test.setTimeout(150_000);
  let settings = await openStorageSettings(page);
  await expect(settings.getByLabel('Upload rollout')).toHaveValue('disabled');
  await settings.getByLabel('Upload rollout').selectOption('pilot');
  await settings.getByLabel('Search pilot members').fill('member.demo@sampriti.local');
  await settings.getByRole('checkbox', { name: /member\.demo@sampriti\.local/ }).check();
  await settings.getByRole('button', { name: 'Publish storage rollout' }).click();
  await expect(settings.getByRole('status')).toHaveText('Storage rollout published.');
  await signOut(page);

  await login(page, 'ordinary', '/tasks');
  const linkTask = page.getByText('Link-only rehearsal ' + info.project.name, { exact: true });
  const linkCard = linkTask.locator('xpath=ancestor::div[.//button[normalize-space()="Task History"]][1]');
  await linkCard.getByRole('button', { name: 'Submit Work', exact: true }).click();
  const linkForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Submit Completed Work' }) });
  const authorization = await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    return getFirebaseClient().auth.currentUser!.getIdToken();
  });
  const pdf = Buffer.from('%PDF-1.7\nDirect attempt');
  const denied = await fetch('http://127.0.0.1:5198/v1/submissions/storage_nonpilot_' + info.project.name +
    '/' + crypto.randomUUID() + '/' + crypto.randomUUID(), {
    method: 'PUT',
    headers: { Authorization: 'Bearer ' + authorization, 'X-File-Name': 'bypass.pdf', 'X-File-Size': String(pdf.length) },
    body: pdf,
  });
  expect(denied.status).toBe(403);
  await expect(linkForm.locator('input[type=file]')).toHaveCount(0);
  await linkForm.locator('textarea').first().fill('Link-only submission from an assigned member outside the pilot.');
  await linkForm.getByPlaceholder('https://...').fill('https://example.com/link-rehearsal');
  await linkForm.getByRole('button', { name: 'Submit for Review' }).click();
  await expect(linkForm).toHaveCount(0);
  await expect(linkCard.getByRole('button', { name: 'Submit Work', exact: true })).toHaveCount(0);
  await signOut(page);

  await login(page, 'member', '/tasks');
  const task = page.getByText('Private file rehearsal ' + info.project.name, { exact: true });
  const card = task.locator('xpath=ancestor::div[.//button[normalize-space()="Task History"]][1]');
  await card.getByRole('button', { name: 'Submit Work', exact: true }).click();
  const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Submit Completed Work' }) });
  await form.locator('textarea').first().fill('Files for the synthetic editorial rehearsal with references.');
  await form.getByPlaceholder('https://...').fill('https://example.com/reference');
  await form.getByLabel('Supporting files').setInputFiles([
    { name: 'rehearsal.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nRehearsal') },
    { name: 'proof.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nProof') },
  ]);
  await expect(form.getByText('Uploaded', { exact: true })).toHaveCount(2);
  await form.getByRole('button', { name: 'Submit for Review' }).click();
  await expect(form).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Submit Work', exact: true })).toHaveCount(0);
  const taskId = 'storage_' + info.project.name;
  const submissionId = await page.evaluate(async (id) => {
    const { backendApi } = await import('/src/services/functions/backendApi.ts');
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    const { auth } = getFirebaseClient();
    const authorization = await auth.currentUser!.getIdToken();
    const response = await fetch('http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/tasks/' + id,
      { headers: { Authorization: 'Bearer ' + authorization } });
    const task = (await response.json()).fields;
    const assignee = task.assigneeStates.mapValue.fields[auth.currentUser!.uid].mapValue.fields;
    const attempt = { taskId: id, summary: 'Duplicate submission attempt', attachments: [] };
    await backendApi.submitTaskWork(attempt).then(
      () => { throw Error('Duplicate accepted'); },
      (error) => { if (!String(error).includes('already been submitted')) throw error; },
    );
    return assignee.latestSubmissionId.stringValue as string;
  }, taskId);
  await page.goto('/my-work?task=' + taskId);
  const file = page.getByRole('button', { name: 'rehearsal.pdf', exact: true });
  await expect(page.getByRole('button', { name: 'proof.pdf', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await file.click();
  expect((await download).suggestedFilename()).toBe('rehearsal.pdf');

  await signOut(page);
  settings = await openStorageSettings(page);
  await settings.getByLabel('Upload rollout').selectOption('disabled');
  await settings.getByRole('button', { name: 'Publish storage rollout' }).click();
  await expect(settings.getByRole('status')).toHaveText('Storage rollout published.');
  await signOut(page);
  await page.goto('/reviews?submission=' + submissionId);
  await signIn(page, 'secretary');
  const reviewFile = page.getByRole('button', { name: 'proof.pdf', exact: true });
  await expect(reviewFile).toBeVisible();
  const reviewed = page.waitForEvent('download');
  await reviewFile.click();
  expect((await reviewed).suggestedFilename()).toBe('proof.pdf');
});
