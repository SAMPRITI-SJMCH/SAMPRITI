import { describe, expect, it } from 'vitest';
import { groupVaultCertificates, parseCertificateVerificationId, type VaultCertificate } from '../../src/utils/documentVault';

const verificationId = '0123456789abcdef0123456789abcdef';

function certificate(title: string, sessionId: string, status: 'valid' | 'revoked' | 'superseded'): VaultCertificate {
  return {
    snapshot: { title, sessionId, referenceNumber: 'REF-1', categoryLabel: 'Participation', sessionLabel: sessionId },
    verification: { status },
  } as VaultCertificate;
}

describe('document vault', () => {
  it('accepts current QR links and legacy QR payloads as an ID without following their origin', () => {
    expect(parseCertificateVerificationId(` https://example.test/portal/verify/${verificationId} `)).toBe(verificationId);
    expect(parseCertificateVerificationId(`SAMPRITI-VERIFY:${verificationId.toUpperCase()}`)).toBe(verificationId);
    expect(parseCertificateVerificationId(verificationId)).toBe(verificationId);
    expect(parseCertificateVerificationId('abc')).toBeNull();
    expect(parseCertificateVerificationId(`javascript:/verify/${verificationId}`)).toBeNull();
  });

  it('keeps historical entries in their original academic session and filters loaded documents', () => {
    const a = certificate('Workshop', '2025-26', 'revoked');
    const b = certificate('Workshop', '2026-27', 'valid');
    const c = certificate('Poster', '2026-27', 'superseded');
    expect([...groupVaultCertificates([a, b, c], { search: '', session: '', status: '' })])
      .toEqual([['2025-26', [a]], ['2026-27', [b, c]]]);
    expect([...groupVaultCertificates([a, b, c], { search: ' WORK ', session: '2026-27', status: 'valid' })])
      .toEqual([['2026-27', [b]]]);
    expect(groupVaultCertificates([a, b, c], { search: 'REF-1', session: '', status: 'superseded' }).get('2026-27'))
      .toEqual([c]);
  });
});
