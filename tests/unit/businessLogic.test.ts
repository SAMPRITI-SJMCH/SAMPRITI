import { describe, expect, it } from 'vitest';
import { computeEffectiveEventStatus } from '@/services/db/events.repo';
import { validateAttachmentFile } from '@/services/storage/storage.service';
import { DEFAULT_CREDIT_POLICY, DEFAULT_PORTAL_CONFIG } from '@/services/db/admin.repo';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import {
  DEFAULT_PUBLISHED_CONFIG,
  createInitialDraftFromPublished,
  hydratePublishedConfig,
  validateConfigurationForPublish,
} from '@/config/defaultPortalConfig';
import { assertRoleStatusChangeAllowed } from '@/services/functions/governanceGuards';
import { APP_CONFIG } from '@/config/app.config';

describe('Phase 1 Security Defaults & Portal Configuration', () => {
  it('enforces invite_only as the default registrationMode', () => {
    expect(DEFAULT_PORTAL_CONFIG.registrationMode).toBe('invite_only');
  });

  it('defines deterministic secretary award cap and priority defaults', () => {
    expect(DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction).toBe(50);
    expect(DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction).toBeGreaterThan(0);
    expect(DEFAULT_CREDIT_POLICY.defaultUrgentPriorityCredits).toBe(
      DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction,
    );
  });

  it('includes enrollment_requests collection mapping', () => {
    expect(COLLECTIONS.ENROLLMENT_REQUESTS).toBe('enrollment_requests');
    expect(COLLECTIONS.MEMBERS).toBe('members');
    expect(COLLECTIONS.MEMBER_INVITES).toBe('member_invites');
  });
});

describe('Event Lifecycle Computation', () => {
  it('preserves manual status overrides regardless of timestamps', () => {
    const pastStart = new Date(Date.now() - 86_400_000).toISOString();
    const pastEnd = new Date(Date.now() - 3_600_000).toISOString();

    expect(
      computeEffectiveEventStatus({
        startAt: pastStart,
        endAt: pastEnd,
        status: 'ongoing',
        manualStatusOverride: true,
      }),
    ).toBe('ongoing');
  });

  it('computes upcoming, ongoing, and completed automatically', () => {
    const now = Date.now();
    expect(
      computeEffectiveEventStatus({
        startAt: new Date(now + 3_600_000).toISOString(),
        endAt: new Date(now + 7_200_000).toISOString(),
        status: 'upcoming',
        manualStatusOverride: false,
      }),
    ).toBe('upcoming');

    expect(
      computeEffectiveEventStatus({
        startAt: new Date(now - 3_600_000).toISOString(),
        endAt: new Date(now + 3_600_000).toISOString(),
        status: 'upcoming',
        manualStatusOverride: false,
      }),
    ).toBe('ongoing');

    expect(
      computeEffectiveEventStatus({
        startAt: new Date(now - 7_200_000).toISOString(),
        endAt: new Date(now - 3_600_000).toISOString(),
        status: 'ongoing',
        manualStatusOverride: false,
      }),
    ).toBe('completed');
  });
});

describe('Storage Upload Client Validation', () => {
  it('accepts valid PDF documents within size limits', () => {
    const validPdf = {
      name: 'manuscript.pdf',
      size: 1024 * 1024,
      type: 'application/pdf',
    } as File;

    expect(() => validateAttachmentFile(validPdf, false)).not.toThrow();
  });

  it('rejects empty files and disallowed executable MIME types', () => {
    const emptyFile = { name: 'empty.pdf', size: 0, type: 'application/pdf' } as File;
    expect(() => validateAttachmentFile(emptyFile, false)).toThrow(/empty/i);

    const exeFile = {
      name: 'payload.exe',
      size: 512,
      type: 'application/x-msdownload',
    } as File;
    expect(() => validateAttachmentFile(exeFile, false)).toThrow(/unsupported file type/i);
  });

  it('enforces stricter size and image-only rules for avatars', () => {
    const oversizedAvatar = {
      name: 'big.png',
      size: APP_CONFIG.maxAvatarSizeBytes + 1,
      type: 'image/png',
    } as File;
    expect(() => validateAttachmentFile(oversizedAvatar, true)).toThrow(/size limit/i);

    const pdfAsAvatar = {
      name: 'doc.pdf',
      size: 1024,
      type: 'application/pdf',
    } as File;
    expect(() => validateAttachmentFile(pdfAsAvatar, true)).toThrow(/unsupported image format/i);
  });
});

describe('Timestamp Normalization', () => {
  it('handles ISO strings and Timestamp-like objects', () => {
    expect(toIsoString('2026-01-01T00:00:00.000Z')).toBe('2026-01-01T00:00:00.000Z');
    const mockTs = { toDate: () => new Date('2026-06-15T12:00:00.000Z') };
    expect(toIsoString(mockTs)).toBe('2026-06-15T12:00:00.000Z');
    expect(toIsoString(null, 'fallback')).toBe('fallback');
  });
});

