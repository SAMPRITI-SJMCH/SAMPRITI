import { describe, expect, it } from 'vitest';
import { computeEffectiveEventStatus } from '@/services/db/events.repo';
import {
  evaluateReviewAttentionStatus,
  evaluateTaskDeadlineStatus,
  getCalendarDayNumber,
  getTimeAppropriateGreeting,
  isValidTimezone,
} from '@/utils/deadlineEngine';
import {
  buildMyDayFeed,
  canCallerReviewSubmission,
  canCallerReviewTask,
  computePersonalWorkspaceStats,
  getPendingReviewSubmissionsForCaller,
  hasAnyReviewResponsibility,
  resolvePreferredDisplayName,
} from '@/utils/workspaceHelpers';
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
import {
  computeRolloverPreflight,
  computeSessionLeaderboard,
  doesRecordBelongToSession,
} from '@/services/db/sessions.repo';
import { formatAuditLogEntry } from '@/utils/auditFormatter';
import {
  emptyPermissionMap,
  getBuiltinTierPermissions,
  previewCustomRolePermissions,
  resolveEffectivePermissions,
} from '@/config/permissionCatalog';
import {
  BUILTIN_WORKFLOW_TEMPLATES,
  canUserReviewStage,
  validateWorkflowDefinition,
  withWorkflowRuleIndex,
} from '@/config/defaultWorkflows';
import {
  buildAnnouncementComplianceCsv,
  buildDerivedNotifications,
  buildDeterministicNotificationDocId,
  buildPersonalizedActivityFeed,
  diffNewMentionUids,
  extractMentionedUidsFromBody,
  getChronologicalBucket,
  getEligibleMentionMembers,
  groupNotificationsChronologically,
  isAnnouncementVisibleToMember,
  notificationMatchesPreferences,
  sanitizeInternalRoute,
  sanitizeMeetingUrl,
} from '@/utils/notificationEngine';
import {
  MAX_RECURRENCE_EXPANSION,
  buildDerivedCalendarNotifications,
  buildIcsExport,
  deriveUnifiedCalendarItems,
  detectScheduleConflicts,
  expandRecurringOccurrences,
  filterUnifiedCalendarItems,
} from '@/utils/calendarEngine';
import { DEFAULT_CALENDAR_CONFIG } from '@/config/defaultPortalConfig';
import {
  applyMinutesApprovalDecision,
  buildInitialApprovalSlots,
  computeAgendaDurationSummary,
  computeAttendanceCreditPreview,
  computeDeterministicRoomSlots,
  deriveMeetingCalendarItems,
  formatMeetingReference,
  isValidMeetingTransition,
  sanitizeCsvCell,
} from '@/utils/meetingEngine';
import {
  STARTER_EVENT_TEMPLATES,
  STARTER_JUDGING_RUBRICS,
  buildEventRoundRulesMap,
  buildPublicEventProjection,
  computeMaxEventAwardCredits,
  computeOverallCompetitionRankings,
  computeRoundRankings,
  computeWeightedJudgeScore,
  validateJudgingRubric,
} from '@/config/competitionEngine';
import {
  buildPublicResultProjection,
  buildSitemapUrls,
  containsUnsafeMarkup,
  isSafeCmsUrl,
  validateWebsiteForPublish,
} from '@/config/websiteEngine';
import {
  WEBSITE_PAGE_TEMPLATES,
  createInitialWebsiteDraft,
  createStarterPageFromSpec,
} from '@/config/websiteTemplates';
import { getBuiltinTierPermissions } from '@/config/permissionCatalog';
import {
  FORM_FIELD_TYPE_CATALOG,
  STARTER_FORM_TEMPLATES,
  exportResponsesToCsv,
  validateFormSchema,
  validateFormSubmission,
} from '@/config/formEngine';
import { APP_CONFIG } from '@/config/app.config';
import { BUILTIN_PROJECT_TEMPLATES } from '@/config/defaultProjectTemplates';
import {
  buildProjectAggregateSummary,
  computeProjectProgress,
  isTaskDependencyBlocked,
  remapCompletedObjectiveIndices,
  validateTaskDependencies,
} from '@/services/db/projects.repo';
import { computeMemberTaskMetrics } from '@/services/db/tasks.repo';
import { formatDisplayDate } from '@/utils/dateFormat';
import { formatFriendlyError } from '@/utils/errorMessages';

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

describe('Stage 2.2 Academic Sessions, Archives & Rollover Calculations', () => {
  it('maps pre-Stage-2.2 legacy records to the baseline active session cleanly', () => {
    expect(doesRecordBelongToSession(undefined, '2026-2027', '2026-2027')).toBe(true);
    expect(doesRecordBelongToSession(undefined, '2025-2026', '2026-2027')).toBe(false);
    expect(doesRecordBelongToSession('2025-2026', '2025-2026', '2026-2027')).toBe(true);
    expect(doesRecordBelongToSession('2025-2026', 'all', '2026-2027')).toBe(true);
  });

  it('computes session credits separately while preserving lifetime member totals intact', () => {
    const members = [
      {
        uid: 'u1',
        name: 'Dr. A. Patnaik',
        email: 'a@example.org',
        role: 'super_admin' as const,
        designation: 'Chief Editor',
        joinedAt: '2025-07-01',
        status: 'active' as const,
        stats: { totalCredits: 120, completedTasks: 3, pendingTasks: 0, overdueTasks: 0, completionRate: 100, eventsParticipated: 2 },
        achievements: [],
        updatedAt: 'now',
      },
      {
        uid: 'u2',
        name: 'S. Dash',
        email: 'b@example.org',
        role: 'member' as const,
        designation: 'Editorial Member',
        joinedAt: '2026-07-01',
        status: 'active' as const,
        stats: { totalCredits: 40, completedTasks: 1, pendingTasks: 1, overdueTasks: 0, completionRate: 50, eventsParticipated: 1 },
        achievements: [],
        updatedAt: 'now',
      },
    ];
    const txs = [
      { id: 't1', memberUid: 'u1', type: 'task_reward' as const, amount: 85, reason: 'Archived work', issuedByUid: 'u1', issuedByRole: 'super_admin' as const, sessionId: '2025-2026', createdAt: '2025-11-01' },
      { id: 't2', memberUid: 'u1', type: 'task_reward' as const, amount: 35, reason: 'Active term', issuedByUid: 'u1', issuedByRole: 'super_admin' as const, sessionId: '2026-2027', createdAt: '2026-08-01' },
      { id: 't3', memberUid: 'u2', type: 'event_contribution' as const, amount: 40, reason: 'Active symposium', issuedByUid: 'u1', issuedByRole: 'super_admin' as const, sessionId: '2026-2027', createdAt: '2026-08-05' },
    ];
    const tasks = [
      {
        id: 'task1',
        title: 'Proofing',
        description: 'Check refs',
        assignedTo: ['u2'],
        createdByUid: 'u1',
        priority: 'medium' as const,
        deadline: '2026-09-01',
        creditValue: 25,
        attachments: [],
        assigneeStates: { u2: { uid: 'u2', status: 'in_progress' as const, updatedAt: 'now', creditsAwarded: 0, history: [] } },
        sessionId: '2026-2027',
        createdAt: 'now',
        updatedAt: 'now',
      },
    ];

    const ranked = computeSessionLeaderboard({
      members,
      creditTransactions: txs,
      tasks,
      sessionId: '2026-2027',
      legacyBaselineSessionId: '2026-2027',
    });

    expect(ranked[0].uid).toBe('u2');
    expect(ranked[0].sessionCredits).toBe(40);
    expect(ranked[1].uid).toBe('u1');
    expect(ranked[1].sessionCredits).toBe(35);
    // Lifetime totals remain untouched
    expect(ranked[1].lifetimeCredits).toBe(120);

    const preflight = computeRolloverPreflight({
      closingSessionId: '2026-2027',
      legacyBaselineSessionId: '2026-2027',
      events: [],
      tasks,
      creditTransactions: txs,
      announcements: [],
    });
    expect(preflight.unfinishedTasks).toHaveLength(1);
    expect(preflight.totalSessionCredits).toBe(75);
  });

  it('formats human-readable audit log entries across governance and rollover actions', () => {
    const formatted = formatAuditLogEntry({
      id: 'log1',
      actorUid: 'admin1',
      actorEmail: 'admin@example.org',
      actorRole: 'super_admin',
      action: 'session.annual_rollover_completed',
      targetType: 'session',
      targetId: '2027-2028',
      details: {
        closingSessionId: '2026-2027',
        nextSessionId: '2027-2028',
        totalSessionCreditsPreserved: 145,
      },
      createdAt: '2027-07-01T00:00:00Z',
    });
    expect(formatted.headline).toContain('Annual Session Rollover');
    expect(formatted.description).toContain('145 session credits preserved');
  });
});

describe('Stage 2.3 Dynamic Roles, Granular Permissions & Constrained Workflow Engine', () => {
  it('resolves custom role permissions, honors immediate archival revocation, and excludes reserved permissions', () => {
    const leadRole = {
      id: 'proofreading_lead',
      name: 'Proofreading Lead',
      description: 'Reviews submissions',
      badgeColor: 'indigo' as const,
      status: 'active' as const,
      permissions: {
        'submissions.review': true,
        'website.manage_reserved': true, // Must never activate reserved Stage 2.4 permissions
      },
      createdByUid: 'admin1',
      createdAt: 'now',
      updatedAt: 'now',
    };

    const preview = previewCustomRolePermissions(leadRole);
    expect(preview['submissions.review']).toBe(true);
    expect(preview['events.manage']).toBe(false);
    expect(preview['website.manage_reserved']).toBe(false);

    const activeMember = {
      role: 'member' as const,
      status: 'active' as const,
      customRoleId: 'proofreading_lead',
    };
    const resolved = resolveEffectivePermissions(activeMember, [leadRole]);
    expect(resolved['submissions.review']).toBe(true);
    expect(resolved['tasks.manage']).toBe(false);

    // Archiving custom role immediately revokes all permissions even before member doc updates
    const archivedRole = { ...leadRole, status: 'archived' as const };
    const afterArchive = resolveEffectivePermissions(activeMember, [archivedRole]);
    expect(afterArchive).toEqual(getBuiltinTierPermissions('member'));
  });

  it('validates all 6 built-in workflow templates and rejects dead ends, missing start, and bad credit triggers', () => {
    expect(BUILTIN_WORKFLOW_TEMPLATES).toHaveLength(6);
    for (const preset of BUILTIN_WORKFLOW_TEMPLATES) {
      const check = validateWorkflowDefinition(preset.definition);
      expect(check.valid).toBe(true);
    }

    const broken = structuredClone(BUILTIN_WORKFLOW_TEMPLATES[0].definition);
    broken.transitions = broken.transitions.filter((t) => t.fromStageId !== 'in_progress');
    const deadEndResult = validateWorkflowDefinition(broken);
    expect(deadEndResult.valid).toBe(false);
    expect(deadEndResult.errors.some((e) => /dead end/i.test(e))).toBe(true);

    const noStart = structuredClone(BUILTIN_WORKFLOW_TEMPLATES[0].definition);
    noStart.stages = noStart.stages.map((s) => (s.kind === 'start' ? { ...s, kind: 'work' } : s));
    expect(validateWorkflowDefinition(noStart).valid).toBe(false);
  });

  it('enforces reviewer isolation and prevents self-approval via workflow stage rules', () => {
    const stage = BUILTIN_WORKFLOW_TEMPLATES[1].definition.stages.find((s) => s.kind === 'approved')!;
    const selfAttempt = canUserReviewStage({
      stage,
      callerRole: 'secretary',
      canReviewPermission: true,
      callerUid: 'u1',
      targetMemberUid: 'u1',
    });
    expect(selfAttempt.allowed).toBe(false);
    expect(selfAttempt.reason).toMatch(/Self-approval/i);

    const peerCustomAttempt = canUserReviewStage({
      stage: { ...stage, reviewerCustomRoleIds: ['proofreading_lead'] },
      callerRole: 'member',
      callerCustomRoleId: 'proofreading_lead',
      canReviewPermission: true,
      callerUid: 'reviewer_uid',
      targetMemberUid: 'author_uid',
    });
    expect(peerCustomAttempt.allowed).toBe(true);
  });

  it('builds deterministic ruleIndex maps encoding transitions, notes rules, and custom reviewer allowlists', () => {
    const base = structuredClone(BUILTIN_WORKFLOW_TEMPLATES[3].definition); // Photography
    const edited = {
      ...base,
      stages: base.stages.map((s) =>
        s.kind === 'review' || s.kind === 'approved'
          ? { ...s, reviewerTiers: ['super_admin' as const], reviewerCustomRoleIds: ['photo_curator'] }
          : s,
      ),
      transitions: base.transitions.filter(
        (tr) => !(tr.fromStageId === 'submitted' && tr.toStageId === 'approved'),
      ),
    };
    const indexed = withWorkflowRuleIndex(edited);
    expect(indexed.ruleIndex?.allowedTransitions['submitted->under_review']).toBe('reviewer');
    expect(indexed.ruleIndex?.allowedTransitions['submitted->approved']).toBeUndefined();
    expect(indexed.ruleIndex?.secretaryAllowedDecisions.approved).toBe(false);
    expect(indexed.ruleIndex?.customRoleAllowedByDecision.approved.photo_curator).toBe(true);
    expect(indexed.ruleIndex?.customRoleAllowedByDecision.approved.proofreading_lead).toBeUndefined();
    expect(indexed.ruleIndex?.requireNotesDecisions.revision_required).toBe(true);
    expect(indexed.ruleIndex?.allowCreditAward).toBe(true);
  });
});

