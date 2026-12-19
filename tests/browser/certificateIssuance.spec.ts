import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('superadmin accesses Certificate Issuance Centre, checks Spark estimates, CSV validation, and internal verification', async ({ page }) => {
  await login(page, 'superadmin', '/certificates');
  await expect(page.getByRole('heading', { name: 'Certificate Issuance Centre' })).toBeVisible();
  await expect(page.getByText('TEST / DEMO ENVIRONMENT')).toBeVisible();
  await expect(page.getByText('Spark Capacity & Safe Batch Guidelines')).toBeVisible();

  await page.getByRole('button', { name: 'Bulk Issuance (CSV)' }).click();
  await page.locator('textarea').fill(
    'recipientName,institution,designation,categoryKey,eventOrProject,rankOrAchievement,issueDate,registrationRef,contactEmail\n' +
    'Dr. Test External,Other Medical College,Guest,participation,Symposium 2026,Participant,2026-12-19,EXT-101,ext@example.org',
  );
  await expect(page.getByText('Valid', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Internal Verification' }).click();
  await page.getByPlaceholder(/32-character hex/i).fill('00000000000000000000000000000000');
  await page.getByRole('button', { name: /Verify ID/i }).click();
  await expect(page.getByText('No record found for that verification ID.')).toBeVisible();
});

test('ordinary member is denied access to Certificate Issuance Centre', async ({ page }) => {
  await login(page, 'ordinary', '/certificates');
  await expect(page.getByText(/Certificate Issuance Centre Restricted/i)).toBeVisible();
});
