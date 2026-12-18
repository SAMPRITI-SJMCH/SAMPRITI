import { expect } from '@playwright/test';
import { login, test } from './accounts';

test('failed room reschedule preserves original confirmed reservation', async ({ page }, info) => {
  if (info.project.name !== 'desktop') return;
  await login(page, 'secretary');
  await expect(page.getByText('Winter Edition Newsletter Editorial Meeting').first()).toBeVisible();

  const res = await page.evaluate(async () => {
    const api = await import('/src/services/functions/stage5d2cMeetingApi.ts');

    const base = {
      purpose: 'Reschedule Atomicity',
      mode: 'schedule' as const,
      format: 'physical' as const,
      roomId: 'test-resched-room',
      venueName: 'Test Reschedule Room',
      visibility: 'all_members' as const,
      timezone: 'Asia/Kolkata',
      audienceType: 'entire_society' as const,
      invitedUids: [],
      requiredUids: [],
      optionalUids: [],
      teamIds: [],
      categoryId: 'general',
      categoryLabel: 'General',
      agendaItems: [],
      minutesApprovalMode: 'secretary_only' as const,
      attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
      allowedAttendanceMethods: ['manual' as const],
      organizerName: 'Secretary',
    };

    const mA = await api.createOrProposeMeetingSpark({
      ...base,
      title: 'Room Resched A',
      startAt: '2031-02-01T10:00:00Z',
      endAt: '2031-02-01T11:00:00Z',
    });
    const mB = await api.createOrProposeMeetingSpark({
      ...base,
      title: 'Room Resched B',
      startAt: '2031-02-01T12:00:00Z',
      endAt: '2031-02-01T13:00:00Z',
    });

    let conflictError = '';
    try {
      await api.transitionMeetingLifecycleSpark({
        meetingId: mB.id,
        nextStatus: 'scheduled',
        rescheduleStartAt: '2031-02-01T10:00:00Z',
        rescheduleEndAt: '2031-02-01T11:00:00Z',
        rescheduleRoomId: 'test-resched-room',
        rescheduleVenueName: 'Test Reschedule Room',
        actorName: 'Secretary',
      });
    } catch (err) {
      conflictError = err instanceof Error ? err.message : String(err);
    }

    let origSlotStillLocked = '';
    try {
      await api.createOrProposeMeetingSpark({
        ...base,
        title: 'Room Resched C',
        startAt: '2031-02-01T12:00:00Z',
        endAt: '2031-02-01T13:00:00Z',
      });
    } catch (err) {
      origSlotStillLocked = err instanceof Error ? err.message : String(err);
    }

    return {
      mAId: mA.id,
      mBId: mB.id,
      conflictError,
      origSlotStillLocked,
    };
  });

  expect(res.conflictError).toMatch(/conflict/i);
  expect(res.origSlotStillLocked).toMatch(/conflict/i);
});

