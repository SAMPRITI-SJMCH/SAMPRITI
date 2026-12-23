import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { login, signIn, test } from './accounts';

const owner = 'demo_ordinary_1';
const timestamp = '2026-12-19T09:00:00.000Z';
const layout = {
  pageSize: 'A4', orientation: 'landscape', marginMm: 10, borderStyle: 'none', fontFamily: 'helvetica',
  primaryColorHex: '#0f2942', accentColorHex: '#635436', backgroundColorHex: '#ffffff',
};
const elements = [
  { id: 'heading', type: 'heading', text: '{{title}}', xMm: 15, yMm: 30, widthMm: 200, heightMm: 20 },
  { id: 'qr', type: 'qr_box', xMm: 15, yMm: 90, widthMm: 25, heightMm: 25 },
];

function demoDb() {
  if (process.env.SAMPRITI_BROWSER !== 'isolated' || process.env.GCLOUD_PROJECT !== 'demo-sampriti-local-test'
    || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') throw new Error('Isolated demo only');
  const require = createRequire(new URL('../../functions/package.json', import.meta.url));
  const { initializeApp, getApps } = require('firebase-admin/app') as typeof import('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore') as typeof import('firebase-admin/firestore');
  return getFirestore(getApps()[0] ?? initializeApp({ projectId: 'demo-sampriti-local-test' }));
}

async function seedCertificate(title: string, options: { replacementForId?: string; recipientUid?: string } = {}) {
  const db = demoDb();
  const id = `vault_${randomUUID()}`;
  const verificationId = randomUUID().replaceAll('-', '');
  const referenceNumber = `VAULT/${id.slice(-12)}`;
  const snapshot = {
    credentialId: id, kind: 'certificate', eventType: 'issued', referenceNumber, verificationId,
    sessionId: 'vault-2026', sessionLabel: 'Vault academic session', recipientUid: options.recipientUid ?? owner,
    recipientName: 'Vault Test Member', title, citation: 'Verified workshop contribution', categoryKey: 'participation',
    categoryLabel: 'Participation', signatories: [], templateVersionId: 'template-intentionally-unavailable',
    layoutSnapshot: layout, elementsSnapshot: elements, signatorySlotsSnapshot: [], footerDisclaimer: '',
    approvalHistory: [], issuedByName: 'Demo issuer', issuedByUid: 'demo_super_admin_1', issuedAt: timestamp,
    snapshotHashSha256: 'a'.repeat(64),
  };
  const batch = db.batch();
  batch.set(db.collection('certificates').doc(id), {
    ...snapshot, id, status: 'issued', history: [], updatedAt: timestamp, preparedByUid: 'demo_secretary_1',
    ...(options.replacementForId ? { replacementForId: options.replacementForId } : {}),
  });
  batch.set(db.collection('certificate_versions').doc(`${id}__issued`), { ...snapshot, id: `${id}__issued` });
  batch.set(db.collection('certificate_verification_index').doc(verificationId), {
    verificationId, referenceNumber, recipientDisplayName: snapshot.recipientName, status: 'valid', kind: 'certificate',
    title, categoryLabel: snapshot.categoryLabel, sessionLabel: snapshot.sessionLabel, issuedDate: '2026-12-19',
  });
  await batch.commit();
  return { id, verificationId, referenceNumber };
}

test('member can find, preview and download an immutable certificate and withdraw a correction', async ({ page }) => {
  const title = `Vault Workshop ${randomUUID().slice(0, 8)}`;
  await seedCertificate(title);
  const peer = `Peer ${randomUUID().slice(0, 8)}`;
  await seedCertificate(peer, { recipientUid: 'demo_member_1' });
  await login(page, 'ordinary', '/documents');
  await expect(page.getByRole('heading', { name: 'Member Document Vault' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review requests' })).toHaveCount(0);
  await page.getByLabel('Academic session', { exact: true }).selectOption('vault-2026');
  await page.getByLabel('Certificate status').selectOption('valid');
  await page.getByLabel('Search certificates').fill(title);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(peer, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: `Open ${title}` }).click();
  await expect(page.getByText('Issued 2026-12-19 by Demo issuer')).toBeVisible();
  await expect(page.getByAltText('Internal verification QR')).toBeVisible();
  await page.getByRole('button', { name: 'Preview PDF' }).click();
  await expect(page.getByLabel('Certificate PDF preview')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('link', { name: 'Download PDF' }).click(),
  ]);
  expect((await readFile((await download.path())!)).subarray(0, 4).toString()).toBe('%PDF');
  await page.getByRole('button', { name: 'Request correction' }).click();
  const change = `Correct workshop spelling for ${title}`;
  await page.getByLabel('Requested change').fill(change);
  await page.getByRole('button', { name: 'Submit correction request' }).click();
  await expect(page.getByRole('status')).toContainText('Correction request submitted');
  await page.getByRole('button', { name: 'My correction requests' }).click();
  const request = page.locator('article').filter({ hasText: change });
  await request.getByRole('button', { name: 'Withdraw request' }).click();
  await expect(request).toContainText('withdrawn');
});

test('reviewer can link an issued replacement; the old QR requires login and reports superseded', async ({ page }) => {
  const original = await seedCertificate(`Original ${randomUUID().slice(0, 8)}`);
  const replacement = await seedCertificate('Corrected workshop credential', { replacementForId: original.id });
  const db = demoDb();
  const change = `Correct the title for ${original.referenceNumber}`;
  const request = db.collection('credential_correction_requests').doc();
  await request.set({
    id: request.id, credentialId: original.id, credentialKind: 'certificate', requestedByUid: owner,
    requestedByName: 'Vault Test Member', requestedFields: ['other'], description: change,
    status: 'open', createdAt: timestamp, updatedAt: timestamp,
  });
  await page.goto(`/verify/${original.verificationId}`);
  await expect(page.locator('input[type=email]')).toBeVisible();
  await expect(page.getByText('Status: valid')).toHaveCount(0);
  await signIn(page, 'superadmin');
  await expect(page.getByText('Status: valid')).toBeVisible();
  await page.getByRole('link', { name: 'My Documents', exact: true }).last().click();
  await page.getByRole('button', { name: 'Review requests' }).click();
  const card = page.locator('article').filter({ hasText: change });
  await card.getByRole('button', { name: 'Start review' }).click();
  await card.getByRole('button', { name: 'Find issued replacements' }).click();
  await card.getByLabel('Issued replacement').selectOption(replacement.id);
  await card.getByLabel('Resolution note').fill('The corrected certificate was issued separately.');
  await card.getByRole('button', { name: 'Link replacement and supersede original' }).click();
  await expect(card).toContainText('approved superseded');
  await page.getByRole('link', { name: 'Verify a certificate' }).click();
  await page.getByLabel('Verification ID or QR text').fill(`SAMPRITI-VERIFY:${original.verificationId}`);
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByText('Status: superseded')).toBeVisible();
  await expect(page.getByText(`Replacement: ${replacement.referenceNumber}`)).toBeVisible();
  expect((await db.collection('certificate_versions').doc(`${original.id}__issued`).get()).data()?.eventType).toBe('issued');
});

test('new issuance and revocation update authenticated QR status with the snapshot preserved', async ({ page }) => {
  const db = demoDb();
  const title = `Issue Vault Fixture ${randomUUID().slice(0, 8)}`;
  const id = `vault_issue_${randomUUID()}`;
  const templateId = `vault_tpl_${randomUUID()}`;
  const templateVersionId = `${templateId}__v1`;
  const batch = db.batch();
  batch.set(db.collection('certificate_template_versions').doc(templateVersionId), {
    id: templateVersionId, templateId, versionNumber: 1, kind: 'certificate', categoryKey: 'participation',
    name: 'Acceptance template', layout, elements, signatorySlots: [], footerDisclaimer: '',
  });
  batch.set(db.collection('certificates').doc(id), {
    id, templateId, templateVersionId, kind: 'certificate', categoryKey: 'participation', categoryLabel: 'Participation',
    sessionId: 'vault-2026', sessionLabel: 'Vault academic session', recipientUid: owner,
    recipientName: 'Vault Test Member', title, citation: 'Verified workshop contribution', dedupeKey: id,
    signatoriesSnapshot: [], status: 'pending_approval', preparedByUid: 'demo_secretary_1', preparedByName: 'Demo Secretary',
    contentRevision: 1, approvalRulesVersion: 1, approvalMode: 'single', committeeQuorum: 1,
    approvalSlots: [{ slotId: 'slot_1', label: 'Officer', designationLabel: 'Officer', status: 'pending' }],
    referenceNumber: null, verificationId: null, history: [], updatedAt: new Date().toISOString(),
  });
  await batch.commit();
  await login(page, 'superadmin', '/certificates');
  await page.getByRole('button', { name: /Awaiting Approval/ }).click();
  const heading = page.getByRole('heading', { name: new RegExp(title) });
  await expect(heading).toBeVisible();
  const approvalCard = heading.locator('../../..');
  await approvalCard.getByRole('button', { name: 'Approve (Officer)', exact: true }).click();
  await expect(page.getByText('Approval recorded.')).toBeVisible();

  await expect.poll(async () => {
    const saved = await db.collection('certificates').doc(id).get();
    return saved.data()?.status;
  }).toBe('approved');

  await expect(heading).toHaveCount(0);
  await page.getByRole('button', { name: /Approved & Ready/ }).click();
  await heading.locator('../..').getByRole('button', { name: 'Issue Official Certificate' }).click();
  await expect(page.getByText(/Issued .+Vault Test Member/)).toBeVisible();
  const issued = (await db.collection('certificates').doc(id).get()).data()!;
  await page.getByRole('button', { name: /Institutional Register/ }).click();
  await page.getByPlaceholder(/search/i).fill(issued.referenceNumber);
  await page.getByRole('row').filter({ hasText: issued.referenceNumber }).getByRole('button', { name: 'Revoke' }).click();
  await page.locator('textarea').fill('Duplicate entry in local acceptance fixture');
  await page.getByRole('button', { name: /confirm revocation/i }).click();
  await expect(page.getByText(`Revoked ${issued.referenceNumber}.`)).toBeVisible();
  await page.goto(`/verify/${issued.verificationId}`);
  await expect(page.getByText('Status: revoked')).toBeVisible();
  expect((await db.collection('certificate_versions').doc(`${id}__issued`).get()).data()?.title).toBe(title);
});
