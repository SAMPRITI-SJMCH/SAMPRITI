import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('superadmin and secretary view leadership dashboard and 6-state attendance funnel', async ({ page }) => {
  await login(page, 'superadmin', '/leadership');
  await expect(page.getByRole('heading', { name: 'Leadership Dashboard' })).toBeVisible();
  await expect(page.getByText('Meeting Attendance Funnel (On-Demand Authoritative Fetch)')).toBeVisible();
  await page.getByRole('button', { name: 'Load Attendance Funnel' }).click();
  await expect(page.getByRole('paragraph').filter({ hasText: /^RSVP Confirmed$/ })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('paragraph').filter({ hasText: /^Verified Present$/ })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^Late$/ })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^Excused$/ })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^Absent$/ })).toBeVisible();
  await expect(page.getByRole('paragraph').filter({ hasText: /^Invited$/ })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export Summary CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^sampriti-leadership-summary-.*\.csv$/);
});

test('ordinary member is denied leadership dashboard access', async ({ page }) => {
  await login(page, 'ordinary', '/leadership');
  await expect(page.getByRole('heading', { name: 'Leadership Intelligence Restricted' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leadership Intel' })).toHaveCount(0);
});
