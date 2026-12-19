# Browser acceptance — local emulators only

Run from the portal root. Use the locked development dependencies (`npm ci`, `npm --prefix functions ci` in a fresh checkout), Node compatible with the project, Firebase CLI and Java 21. Use the installed Windows Edge at the configured path, otherwise install the matching Chromium with `npx playwright install chromium`. The Firebase emulators must be available locally. No Firebase login, service account or real Firebase project is required.

## Commands

- `npm run test:browser` starts a fresh Auth, Firestore and Storage emulator group, seeds synthetic data, serves Vite on 127.0.0.1:5198, runs Playwright, and stops the group. Keep ports 9099, 8080, 9199 and 5198 free. Do not attach to a running development database. The rules suite uses the same ports; run sequentially.
- For interactive demo preview, run `node tests/browser/preflight.mjs`, then `firebase emulators:exec --only auth,firestore,storage --project demo-sampriti-local-test "node tests/browser/local.mjs --preview"`. Open http://127.0.0.1:5198 and use the synthetic credentials in `.browser-tmp/preview-login.txt`. Stop the preview before running emulator tests.
- `npm run test:unit` runs the Node unit tests.
- `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` runs the database suites with separate demo identities.
- `npx playwright show-report` opens the most recent local HTML report. For a failure, inspect the test's screenshot, trace and error context under `test-results/`. The trace viewer can open an individual trace ZIP locally. Do not upload or commit results, traces, browser profiles, authentication state or emulator logs. They can contain synthetic logins, session tokens or private test data.

## Isolation and coverage

Use the npm entry point, not an arbitrary base URL or standalone Playwright session. [Preflight](tests/browser/preflight.mjs) rejects conflicting project/endpoint variables. [Runner](tests/browser/local.mjs) pins demo-sampriti-local-test, redirects `TEMP`/`TMP`/`TMPDIR` into the ignored project-local `.browser-tmp/tmp` directory on D:, supplies a random per-run password, disables Vite environment file loading for the app, and ignores optional institutional seeding. Browser requests are restricted to local services; the Google Fonts stylesheet is fulfilled offline. WebSockets are restricted to Vite. Service workers are blocked. The local test fixture uses emulator-only administrative updates to change and restore a synthetic custom role; actual browser sessions authenticate as users.

[Accounts](tests/browser/accounts.ts) maps the nine seeded identities: Super Admin (Assistant Secretary designation), serving Secretary, project coordinator, team leader, scoped reviewer, custom reviewer, ordinary member, suspended member and pending applicant. Each test gets a fresh context. [Access cases](tests/browser/meetings.spec.ts) assert directory/detail or denial gates, executive title scope and zero unexpected page/console errors. [Session checks](tests/browser/session.spec.ts) cover active role changes and the workspace. [Workflow checks](tests/browser/workflows.spec.ts) exercise downloads, switching identities, joint signatures, concurrent API operations, suggestions and award persistence. Some concurrency checks call the portal's real Spark service in the browser rather than simulating clicks.

The document workflow switches from Secretary to ordinary member without reloading the page, then checks that the previous account's executive meeting is absent while the ordinary member can open an allowed meeting but cannot generate its official documents. This complements the fresh-context account tests.

Run the whole suite with one worker, desktop (1440×900) then mobile emulation (390×844). The projects intentionally share seeded state: desktop commits the joint decision, conversion and award; mobile verifies persistence and duplicate protection. Room races use distinct room IDs per viewport. Do not retry a failed mutation against dirty state: restart the full command. A fresh seed is not a production migration. Passing the suite does not verify native mobile devices, production indexes, physical attendance, external delivery, or every manual checklist item.

## Investigating a local Firestore Listen failure

1. Keep the failed assertion and save the trace, error context and matching `firestore-debug.log` under the ignored `.browser-tmp/` directory before starting another emulator run. Note the emulator version and local time zone.
2. In the local trace viewer, match the failed network request to the test step, target and WebChannel handshake. Compare its timestamp with the browser console and emulator log. Check whether an Auth sign-in or a page navigation preceded the failure, and whether the SDK reopened the stream. An HTTP 400 on the WebChannel receive request is not by itself a Firestore permission denial.
3. If the problem reproduces, enable Firestore SDK debug logging for the emulator-only diagnostic run and capture it with traces and the emulator log from that same run. Keep request payloads, headers and session identifiers local. Use a fresh emulator group and leave the strict page/console guard enabled.