describe('Stage 2.4 Universal Competitions, Dynamic Forms & Deterministic Scoring', () => {
  it('provides 7 starter event templates, 12 form field types, and validates form schemas cleanly', () => {
    expect(STARTER_EVENT_TEMPLATES).toHaveLength(7);
    expect(FORM_FIELD_TYPE_CATALOG).toHaveLength(12);
    expect(STARTER_FORM_TEMPLATES.map((f) => f.purpose)).toEqual([
      'registration',
      'submission',
      'feedback',
      'attendance',
      'judging',
    ]);

    for (const form of STARTER_FORM_TEMPLATES) {
      expect(validateFormSchema(form.schema).valid).toBe(true);
    }

    const scriptBad = structuredClone(STARTER_FORM_TEMPLATES[0].schema);
    scriptBad.fields[0].label = '<script>alert(1)</script>';
    expect(validateFormSchema(scriptBad).valid).toBe(false);
  });

  it('validates dynamic form submissions and neutralizes CSV formula injection in exports', () => {
    const schema = STARTER_FORM_TEMPLATES[2].schema; // feedback form with number 1..10 & choice
    const invalid = validateFormSubmission(schema, { rating: 25, quality: '' });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.rating).toMatch(/Maximum value is 10/i);

    const valid = validateFormSubmission(schema, { rating: 9, quality: 'Highly Relevant', comments: '=1+1' });
    expect(valid.valid).toBe(true);

    const csv = exportResponsesToCsv(schema.fields, [
      {
        id: 'r1',
        formId: 'f1',
        formTitle: 'Feedback',
        formVersionId: 'f1_v0001',
        formVersionNumber: 1,
        purpose: 'feedback',
        respondentUid: 'u1',
        respondentName: 'S. Dash',
        answers: { rating: 9, quality: 'Highly Relevant', comments: '=CMD("calc")' },
        createdAt: '2026-08-01T10:00:00.000Z',
      },
    ]);
    expect(csv).toContain(`"'=CMD(""calc"")"`);
  });

  it('computes deterministic weighted scores, breaks ties fairly, and calculates multi-round overall winners', () => {
    const rubric = STARTER_JUDGING_RUBRICS[0].definition;
    expect(validateJudgingRubric(rubric).valid).toBe(true);

    const scoreA = computeWeightedJudgeScore(rubric, {
      originality: 25, // 30% -> 30
      structure: 20,   // 25% -> 20
      expression: 25,  // 30% -> 30
      formatting: 20,  // 15% -> 12
    });
    expect(scoreA.rawTotal).toBe(90);
    expect(scoreA.weightedTotal).toBe(92);

    const round = {
      ...STARTER_EVENT_TEMPLATES[0].definition.defaultRounds[0],
      assignedJudgeUids: ['j1', 'j2'],
      rubricSnapshot: rubric,
      tieBreakerMethod: 'highest_weighted_criterion' as const,
      qualificationThreshold: 70,
    };

    const entries = [
      {
        id: 'e1',
        eventId: 'ev1',
        roundId: round.id,
        roundName: round.name,
        entryCode: 'ENT-R1-101',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry #ENT-R1-101',
        registrationType: 'individual' as const,
        submissionTitle: 'Essay One',
        submissionSummary: 'Body',
        externalLinks: [],
        attachments: [],
        assignedJudgeUids: ['j1', 'j2'],
        qualificationStatus: 'submitted' as const,
        submittedAt: '2026-08-01T10:00:00.000Z',
        updatedAt: '2026-08-01T10:00:00.000Z',
      },
      {
        id: 'e2',
        eventId: 'ev1',
        roundId: round.id,
        roundName: round.name,
        entryCode: 'ENT-R1-102',
        anonymousJudging: true,
        displayLabel: 'Anonymous Entry #ENT-R1-102',
        registrationType: 'individual' as const,
        submissionTitle: 'Essay Two',
        submissionSummary: 'Body',
        externalLinks: [],
        attachments: [],
        assignedJudgeUids: ['j1', 'j2'],
        qualificationStatus: 'submitted' as const,
        submittedAt: '2026-08-01T11:00:00.000Z',
        updatedAt: '2026-08-01T11:00:00.000Z',
      },
    ];

    // Tie on total weightedTotal = 85, broken by originality criterion (24 vs 20)
    const scores = [
      {
        id: 's1', eventId: 'ev1', roundId: round.id, entryId: 'e1', entryCode: 'ENT-R1-101',
        judgeUid: 'j1', judgeName: 'J1', rubricId: 'r1', rubricVersionId: 'r1_v1', rubricVersionNumber: 1,
        criteriaScores: { originality: 20, structure: 25, expression: 20, formatting: 20 },
        rawTotal: 85, weightedTotal: 85, status: 'submitted' as const, submittedAt: 't', updatedAt: 't', history: [],
      },
      {
        id: 's2', eventId: 'ev1', roundId: round.id, entryId: 'e2', entryCode: 'ENT-R1-102',
        judgeUid: 'j1', judgeName: 'J1', rubricId: 'r1', rubricVersionId: 'r1_v1', rubricVersionNumber: 1,
        criteriaScores: { originality: 24, structure: 21, expression: 20, formatting: 20 },
        rawTotal: 85, weightedTotal: 85, status: 'submitted' as const, submittedAt: 't', updatedAt: 't', history: [],
      },
    ];

    const rankings = computeRoundRankings({ entries, scores, round });
    expect(rankings[0].entryId).toBe('e2');
    expect(rankings[0].rank).toBe(1);
    expect(rankings[1].entryId).toBe('e1');
    expect(rankings[1].tieBrokenBy).toBe('highest_weighted_criterion');

    const overall = computeOverallCompetitionRankings([
      {
        id: 'ev1__r1', eventId: 'ev1', eventTitle: 'Essay', roundId: round.id, scope: 'round',
        status: 'published', rows: rankings, winnerEntryIds: ['e2'], runnerUpEntryIds: ['e1'], thirdPlaceEntryIds: [],
        correctionVersion: 0, correctionHistory: [], createdByUid: 'admin1', createdAt: 't', updatedAt: 't',
      },
    ]);
    expect(overall.winnerEntryIds).toEqual(['e2']);
    expect(overall.runnerUpEntryIds).toEqual(['e1']);
  });

  it('projects non-PII public_events safely with publicRegistrationEnabled disabled and populates assignedJudgeList', () => {
    const roundRules = buildEventRoundRulesMap([
      {
        ...STARTER_EVENT_TEMPLATES[0].definition.defaultRounds[0],
        assignedJudgeUids: ['j1', 'j2'],
      },
    ]);
    expect(roundRules.round_1.assignedJudgeList).toEqual(['j1', 'j2']);
    expect(roundRules.round_1.assignedJudges).toEqual({ j1: true, j2: true });

    const projection = buildPublicEventProjection({
      id: 'pub_1',
      title: 'Annual Symposium',
      description: 'Public event details',
      category: 'symposium',
      venue: 'Main Auditorium',
      format: 'hybrid',
      meetingLink: 'https://meet.internal.local/private',
      visibility: 'public',
      publicationStatus: 'published',
      isCompetition: true,
      participationMode: 'individual',
      status: 'upcoming',
      startAt: '2026-09-01T10:00:00.000Z',
      endAt: '2026-09-01T16:00:00.000Z',
      organizerUids: ['admin_secret_uid'],
      roundRules,
      schedule: [],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: 'admin_secret_uid',
      createdAt: '2026-08-01T00:00:00.000Z',
      updatedAt: '2026-08-01T00:00:00.000Z',
    });

    const asRecord = projection as unknown as Record<string, unknown>;
    expect(projection.publicRegistrationEnabled).toBe(false);
    expect(asRecord.meetingLink).toBeUndefined();
    expect(asRecord.organizerUids).toBeUndefined();
    expect(asRecord.roundRules).toBeUndefined();
    expect(computeMaxEventAwardCredits({ winnerCredits: 40, participationCredits: 10 })).toBe(40);
  });
});

