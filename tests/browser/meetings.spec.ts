import { expect } from '@playwright/test';
import { accounts, login, test } from './accounts';

for (const account of accounts) test(account + ' meeting access', async ({ page }) => {
  await login(page, account);
  if (account === 'suspended' || account === 'applicant') {
    await expect(page.getByRole('heading', { name: account === 'suspended' ? 'Membership Suspended' : 'Awaiting Administrative Approval' })).toBeVisible();
    await expect(page.getByText('Winter Edition Newsletter Editorial Meeting')).toHaveCount(0);
    return;
  }
  await expect(page.getByRole('heading', { name: 'Meetings, Attendance & Resolutions' })).toBeVisible();
  const meeting = page.getByRole('heading', { name: 'Winter Edition Newsletter Editorial Meeting' });
  await expect(meeting).toBeVisible();
  const executive = page.getByText('Executive Committee Governance Review');
  if (account === 'superadmin' || account === 'secretary') await expect(executive).toBeVisible();
  else await expect(executive).toHaveCount(0);
  await page.goto('/meetings/mtg_winter_editorial');
  await expect(page.getByRole('heading', { name: 'Winter Edition Newsletter Editorial Meeting' })).toBeVisible();
  await expect(page.getByText('8. Official Documents')).toBeVisible();
});
