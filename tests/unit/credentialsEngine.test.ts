import { describe, expect, it } from 'vitest';
import {
  buildCredentialCounterId,
  buildCredentialDedupeKey,
  buildMinimalVerificationIndexRecord,
  canMemberReadCertificate,
  canTransitionCredentialStatus,
  canTransitionRecognitionStatus,
  computeCredentialSnapshotHash,
  formatReferenceNumber,
  generateVerificationId,
  invalidateApprovalsForMaterialEdit,
  isApprovalQuorumSatisfied,
  isOfficialLetterAllowedInStandardBackup,
  reserveSequenceRange,
  validateApprovalAction,
  validateCertificateTemplateElements,
} from '@/utils/credentialsEngine';
import { BACKUP_CATEGORY_CATALOG, sanitizeRecordForExport } from '@/config/continuityEngine';
import {
  getBuiltinTierPermissions,
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
} from '@/config/permissionCatalog';
import { DEFAULT_CREDENTIALS_CONFIG, hydratePublishedConfig } from '@/config/defaultPortalConfig';
import type { CredentialApprovalSlot } from '@/types/domain';

describe('Phase 5D.3C-A — Credentials, Recognition & Official Letters Engine', () => {
  it('registers all 10 granular permissions and gates high-trust keys away from default secretary and member tiers', () => {
    const expectedKeys = [
      'certificates.prepare',
      'certificates.approve',
      'certificates.issue',
      'certificates.revoke',
      'certificates.templates.manage',
      'recognition.nominate',
      'recognition.approve',
      'letters.prepare',
      'letters.approve',
      'letters.issue',
    ] as const;

    for (const k of expectedKeys) {
      expect(PERMISSION_CATALOG.some((e) => e.key === k && e.implemented)).toBe(true);
    }

    const adminPerms = getBuiltinTierPermissions('super_admin');
    const secPerms = getBuiltinTierPermissions('secretary');
    const memPerms = getBuiltinTierPermissions('member');

    for (const k of expectedKeys) {
      expect(adminPerms[k]).toBe(true);
      expect(memPerms[k]).toBe(false);
    }

    // Restricted high-trust keys MUST be false for default built-in secretary
    expect(secPerms['certificates.issue']).toBe(false);
    expect(secPerms['certificates.revoke']).toBe(false);
    expect(secPerms['certificates.templates.manage']).toBe(false);
    expect(secPerms['recognition.approve']).toBe(false);
    expect(secPerms['letters.issue']).toBe(false);

    // Suspended member receives zero permissions even with custom role
    const suspended = resolveEffectivePermissions(
      { role: 'member', status: 'suspended', customRoleId: 'cert_issuer' },
      [{
        id: 'cert_issuer',
        name: 'Cert Issuer',
        description: 'test',
        badgeColor: 'navy',
        status: 'active',
        permissions: { 'certificates.issue': true },
        createdByUid: 'admin1',
        createdAt: 't',
        updatedAt: 't',
      }],
    );
    expect(suspended['certificates.issue']).toBe(false);
  });

  it('hydrates backward-compatible credentialsConfig and forces publicVerificationEnabled false on Spark', () => {
    const hydrated = hydratePublishedConfig({
      credentialsConfig: {
        ...DEFAULT_CREDENTIALS_CONFIG,
        publicVerificationEnabled: true,
      },
    });
    expect(hydrated.credentialsConfig?.certificateCategories.length).toBe(13);
    expect(hydrated.credentialsConfig?.recognitionCategories.length).toBe(9);
    expect(hydrated.credentialsConfig?.publicVerificationEnabled).toBe(false);
  });

  it('enforces valid lifecycle transitions and permanently blocks reactivation of revoked credentials', () => {
    expect(canTransitionCredentialStatus('draft', 'pending_approval')).toBe(true);
    expect(canTransitionCredentialStatus('pending_approval', 'approved')).toBe(true);
    expect(canTransitionCredentialStatus('approved', 'issued')).toBe(true);
    expect(canTransitionCredentialStatus('issued', 'revoked')).toBe(true);
    expect(canTransitionCredentialStatus('issued', 'superseded')).toBe(true);

    // Forbidden shortcuts & reactivations
    expect(canTransitionCredentialStatus('draft', 'issued')).toBe(false);
    expect(canTransitionCredentialStatus('pending_approval', 'issued')).toBe(false);
    expect(canTransitionCredentialStatus('revoked', 'issued')).toBe(false);
    expect(canTransitionCredentialStatus('revoked', 'approved')).toBe(false);
    expect(canTransitionCredentialStatus('revoked', 'draft')).toBe(false);
    expect(canTransitionRecognitionStatus('revoked', 'approved')).toBe(false);
  });

  it('enforces non-self-approval, non-self-recipient, distinct approvers, sequential ordering, and committee quorum', () => {
    const slots: CredentialApprovalSlot[] = [
      { slotId: 's1', label: 'Editorial Lead', designationLabel: 'Editorial Lead', requiredOrder: 1, status: 'pending' },
      { slotId: 's2', label: 'Secretary', designationLabel: 'Secretary', requiredOrder: 2, status: 'pending' },
      { slotId: 's3', label: 'Assistant Secretary', designationLabel: 'Assistant Secretary', requiredOrder: 3, status: 'pending' },
    ];

    // Preparer self-approval denied
    expect(
      validateApprovalAction({
        actorUid: 'prep1',
        preparedByUid: 'prep1',
        recipientUid: 'rec1',
        mode: 'joint',
        slots,
        targetSlotId: 's1',
        decision: 'approved',
      }).ok,
    ).toBe(false);

    // Recipient self-approval denied
    expect(
      validateApprovalAction({
        actorUid: 'rec1',
        preparedByUid: 'prep1',
        recipientUid: 'rec1',
        mode: 'joint',
        slots,
        targetSlotId: 's1',
        decision: 'approved',
      }).ok,
    ).toBe(false);

    // Sequential out-of-order approval denied
    expect(
      validateApprovalAction({
        actorUid: 'app2',
        preparedByUid: 'prep1',
        recipientUid: 'rec1',
        mode: 'sequential',
        slots,
        targetSlotId: 's2',
        decision: 'approved',
      }).ok,
    ).toBe(false);

    // Duplicate approval across two slots denied
    const oneSigned: CredentialApprovalSlot[] = [
      { ...slots[0], status: 'approved', actorUid: 'app1' },
      slots[1],
      slots[2],
    ];
    expect(
      validateApprovalAction({
        actorUid: 'app1',
        preparedByUid: 'prep1',
        recipientUid: 'rec1',
        mode: 'joint',
        slots: oneSigned,
        targetSlotId: 's2',
        decision: 'approved',
      }).ok,
    ).toBe(false);

    // Committee quorum of 2 satisfied with 2 distinct approvers
    const twoSigned: CredentialApprovalSlot[] = [
      { ...slots[0], status: 'approved', actorUid: 'app1' },
      { ...slots[1], status: 'approved', actorUid: 'app2' },
      slots[2],
    ];
    expect(
      isApprovalQuorumSatisfied({
        mode: 'committee',
        slots: twoSigned,
        committeeQuorum: 2,
        contentRevision: 1,
        approvedContentRevision: 1,
      }),
    ).toBe(true);

    // Material edit invalidates all prior approvals
    const invalidated = invalidateApprovalsForMaterialEdit(twoSigned, 1);
    expect(invalidated.nextStatus).toBe('draft');
    expect(invalidated.nextContentRevision).toBe(2);
    expect(invalidated.resetSlots.every((s) => s.status === 'pending' && !s.actorUid)).toBe(true);
    expect(
      isApprovalQuorumSatisfied({
        mode: 'committee',
        slots: twoSigned,
        committeeQuorum: 2,
        contentRevision: 2,
        approvedContentRevision: 1,
      }),
    ).toBe(false);
  });

  it('formats session-scoped reference numbers, reserves bulk ranges, and prevents duplicate keys', () => {
    expect(buildCredentialCounterId('2026-27', 'certificate')).toBe('2026-27__certificate');
    expect(
      formatReferenceNumber({
        format: 'SMP/{SESSION}/CERT/{NNNN}',
        sessionId: '2026-27',
        sequenceNumber: 42,
        kind: 'certificate',
      }),
    ).toBe('SMP/2026-27/CERT/0042');
    expect(
      formatReferenceNumber({
        format: 'SMP/{SESSION}/LTR/{NNN}',
        sessionId: '2026-27',
        sequenceNumber: 7,
        kind: 'letter',
      }),
    ).toBe('SMP/2026-27/LTR/007');

    const range = reserveSequenceRange(10, 5);
    expect(range.startSeq).toBe(10);
    expect(range.endSeqInclusive).toBe(14);
    expect(range.newNextSeq).toBe(15);
    expect(range.numbers).toEqual([10, 11, 12, 13, 14]);
    expect(() => reserveSequenceRange(1, 0)).toThrow();
    expect(() => reserveSequenceRange(1, 201)).toThrow();

    const k1 = buildCredentialDedupeKey({
      kind: 'certificate',
      categoryKey: 'participation',
      sessionId: '2026-27',
      sourceId: 'evt_1',
      recipientKey: 'uid_abc',
    });
    const k2 = buildCredentialDedupeKey({
      kind: 'certificate',
      categoryKey: 'participation',
      sessionId: '2026-27',
      sourceId: 'evt_1',
      recipientKey: 'UID_ABC',
    });
    expect(k1).toBe(k2);
  });

  it('generates cryptographically random verification IDs, canonical hashes, and minimal-disclosure index records', async () => {
    const v1 = generateVerificationId();
    const v2 = generateVerificationId();
    expect(v1).toMatch(/^[a-f0-9]{32}$/);
    expect(v1).not.toBe(v2);

    const h1 = await computeCredentialSnapshotHash({ b: 2, a: 1 });
    const h2 = await computeCredentialSnapshotHash({ a: 1, b: 2 });
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);

    const idx = buildMinimalVerificationIndexRecord({
      snapshot: {
        verificationId: v1,
        referenceNumber: 'SMP/2026-27/CERT/0001',
        kind: 'certificate',
        categoryLabel: 'Participation Certificate',
        sessionLabel: '2026-27',
        recipientName: 'A. Example',
        title: 'Annual Literary Symposium',
        issuedAt: '2026-12-19T00:00:00.000Z',
        snapshotHashSha256: h1,
      },
      status: 'valid',
      credentialType: 'Participation Certificate',
    });
    expect(idx).not.toHaveProperty('recipientUid');
    expect(idx).not.toHaveProperty('recipientEmailLower');
    expect(idx).not.toHaveProperty('reviewerInternalNote');
    expect(canMemberReadCertificate({ recipientUid: 'u1', status: 'draft' }, 'u1', false)).toBe(false);
    expect(canMemberReadCertificate({ recipientUid: 'u1', status: 'issued' }, 'u1', false)).toBe(true);
  });

  it('blocks unsafe HTML/script tags and unknown placeholders in certificate templates', () => {
    expect(
      validateCertificateTemplateElements([
        { id: 't1', type: 'heading', text: 'Awarded to {{recipientName}}', xMm: 20, yMm: 50, widthMm: 200 },
      ]).valid,
    ).toBe(true);

    expect(
      validateCertificateTemplateElements([
        { id: 't2', type: 'text', text: '<script>alert(1)</script>', xMm: 10, yMm: 10, widthMm: 100 },
      ]).valid,
    ).toBe(false);

    expect(
      validateCertificateTemplateElements([
        { id: 't3', type: 'text', text: '{{unknownSecretField}}', xMm: 10, yMm: 10, widthMm: 100 },
      ]).valid,
    ).toBe(false);
  });

  it('registers the 15th backup category and strips sensitive credential fields from exports', () => {
    const cat = BACKUP_CATEGORY_CATALOG.find((c) => c.id === 'credentials_recognition');
    expect(cat).toBeDefined();
    expect(cat!.collections).toContain('certificates');
    expect(cat!.collections).toContain('certificate_versions');
    expect(cat!.collections).not.toContain('certificate_verification_index');

    const sanitized = sanitizeRecordForExport({
      id: 'cert_1',
      recipientName: 'Test Member',
      recipientEmailLower: 'private@example.org',
      internalCommitteeNote: 'sensitive note',
      reviewerInternalNote: 'internal',
      handwrittenSignatureUrl: 'https://private.example/sig.png',
      verificationSecret: 'secret-token',
    });
    expect(sanitized.recipientName).toBe('Test Member');
    expect(sanitized).not.toHaveProperty('recipientEmailLower');
    expect(sanitized).not.toHaveProperty('internalCommitteeNote');
    expect(sanitized).not.toHaveProperty('reviewerInternalNote');
    expect(sanitized).not.toHaveProperty('handwrittenSignatureUrl');
    expect(sanitized).not.toHaveProperty('verificationSecret');

    expect(isOfficialLetterAllowedInStandardBackup({ confidentialityLevel: 'executive_only', letterType: 'appreciation' })).toBe(false);
    expect(isOfficialLetterAllowedInStandardBackup({ confidentialityLevel: 'officers_only', letterType: 'clarification_notice' })).toBe(false);
    expect(isOfficialLetterAllowedInStandardBackup({ confidentialityLevel: 'recipient_and_officers', letterType: 'bonafide_membership' })).toBe(true);
  });
});
