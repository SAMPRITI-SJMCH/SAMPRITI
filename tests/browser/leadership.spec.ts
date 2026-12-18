import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('superadmin views full leadership intelligence, project health, workload, bottlenecks, and attendance funnel', async ({ page }) => {
  await login(page, 'superadmin', '/leadership');
  await expect(page.getByRole('heading', { name: 'Leadership Dashboard' })).toBeVisible();
  await expect(page.getByText('Society-Wide Scope')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Attention Required Centre/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Project Health Monitoring' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Team & Member Workload' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Review Bottlenecks/ })).toBeVisible();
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

test('coordinator sees only coordinated-projects scope without society-wide continuity signals', async ({ page }) => {
  await login(page, 'coordinator', '/leadership');
  await expect(page.getByRole('heading', { name: 'Leadership Dashboard' })).toBeVisible();
  await expect(page.getByText('Coordinated Projects Scope')).toBeVisible();
  await expect(page.getByText('Society-Wide Scope')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Governance, Room & Continuity Signals' })).toHaveCount(0);
});

test('ordinary member is denied leadership dashboard access', async ({ page }) => {
  await login(page, 'ordinary', '/leadership');
  await expect(page.getByRole('heading', { name: 'Leadership Intelligence Restricted' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leadership Intel' })).toHaveCount(0);
});

test('superadmin can open Leadership & Analytics configuration in Admin Studio', async ({ page }) => {
  await login(page, 'superadmin', '/admin/leadership');
  await expect(page.getByRole('heading', { name: /Leadership & Operational Intelligence Settings/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Project Risk Thresholds' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Review Escalation' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Workload Thresholds' })).toBeVisible();
});