describe('Stage 2.5 Website CMS Permissions, Validation & Safe Projections', () => {
  it('separates website editing permissions from cms.publish and revokes immediately upon archival', () => {
    const secPerms = getBuiltinTierPermissions('secretary');
    expect(secPerms['cms.content.edit']).toBe(true);
    expect(secPerms['cms.pages.manage']).toBe(true);
    expect(secPerms['cms.media.manage']).toBe(true);
    expect(secPerms['cms.publish']).toBe(false);
    expect(secPerms['website.manage_reserved']).toBe(false);

    const adminPerms = getBuiltinTierPermissions('super_admin');
    expect(adminPerms['cms.publish']).toBe(true);

    const editorRole = {
      id: 'web_editor',
      name: 'Website Content Editor',
      description: 'Edits drafts & pages without release publishing',
      badgeColor: 'indigo' as const,
      status: 'active' as const,
      permissions: { 'cms.content.edit': true, 'cms.pages.manage': true, 'cms.publish': false },
      createdByUid: 'admin1',
      createdAt: 'now',
      updatedAt: 'now',
    };
    const resolvedEditor = resolveEffectivePermissions(
      { role: 'member', status: 'active', customRoleId: 'web_editor' },
      [editorRole],
    );
    expect(resolvedEditor['cms.content.edit']).toBe(true);
    expect(resolvedEditor['cms.publish']).toBe(false);

    const archivedRevoked = resolveEffectivePermissions(
      { role: 'member', status: 'active', customRoleId: 'web_editor' },
      [{ ...editorRole, status: 'archived' }],
    );
    expect(archivedRevoked['cms.content.edit']).toBe(false);
  });

  it('rejects unsafe URLs/markup, broken nav slugs & archived media during publish validation', () => {
    expect(isSafeCmsUrl('https://sampriti.live/assets/logo.png', false)).toBe(true);
    expect(isSafeCmsUrl('/publications', false)).toBe(true);
    expect(isSafeCmsUrl('javascript:alert(1)', false)).toBe(false);
    expect(isSafeCmsUrl('data:text/html,<script>alert(1)</script>', false)).toBe(false);
    expect(containsUnsafeMarkup({ text: '<iframe src="https://evil"></iframe>' })).toBe(true);

    const draft = createInitialWebsiteDraft('admin1', 'Dr. Patnaik');
    const homePage = createStarterPageFromSpec(WEBSITE_PAGE_TEMPLATES[0], 'page_home', 1, 'admin1');
    const validReport = validateWebsiteForPublish({
      draft: { ...draft, navigation: [draft.navigation[0]] },
      pages: [homePage],
      mediaAssets: [],
    });
    expect(validReport.valid).toBe(true);

    const brokenNavReport = validateWebsiteForPublish({
      draft, // references page_about etc. not present in pages[]
      pages: [homePage],
      mediaAssets: [],
    });
    expect(brokenNavReport.valid).toBe(false);
    expect(brokenNavReport.errors.some((e) => /archived or missing page/i.test(e))).toBe(true);
  });

  it('forbids projecting unpublished draft competition rankings and builds valid sitemap URLs', () => {
    expect(() =>
      buildPublicResultProjection({
        actorUid: 'admin1',
        result: {
          id: 'ev1__overall',
          eventId: 'ev1',
          eventTitle: 'Essay Contest',
          scope: 'overall',
          status: 'draft',
          rows: [],
          winnerEntryIds: [],
          runnerUpEntryIds: [],
          thirdPlaceEntryIds: [],
          correctionVersion: 0,
          correctionHistory: [],
          createdByUid: 'admin1',
          createdAt: 'now',
          updatedAt: 'now',
        },
      }),
    ).toThrow(/explicitly published/i);

    const urls = buildSitemapUrls(
      {
        sitemapEntries: [
          { pageId: 'p1', slug: 'home', title: 'Home', isHomepage: true, noIndex: false, updatedAt: 'now' },
          { pageId: 'p2', slug: 'publications', title: 'Pubs', isHomepage: false, noIndex: false, updatedAt: 'now' },
          { pageId: 'p3', slug: 'internal-notes', title: 'Hidden', isHomepage: false, noIndex: true, updatedAt: 'now' },
        ],
      },
      'https://sampriti.live/',
    );
    expect(urls).toEqual(['https://sampriti.live/', 'https://sampriti.live/publications']);
  });

  it('supports all Phase 5B institutional designations independently from security authority and hydrates legacy lists', () => {
    const expected = [
      'Secretary',
      'Assistant Secretary',
      'Core Member',
      'Team Leader',
      'Editor',
      'Reviewer',
      'Editorial Lead',
      'Research Lead',
      'Event Lead',
      'Technical Lead',
      'General Society Member',
    ];
    for (const label of expected) {
      expect(DEFAULT_PUBLISHED_CONFIG.taxonomy.defaultDesignations).toContain(label);
    }
    expect(DEFAULT_PUBLISHED_CONFIG.taxonomy.defaultDesignations).not.toContain('Faculty Advisor / Super Admin');
    expect(DEFAULT_PUBLISHED_CONFIG.taxonomy.defaultDesignations).not.toContain('Secretary / Super Admin');

    const hydratedLegacy = hydratePublishedConfig({
      taxonomy: {
        eventCategories: [],
        announcementCategories: [],
        defaultVenues: [],
        defaultDesignations: ['Core Member', 'Team Leader', 'Editor', 'Reviewer'],
      },
    });
    expect(hydratedLegacy.taxonomy.designationItems?.map((d) => d.label)).toEqual([
      'Core Member',
      'Team Leader',
      'Editor',
      'Reviewer',
    ]);

    const hydratedWithArchived = hydratePublishedConfig({
      taxonomy: {
        eventCategories: [],
        announcementCategories: [],
        defaultVenues: [],
        defaultDesignations: ['Archived Old Title', 'Team Leader', 'Editor'],
        designationItems: [
          { id: 'old', label: 'Archived Old Title', status: 'archived', sortOrder: 1 },
          { id: 'tl', label: 'Team Leader', status: 'active', sortOrder: 2 },
          { id: 'ed', label: 'Editor', status: 'active', sortOrder: 3 },
        ],
      },
    });
    expect(hydratedWithArchived.taxonomy.defaultDesignations).toEqual(['Team Leader', 'Editor']);
  });

  it('enforces task-specific reviewer scoping while blocking self-approval and unassigned reviewers', () => {
    const reviewStage = BUILTIN_WORKFLOW_TEMPLATES[0].definition.stages.find((s) => s.kind === 'approved');
    expect(
      canUserReviewStage({
        stage: reviewStage,
        callerRole: 'member',
        canReviewPermission: false,
        callerUid: 'task_rev_1',
        targetMemberUid: 'author_1',
        taskReviewerUids: ['task_rev_1'],
      }).allowed,
    ).toBe(true);

    expect(
      canUserReviewStage({
        stage: reviewStage,
        callerRole: 'secretary',
        canReviewPermission: true,
        callerUid: 'sec_other',
        targetMemberUid: 'author_1',
        taskReviewerUids: ['task_rev_1'],
      }).allowed,
    ).toBe(false);

    expect(
      canUserReviewStage({
        stage: reviewStage,
        callerRole: 'member',
        canReviewPermission: true,
        callerUid: 'author_1',
        targetMemberUid: 'author_1',
        taskReviewerUids: ['author_1'],
      }).allowed,
    ).toBe(false);
  });
});

