import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { login, signIn, test } from './accounts';

test('all eight templates are downloadable PDFs; member cannot export', async ({ page }) => {
  await login(page, 'secretary', '/meetings/mtg_winter_editorial');
  await page.getByText('8. Official Documents').click();
  const templates = page.getByRole('button', { name: /^\d\. .* PDF$/ });
  await expect(templates).toHaveCount(8);
  const names = new Set<string>();
  for (const button of await templates.all()) {
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    names.add(download.suggestedFilename());
    expect((await readFile(await download.path())).subarray(0,5).toString()).toBe('%PDF-');
  }
  expect(names.size).toBe(8);
  await page.getByRole('button', { name: 'All Meetings' }).click();
  const executiveMeeting = page.getByRole('heading', { name: 'Executive Committee Governance Review' });
  await expect(executiveMeeting).toBeVisible();
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await expect(page.locator('input[type=email]')).toBeVisible();
  await signIn(page, 'ordinary');
  const editorialMeeting = page.getByRole('heading', { name: 'Winter Edition Newsletter Editorial Meeting' });
  await expect(editorialMeeting).toBeVisible();
  await expect(executiveMeeting).toHaveCount(0);
  await editorialMeeting.click();
  await page.getByText('8. Official Documents').click();
  await expect(page.getByText(/Official exports require/)).toBeVisible();
  await expect(page.getByRole('button', { name: /PDF|Print A4|Export .*CSV/ })).toHaveCount(0);
});

test('two accounts sign the seeded minutes; approved version persists', async ({ page }, info) => {
  // Approve independently when running a single project; otherwise verify the shared seed on mobile.
  if ((info.project.name === 'desktop' || process.env.SAMPRITI_BROWSER_SINGLE_PROJECT === 'true')) {
    await login(page, 'secretary', '/meetings/mtg_awaiting_minutes');
    await page.getByText('6. Minutes & Approval').click();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('Approval slot recorded.')).toBeVisible();
    await page.evaluate(async () => {
      const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
      await getFirebaseClient().auth.signOut();
    });
    await expect(page.locator('input[type=email]')).toBeVisible();
  }
  await login(page, 'superadmin', '/meetings/mtg_awaiting_minutes');
  await page.getByText('6. Minutes & Approval').click();
  if ((info.project.name === 'desktop' || process.env.SAMPRITI_BROWSER_SINGLE_PROJECT === 'true')) {
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByText('Approval slot recorded.')).toBeVisible();
  }
  await expect(page.getByText(/Finalized Institutional Record/)).toBeVisible();
});

test('simultaneous room bookings: one winner; ordinary agenda suggestion persists', async ({ page }, info) => {
  await login(page, 'secretary');
  await expect(page.getByText('Winter Edition Newsletter Editorial Meeting').first()).toBeVisible();
  const result = await page.evaluate(async project => {
    const api = await import('/src/services/functions/stage5d2cMeetingApi.ts');
    const data = {
      title: 'Slot race ' + project, purpose: 'Acceptance', mode: 'schedule', format: 'physical',
      roomId: 'test-room-' + project, venueName: 'Test Room', visibility: 'all_members',
      startAt: '2030-01-01T10:00:00Z', endAt: '2030-01-01T11:00:00Z', timezone: 'Asia/Kolkata',
      audienceType: 'entire_society', invitedUids: [], requiredUids: [], optionalUids: [], teamIds: [],
      categoryId: 'general', categoryLabel: 'General', agendaItems: [], minutesApprovalMode: 'secretary_only',
      attendanceCreditPolicy: { enabled: false, maxCredits: 10 }, allowedAttendanceMethods: ['manual'],
      organizerName: 'Acceptance',
    };
    const outcomes = await Promise.allSettled([api.createOrProposeMeetingSpark(data),
      api.createOrProposeMeetingSpark({...data, startAt: '2030-01-01T10:30:00Z'})]);
    return outcomes.map(r => r.status === 'fulfilled' ? r.value.id : String(r.reason));
  }, `${info.project.name}-${info.repeatEachIndex}-${info.retry}`);
  expect(result.filter(x => x.startsWith('mtg_')), JSON.stringify(result)).toHaveLength(1);
  expect(result.some(x => /room slot conflict/i.test(x)),JSON.stringify(result)).toBe(true);
  const route = '/meetings/' + result.find(x => x.startsWith('mtg_'));
  await page.evaluate(async () => {
    const { getFirebaseClient } = await import('/src/services/firebase/client.ts');
    await getFirebaseClient().auth.signOut();
  });
  await expect(page.locator('input[type=email]')).toBeVisible();
  await login(page, 'ordinary', route);
  await page.getByText('3. Agenda').click();
  await page.getByPlaceholder('Topic title...').fill('Member discussion');
  await page.getByText('Submit Suggestion').click();
  // Firestore can show a local snapshot before the write has been acknowledged.
  await expect(page.getByText('Agenda suggestion submitted for organizer review.', { exact: true })).toBeVisible();
  const suggestion = page.getByText(/Member discussion.*Suggested by/);
  await expect(suggestion).toBeVisible();
  await page.reload();
  await page.getByText('3. Agenda').click();
  await expect(suggestion).toBeVisible();
});

test('concurrent conversion yields one task; repeat remains blocked', async ({page}, info) => {
  await login(page, 'secretary');
  await expect(page.getByText('Winter Edition Newsletter Editorial Meeting').first()).toBeVisible();
  const outcomes = await page.evaluate(async () => {
    const api = await import('/src/services/functions/stage5d2cMeetingApi.ts');
    const convert = () => api.convertActionItemToTaskSpark({actionItem:{id:'act_seed_winter_1'}, actorName:'Secretary'});
    return (await Promise.allSettled([convert(),convert()])).map(r => r.status === 'fulfilled' ? r.value : String(r.reason));
  });
  expect(outcomes.filter(x => x === 'task_mtg_act_seed_winter_1'), JSON.stringify(outcomes)).toHaveLength((info.project.name === 'desktop' || process.env.SAMPRITI_BROWSER_SINGLE_PROJECT === 'true') ? 1 : 0);
  expect(outcomes.some(x => x.includes('already converted'))).toBe(true);
});

test('attendance release persists once and excludes previously credited members', async ({ page }, info) => {
  await login(page,'superadmin','/meetings/mtg_attendance_credits');
  await page.getByText('5. Attendance & Credits').click();
  if ((info.project.name === 'desktop' || process.env.SAMPRITI_BROWSER_SINGLE_PROJECT === 'true')) {
    await page.getByRole('button',{name:'Approve & Release Credits (1)'}).click();
    await expect(page.getByText(/Verified awards saved/)).toBeVisible();
  }
  await expect(page.getByRole('button',{name:'Approve & Release Credits (0)'})).toBeDisabled();
  await expect(page.getByText('Already awarded',{exact:false}).first()).toBeVisible();
});
