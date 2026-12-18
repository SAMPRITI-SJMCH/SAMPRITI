import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('superadmin opens Certificate Design Studio, clones a preset, edits in designer, previews long name, and publishes', async ({ page }) => {
  await login(page, 'superadmin', '/admin/certificates');
  await expect(page.getByRole('heading', { name: 'Certificate Design Studio' })).toBeVisible();
  await expect(page.getByText('SAMPRITI Heritage')).toBeVisible();
  await expect(page.getByText('Blank Canvas')).toBeVisible();

  // Clone the Heritage preset into an editable copy and open the full-width designer
  await page.getByRole('button', { name: /Use Editable Copy/i }).first().click();
  await expect(page).toHaveURL(/\/admin\/certificates\/designer\/tpl_/);
  await expect(page.getByLabel('Template name')).toBeVisible();

  // Toggle sample mode to long name and open Preview modal
  await page.getByRole('button', { name: /Sample:/i }).click();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Sample Preview/i })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Save draft and publish immutable v1
  await page.getByRole('button', { name: /Save Draft/i }).click();
  await expect(page.getByText(/Draft saved/i)).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(/Published immutable version v1/i)).toBeVisible();
});

test('ordinary member is denied access to Certificate Design Studio', async ({ page }) => {
  await login(page, 'ordinary', '/admin/certificates/designer');
  await expect(page.getByText(/Certificate Design Studio Restricted/i)).toBeVisible();
});