describe('Phase 5C Project Management Engine — Dependencies, Progress & Newsletter Blueprint', () => {
  it('derives accurate member task counts from visible assignments without including unrelated tasks', () => {
    const tasks = [
      {
        assignedTo: ['member'],
        deadline: '2026-03-09T00:00:00.000Z',
        assigneeStates: {
          member: { uid: 'member', status: 'approved' as const, updatedAt: '', creditsAwarded: 0, history: [] },
        },
      },
      {
        assignedTo: ['member'],
        deadline: '2026-03-09T00:00:00.000Z',
        assigneeStates: {
          member: { uid: 'member', status: 'revision_required' as const, updatedAt: '', creditsAwarded: 0, history: [] },
        },
      },
      {
        assignedTo: ['member'],
        deadline: '2026-03-09T00:00:00.000Z',
        assigneeStates: {
          member: { uid: 'member', status: 'submitted' as const, updatedAt: '', creditsAwarded: 0, history: [] },
        },
      },
      {
        assignedTo: ['another-member'],
        deadline: '2026-03-09T00:00:00.000Z',
        assigneeStates: {},
      },
    ];

    expect(computeMemberTaskMetrics(tasks, 'member', Date.parse('2026-03-10T00:00:00.000Z'))).toEqual({
      completedTasks: 1,
      pendingTasks: 2,
      overdueTasks: 1,
      completionRate: 33,
    });
  });

  it('keeps objective completion with uniquely identifiable text and clears stale or ambiguous indices', () => {
    expect(remapCompletedObjectiveIndices(
      ['Collect articles', 'Proofread', 'Publish'],
      ['Publish', 'Review layout', 'Collect articles'],
      [0, 1, 8],
    )).toEqual([2]);
    expect(remapCompletedObjectiveIndices(['Proofread', 'Proofread'], ['Proofread'], [0])).toEqual([]);
    expect(remapCompletedObjectiveIndices(['Proofread', 'Proofread'], ['Proofread', 'Proofread'], [1, 8])).toEqual([1]);
  });

  it('validates acyclic sequential/parallel task dependencies and rejects self and circular dependencies', () => {
    const tA = {
      id: 'tA',
      title: 'Collect Articles',
      dependsOnTaskIds: [],
      assignedTo: ['u1'],
      assigneeStates: { u1: { uid: 'u1', status: 'approved' as const, updatedAt: 't', creditsAwarded: 20, history: [] } },
    } as any;
    const tB = {
      id: 'tB',
      title: 'Editorial Proofing',
      dependsOnTaskIds: ['tA'],
      assignedTo: ['u2'],
      assigneeStates: { u2: { uid: 'u2', status: 'in_progress' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
    } as any;
    const tC = {
      id: 'tC',
      title: 'Final Compilation',
      dependsOnTaskIds: ['tB'],
      assignedTo: ['u3'],
      assigneeStates: { u3: { uid: 'u3', status: 'assigned' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
    } as any;

    expect(() => validateTaskDependencies('tC', ['tB'], [tA, tB, tC])).not.toThrow();
    expect(() => validateTaskDependencies('tA', ['tA'], [tA, tB, tC])).toThrow(/cannot depend on itself/i);
    expect(() => validateTaskDependencies('tA', ['tC'], [tA, tB, tC])).toThrow(/Circular/i);

    expect(isTaskDependencyBlocked(tB, [tA, tB, tC]).blocked).toBe(false);
    expect(isTaskDependencyBlocked(tC, [tA, tB, tC]).blocked).toBe(true);
    expect(isTaskDependencyBlocked(tC, [tA, tB, tC]).unmetPrerequisites.map((x) => x.id)).toEqual(['tB']);
  });

  it('computes documented overall %, team-wise progress %, and per-member credits while excluding optional tasks from denominator', () => {
    const proj = {
      id: 'p1',
      title: 'Winter Edition Newsletter',
      description: '4 teams',
      objectives: ['Publish cleanly'],
      category: 'Publications & Newsletter',
      status: 'active' as const,
      startDate: '2026-12-01T00:00:00Z',
      deadline: '2027-12-25T00:00:00Z',
      coordinatorUids: ['admin1'],
      leaderUids: ['u1', 'u2'],
      participantMemberUids: ['admin1', 'u1', 'u2'],
      teams: [
        { teamId: 'tm1', teamName: 'Submission Collection', leaderUid: 'u1', memberUids: ['u1'] },
        { teamId: 'tm2', teamName: 'Editorial', leaderUid: 'u2', memberUids: ['u2'] },
      ],
      createdByUid: 'admin1',
      createdAt: 't',
      updatedAt: 't',
    };
    const tasks = [
      {
        id: 't1',
        title: 'Intake',
        projectId: 'p1',
        milestoneId: 'm1',
        teamId: 'tm1',
        teamName: 'Submission Collection',
        isRequiredForCompletion: true,
        deadline: '2027-12-10T00:00:00Z',
        creditValue: 25,
        assignedTo: ['u1'],
        assigneeStates: { u1: { uid: 'u1', status: 'approved' as const, updatedAt: 't', creditsAwarded: 25, history: [] } },
      },
      {
        id: 't2',
        title: 'Proofing',
        projectId: 'p1',
        milestoneId: 'm2',
        teamId: 'tm2',
        teamName: 'Editorial',
        dependsOnTaskIds: ['t1'],
        isRequiredForCompletion: true,
        deadline: '2027-12-20T00:00:00Z',
        creditValue: 35,
        assignedTo: ['u2'],
        assigneeStates: { u2: { uid: 'u2', status: 'in_progress' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
      {
        id: 't_opt',
        title: 'Optional Bonus Callout',
        projectId: 'p1',
        teamId: 'tm1',
        isRequiredForCompletion: false,
        deadline: '2027-12-20T00:00:00Z',
        creditValue: 10,
        assignedTo: ['u1'],
        assigneeStates: { u1: { uid: 'u1', status: 'assigned' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
    ] as any[];
    const txs = [
      {
        id: 'task_t1_u1',
        memberUid: 'u1',
        type: 'task_reward' as const,
        amount: 25,
        projectId: 'p1',
        taskId: 't1',
        reason: 'Intake',
        issuedByUid: 'admin1',
        issuedByRole: 'super_admin' as const,
        createdAt: 't',
      },
    ];

    const report = computeProjectProgress(proj, tasks, [], txs, Date.parse('2026-12-15T00:00:00Z'));
    expect(report.requiredTasks).toHaveLength(2);
    expect(report.completedRequiredTasks).toHaveLength(1);
    expect(report.overallPercent).toBe(50);
    expect(report.teamProgress[0].percent).toBe(100);
    expect(report.teamProgress[1].percent).toBe(0);
    expect(report.memberContributions.find((m) => m.uid === 'u1')?.creditsEarnedInProject).toBe(25);
    expect(BUILTIN_PROJECT_TEMPLATES[0].teamBlueprints).toHaveLength(4);
  });

  it('keeps overall project progress consistent for scoped members and never reports incomplete subscription data as overall %', () => {
    const winterTeams = [
      { teamId: 'tm_sub', teamName: 'Submission Collection', leaderUid: 'mem1', memberUids: ['mem1'] },
      { teamId: 'tm_ed', teamName: 'Editorial', leaderUid: 'rev1', memberUids: ['rev1'] },
      { teamId: 'tm_des', teamName: 'Newsletter Design', leaderUid: 'sec1', memberUids: ['sec1'] },
      { teamId: 'tm_ph', teamName: 'Photography and Media', leaderUid: 'mem1', memberUids: ['mem1'] },
    ];
    const allFiveTasks = [
      {
        id: 't1',
        title: 'Intake',
        projectId: 'p_winter',
        teamId: 'tm_sub',
        isRequiredForCompletion: true,
        taskCompleted: true,
        deadline: '2027-01-05T00:00:00Z',
        creditValue: 25,
        assignedTo: ['mem1'],
        assigneeStates: { mem1: { uid: 'mem1', status: 'approved' as const, updatedAt: 't', creditsAwarded: 25, history: [] } },
      },
      {
        id: 't2',
        title: 'Template Design',
        projectId: 'p_winter',
        teamId: 'tm_des',
        isRequiredForCompletion: true,
        deadline: '2027-01-06T00:00:00Z',
        creditValue: 20,
        assignedTo: ['sec1'],
        assigneeStates: { sec1: { uid: 'sec1', status: 'submitted' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
      {
        id: 't3',
        title: 'Photography',
        projectId: 'p_winter',
        teamId: 'tm_ph',
        isRequiredForCompletion: true,
        deadline: '2027-01-07T00:00:00Z',
        creditValue: 20,
        assignedTo: ['mem1'],
        assigneeStates: { mem1: { uid: 'mem1', status: 'in_progress' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
      {
        id: 't4',
        title: 'Editorial Proofing',
        projectId: 'p_winter',
        teamId: 'tm_ed',
        dependsOnTaskIds: ['t1'],
        isRequiredForCompletion: true,
        deadline: '2027-01-12T00:00:00Z',
        creditValue: 35,
        assignedTo: ['rev1'],
        assigneeStates: { rev1: { uid: 'rev1', status: 'in_progress' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
      {
        id: 't5',
        title: 'Final Compilation',
        projectId: 'p_winter',
        teamId: 'tm_des',
        dependsOnTaskIds: ['t4', 't2', 't3'],
        isRequiredForCompletion: true,
        deadline: '2027-01-18T00:00:00Z',
        creditValue: 40,
        assignedTo: ['sec1'],
        assigneeStates: { sec1: { uid: 'sec1', status: 'assigned' as const, updatedAt: 't', creditsAwarded: 0, history: [] } },
      },
    ] as any[];

    const summary = buildProjectAggregateSummary({ teams: winterTeams }, allFiveTasks, '2026-12-18T00:00:00Z');
    expect(summary.requiredTasks).toBe(5);
    expect(summary.completedRequiredTasks).toBe(1);
    expect(summary.blockedTasks).toBe(1);

    const projectWithSummary = {
      id: 'p_winter',
      title: 'Winter Edition Newsletter 2026',
      description: '4 teams',
      objectives: ['O1', 'O2'],
      completedObjectiveIndices: [0],
      category: 'Publications & Newsletter',
      status: 'active' as const,
      startDate: '2026-12-12T00:00:00Z',
      deadline: '2027-01-05T00:00:00Z',
      coordinatorUids: ['admin1'],
      leaderUids: ['mem1', 'rev1', 'sec1'],
      participantMemberUids: ['admin1', 'mem1', 'rev1', 'sec1'],
      teams: winterTeams,
      progressSummary: summary,
      createdByUid: 'admin1',
      createdAt: 't',
      updatedAt: 't',
    };

    const adminReport = computeProjectProgress(projectWithSummary, allFiveTasks, [], [], {
      canViewAllProjectTasks: true,
      viewerUid: 'admin1',
    });
    const memberScopedTasks = allFiveTasks.filter((t) => t.assignedTo.includes('mem1')); // Only 2 tasks visible to mem1
    const memberReport = computeProjectProgress(projectWithSummary, memberScopedTasks, [], [], {
      canViewAllProjectTasks: false,
      viewerUid: 'mem1',
    });

    // Both Admin & Member see identical 20% (1/5) Overall Project Progress
    expect(adminReport.overallPercent).toBe(20);
    expect(memberReport.overallAvailable).toBe(true);
    expect(memberReport.overallPercent).toBe(20);
    expect(memberReport.overallCompletedRequiredCount).toBe(1);
    expect(memberReport.overallRequiredCount).toBe(5);

    // Distinct personal work metric reflects mem1's 1/2 = 50% without conflating with overall project progress
    expect(memberReport.myWork.assignedCount).toBe(2);
    expect(memberReport.myWork.completedCount).toBe(1);
    expect(memberReport.myWork.percent).toBe(50);

    // Without aggregate summary, scoped member never fakes 50% (1/2) as overall %
    const legacyProjectWithoutAggregate = { ...projectWithSummary, progressSummary: undefined };
    const unavailableReport = computeProjectProgress(
      legacyProjectWithoutAggregate,
      memberScopedTasks,
      [],
      [],
      { canViewAllProjectTasks: false, viewerUid: 'mem1' },
    );
    expect(unavailableReport.overallAvailable).toBe(false);
    expect(unavailableReport.overallSource).toBe('unavailable_scoped');
    expect(unavailableReport.overallStale).toBe(true);
    expect(unavailableReport.myWork.percent).toBe(50);

    // Part A: Detects stale aggregate when a visible task is updated newer than summary.updatedAt
    const newerTasks = memberScopedTasks.map((t, i) =>
      i === 1 ? { ...t, updatedAt: '2026-12-19T10:00:00Z' } : t,
    );
    const staleReport = computeProjectProgress(projectWithSummary, newerTasks, [], [], {
      canViewAllProjectTasks: false,
      viewerUid: 'mem1',
    });
    expect(staleReport.overallAvailable).toBe(true);
    expect(staleReport.overallStale).toBe(true);
    expect(staleReport.staleReason).toBeTruthy();
  });

  it('formats project dates deterministically as DD MMM YYYY and humanizes Firestore errors', () => {
    expect(formatDisplayDate('2026-12-18T10:30:00.000Z')).toMatch(/^\d{2} Dec 2026$/);
    expect(formatDisplayDate('2027-01-05T10:30:00.000Z')).toMatch(/^\d{2} Jan 2027$/);
    const formatted = formatFriendlyError(
      new Error('[tasks] evaluation error at L1536:22 for \'list\'. Property assignedTo is undefined on object.'),
      'Fallback',
      'tasks',
    );
    expect(formatted.friendlyMessage).not.toContain('L1536');
    expect(formatted.friendlyMessage).not.toContain('assignedTo');
    expect(formatted.technicalDetails).toContain('L1536');
  });
});

describe('Phase 5D.1 Daily Workspace, Deadline Intelligence, Scoped Review & Dashboard Config', () => {
  it('evaluates Asia/Kolkata midnight boundary and never penalizes approved, pending-review, or blocked tasks', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('Mars/Olympus_Mons')).toBe(false);

    // 2026-12-20T18:29:00Z is 2026-12-20 23:59 IST; +2m is 2026-12-21 00:01 IST
    const beforeIstMidnight = Date.parse('2026-12-20T18:29:00.000Z');
    const afterIstMidnight = Date.parse('2026-12-20T18:31:00.000Z');
    expect(getCalendarDayNumber(afterIstMidnight, 'Asia/Kolkata')).toBe(
      (getCalendarDayNumber(beforeIstMidnight, 'Asia/Kolkata') || 0) + 1,
    );

    const deadlineIso = '2026-12-20T12:00:00.000Z'; // 20 Dec 2026 in IST
    const dueToday = evaluateTaskDeadlineStatus({
      deadline: deadlineIso,
      status: 'assigned',
      timeZone: 'Asia/Kolkata',
      nowMs: beforeIstMidnight,
    });
    expect(dueToday.bucket).toBe('due_today');
    expect(dueToday.isDueToday).toBe(true);
    expect(dueToday.isOverdueForMember).toBe(false);

    const overdueNextMorning = evaluateTaskDeadlineStatus({
      deadline: deadlineIso,
      status: 'assigned',
      timeZone: 'Asia/Kolkata',
      nowMs: afterIstMidnight,
    });
    expect(overdueNextMorning.bucket).toBe('overdue');
    expect(overdueNextMorning.isOverdueForMember).toBe(true);
    expect(overdueNextMorning.label).toBe('Overdue by 1 Day');

    // Submitted / awaiting review past deadline is NOT overdue for the member
    const pendingReview = evaluateTaskDeadlineStatus({
      deadline: deadlineIso,
      status: 'submitted',
      timeZone: 'Asia/Kolkata',
      nowMs: afterIstMidnight,
    });
    expect(pendingReview.bucket).toBe('awaiting_review');
    expect(pendingReview.isOverdueForMember).toBe(false);

    // Blocked prerequisite task is NOT counted overdue
    const blocked = evaluateTaskDeadlineStatus({
      deadline: deadlineIso,
      status: 'assigned',
      blockedByDependencies: true,
      timeZone: 'Asia/Kolkata',
      nowMs: afterIstMidnight,
    });
    expect(blocked.bucket).toBe('blocked');
    expect(blocked.isOverdueForMember).toBe(false);

    // Approved task shows completion label instead of overdue
    const approvedLate = evaluateTaskDeadlineStatus({
      deadline: deadlineIso,
      status: 'approved',
      completedAt: '2026-12-21T09:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      nowMs: afterIstMidnight,
    });
    expect(approvedLate.bucket).toBe('completed_late');
    expect(approvedLate.isOverdueForMember).toBe(false);

    // Reviewer SLA aging escalates at >= 3 days
    const attn = evaluateReviewAttentionStatus({
      submittedAt: '2026-12-17T08:00:00.000Z',
      slaDays: 3,
      timeZone: 'Asia/Kolkata',
      nowMs: afterIstMidnight,
    });
    expect(attn.isEscalated).toBe(true);
    expect(attn.ageDays).toBeGreaterThanOrEqual(3);
  });

  it('deduplicates My Day queue, separates session vs lifetime credits, and strictly enforces reviewer boundaries', () => {
    const nowMs = Date.parse('2026-12-20T10:00:00.000Z');
    const overdueRevisionTask = {
      id: 't_ov_rev',
      title: 'Draft Citations',
      description: 'desc',
      projectId: 'p1',
      leaderUid: 'leader_no_review',
      reviewerUids: ['scoped_rev'],
      assignedTo: ['mem1'],
      createdByUid: 'admin1',
      priority: 'urgent' as const,
      deadline: '2026-12-18T12:00:00.000Z',
      creditValue: 20,
      attachments: [],
      assigneeStates: {
        mem1: {
          uid: 'mem1',
          status: 'revision_required' as const,
          updatedAt: '2026-12-19T12:00:00.000Z',
          history: [],
        },
      },
      sessionId: '2026-2027',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-19T12:00:00Z',
    };

    const completedTask = {
      ...overdueRevisionTask,
      id: 't_done',
      title: 'Done Task',
      assigneeStates: {
        mem1: {
          uid: 'mem1',
          status: 'approved' as const,
          updatedAt: '2026-12-19T12:00:00.000Z',
          reviewedAt: '2026-12-19T12:00:00.000Z',
          creditsAwarded: 20,
          history: [],
        },
      },
    };

    const feed = buildMyDayFeed({
      uid: 'mem1',
      myTasks: [overdueRevisionTask, completedTask],
      allTasks: [overdueRevisionTask, completedTask],
      submissions: [],
      projects: [],
      events: [],
      effectiveRole: 'member',
      hasGlobalReviewPerm: false,
      timeZone: 'Asia/Kolkata',
      nowMs,
    });
    // t_ov_rev MUST appear only ONCE (in overdue, never duplicated into revision_requested)
    expect(feed.filter((item) => item.id === 'task_t_ov_rev')).toHaveLength(1);
    expect(feed.find((item) => item.id === 'task_t_ov_rev')?.category).toBe('overdue');

    const stats = computePersonalWorkspaceStats({
      uid: 'mem1',
      myTasks: [overdueRevisionTask, completedTask],
      allTasks: [overdueRevisionTask, completedTask],
      projects: [],
      scopedCreditTransactions: [
        {
          id: 'tx1',
          memberUid: 'mem1',
          memberName: 'Member',
          type: 'task_reward',
          amount: 20,
          reason: 'Task done',
          issuedByUid: 'scoped_rev',
          issuedByRole: 'member',
          sessionId: '2026-2027',
          createdAt: '2026-12-19T12:00:00Z',
        },
      ],
      lifetimeCredits: 95,
      timeZone: 'Asia/Kolkata',
      nowMs,
    });
    expect(stats.activeAssignments).toBe(1);
    expect(stats.completedAssignments).toBe(1);
    expect(stats.pendingRevisions).toBe(1);
    expect(stats.overdueAssignments).toBe(1);
    expect(stats.sessionCredits).toBe(20);
    expect(stats.lifetimeCredits).toBe(95);

    const pendingSub = {
      id: 'sub1',
      taskId: 't_ov_rev',
      taskTitle: 'Draft Citations',
      memberUid: 'mem1',
      memberName: 'Member',
      taskLeaderUid: 'leader_no_review',
      taskReviewerUids: ['scoped_rev'],
      status: 'submitted' as const,
      summary: 'Submitted summary text.',
      attachments: [],
      submittedAt: '2026-12-19T12:00:00Z',
      updatedAt: '2026-12-19T12:00:00Z',
    };

    // Pure Team Leader / Coordinator / Ordinary Member CANNOT review without submissions.review or reviewerUids
    expect(canCallerReviewSubmission(pendingSub, overdueRevisionTask, 'leader_no_review', 'member', false)).toBe(false);
    expect(hasAnyReviewResponsibility([overdueRevisionTask], 'leader_no_review', 'member', false)).toBe(false);
    // Task-specific reviewer CAN review task naming them, NOT unrelated tasks, and NEVER own submissions
    expect(canCallerReviewSubmission(pendingSub, overdueRevisionTask, 'scoped_rev', 'member', false)).toBe(true);
    expect(canCallerReviewTask({ reviewerUids: ['someone_else'] }, 'scoped_rev', 'member', false)).toBe(false);
    expect(canCallerReviewSubmission({ ...pendingSub, memberUid: 'scoped_rev' }, overdueRevisionTask, 'scoped_rev', 'super_admin', true)).toBe(false);
  });

  it('hydrates legacy published configs safely with dashboardPreferences and preserves essential My Work navigation', () => {
    const legacyLike = {
      ...DEFAULT_PUBLISHED_CONFIG,
      navigation: {
        items: DEFAULT_PUBLISHED_CONFIG.navigation.items.filter((i) => i.moduleKey !== 'my_work' && i.moduleKey !== 'reviews'),
      },
      dashboardPreferences: undefined,
    };
    const hydrated = hydratePublishedConfig(legacyLike);
    expect(hydrated.navigation.items.some((i) => i.moduleKey === 'my_work')).toBe(true);
    expect(hydrated.navigation.items.some((i) => i.moduleKey === 'reviews')).toBe(true);
    expect(hydrated.dashboardPreferences.operationalTimezone).toBe('Asia/Kolkata');

    const badTimezoneDraft = createInitialDraftFromPublished({
      ...hydrated,
      dashboardPreferences: {
        ...hydrated.dashboardPreferences,
        operationalTimezone: 'Invalid/Timezone',
      },
    });
    expect(() => validateConfigurationForPublish(badTimezoneDraft)).toThrow(/IANA timezone/i);

    const badWindowDraft = createInitialDraftFromPublished({
      ...hydrated,
      dashboardPreferences: {
        ...hydrated.dashboardPreferences,
        upcomingDeadlineWindowDays: 99,
      },
    });
    expect(() => validateConfigurationForPublish(badWindowDraft)).toThrow(/deadline window/i);
  });

  it('Phase 5D.1.1 regressions: aligns review counts (excludes revision_required), supports 4 greeting bands, preferred names & session scoping', () => {
    // 1. Timezone-aware greetings across all 4 windows in Asia/Kolkata (+05:30)
    expect(getTimeAppropriateGreeting('Asia/Kolkata', Date.parse('2026-12-20T00:00:00.000Z'))).toBe('Good morning'); // 05:30 IST
    expect(getTimeAppropriateGreeting('Asia/Kolkata', Date.parse('2026-12-20T07:00:00.000Z'))).toBe('Good afternoon'); // 12:30 IST
    expect(getTimeAppropriateGreeting('Asia/Kolkata', Date.parse('2026-12-20T12:00:00.000Z'))).toBe('Good evening'); // 17:30 IST
    expect(getTimeAppropriateGreeting('Asia/Kolkata', Date.parse('2026-12-20T17:00:00.000Z'))).toBe('Welcome back'); // 22:30 IST
    expect(getTimeAppropriateGreeting('Asia/Kolkata', Date.parse('2026-12-20T22:00:00.000Z'))).toBe('Welcome back'); // 03:30 IST

    // 2. Preferred display name resolution
    expect(resolvePreferredDisplayName({ name: 'Dr. A. Patnaik', preferredName: 'Milan' })).toBe('Milan');
    expect(resolvePreferredDisplayName({ name: 'S. Dash', preferredName: '  ' })).toBe('S. Dash');
    expect(resolvePreferredDisplayName(null)).toBe('Member');

    // 3. Shared review selector excludes revision_required, approved, rejected (fixes Sidebar 5 vs Dashboard 3 mismatch)
    const revTask = {
      id: 't_rev',
      title: 'Newsletter Layout',
      description: 'desc',
      reviewerUids: ['admin1'],
      assignedTo: ['mem1'],
      createdByUid: 'admin1',
      priority: 'high' as const,
      deadline: '2026-12-22T12:00:00.000Z',
      creditValue: 20,
      attachments: [],
      assigneeStates: {},
      sessionId: '2026-2027',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const subs = [
      { id: 's_sub', taskId: 't_rev', taskTitle: 'Newsletter Layout', memberUid: 'mem1', memberName: 'S. Dash', status: 'submitted' as const, summary: 'v2', attachments: [], submittedAt: '2026-12-15T08:00:00Z', updatedAt: '2026-12-15T08:00:00Z' },
      { id: 's_ur', taskId: 't_rev', taskTitle: 'Newsletter Layout', memberUid: 'mem2', memberName: 'N. Nayak', status: 'under_review' as const, summary: 'v1', attachments: [], submittedAt: '2026-12-19T08:00:00Z', updatedAt: '2026-12-19T08:00:00Z' },
      { id: 's_rr', taskId: 't_rev', taskTitle: 'Newsletter Layout', memberUid: 'mem3', memberName: 'R. Mohanty', status: 'revision_required' as const, summary: 'needs fix', attachments: [], submittedAt: '2026-12-14T08:00:00Z', updatedAt: '2026-12-15T08:00:00Z' },
      { id: 's_app', taskId: 't_rev', taskTitle: 'Newsletter Layout', memberUid: 'mem4', memberName: 'K. Panda', status: 'approved' as const, summary: 'ok', attachments: [], submittedAt: '2026-12-13T08:00:00Z', updatedAt: '2026-12-14T08:00:00Z' },
    ];
    const actionable = getPendingReviewSubmissionsForCaller({
      submissions: subs,
      tasks: [revTask],
      uid: 'admin1',
      effectiveRole: 'super_admin',
      hasGlobalReviewPerm: true,
    });
    expect(actionable.map((s) => s.id)).toEqual(['s_sub', 's_ur']);
    expect(canCallerReviewSubmission(subs[2], revTask, 'admin1', 'super_admin', true)).toBe(false);

    // 4. Escalated review (>= 3 days) is prioritized ahead of regular pending review in My Day
    const feed = buildMyDayFeed({
      uid: 'admin1',
      myTasks: [],
      allTasks: [revTask],
      submissions: subs,
      projects: [],
      events: [],
      effectiveRole: 'super_admin',
      hasGlobalReviewPerm: true,
      timeZone: 'Asia/Kolkata',
      nowMs: Date.parse('2026-12-20T10:00:00.000Z'),
    });
    expect(feed[0]?.id).toBe('review_s_sub');
    expect(feed[0]?.categoryLabel).toBe('Overdue Review');
    expect(feed[1]?.id).toBe('review_s_ur');
    expect(feed[1]?.categoryLabel).toBe('Pending My Review');

    // 5. Session scoping parity for legacy tasks without sessionId
    expect(doesRecordBelongToSession(undefined, '2026-2027', '2026-2027')).toBe(true);
    expect(doesRecordBelongToSession(undefined, '2025-2026', '2026-2027')).toBe(false);
  });

  it('Phase 5D.2A: chronological notification grouping, derived alerts, mandatory preference lock, @mentions dedupe, CSV safety, and scoped activity feed', () => {
    const now = new Date('2026-12-20T12:00:00.000Z');
    expect(getChronologicalBucket('2026-12-20T09:00:00.000Z', now)).toBe('Today');
    expect(getChronologicalBucket('2026-12-19T14:00:00.000Z', now)).toBe('Yesterday');
    expect(getChronologicalBucket('2026-12-16T10:00:00.000Z', now)).toBe('Earlier This Week');
    expect(getChronologicalBucket('2026-12-03T10:00:00.000Z', now)).toBe('Earlier This Month');
    expect(getChronologicalBucket('2026-10-15T10:00:00.000Z', now)).toBe('Older');

    const grouped = groupNotificationsChronologically(
      [
        { id: '1', recipientUid: 'u1', type: 'task_assigned', title: 'A', body: '', actionRoute: '/', read: false, createdAt: '2026-12-20T08:00:00.000Z' },
        { id: '2', recipientUid: 'u1', type: 'mention', title: 'B', body: '', actionRoute: '/', read: false, createdAt: '2026-11-01T08:00:00.000Z' },
      ],
      now,
    );
    expect(grouped.map((g) => g.bucket)).toEqual(['Today', 'Older']);
    expect(buildDeterministicNotificationDocId('mention:upd/1', 'uid_2')).toBe('n_mention_upd_1_uid_2');

    // Optional categories respect opt-outs, mandatory operational/security alerts stay active
    const prefs = {
      taskUpdates: false,
      projectDiscussions: false,
      mentions: false,
      eventUpdates: false,
      creditUpdates: false,
      generalAnnouncements: false,
    };
    expect(
      notificationMatchesPreferences(
        { id: 'm1', recipientUid: 'u1', type: 'mention', title: 'Ping', body: '', actionRoute: '/', read: false, createdAt: now.toISOString() },
        prefs,
      ),
    ).toBe(false);
    expect(
      notificationMatchesPreferences(
        { id: 'm2', recipientUid: 'u1', type: 'announcement_required', title: 'Ack', body: '', actionRoute: '/', read: false, createdAt: now.toISOString(), isMandatory: true },
        prefs,
      ),
    ).toBe(true);
    expect(
      notificationMatchesPreferences(
        { id: 'm3', recipientUid: 'u1', type: 'role_changed', title: 'Role', body: '', actionRoute: '/', read: false, createdAt: now.toISOString() },
        prefs,
      ),
    ).toBe(true);

    // Derived live alerts & clearing on acknowledgement
    const derivedBeforeAck = buildDerivedNotifications({
      uid: 'mem1',
      tasks: [
        {
          id: 't1',
          title: 'Overdue Task',
          description: '',
          assignedTo: ['mem1'],
          createdByUid: 'admin1',
          priority: 'high',
          deadline: '2026-12-19T10:00:00.000Z',
          creditValue: 15,
          attachments: [],
          assigneeStates: { mem1: { uid: 'mem1', status: 'in_progress', updatedAt: now.toISOString(), creditsAwarded: 0 } },
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
      submissions: [],
      announcements: [
        {
          id: 'ann1',
          title: 'Policy v2',
          body: 'Confirm ethics policy',
          category: 'policy',
          pinned: true,
          requireAcknowledgement: true,
          announcementVersion: 2,
          authorUid: 'admin1',
          authorName: 'Secretary',
          authorRole: 'secretary',
          publishedAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
      acknowledgements: [
        { id: 'ann1_v1_mem1', announcementId: 'ann1', announcementVersion: 1, uid: 'mem1', memberName: 'S. Dash', acknowledgedAt: now.toISOString() },
      ],
      isStaffReviewer: false,
      now,
    });
    expect(derivedBeforeAck.some((n) => n.type === 'task_overdue')).toBe(true);
    expect(derivedBeforeAck.some((n) => n.id === 'derived_ack_ann1_v2')).toBe(true);

    // @Mention visibility gating & zero duplicate notification on unchanged edit
    const membersPool = [
      { uid: 'coord1', name: 'A. Patnaik', designation: 'Assistant Secretary', role: 'super_admin' as const, status: 'active' as const, email: 'a@x', joinedAt: '', updatedAt: '', achievements: [], stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 } },
      { uid: 'lead1', name: 'S. Dash', designation: 'Team Lead', role: 'member' as const, status: 'active' as const, email: 's@x', joinedAt: '', updatedAt: '', achievements: [], stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 } },
      { uid: 'mem2', name: 'N. Nayak', designation: 'Member', role: 'member' as const, status: 'active' as const, email: 'n@x', joinedAt: '', updatedAt: '', achievements: [], stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 } },
    ];
    const sampleProject = {
      id: 'p1',
      title: 'Winter Issue',
      description: '',
      objectives: [],
      completedObjectiveIndices: [],
      category: 'Editorial',
      status: 'active' as const,
      startDate: now.toISOString(),
      deadline: now.toISOString(),
      coordinatorUids: ['coord1'],
      leaderUids: ['lead1'],
      participantMemberUids: ['coord1', 'lead1', 'mem2'],
      teams: [],
      createdByUid: 'coord1',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    const restrictedEligible = getEligibleMentionMembers(sampleProject, membersPool, 'coordinators_and_leaders', 'coord1');
    expect(restrictedEligible.map((m) => m.uid)).toEqual(['lead1']);
    const extracted = extractMentionedUidsFromBody('Looping @S. Dash and @N. Nayak', restrictedEligible);
    expect(extracted).toEqual(['lead1']);
    expect(diffNewMentionUids(['lead1'], ['lead1', 'mem2'])).toEqual(['mem2']);
    expect(diffNewMentionUids(['lead1'], ['lead1'])).toEqual([]);

    // Announcement visibility & CSV formula injection neutralization
    expect(
      isAnnouncementVisibleToMember(
        { id: 's1', title: 'Staff Brief', body: '', category: 'gov', pinned: false, audienceScope: 'staff_only', authorUid: 'coord1', authorName: 'A', authorRole: 'super_admin', publishedAt: '', updatedAt: '' },
        membersPool[2],
        [sampleProject],
        false,
      ),
    ).toBe(false);
    const csv = buildAnnouncementComplianceCsv({
      announcement: { id: 'a1', title: 'Policy', body: '', category: 'gov', pinned: false, requireAcknowledgement: true, announcementVersion: 1, authorUid: 'coord1', authorName: 'A', authorRole: 'super_admin', publishedAt: '', updatedAt: '' },
      audienceMembers: [
        { ...membersPool[2], name: '=cmd|calc!A0' },
      ],
      acknowledgements: [],
    });
    expect(csv).toContain(`"'=cmd|calc!A0"`);

    // Personalized Activity Feed excludes coordinators_and_leaders updates from regular participants
    const feed = buildPersonalizedActivityFeed({
      uid: 'mem2',
      permissions: emptyPermissionMap(),
      projects: [sampleProject],
      tasks: [],
      updates: [
        { id: 'u_pub', projectId: 'p1', kind: 'update', visibility: 'all_participants', body: 'Open note', authorUid: 'coord1', authorName: 'A', createdAt: '2026-12-20T10:00:00Z' },
        { id: 'u_priv', projectId: 'p1', kind: 'handoff', visibility: 'coordinators_and_leaders', body: 'Coordinator only secret', authorUid: 'coord1', authorName: 'A', createdAt: '2026-12-20T11:00:00Z' },
      ],
      announcements: [],
      events: [],
      creditTransactions: [
        { id: 'tx_other', memberUid: 'lead1', type: 'admin_bonus', amount: 50, reason: 'Private lead award', issuedByUid: 'coord1', issuedByRole: 'super_admin', createdAt: '2026-12-20T11:30:00Z' },
      ],
    });
    expect(feed.some((i) => i.id === 'act_upd_u_pub')).toBe(true);
    expect(feed.some((i) => i.id === 'act_upd_u_priv')).toBe(false);
    expect(feed.some((i) => i.id === 'act_tx_tx_other')).toBe(false);
  });

  it('Phase 5D.2B Part A: strictly validates internal navigation routes & meeting URLs', () => {
    expect(sanitizeInternalRoute('/calendar?date=2026-12-20')).toBe('/calendar?date=2026-12-20');
    expect(sanitizeInternalRoute('/projects/proj_winter_1')).toBe('/projects/proj_winter_1');
    expect(sanitizeInternalRoute('//evil.com')).toBe('/');
    expect(sanitizeInternalRoute('/\\evil.com')).toBe('/');
    expect(sanitizeInternalRoute('https://evil.com/phish')).toBe('/');
    expect(sanitizeInternalRoute('javascript:alert(1)')).toBe('/');
    expect(sanitizeInternalRoute('/tasks/../admin')).toBe('/');
    expect(sanitizeInternalRoute('/calendar/%2f%2fevil.com')).toBe('/');

    expect(sanitizeMeetingUrl('https://meet.sampriti.live/room-a')).toBe('https://meet.sampriti.live/room-a');
    expect(sanitizeMeetingUrl('/projects/proj_winter_1')).toBe('/projects/proj_winter_1');
    expect(sanitizeMeetingUrl('http://insecure.example.com')).toBeUndefined();
    expect(sanitizeMeetingUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeMeetingUrl('//evil.com')).toBeUndefined();
  });

  it('Phase 5D.2B Part G: expands daily/weekly/monthly/yearly recurrences safely with month-end & leap-year clamping and bounded cap', () => {
    const startJan31 = '2026-01-31T09:00:00.000Z';
    const monthly = expandRecurringOccurrences({
      startAt: startJan31,
      endAt: '2026-01-31T10:00:00.000Z',
      recurrence: { freq: 'monthly', interval: 1, endType: 'count', maxOccurrences: 3 },
      timeZone: 'UTC',
      rangeStartMs: new Date('2026-01-01T00:00:00Z').getTime(),
      rangeEndMs: new Date('2026-05-01T00:00:00Z').getTime(),
    });
    expect(monthly.map((o) => o.dateKey)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);

    // Leap day Feb 29 2024 -> Feb 28 2025 yearly clamping
    const leapYearly = expandRecurringOccurrences({
      startAt: '2024-02-29T10:00:00.000Z',
      endAt: '2024-02-29T11:00:00.000Z',
      recurrence: { freq: 'yearly', interval: 1, endType: 'count', maxOccurrences: 2 },
      timeZone: 'UTC',
      rangeStartMs: new Date('2024-01-01T00:00:00Z').getTime(),
      rangeEndMs: new Date('2026-01-01T00:00:00Z').getTime(),
    });
    expect(leapYearly.map((o) => o.dateKey)).toEqual(['2024-02-29', '2025-02-28']);

    // Exceptions (cancelled & modified) + bounded cap (MAX_RECURRENCE_EXPANSION = 120)
    const dailyCap = expandRecurringOccurrences({
      startAt: '2026-03-01T08:00:00.000Z',
      endAt: '2026-03-01T09:00:00.000Z',
      recurrence: { freq: 'daily', interval: 1, endType: 'count', maxOccurrences: 500 },
      exceptions: {
        '2026-03-02': { action: 'cancelled' },
        '2026-03-03': { action: 'modified', title: 'Moved Desk Sync', startAt: '2026-03-03T11:00:00.000Z' },
      },
      timeZone: 'UTC',
      rangeStartMs: new Date('2026-03-01T00:00:00Z').getTime(),
      rangeEndMs: new Date('2026-12-31T00:00:00Z').getTime(),
    });
    expect(dailyCap.length).toBeLessThanOrEqual(MAX_RECURRENCE_EXPANSION);
    expect(dailyCap.some((o) => o.dateKey === '2026-03-02')).toBe(false);
    expect(dailyCap.find((o) => o.dateKey === '2026-03-03')?.titleOverride).toBe('Moved Desk Sync');
  });

  it('Phase 5D.2B Parts C/F/H/J/K: derives scoped calendar, blocks unauthorized leadership/foreign reminders, detects conflicts, and generates RFC 5545 .ics snapshot', () => {
    const baseMs = new Date('2026-12-20T00:00:00Z').getTime();
    const myReminder: PersonalReminder = {
      id: 'rem_me',
      ownerUid: 'mem1',
      title: 'Private Study Reminder',
      dueDate: '2026-12-21',
      dueTime: '10:00',
      startAt: '2026-12-21T10:00:00Z',
      allDay: false,
      priority: 'medium',
      completed: false,
      reminderIntervalsMinutes: [60],
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    };
    const foreignReminder: PersonalReminder = {
      ...myReminder,
      id: 'rem_other',
      ownerUid: 'other_user',
      title: 'SECRET FOREIGN REMINDER',
    };
    const customEvt: CalendarEventRecord = {
      id: 'ce_weekly',
      title: 'Editorial Huddle',
      description: 'Weekly editorial sync',
      category: 'editorial_planning',
      color: '#102542',
      startAt: '2026-12-22T15:00:00Z',
      endAt: '2026-12-22T16:00:00Z',
      allDay: false,
      isMultiDay: false,
      timezone: 'UTC',
      location: 'SJMCH Auditorium, Puri',
      priority: 'high',
      organizerUid: 'sec1',
      organizerName: 'R. Mohanty',
      participantUids: ['mem1'],
      visibility: 'all_members',
      status: 'published',
      reminderIntervalsMinutes: [60],
      recurrence: { freq: 'weekly', interval: 1, endType: 'count', maxOccurrences: 3 },
      history: [],
      createdByUid: 'sec1',
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    };
    const derived = deriveUnifiedCalendarItems({
      uid: 'mem1',
      role: 'member',
      permissions: emptyPermissionMap(),
      memberBatchOrDepartment: 'MBBS 2024',
      tasks: [],
      submissions: [],
      projects: [],
      milestones: [],
      events: [],
      publications: [],
      announcements: [],
      sessions: [],
      teams: [],
      customEvents: [customEvt],
      personalReminders: [myReminder, foreignReminder],
      calendarConfig: {
        ...DEFAULT_CALENDAR_CONFIG,
        academicPolicies: [
          {
            id: 'pol_exam',
            title: 'Internal Exam Block',
            kind: 'exam_period',
            startDate: '2026-12-22',
            endDate: '2026-12-23',
            severity: 'restricted',
            targetBatches: ['MBBS 2024'],
            enabled: true,
          },
        ],
      },
      timeZone: 'UTC',
      rangeStartMs: baseMs,
      rangeEndMs: baseMs + 30 * 86_400_000,
    });

    // Foreign private reminder NEVER leaks into derived items
    expect(derived.some((i) => i.title.includes('SECRET FOREIGN REMINDER'))).toBe(false);
    expect(derived.some((i) => i.id.startsWith('cal_rem_rem_me'))).toBe(true);

    // Filter falls back safely from unauthorized leadership_calendar to my_calendar
    const safeFiltered = filterUnifiedCalendarItems(derived, {
      scope: 'leadership_calendar',
      canAccessLeadership: false,
      showCompleted: false,
      showCancelled: false,
    });
    expect(safeFiltered.every((i) => i.scopeTags.includes('my_calendar'))).toBe(true);

    // Conflict detector flags room overlap + academic restriction simultaneously
    const conflicts = detectScheduleConflicts({
      candidate: {
        title: 'Duplicate Auditorium Booking',
        startAt: '2026-12-22T15:15:00Z',
        endAt: '2026-12-22T16:15:00Z',
        location: 'SJMCH Auditorium, Puri',
      },
      existingItems: derived,
      academicPolicies: [
        {
          id: 'pol_exam',
          title: 'Internal Exam Block',
          kind: 'exam_period',
          startDate: '2026-12-22',
          endDate: '2026-12-23',
          severity: 'restricted',
          targetBatches: ['MBBS 2024'],
          enabled: true,
        },
      ],
      projects: [],
      tasks: [],
      timeZone: 'UTC',
    });
    expect(conflicts.some((c) => c.kind === 'academic_restriction' && c.severity === 'critical')).toBe(true);
    expect(conflicts.some((c) => c.kind === 'schedule_overlap' && c.severity === 'critical')).toBe(true);

    // Derived calendar notifications respect Tier-2 window
    const calNotifs = buildDerivedCalendarNotifications({
      uid: 'mem1',
      items: derived,
      nowMs: new Date('2026-12-21T09:15:00Z').getTime(),
    });
    expect(calNotifs.some((n) => n.sourceId === 'rem_me')).toBe(true);

    // ICS export validates CRLF, RRULE, static snapshot notice, and excludes foreign private reminders
    const ics = buildIcsExport({
      calendarName: 'SAMPRITI Member Schedule',
      items: [
        ...derived,
        {
          ...derived[0],
          id: 'leak_attempt',
          editableReminder: foreignReminder,
          title: 'SHOULD NOT EXPORT',
        },
      ],
      callerUid: 'mem1',
      portalBaseUrl: 'https://portal.sampriti.live',
    });
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=3\r\n');
    expect(ics).toContain('Static snapshot exported from SAMPRITI Portal (future edits do not auto-sync)');
    expect(ics).not.toContain('SHOULD NOT EXPORT');
  });

  it('Phase 5D.2C: enforces meeting lifecycle transitions, deterministic room slots, distinct-person joint minutes approval, attendance credit caps, and CSV formula sanitization', () => {
    expect(formatMeetingReference('SMP/{cycle}/MTG/{seq}', '2026–2027', 7)).toBe('SMP/2026-27/MTG/007');
    expect(formatMeetingReference('', '2026–2027', 3, 'RES')).toBe('SMP/2026-27/RES/003');
    expect(isValidMeetingTransition('proposed', 'scheduled')).toBe(true);
    expect(isValidMeetingTransition('finalized', 'draft')).toBe(false);

    const slots = computeDeterministicRoomSlots('2026-12-20T09:30:00Z', '2026-12-20T10:30:00Z', 'UTC');
    expect(slots.map((s) => s.slotKey)).toEqual(['2026-12-20_0930', '2026-12-20_1000']);

    const dur = computeAgendaDurationSummary(
      [
        {
          id: 'a1',
          title: 'Item 1',
          estimatedMinutes: 40,
          priority: 'high',
          supportingLinks: [],
          decisionRequired: true,
          status: 'pending',
          approvalState: 'approved',
          sortOrder: 1,
        },
        {
          id: 'a2',
          title: 'Item 2',
          estimatedMinutes: 30,
          priority: 'medium',
          supportingLinks: [],
          decisionRequired: false,
          status: 'pending',
          approvalState: 'approved',
          sortOrder: 2,
        },
      ],
      '2026-12-20T10:00:00Z',
      '2026-12-20T11:00:00Z',
    );
    expect(dur.totalAgendaMinutes).toBe(70);
    expect(dur.exceedsScheduled).toBe(true);

    // Joint approval rejects single user trying to occupy both Secretary and Super Admin slots
    const jointMinutes: import('@/types/domain').MeetingMinutesRecord = {
      id: 'm1',
      meetingId: 'm1',
      currentVersion: 1,
      revisionToken: 1,
      status: 'under_review',
      workflowMode: 'joint_secretary_super_admin',
      approvalSlots: buildInitialApprovalSlots('joint_secretary_super_admin'),
      preparedByUid: 'sec1',
      preparedByName: 'Secretary',
      summary: 'S',
      discussionNotes: 'D',
      decisionsTaken: 'Dec',
      deferredMatters: '',
      publishedToAudience: false,
      updatedAt: 'now',
    };
    const secSign = applyMinutesApprovalDecision({
      minutes: jointMinutes,
      slotId: 'slot_sec',
      actorUid: 'user_dual',
      actorName: 'Dual Officer',
      actorRole: 'secretary',
      decision: 'approved',
      nowIso: 'now',
    });
    expect(secSign.allApproved).toBe(false);
    expect(() =>
      applyMinutesApprovalDecision({
        minutes: { ...jointMinutes, approvalSlots: secSign.updatedSlots },
        slotId: 'slot_sa',
        actorUid: 'user_dual',
        actorName: 'Dual Officer',
        actorRole: 'super_admin',
        decision: 'approved',
        nowIso: 'now',
      }),
    ).toThrow(/Distinct-person rule/);

    // Attendance credit preview blocks self-award & unverified QR check-ins
    const preview = computeAttendanceCreditPreview({
      meeting: {
        id: 'm1',
        referenceNumber: 'SMP/2026-27/MTG/001',
        title: 'Editorial',
        purpose: 'P',
        categoryId: 'editorial',
        categoryLabel: 'Editorial',
        status: 'completed',
        attendanceStatus: 'finalized',
        minutesStatus: 'not_started',
        format: 'physical',
        visibility: 'all_members',
        scheduledDateKey: '2026-12-20',
        startAt: '2026-12-20T10:00:00Z',
        endAt: '2026-12-20T11:00:00Z',
        timezone: 'UTC',
        venueName: 'Journal Society Room',
        organizerUid: 'sec1',
        organizerName: 'Sec',
        proposedByUid: 'sec1',
        proposedByName: 'Sec',
        audienceType: 'entire_society',
        invitedUids: ['admin1', 'mem1', 'mem2'],
        requiredUids: [],
        optionalUids: [],
        teamIds: [],
        agendaPublished: true,
        agendaItems: [],
        minutesApprovalMode: 'single_approver',
        attendanceCreditPolicy: {
          enabled: true,
          maxCredits: 15,
          presentCredits: 10,
          lateCredits: 5,
          excusedCredits: 0,
          approverRole: 'super_admin',
        },
        allowedAttendanceMethods: ['manual', 'qr_checkin'],
        history: [],
        createdByUid: 'sec1',
        createdAt: 'now',
        updatedAt: 'now',
      },
      attendanceRecords: [
        { id: 'a1', meetingId: 'm1', uid: 'admin1', memberName: 'Admin', status: 'present', method: 'manual', verificationStatus: 'verified', corrections: [], updatedAt: 'now' },
        { id: 'a2', meetingId: 'm1', uid: 'mem1', memberName: 'Mem1', status: 'present', method: 'manual', verificationStatus: 'verified', corrections: [], updatedAt: 'now' },
        { id: 'a3', meetingId: 'm1', uid: 'mem2', memberName: 'Mem2', status: 'pending_verification', method: 'qr_checkin', verificationStatus: 'pending_verification', corrections: [], updatedAt: 'now' },
      ],
      approverUid: 'admin1',
      secretaryCap: 25,
      isSuperAdmin: true,
    });
    expect(preview.find((p) => p.uid === 'admin1')?.eligible).toBe(false);
    expect(preview.find((p) => p.uid === 'mem1')?.proposedCredits).toBe(10);
    expect(preview.find((p) => p.uid === 'mem2')?.eligible).toBe(false);

    // Executive meetings excluded from ordinary member calendar items
    const calHidden = deriveMeetingCalendarItems({
      uid: 'mem2',
      role: 'member',
      meetings: [
        {
          id: 'm_exec',
          referenceNumber: 'SMP/2026-27/MTG/099',
          title: 'Secret Exec',
          purpose: 'P',
          categoryId: 'executive',
          categoryLabel: 'Executive',
          status: 'scheduled',
          attendanceStatus: 'not_opened',
          minutesStatus: 'not_started',
          format: 'physical',
          visibility: 'executive_only',
          scheduledDateKey: '2026-12-20',
          startAt: '2026-12-20T10:00:00Z',
          endAt: '2026-12-20T11:00:00Z',
          timezone: 'UTC',
          venueName: 'Journal Society Room',
          organizerUid: 'admin1',
          organizerName: 'Admin',
          proposedByUid: 'admin1',
          proposedByName: 'Admin',
          audienceType: 'office_bearers',
          invitedUids: ['admin1'],
          requiredUids: [],
          optionalUids: [],
          teamIds: [],
          agendaPublished: true,
          agendaItems: [],
          minutesApprovalMode: 'super_admin_only',
          attendanceCreditPolicy: { enabled: false, maxCredits: 10, presentCredits: 0, lateCredits: 0, excusedCredits: 0, approverRole: 'super_admin' },
          allowedAttendanceMethods: ['manual'],
          history: [],
          createdByUid: 'admin1',
          createdAt: 'now',
          updatedAt: 'now',
        },
      ],
      timeZone: 'UTC',
    });
    expect(calHidden).toHaveLength(0);
    expect(sanitizeCsvCell('=CMD()')).toBe(`"'=CMD()"`);
  });

  it('chunks 1, 3, 5, 10, 25, and 50 project IDs cleanly within Firestore disjunction limits', async () => {
    const { buildProjectMeetingChunks, NON_DRAFT_MEETING_STATUSES } = await import('@/services/db/meetings.repo');
    for (const count of [1, 3, 5, 10, 25, 50]) {
      const ids = Array.from({ length: count }, (_, i) => `proj_${i + 1}`);
      const withDups = [...ids, ids[0], '', '  '];
      const chunks = buildProjectMeetingChunks(withDups, NON_DRAFT_MEETING_STATUSES.length, 30);
      const flattened = chunks.flat();
      expect(flattened).toHaveLength(count);
      expect(new Set(flattened).size).toBe(count);
      for (const c of chunks) {
        expect(c.length * NON_DRAFT_MEETING_STATUSES.length).toBeLessThanOrEqual(30);
      }
    }
  });

  it('Phase 5D.3A: computes pagination-honest leadership analytics and 6-state meeting attendance funnel', async () => {
    const {
      computeLeadershipAnalytics,
      computeMeetingAttendanceFunnel,
      buildLeadershipSummaryCsv,
    } = await import('@/utils/leadershipAnalytics');
    const { previewCustomRolePermissions } = await import('@/config/permissionCatalog');

    // leadership.view must never grant tasks.view_all
    const leaderOnlyPerms = previewCustomRolePermissions({
      status: 'active',
      permissions: { 'leadership.view': true },
    });
    expect(leaderOnlyPerms['leadership.view']).toBe(true);
    expect(leaderOnlyPerms['tasks.view_all']).toBe(false);

    const sampleMtg = {
      id: 'm1',
      referenceNumber: 'SMP/2026-27/MTG/001',
      title: 'General Body =CMD()',
      purpose: 'P',
      categoryId: 'general',
      categoryLabel: 'General',
      status: 'completed' as const,
      attendanceStatus: 'finalized' as const,
      minutesStatus: 'not_started' as const,
      format: 'physical' as const,
      visibility: 'all_members' as const,
      scheduledDateKey: '2026-12-18',
      startAt: '2026-12-18T10:00:00Z',
      endAt: '2026-12-18T11:00:00Z',
      timezone: 'Asia/Kolkata',
      venueName: 'Journal Society Room',
      organizerUid: 'a1',
      organizerName: 'Admin',
      proposedByUid: 'a1',
      proposedByName: 'Admin',
      audienceType: 'entire_society' as const,
      invitedUids: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6'],
      requiredUids: [],
      optionalUids: [],
      teamIds: [],
      agendaPublished: true,
      agendaItems: [],
      minutesApprovalMode: 'super_admin_only' as const,
      attendanceCreditPolicy: { enabled: false, maxCredits: 10, presentCredits: 0, lateCredits: 0, excusedCredits: 0, approverRole: 'super_admin' as const },
      allowedAttendanceMethods: ['manual' as const],
      history: [],
      createdByUid: 'a1',
      createdAt: '2026-12-18T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    };

    const funnel = computeMeetingAttendanceFunnel({
      meeting: sampleMtg,
      rsvps: [
        { id: 'r1', meetingId: 'm1', uid: 'u1', memberName: 'U1', response: 'attending', updatedAt: '' },
        { id: 'r2', meetingId: 'm1', uid: 'u2', memberName: 'U2', response: 'attending', updatedAt: '' },
        { id: 'r3', meetingId: 'm1', uid: 'u3', memberName: 'U3', response: 'unable', updatedAt: '' },
      ],
      attendance: [
        { id: 'a1', meetingId: 'm1', uid: 'u1', memberName: 'U1', status: 'present', verificationStatus: 'verified', method: 'manual', markedByUid: 'a1', markedByName: 'Admin', markedAt: '', corrections: [], updatedAt: '' },
        { id: 'a2', meetingId: 'm1', uid: 'u2', memberName: 'U2', status: 'late', verificationStatus: 'verified', method: 'manual', markedByUid: 'a1', markedByName: 'Admin', markedAt: '', corrections: [], updatedAt: '' },
        { id: 'a3', meetingId: 'm1', uid: 'u3', memberName: 'U3', status: 'excused', verificationStatus: 'verified', method: 'manual', markedByUid: 'a1', markedByName: 'Admin', markedAt: '', corrections: [], updatedAt: '' },
        { id: 'a4', meetingId: 'm1', uid: 'u4', memberName: 'U4', status: 'absent', verificationStatus: 'verified', method: 'manual', markedByUid: 'a1', markedByName: 'Admin', markedAt: '', corrections: [], updatedAt: '' },
        { id: 'a5', meetingId: 'm1', uid: 'u5', memberName: 'U5', status: 'present', verificationStatus: 'pending_verification', method: 'qr_checkin', markedByUid: 'u5', markedByName: 'U5', markedAt: '', corrections: [], updatedAt: '' },
      ],
    });
    expect(funnel.invited).toBe(6);
    expect(funnel.rsvpConfirmed).toBe(2);
    expect(funnel.verifiedPresent).toBe(1);
    expect(funnel.late).toBe(1);
    expect(funnel.excused).toBe(1);
    expect(funnel.absent).toBe(1);
    expect(funnel.unverifiedPending).toBe(1);
    expect(funnel.isAuthoritativeFinalized).toBe(true);

    const snapshot = computeLeadershipAnalytics({
      members: [],
      enrollmentRequests: [],
      projects: [],
      tasks: [],
      meetings: [sampleMtg, { ...sampleMtg, id: 'm_exec', visibility: 'executive_only' }],
      meetingsHasMore: true,
      meetingResolutions: [],
      meetingActionItems: [],
      roomBookings: [],
      creditTransactions: [],
      backupRecords: [],
      activeSession: null,
      canViewAllTasks: false,
      canReadExecutiveMeetings: false,
      canApproveMembership: false,
      hasUnpublishedConfigDraft: true,
      hasUnpublishedWebsiteDraft: false,
    });
    expect(snapshot.completeness.meetings).toBe('partial');
    expect(snapshot.completeness.tasks).toBe('scoped');
    expect(snapshot.kpis.meetingsInScope).toBe(1);
    expect(snapshot.kpis.pendingApprovals).toBeNull();

    const csv = buildLeadershipSummaryCsv(snapshot, funnel);
    expect(csv).toContain('Verified Present');
    expect(csv).toContain('RSVP Confirmed');
    expect(csv).toContain('Late');
    expect(csv).toContain('Excused');
    expect(csv).toContain('Absent');
  });

  it('Phase 5D.3A.1: verifies scoped leadership, 7 project health states, workload, review bottlenecks, and deduplicated queue', async () => {
    const {
      resolveLeadershipAccessScope,
      resolveDateRangeWindow,
      computeProjectHealthRows,
      computeTeamAndMemberWorkload,
      computeReviewBottlenecks,
      buildAttentionRequiredQueue,
    } = await import('@/utils/leadershipAnalytics');

    expect(
      resolveLeadershipAccessScope({
        uid: 'u1',
        hasSocietyLeadership: false,
        coordinatedProjectIds: ['p1'],
        ledTeamIds: [],
      }),
    ).toBe('project_coordinator');
    expect(
      resolveLeadershipAccessScope({
        uid: 'u2',
        hasSocietyLeadership: false,
        coordinatedProjectIds: [],
        ledTeamIds: ['t1'],
      }),
    ).toBe('team_leader');
    expect(
      resolveLeadershipAccessScope({
        uid: 'u2',
        hasSocietyLeadership: false,
        coordinatedProjectIds: [],
        ledTeamIds: ['t1'],
        allowTeamLeaderScopedView: false,
      }),
    ).toBe('none');

    const now = new Date('2026-12-19T10:00:00Z');
    const win7 = resolveDateRangeWindow('last_7_days', now);
    expect(win7.startIso).toBeTruthy();
    expect(win7.endIso).toBeTruthy();

    const baseProj = {
      description: '',
      objectives: [],
      completedObjectiveIndices: [],
      category: 'Editorial',
      startDate: '2026-12-01T00:00:00Z',
      deadline: '2026-12-30T00:00:00Z',
      coordinatorUids: ['c1'],
      teams: [],
      leaderUids: ['m1'],
      participantMemberUids: ['m1'],
      visibility: 'all_members' as const,
      createdByUid: 'a1',
      createdAt: '',
      updatedAt: '',
    };
    const healthRows = computeProjectHealthRows({
      projects: [
        { ...baseProj, id: 'p_ok', title: 'OK', status: 'active', progressSummary: { totalTasks: 10, requiredTasks: 10, completedRequiredTasks: 8, blockedTasks: 0, teamAggregates: {}, updatedAt: '' } },
        { ...baseProj, id: 'p_att', title: 'Att', status: 'active', progressSummary: { totalTasks: 10, requiredTasks: 10, completedRequiredTasks: 8, blockedTasks: 1, teamAggregates: {}, updatedAt: '' } },
        { ...baseProj, id: 'p_risk', title: 'Risk', status: 'active', progressSummary: { totalTasks: 10, requiredTasks: 10, completedRequiredTasks: 1, blockedTasks: 0, teamAggregates: {}, updatedAt: '' } },
        { ...baseProj, id: 'p_del', title: 'Del', status: 'active', deadline: '2026-12-10T00:00:00Z', progressSummary: { totalTasks: 10, requiredTasks: 10, completedRequiredTasks: 5, blockedTasks: 0, teamAggregates: {}, updatedAt: '' } },
        { ...baseProj, id: 'p_hold', title: 'Hold', status: 'on_hold' },
        { ...baseProj, id: 'p_done', title: 'Done', status: 'completed' },
        { ...baseProj, id: 'p_ins', title: 'Ins', status: 'active' },
      ],
      tasks: [],
      submissions: [],
      milestones: [],
      members: [],
      thresholds: { delayedDaysPastDeadline: 1, atRiskProgressGapPct: 25, attentionBlockedTasks: 1, attentionOverdueTasks: 1 },
      now,
    });
    expect(healthRows.map((r) => r.health)).toEqual([
      'on_track',
      'attention_required',
      'at_risk',
      'delayed',
      'on_hold',
      'completed',
      'insufficient_data',
    ]);

    const { memberRows } = computeTeamAndMemberWorkload({
      teams: [{ id: 't1', name: 'Editorial', description: '', leaderUid: 'm1', memberUids: ['m1'], createdAt: '', updatedAt: '' }],
      members: [{ uid: 'm1', name: 'M1', designation: 'Lead', role: 'member', status: 'active', email: '', joinedAt: '', updatedAt: '', achievements: [], stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 } }],
      tasks: [
        { id: 'tk1', title: 'T1', description: '', assignedTo: ['m1'], createdByUid: 'a1', priority: 'medium', deadline: '2026-12-25T00:00:00Z', creditValue: 10, attachments: [], assigneeStates: { m1: { uid: 'm1', status: 'in_progress', updatedAt: '', creditsAwarded: 0 } }, createdAt: '', updatedAt: '' },
        { id: 'tk2', title: 'T2', description: '', assignedTo: ['m1'], createdByUid: 'a1', priority: 'medium', deadline: '2026-12-25T00:00:00Z', creditValue: 10, attachments: [], assigneeStates: { m1: { uid: 'm1', status: 'submitted', updatedAt: '', creditsAwarded: 0 } }, createdAt: '', updatedAt: '' },
      ],
      submissions: [],
      thresholds: { moderateActiveTaskCount: 1, heavyActiveTaskCount: 3 },
      now,
    });
    expect(memberRows[0].activeAssignments).toBe(1);
    expect(memberRows[0].waitingOnReviewer).toBe(1);
    expect(memberRows[0].workloadLevel).toBe('moderate');

    const emptyBn = computeReviewBottlenecks({
      submissions: [],
      tasks: [],
      members: [],
      thresholds: { delayedReviewHours: 72, highReviewerQueueCount: 5 },
      now,
    });
    expect(emptyBn.averageTurnaroundHours).toBeNull();
    expect(emptyBn.medianTurnaroundHours).toBeNull();
    expect(emptyBn.turnaroundSampleSize).toBe(0);

    const bn = computeReviewBottlenecks({
      submissions: [
        { id: 's1', taskId: 'tk1', taskTitle: 'T1', memberUid: 'm1', memberName: 'M1', notes: '', attachments: [], status: 'approved', submittedAt: '2026-12-10T00:00:00Z', reviewedAt: '2026-12-10T10:00:00Z' },
        { id: 's2', taskId: 'tk1', taskTitle: 'T1', memberUid: 'm1', memberName: 'M1', notes: '', attachments: [], status: 'approved', isResubmission: true, submittedAt: '2026-12-10T00:00:00Z', reviewedAt: '2026-12-10T20:00:00Z' } as never,
        { id: 's3', taskId: 'tk1', taskTitle: 'T1', memberUid: 'm1', memberName: 'M1', notes: '', attachments: [], status: 'submitted', submittedAt: '2026-12-12T00:00:00Z' },
      ],
      tasks: [],
      members: [],
      thresholds: { delayedReviewHours: 72, highReviewerQueueCount: 1 },
      now,
    });
    expect(bn.pendingReviews).toBe(1);
    expect(bn.delayedReviews).toBe(1);
    expect(bn.resubmittedCount).toBe(1);
    expect(bn.averageTurnaroundHours).toBe(15);
    expect(bn.medianTurnaroundHours).toBe(15);

    const queue = buildAttentionRequiredQueue({
      projectHealthRows: healthRows,
      tasks: [],
      submissions: [],
      meetings: [],
      meetingResolutions: [],
      meetingActionItems: [],
      announcements: [],
      acknowledgements: [],
      hasUnpublishedConfigDraft: true,
      hasUnpublishedWebsiteDraft: false,
      now,
    });
    expect(queue.some((i) => i.id === 'proj_p_del')).toBe(true);
    expect(queue.some((i) => i.id === 'inst_cfg_draft')).toBe(true);
    expect(new Set(queue.map((i) => i.id)).size).toBe(queue.length);
  });

  it('Phase 5D.3B: validates HTTPS evidence links, detects advisory duplicates, builds portfolios and 11 report types', async () => {
    const {
      validateEvidenceHttpsLinks,
      detectDuplicateClaims,
      REPORT_TYPE_CATALOG,
      buildReportSections,
    } = await import('@/utils/contributionEngine');
    const { sanitizeRecordForExport } = await import('@/config/continuityEngine');

    const links = validateEvidenceHttpsLinks(['https://sampriti.live/ok', 'http://insecure.test', 'javascript:alert(1)']);
    expect(links.valid).toEqual(['https://sampriti.live/ok']);
    expect(links.rejected).toHaveLength(2);

    const dups = detectDuplicateClaims({
      candidate: {
        memberUid: 'm1',
        title: 'Winter Newsletter Collection',
        description: 'Collected articles across batches',
        startDate: '2026-12-05',
      },
      existingClaims: [
        {
          id: 'c1',
          memberUid: 'm1',
          memberName: 'M1',
          title: 'Winter Newsletter Collection',
          categoryId: 'article_collection',
          categoryLabel: 'Article collection',
          description: '',
          startDate: '2026-12-05',
          responsibility: '',
          outcome: '',
          evidenceLinks: [],
          status: 'approved',
          creditsAwarded: 0,
          history: [],
          createdAt: '',
          updatedAt: '',
        },
      ],
      existingTasks: [],
    });
    expect(dups.length).toBeGreaterThan(0);
    expect(REPORT_TYPE_CATALOG).toHaveLength(11);

    const built = buildReportSections({
      reportType: 'institutional_handover',
      sessionLabel: '2026-27',
      members: [],
      projects: [],
      tasks: [],
      submissions: [],
      meetings: [],
      resolutions: [],
      actionItems: [],
      events: [],
      publications: [],
      claims: [],
      creditTransactions: [],
      announcements: [],
      acknowledgements: [],
      teams: [],
      backupCount: 2,
      hasMoreMeetings: true,
    });
    expect(built.dataCompletenessNote).toMatch(/Partial/i);
    expect(built.sections.some((s) => s.id === 'handover_continuity')).toBe(true);

    const sanitized = sanitizeRecordForExport({
      id: 'c1',
      title: 'Safe',
      reviewerInternalNote: 'Private',
      evidenceLinks: ['https://private.example'],
    });
    expect(sanitized).toEqual({ id: 'c1', title: 'Safe' });
  });
});
