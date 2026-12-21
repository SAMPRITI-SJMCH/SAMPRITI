import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('restores a saved task draft after reloading', async ({ page }, info) => {
  await login(page, 'member', '/tasks');
  const task = page.getByText('Copyedit Original Research Manuscripts', { exact: true });
  const card = task.locator('xpath=ancestor::div[.//button[normalize-space()="Submit Work"]][1]');
  const openForm = () => card.getByRole('button', { name: 'Submit Work', exact: true }).click();
  await openForm();
  const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Submit Completed Work' }) });
  const notes = form.locator('textarea').first();
  const links = form.getByPlaceholder('https://...');
  const text = `Reference and formatting draft for ${info.project.name}.`;
  await notes.fill(text);
  await links.fill('https://example.com/draft');
  await form.getByRole('button', { name: 'Save Draft', exact: true }).click();
  await expect(form.getByRole('status')).toHaveText('Draft saved to your account.');

  await page.reload();
  await openForm();
  await expect(notes).toHaveValue('');
  await form.getByRole('button', { name: 'Restore Saved Draft' }).click();
  await expect(notes).toHaveValue(text);
  await expect(links).toHaveValue('https://example.com/draft');
  await form.getByRole('button', { name: 'Discard Saved Draft' }).click();
  await expect(form.getByRole('status')).toContainText('Saved draft discarded.');
});