describe('Governance & Last Active Super Admin Guards', () => {
  it('blocks demoting or suspending the last active Super Admin', () => {
    expect(() =>
      assertRoleStatusChangeAllowed({
        callerRole: 'super_admin',
        currentRole: 'super_admin',
        currentStatus: 'active',
        nextRole: 'secretary',
        nextStatus: 'active',
        activeSuperAdminCount: 1,
      }),
    ).toThrow(/last active Super Admin/i);

    expect(() =>
      assertRoleStatusChangeAllowed({
        callerRole: 'super_admin',
        currentRole: 'super_admin',
        currentStatus: 'active',
        nextRole: 'super_admin',
        nextStatus: 'suspended',
        activeSuperAdminCount: 1,
      }),
    ).toThrow(/last active Super Admin/i);
  });

  it('allows stepping down when another active Super Admin exists and blocks non-Super-Admin callers', () => {
    expect(() =>
      assertRoleStatusChangeAllowed({
        callerRole: 'super_admin',
        currentRole: 'super_admin',
        currentStatus: 'active',
        nextRole: 'secretary',
        nextStatus: 'active',
        activeSuperAdminCount: 2,
      }),
    ).not.toThrow();

    expect(() =>
      assertRoleStatusChangeAllowed({
        callerRole: 'secretary',
        currentRole: 'member',
        currentStatus: 'active',
        nextRole: 'secretary',
        nextStatus: 'active',
        activeSuperAdminCount: 1,
      }),
    ).toThrow(/Only Super Admins/i);
  });
});

describe('Stage 2.1 Dynamic Configuration Engine & Preview/Validation Logic', () => {
  it('hydrates from legacy system_settings when unpublished and prefers config_published once live', () => {
    const prePublish = hydratePublishedConfig(null, {
      portalConfig: { academicCycle: '2025–2026', registrationMode: 'open' },
      creditPolicy: { secretaryMaxAwardPerAction: 75 },
    });
    expect(prePublish.session.academicCycle).toBe('2025–2026');
    expect(prePublish.session.registrationMode).toBe('open');
    expect(prePublish.workflowAndCredits.secretaryMaxAwardPerAction).toBe(75);

    const postPublish = hydratePublishedConfig(
      {
        ...DEFAULT_PUBLISHED_CONFIG,
        publishedVersionNumber: 2,
        branding: { ...DEFAULT_PUBLISHED_CONFIG.branding, societyName: 'SAMPRITI 2.0' },
        session: { ...DEFAULT_PUBLISHED_CONFIG.session, academicCycle: '2027–2028', registrationMode: 'invite_only' },
      },
      { portalConfig: { academicCycle: '2025–2026', registrationMode: 'open' } },
    );
    expect(postPublish.branding.societyName).toBe('SAMPRITI 2.0');
    expect(postPublish.session.academicCycle).toBe('2027–2028');
    expect(postPublish.session.registrationMode).toBe('invite_only');
  });

  it('validates branding, URLs, security bounds, and admin lockout guards before publishing', () => {
    expect(() => validateConfigurationForPublish(DEFAULT_PUBLISHED_CONFIG)).not.toThrow();

    const badColor = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    badColor.branding = {
      ...badColor.branding,
      theme: { ...badColor.branding.theme, primaryColor: 'red' },
    };
    expect(() => validateConfigurationForPublish(badColor)).toThrow(/hex color/i);

    const badUrl = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    badUrl.branding = { ...badUrl.branding, logoUrl: 'javascript:alert(1)' };
    expect(() => validateConfigurationForPublish(badUrl)).toThrow(/https:\/\//i);

    const overCap = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    overCap.workflowAndCredits = { ...overCap.workflowAndCredits, secretaryMaxAwardPerAction: 5000 };
    expect(() => validateConfigurationForPublish(overCap)).toThrow(/0 and 1000/i);

    const hiddenAdmin = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    hiddenAdmin.navigation = {
      items: hiddenAdmin.navigation.items.map((i) =>
        i.moduleKey === 'admin' ? { ...i, visible: false } : i,
      ),
    };
    expect(() => validateConfigurationForPublish(hiddenAdmin)).toThrow(/Essential module/i);

    const hiddenMembers = createInitialDraftFromPublished(DEFAULT_PUBLISHED_CONFIG);
    hiddenMembers.navigation = {
      items: hiddenMembers.navigation.items.map((i) =>
        i.moduleKey === 'members' ? { ...i, visible: false } : i,
      ),
    };
    expect(() => validateConfigurationForPublish(hiddenMembers)).toThrow(/Essential module/i);
  });
});
