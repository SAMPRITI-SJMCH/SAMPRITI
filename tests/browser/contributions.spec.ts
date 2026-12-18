import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('member accesses contribution portfolio, sees PHI warning, and downloads personal PDF', async ({ page }) => {
  await login(page, 'ordinary', '/contributions');
  await expect(page.getByRole('heading', { name: 'Contribution Portfolio & Claims' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit Claim' }).click();
  await expect(page.getByText(/Never include confidential patient information/)).toBeVisible();
  await page.getByRole('button', { name: 'Save Draft' }).first().waitFor({ state: 'visible' });
  await page.getByLabel('Close claim modal').click();
  await page.getByRole('tab', { name: /Download Reports/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download Personal PDF/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.pdf$/);
});

test('superadmin accesses report centre and report designer', async ({ page }) => {
  await login(page, 'superadmin', '/reports');
  await expect(page.getByRole('heading', { name: 'Central Report Centre' })).toBeVisible();
  await expect(page.getByText('Annual Society Report (2026–2027 Draft)')).toBeVisible();
  await page.goto('/admin/reports');
  await expect(page.getByRole('heading', { name: /No-Code Report Designer/ })).toBeVisible();
});
