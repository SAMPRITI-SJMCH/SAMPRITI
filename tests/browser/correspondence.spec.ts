import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { login, signIn, test, type Account } from './accounts';

function demoDb() {
  if (process.env.SAMPRITI_BROWSER !== 'isolated' || process.env.GCLOUD_PROJECT !== 'demo-sampriti-local-test'
    || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw new Error('Isolated demo only');
  const require = createRequire(new URL('../../functions/package.json', import.meta.url));
  const { initializeApp, getApps } = require('firebase-admin/app') as typeof import('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore') as typeof import('firebase-admin/firestore');
  return getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-sampriti-local-test' }));
}

async function switchAccount(page: Page, account: Account, path: string) {
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await login(page, account, path);
}

test('officer submits and withdraws an evidence-backed team nomination on the committee register', async ({ page }) => {
  const claim = `recognition-${randomUUID()}`;
  const title = `Team Recognition ${randomUUID().slice(0, 8)}`;
  const db = demoDb();
  await db.collection('contribution_claims').doc(claim).set({ status: 'approved', sessionId: '2026-2027', memberUid: 'demo_ordinary_1' });
  await login(page, 'secretary', '/recognition');
  await page.getByRole('button', { name: 'New nomination' }).click();
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption('research_merit');
  await page.getByLabel('Recognition title').fill(title);
  await page.getByRole('combobox', { name: 'Recipient', exact: true }).selectOption('demo_ordinary_1');
  await page.getByRole('button', { name: 'Add team member' }).click();
  await page.getByRole('combobox', { name: 'Team member 2', exact: true }).selectOption('demo_member_1');
  await page.getByLabel('Team name').fill('Research Team');
  await page.getByLabel('Citation').fill('Completed the approved research contribution.');
  await page.getByLabel('Approved contribution claim IDs').fill(claim);
  await page.getByRole('button', { name: 'Submit nomination' }).click();
  await expect(page.getByRole('status')).toContainText('Nomination submitted');
  await page.getByLabel('Search recognition').fill(title);
  const row = page.locator('article').filter({ hasText: title });
  await row.getByRole('button', { name: 'Open recognition' }).click();
  await expect(row.getByRole('button', { name: 'Approve nomination' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Withdraw nomination' }).click();
  await expect(row).toContainText('withdrawn');
  await db.collection('contribution_claims').doc(claim).delete();
  await switchAccount(page, 'ordinary', '/recognition');
  await expect(page.getByRole('heading', { name: 'Recognition', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New nomination' })).toHaveCount(0);
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});

test('two distinct officers approve a letter, issue it and make its immutable PDF available in the recipient vault', async ({ page }) => {
  const db = demoDb();
  const reviewer = db.collection('members').doc('demo_reviewer_1');
  const previous = (await reviewer.get()).data()!;
  const role = db.collection('role_definitions').doc(`letter-${randomUUID()}`);
  await role.set({ id: role.id, name: 'Letter Reviewer', status: 'active', permissions: { 'letters.approve': true } });
  await reviewer.update({ customRoleId: role.id });
  const subject = `Phase E Letter ${randomUUID().slice(0, 8)}`;
  try {
    await login(page, 'secretary', '/letters');
    await page.getByRole('button', { name: 'New letter' }).click();
    await page.getByLabel('Letter template').selectOption('appointment');
    await page.getByLabel('Letter recipient').selectOption('demo_ordinary_1');
    await page.getByLabel('Letter subject').fill(subject);
    await page.getByLabel('Letter body').fill('This is the approved appointment correspondence.');
    await page.getByRole('button', { name: 'Save letter draft' }).click();
    await expect(page.getByRole('status')).toContainText('Letter draft saved');
    const row = page.locator('article').filter({ hasText: subject });
    await row.getByRole('button', { name: 'Submit for letter approval' }).click();
    await expect(row).toContainText('pending approval');
    await expect(row.getByRole('button', { name: 'Approve letter', exact: true })).toHaveCount(0);
    await switchAccount(page, 'reviewer', '/letters');
    await row.getByRole('button', { name: 'Open letter details' }).click();
    await row.getByRole('button', { name: 'Approve letter', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Approval recorded');
    await switchAccount(page, 'superadmin', '/letters');
    await row.getByRole('button', { name: 'Open letter details' }).click();
    await row.getByRole('button', { name: 'Approve letter', exact: true }).click();
    await expect(row).toContainText('approved');
    await row.getByRole('button', { name: 'Issue letter', exact: true }).click();
    await expect(row).toContainText('issued');
    await switchAccount(page, 'ordinary', '/documents');
    await page.getByRole('button', { name: 'Official letters', exact: true }).click();
    await page.getByLabel('Search my letters').fill(subject);
    await row.getByRole('button', { name: 'Open letter', exact: true }).click();
    await expect(row).toContainText('This is the approved appointment correspondence.');
    await row.getByRole('button', { name: 'Preview letter PDF' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'), row.getByRole('link', { name: 'Download letter PDF' }).click(),
    ]);
    expect((await readFile(await download.path())).subarray(0, 5).toString()).toBe('%PDF-');
    await switchAccount(page, 'member', '/letters');
    await expect(page.getByLabel('Search my letters')).toBeVisible();
    await expect(page.getByText(subject, { exact: true })).toHaveCount(0);
  } finally {
    await reviewer.set(previous);
    await role.delete();
  }
});
