# Super Admin Google Sign-In Investigation & Resolution Report

**Date:** 2026-12-06  
**Scope:** Investigation of Super Admin Google Sign-In routing to `PendingApprovalScreen` across Auth, Firestore, Bootstrap Custody, `AuthContext`, Spark fallback, and Emulator vs. Production parity (no production Firebase edits, deployments, or Blaze activation performed).

---

## 1. Investigation Summary Across All 6 Areas

1. **Firebase Auth UID & Verified Email Mapping:**
   - [AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx) resolves portal membership strictly by Firebase Auth UID via `getMemberByUid(nextIdentity.uid)` (`members/{uid}`).
   - In `AuthContext.tsx`, `gateState === 'pending_approval'` is triggered solely inside `runProfileSync()` when `syncSelfMemberProfile()` returns `enrollmentRequired: true` — which occurs **only** if `members/{uid}` is missing and neither an unlocked matching `system_settings/bootstrap` record nor an unclaimed, unexpired `member_invites/{lowercaseEmail}` entry matches.

2. **Existing Super Admin Membership Record & Bootstrap Custody Lock:**
   - Under [firestore.rules](file:///d:/union/firestore.rules), once `system_settings/bootstrap` is claimed (`claimedByUid != null` or `bootstrapLocked == true`), it is **permanently locked** against re-claiming via email match (`bootstrapMatchesUnlocked`), and `member_invites` cannot create or promote a `super_admin`.
   - Any Super Admin sign-in on an existing custodial account relies on `members/{uid}` already existing for that exact Firebase Auth UID (or explicit two-step custody succession via `system_settings/succession`). A newly minted Firebase Auth UID (for example from an unlinked Google sign-in or an unseeded emulator user) will intentionally NOT bypass an already-locked bootstrap custodian record by email alone.

3. **Google Sign-In & Account Initialization Token Timing (`AuthContext.tsx`):**
   - Previously, `runProfileSync()` called `backendApi.syncSelfMemberProfile(...)` **before** calling `firebaseAuthAdapter.refreshIdentity()`.
   - When `onAuthStateChanged` fired immediately after redirect/OAuth linking with `forceRefresh = false` ([firebaseAuth.ts](file:///d:/union/src/services/auth/firebaseAuth.ts)), `request.auth.token.email_verified` in Firestore Security Rules (`isEmailVerified()`) could lag behind `user.reload()`.
   - Also, `PendingApprovalScreen` ([AccessStates.tsx](file:///d:/union/src/components/auth/AccessStates.tsx)) ignored `pendingVerifiedRole`, showing a generic member enrollment request form even when a pre-authorized Super Admin or Secretary simply needed `email_verified` token refresh or verification.

4. **Local Emulator vs. Production Authentication Parity:**
   - **Local Emulator (`vite --mode emulator` on `demo-sampriti-local-test`):** Connects Auth Emulator (`127.0.0.1:9099`) and Firestore Emulator (`127.0.0.1:8080`) using synthetic data seeded by [seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs), where the seeded custodian is `superadmin.demo@sampriti.local` (`uid: demo_super_admin_1`, `bootstrapLocked: true`). Clicking **Continue with Google** with any personal/production Super Admin email in the emulator signs in as a new synthetic emulator UID with no `members/{uid}` record in Firestore Emulator, causing `AuthContext` to enforce invite-only gating and route to `PendingApprovalScreen`.
   - **Production Spark Mode (`VITE_USE_CLOUD_FUNCTIONS=false`) vs. Blaze Mode (`VITE_USE_CLOUD_FUNCTIONS=true`):** Cloud Functions ([functions/src/index.ts](file:///d:/union/functions/src/index.ts)) reads `process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL` (`functions/.env`) as fallback if `system_settings/bootstrap` is absent. Spark client mode ([sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)) cannot read server env files and relies exclusively on Firestore `system_settings/bootstrap` or pre-created `members/{uid}` (via [bootstrap-super-admin.mjs](file:///d:/union/scripts/bootstrap-super-admin.mjs) after enabling Firebase Auth **"Link accounts that use the same email"**).

---

## 2. Root Causes Identified

1. **Primary Cause in Local Acceptance Environment:** Signing in via Google inside the isolated Auth Emulator (`demo-sampriti-local-test`) created a separate synthetic emulator UID not mapped to `demo_super_admin_1`, with no emulator indicator on [LoginPage.tsx](file:///d:/union/src/components/auth/LoginPage.tsx) or [AccessStates.tsx](file:///d:/union/src/components/auth/AccessStates.tsx).
2. **Auth Token Refresh Ordering Bug & Pending Diagnostic Gap (App Logic):** `runProfileSync()` called `refreshIdentity()` **after** `syncSelfMemberProfile()` instead of pre-refreshing ID token claims first, and `PendingApprovalScreen` concealed `pendingVerifiedRole` verification requirements.
3. **Production Operational Prerequisites (When Not Yet Run on Spark):** If a production Firebase project runs in Spark mode (`VITE_USE_CLOUD_FUNCTIONS=false`) without `system_settings/bootstrap` or `scripts/bootstrap-super-admin.mjs` seeded for the live Google Sign-In UID (or with unlinked Email vs. Google Auth UIDs), `members/{googleUid}` will not exist and Google Sign-In will safely land on `pending_approval`.

---

## 3. Secure Fixes Applied (Preserving All Security Invariants)

- **[AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx):** Updated `runProfileSync()` to force-refresh `firebaseAuthAdapter.refreshIdentity()` **before** invoking `syncSelfMemberProfile()`, ensuring `request.auth.token.email_verified` and token claims are fresh before Firestore Rules evaluation.
- **[LoginPage.tsx](file:///d:/union/src/components/auth/LoginPage.tsx):** Added an explicit **Isolated Emulator Demo Mode** helper card (rendered strictly when `USE_FIREBASE_EMULATORS === true`) with one-click fill buttons for seeded accounts (`superadmin.demo@sampriti.local`, `secretary.demo@sampriti.local`, `reviewer.demo@sampriti.local`, `member.demo@sampriti.local`) and clear explanation that emulator Google Sign-In creates isolated synthetic accounts.
- **[AccessStates.tsx](file:///d:/union/src/components/auth/AccessStates.tsx):** Updated `PendingApprovalScreen` to detect `USE_FIREBASE_EMULATORS` and display `pendingVerifiedRole` email-verification controls (`Resend Verification Email` + `Check Verification & Retry`) instead of misleading pre-approved admins into submitting member access requests.
- **Zero Weakening:** No hardcoded Super Admin email bypasses added; `firestore.rules`, invite-only enforcement, claimed bootstrap lock, and revocation protections remain untouched.

---

## 4. Remaining Work Before Live Production Google Sign-In Verification

When you are ready to inspect/configure the live Firebase project (requires your explicit approval; not touched today):
1. Verify in **Firebase Console → Authentication → Settings → User account linking** that **"Link accounts that use the same email"** is enabled so Email/Password and Google Sign-In resolve to the exact same UID.
2. Verify in live Firestore that your active custodian document exists at `members/<your_live_google_uid>` (`role: 'super_admin'`, `status: 'active'`) matching `system_settings/bootstrap.claimedByUid` (or, if unclaimed on a fresh Spark project, run `scripts/bootstrap-super-admin.mjs` or initialize an unlocked `system_settings/bootstrap` doc pointing to the designated email).
3. Ensure the portal build deployed to production contains this updated [AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx) pre-refresh fix and re-deploy `firestore.rules` + frontend when ready.
