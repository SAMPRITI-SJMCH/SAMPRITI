import type { CertificateSnapshotVersion, CredentialVerificationIndexRecord } from '@/types/domain';

export function parseCertificateVerificationId(input: string): string | null {
  const raw = input.trim();
  const token = raw.replace(/^SAMPRITI-VERIFY:/i, '').toLowerCase();
  if (/^[a-f0-9]{32}$/.test(token)) return token;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return /\/verify\/([a-f0-9]{32})\/?$/i.exec(url.pathname)?.[1].toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export function certificateVerificationUrl(id: string): string {
  return new URL(`${import.meta.env.BASE_URL}verify/${id}`, globalThis.location.origin).href;
}

export interface VaultCertificate {
  snapshot: CertificateSnapshotVersion;
  verification: CredentialVerificationIndexRecord | null;
}

export function groupVaultCertificates(
  entries: VaultCertificate[], filters: { search: string; session: string; status: string },
): Map<string, VaultCertificate[]> {
  const sessions = new Map<string, VaultCertificate[]>();
  const search = filters.search.trim().toLocaleLowerCase();
  for (const entry of entries) {
    const { snapshot, verification } = entry;
    if (filters.session && snapshot.sessionId !== filters.session) continue;
    if (filters.status && (verification?.status ?? 'unverified') !== filters.status) continue;
    if (![snapshot.title, snapshot.referenceNumber, snapshot.categoryLabel, snapshot.sessionLabel]
      .some((value) => value.toLocaleLowerCase().includes(search))) continue;
    const group = sessions.get(snapshot.sessionId) ?? [];
    group.push(entry);
    sessions.set(snapshot.sessionId, group);
  }
  return sessions;
}
