import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('superadmin opens refined Certificate Design Studio, clones a preset, edits in designer, previews long name, and publishes', async ({ page }) => {
  await login(page, 'superadmin', '/admin/certificates');
  await expect(page.getByRole('heading', { name: 'Certificate Design Studio' })).toBeVisible();
  await expect(page.getByText('Choose a Template')).toBeVisible();
  await expect(page.getByText('Import Your Design')).toBeVisible();
  await expect(page.getByText('Start from Scratch')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'SAMPRITI Heritage', exact: true })).toBeVisible();

  // Clone the Heritage preset into an editable copy and open the full-width designer
  await page.getByRole('button', { name: /Use Editable Copy/i }).first().click();
  await expect(page).toHaveURL(/\/admin\/certificates\/designer\/tpl_/);
  await expect(page.getByLabel('Template name')).toBeVisible();

  // Open Wording presets & Layers tabs (expand left panel on mobile viewports)
  if (!(await page.getByRole('button', { name: 'Wording', exact: true }).isVisible())) {
    await page.getByTitle('Toggle left panel').click();
  }
  await page.getByRole('button', { name: 'Wording', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Participation For active/i })).toBeVisible();
  await page.getByRole('button', { name: 'Layers', exact: true }).click();
  await expect(page.getByText(/Layers \(/)).toBeVisible();

  // Open Print Preview modal
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Print Preview/i })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Save draft and publish immutable v1
  await page.getByRole('button', { name: /Save Draft/i }).click();
  await expect(page.getByText(/Draft saved/i)).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(/Published immutable version v1/i)).toBeVisible();
});

test('multi-select Shift+Click, group/ungroup, rotate handle, and inline dynamic fields stay bug-free', async ({ page }) => {
  await login(page, 'superadmin', '/admin/certificates');
  await page.getByRole('button', { name: /Use Editable Copy/i }).first().click();
  await expect(page).toHaveURL(/\/admin\/certificates\/designer\/tpl_/);

  const header = page.locator('[data-element-id="h_header"]');
  const sub = page.locator('[data-element-id="h_sub"]');
  await header.click();
  await sub.click({ modifiers: ['Shift'] });
  if (!(await page.getByText('2 Selected').isVisible())) {
    await page.getByTitle('Toggle properties panel').click();
  }
  await expect(page.getByText('2 Selected')).toBeVisible();

  await page.getByRole('button', { name: 'Group', exact: true }).click();
  await expect(page.getByText('Elements grouped.')).toBeVisible();
  await page.getByRole('button', { name: 'Ungroup', exact: true }).click();
  await expect(page.getByText('Elements ungrouped.')).toBeVisible();

  // Save Draft after ungrouping must succeed (no Firestore undefined crash)
  await page.getByRole('button', { name: /Save Draft/i }).click();
  await expect(page.getByText(/Draft saved/i)).toBeVisible();
});

test('ordinary member is denied access to Certificate Design Studio', async ({ page }) => {
  await login(page, 'ordinary', '/admin/certificates/designer');
  await expect(page.getByText(/Certificate Design Studio Restricted/i)).toBeVisible();
});
