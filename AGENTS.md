# Repository Agent Instructions (`AGENTS.md`)

All coding agents and contributors working in this repository MUST treat the following requirements as permanent invariants:

## 1. Permanent Project Objective (See `PROJECT_VISION.md`)
- **The original developer must be the last Secretary who needs to modify source code for routine society administration.**
- Do not introduce new hardcoded administrative lists, branding strings, categories, credit limits, navigation links, or CMS text into React components without sourcing them from the runtime Dynamic Configuration Engine (`ConfigurationContext` / `config_published/sampriti`) with safe fallback defaults.
- Supported configuration changes must take effect live via Firestore configuration without requiring source edits, terminal builds, or redeployments.

## 2. Security & Authorization Invariants
- Never weaken `firestore.rules` or `storage.rules` to bypass test failures or maintain convenience.
- Never trust stale custom claims (`request.auth.token.role`) when an active `members/{uid}` document is absent, suspended, or demoted; active Firestore membership status is authoritative.
- Never allow UI visibility or navigation settings (`navigation.items[].visible`) to serve as authorization; always enforce role/permission checks in Security Rules and backend guards.
- Keep `members/{uid}/private/{docId}` isolated from public/peer directory reads, and forbid writing private fields (`phone`) back to public `members/{uid}` docs.
- Never commit `.env*`, `functions/.env*`, `.firebaserc`, or Service Account JSON keys.
- Never hardcode personal or institutional Super Admin emails inside tracked source code (`functions/.env` holds `BOOTSTRAP_SUPER_ADMIN_EMAIL`).
- Configuration documents (`config_drafts`, `config_published`, `config_versions`, CMS docs) must remain strictly declarative data—never store or execute arbitrary JavaScript or unsanitized HTML (`dangerouslySetInnerHTML`).

## 3. Infrastructure & Deployment Safety
- Do not deploy to Firebase (`firebase deploy`), activate Blaze billing, or modify live Firebase IAM or `sampriti.live` without explicit user instruction.
- Verify changes with `npm run typecheck`, `npm run build`, `npm --prefix functions run build`, `npm run test:unit`, and `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` before reporting completion.