test('minutes debounced autosave, concurrent editor conflict, and reload draft recovery', async ({ page }, info) => {
  if (info.project.name !== 'desktop') return;
  await login(page, 'secretary');
  await expect(page.getByText('Winter Edition Newsletter Editorial Meeting').first()).toBeVisible();

  const created = await page.evaluate(async () => {
    const api = await import('/src/services/functions/stage5d2cMeetingApi.ts');
    return api.createOrProposeMeetingSpark({
      title: 'Minutes Autosave & Conflict Test',
      purpose: 'Verify autosave, conflict UI, and reload recovery',
      mode: 'schedule',
      format: 'online',
      venueName: 'Online',
      visibility: 'all_members',
      startAt: '2031-03-01T10:00:00Z',
      endAt: '2031-03-01T11:00:00Z',
      timezone: 'Asia/Kolkata',
      audienceType: 'entire_society',
      invitedUids: [],
      requiredUids: [],
      optionalUids: [],
      teamIds: [],
      categoryId: 'general',
      categoryLabel: 'General',
      agendaItems: [],
      minutesApprovalMode: 'secretary_only',
      attendanceCreditPolicy: { enabled: false, maxCredits: 10 },
      allowedAttendanceMethods: ['manual'],
      organizerName: 'Secretary',
    });
  });

  await page.goto(`/meetings/${created.id}`);
  await page.getByText('6. Minutes & Approval').click();

  const summaryBox = page.locator('textarea').first();
  await expect(summaryBox).toBeVisible();
  await summaryBox.fill('Autosaved Initial Summary');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await expect(page.getByText(/Saved /)).toBeVisible({ timeout: 10000 });

  // Local edits while another editor advances revisionToken externally
  const localUnsaved = 'Local Unsaved Summary';
  await summaryBox.fill(localUnsaved);
  await expect(page.getByText('Unsaved changes')).toBeVisible();

  await page.evaluate(async (mtgId) => {
    const api = await import('/src/services/functions/stage5d2cMeetingApi.ts');
    const repo = await import('/src/services/db/meetings.repo.ts');
    const pageRes = await repo.fetchMeetingsPage(25);
    const mtg = pageRes.items.find((m) => m.id === mtgId);
    if (!mtg) throw new Error('Meeting not found');
    await api.saveMeetingMinutesDraftSpark({
      meeting: mtg,
      existingMinutes: null,
      expectedRevisionToken: 1,
      summary: 'Remote Editor Saved Summary',
      discussionNotes: '',
      decisionsTaken: '',
      deferredMatters: '',
      nextMeetingNotes: '',
      submitForReview: false,
      actorName: 'Remote Editor',
    });
  }, created.id);

  await expect(page.getByText(/Concurrent Editor Conflict/)).toBeVisible({ timeout: 10000 });
  await expect(summaryBox).toHaveValue(localUnsaved);
  await page.getByRole('button', { name: 'Reload Latest Version' }).click();
  await expect(summaryBox).toHaveValue('Remote Editor Saved Summary');

  // Test sessionStorage draft recovery across reload
  await summaryBox.fill('Interrupted Draft Recovery Test');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.reload();
  await page.getByText('6. Minutes & Approval').click();
  await expect(page.getByText(/Unsaved local draft/)).toBeVisible();
  await page.getByRole('button', { name: 'Recover Draft' }).click();
  await expect(summaryBox).toHaveValue('Interrupted Draft Recovery Test');
});

test('backup centre includes projects, meetings, and calendar categories and excludes private notes', async ({ page }) => {
  await login(page, 'superadmin', '/admin/system');
  await page.getByRole('button', { name: 'Backup Centre' }).click();
  await expect(page.getByText('Projects, Milestones, Templates & Updates')).toBeVisible();
  await expect(page.getByText('Meetings, Attendance, Minutes & Rooms')).toBeVisible();
  await expect(page.getByText('Calendar Events, Announcements & Acknowledgements')).toBeVisible();

  const exportCheck = await page.evaluate(async () => {
    const { stage26Api } = await import('/src/services/functions/stage26Api.ts');
    const { bundle } = await stage26Api.exportSocietyBackup({
      categories: ['meetings_governance', 'projects_planning', 'calendar_communications'],
      format: 'json',
      includePrivateContacts: false,
      notes: 'Phase 5D.2C.2 verification',
    });
    return {
      included: bundle.manifest.includedCollections,
      excluded: bundle.manifest.excludedData,
      meetingsCount: (bundle.data.meetings || []).length,
    };
  });

  expect(exportCheck.included).toEqual(
    expect.arrayContaining(['meetings', 'projects', 'calendar_events', 'announcement_acknowledgements']),
  );
  expect(exportCheck.included).not.toContain('meeting_qr_challenges');
  expect(exportCheck.included).not.toContain('personal_reminders');
  expect(exportCheck.meetingsCount).toBeGreaterThan(0);
});
