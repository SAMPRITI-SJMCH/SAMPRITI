# Storage containment and release checks

Treat every historical commit as available to outsiders. Project identifiers and allowed browser origins are public information. Every request still needs server-side permission checks.

## Before rollout

- Compare the actual deployed source and configuration with this revision. Reconcile newer changes first. Review every Worker route and deployment alias, including preview URLs. Confirm the intended hostname is the only route serving protected content.
- In staging, verify sign-in, embedded previews, PDF downloads, uploads, authorized reconnect and denial for unrelated users. Check the response headers on deep links. Object embeds are disabled. Use a separate download or compatible viewer if necessary.
- Use the edge firewall to restrict setup and reconnect initiation to the custodian where available. Keep the OAuth callback functional. Monitor request rates before setting thresholds for shared campus networks. Exclude request bodies, authorization headers and OAuth query strings from logs.
- Review Firebase rules and privileged server access independently. Monitor App Check coverage before enabling enforcement on supported services. Require MFA for infrastructure maintainers and remove stale collaborators and grants.

## Suspected exposure

1. Preserve redacted timestamps and audit events. Set the affected Worker's STORAGE_LOCKDOWN variable to on and apply the configuration. Confirm setup, reconnect, callback and submission requests return 503 while the privacy page remains available. Verify all active versions. Keep this setting in deployment configuration through subsequent releases.
2. The switch only stops new requests through this Worker. It does not cancel in-flight transfers or revoke sessions, Drive shares, issued credentials or direct Firebase access. Contain those independently with the corresponding provider.
3. Revoke exposed private credentials at the issuer, replace affected bindings and invalidate affected sessions. Check for unauthorized changes to roles, file sharing, OAuth grants and deployment settings. Plan recovery of encrypted records before replacing encryption keys. Never paste credentials into issues or logs.
4. After remediation, rehearse recovery with synthetic accounts in staging. Confirm former credentials have been revoked and unauthorized accounts remain denied. Restore normal operation with STORAGE_LOCKDOWN set to off, then monitor failures and access events. An absent variable allows normal operation for compatibility. Any defined value except off pauses storage.
