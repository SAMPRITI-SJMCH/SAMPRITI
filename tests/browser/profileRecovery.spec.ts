import { expect } from '@playwright/test';
import { test, signIn } from './accounts';

test('member profile recovers after temporary Firestore interruption', async ({ page }) => {
  await page.goto('/meetings');
  await expect(page.locator('input[type=email]')).toBeVisible();

  await page.evaluate(async () => {
    const network = await import('/tests/browser/firestoreNetwork.ts');
    await network.disconnectFirestore();
  });

  try {
    await signIn(page, 'ordinary');
    await expect(page.locator('input[type=email]')).toHaveCount(0);
    await page.waitForTimeout(12000);
  } finally {
    await page.evaluate(async () => {
      const network = await import('/tests/browser/firestoreNetwork.ts');
      await network.reconnectFirestore();
    });
  }

  await expect(
    page.getByText('Winter Edition Newsletter Editorial Meeting').first()
  ).toBeVisible({ timeout: 30000 });

  await expect(
    page.getByText('Could Not Initialize Member Profile')
  ).toHaveCount(0);

  await expect(
    page.getByRole('heading', {
      name: 'Executive Committee Governance Review'
    })
  ).toHaveCount(0);
});