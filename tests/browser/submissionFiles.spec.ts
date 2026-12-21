import { expect } from '@playwright/test';
import { login, signIn, test } from './accounts';

test.skip(process.env.SAMPRITI_SUBMISSION_BROWSER !== 'isolated',
  'Select submissionFiles.spec.ts to seed the isolated storage rehearsal.');

test('submits multiple private files and downloads a stored attachment', async ({ page }, info) => {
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

  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await page.goto('/reviews?submission=' + submissionId);
  await signIn(page, 'secretary');
  const reviewFile = page.getByRole('button', { name: 'proof.pdf', exact: true });
  await expect(reviewFile).toBeVisible();
  const reviewed = page.waitForEvent('download');
  await reviewFile.click();
  expect((await reviewed).suggestedFilename()).toBe('proof.pdf');
});
