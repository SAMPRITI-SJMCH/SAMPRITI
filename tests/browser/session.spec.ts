import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('My Work assignment, scoped reviews, calendar and notifications', async ({page}) => {
  await login(page,'member','/my-work');
  await expect(page.getByRole('heading',{name:'My Work & Assignments'})).toBeVisible();
  await expect(page.getByText('Convocation Photo Release Permissions Sheet').first()).toBeVisible();
  await page.goto('/calendar');
  await expect(page.locator('h1').filter({hasText:/Calendar|Scheduling/})).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByRole('heading',{name:'Notification Centre'})).toBeVisible();
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await expect(page.locator('input[type=email]')).toBeVisible();
  await login(page,'scoped_reviewer','/reviews');
  await expect(page.getByRole('heading',{name:'Review Inbox',exact:true})).toBeVisible();
});

test('custom permission changes without reauthentication or token synchronization', async ({ page }) => {
  // Synthetic administrator fixture operations only; browser itself uses normal Firebase Auth.
  const url = 'http://127.0.0.1:8080/v1/projects/demo-sampriti-local-test/databases/(default)/documents/role_definitions/proofreading_lead';
  const options = { headers:{Authorization:'Bearer owner','Content-Type':'application/json'},redirect:'error' as const };
  const baseline = await (await fetch(url, options)).json();
  async function setRole(grant:boolean,archive=false) {
    const fields = structuredClone(baseline.fields);
    fields.permissions.mapValue.fields['meetings.records.export'] = {booleanValue:grant};
    fields.status = {stringValue:archive ? 'archived' : 'active'};
    expect((await fetch(url,{...options,method:'PATCH',body:JSON.stringify({fields})})).ok).toBe(true);
  }
  await login(page,'reviewer','/meetings/mtg_winter_editorial');
  const pdf = page.getByRole('button',{name:'Minutes PDF',exact:true});
  await expect(page.getByText('8. Official Documents')).toBeVisible();
  await expect(pdf).toHaveCount(0);
  try {
    await setRole(true);
    await expect(pdf).toBeVisible();
    await setRole(false);
    await expect(pdf).toHaveCount(0);
    await setRole(true);
    await expect(pdf).toBeVisible();
    await setRole(true,true);
    await expect(pdf).toHaveCount(0);
  } finally {
    expect((await fetch(url,{...options,method:'PATCH',body:JSON.stringify({fields:baseline.fields})})).ok).toBe(true);
  }
});
