# Local verification of Drive task submissions

The implementation was verified from the existing `develop/v1.1.0` line. It retains `c6fed9e` and `77b60b3` above the requested `f32dc70` baseline. All application data used in verification was synthetic. The browser harness uses the isolated Firebase Auth, Firestore and Storage emulators, a local SQLite D1 adapter and a mock Drive provider. The original Worker public handler matched the supplied file byte for byte at the initial checkpoint. The staging changes preserve its production public routes and verification response.

| Verification | Evidence |
| --- | --- |
| TypeScript | `npm run typecheck` checks the portal and Worker. |
| Frontend and Functions | `npm run build` and `npm --prefix functions run build`. The frontend reports its existing bundle-size advisory. |
| Worker bundling | The Worker and jose resolve in a local browser-platform ESM bundle. |
| Unit tests | 102 passed. Signed-token tests cover the issuer, audience, expiry and signature. Worker tests cover unauthenticated and unassigned access, cross-member and cross-task denials, invalid file signatures, file-count limits, duplicate retries, partial failure recovery, owner and reviewer downloads, and retained earlier versions. |
| Firestore and Storage Rules | 68 passed. `node rules/firestore/rebuild.mjs` confirms the reversible source transformation and generated candidate digest `e1f321d26d0550260926569554f70f8c09032193c02c0343d4ca476bcfb9d827`. The isolated Rules suite covers workflow security, private drafts, duplicate submission denial, review and credit workflows. |
| Browser | 2 passed. Desktop and mobile each uploaded two files, saved notes and a reference link, rejected a duplicate submission, and downloaded through both member history and the Review Inbox. Mobile was a browser viewport rehearsal. |

From the repository root, run the targeted isolated browser and Rules checks sequentially.

```powershell
firebase emulators:exec --only auth,firestore,storage --project demo-sampriti-local-test 'node tests/browser/local.mjs submissionFiles.spec.ts'
firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test 'npm run test:rules'
```

The [staging runbook](DRIVE_SUBMISSIONS_STAGING.md) covers an authorized rehearsal of the existing OAuth connection, private folder policy, deployed route behavior and Free-plan limits at maximum upload size. This local verification used no production member records, credentials, Cloudflare or Drive bindings. The published upload setting stays off unless a Super Admin enables it.
