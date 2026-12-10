# Stage C Custom Subdomain Deployment Report (`portal.sampriti.live`)

**Initial Custom Domain Registration:** `2026-12-10T17:34:28Z`  
**Post-DNS Verification Timestamp:** `2026-12-10T17:57Z` (`2026-12-10T23:27+05:30`)  
**Baseline Preserved:** `b0f4d89` *(Stage B Hosting report; `6913a35` Stage C draft; tags `c9272b3` and `ab8e989` preserved)*  
**Target Firebase Project:** `union-management-system-e455e` (Project Number `560916674912`)  
**Custom Domain Resource:** `projects/union-management-system-e455e/sites/union-management-system-e455e/customDomains/portal.sampriti.live`  
**Fallback Production URL (Active):** `https://union-management-system-e455e.web.app` *(Release `1796922124734000`, HTTP `200`)*  
**Current Status:** **DNS Propagated — Awaiting Firebase SSL Certificate Issuance (`CERT_VALIDATING`)** *(no configuration changes needed; automatic Firebase polling/provisioning in progress)*

---

## 1. Post-DNS Propagation & Firebase Provisioning Verification

| Check Item | Verified Result | Exact Observed Evidence |
| :--- | :--- | :--- |
| **1. CNAME Propagation (`portal.sampriti.live`)** | **Propagated** | Both Windows `Resolve-DnsName` (`TTL 135`) and Google Public DNS `dns.google` (`Status: 0`, `TTL 300`) resolve `portal.sampriti.live` → `CNAME union-management-system-e455e.web.app`. |
| **2. ACME TXT Propagation (`_acme-challenge.portal.sampriti.live`)** | **Propagated** | Both Windows `Resolve-DnsName` (`TTL 300`) and Google Public DNS `dns.google` (`Status: 0`, `TTL 300`) return `"D7W_9WtwKNqoBHGtyd9tSaXXBUEnqy80NIIWEWBooEk"`. |
| **3. Firebase Domain Ownership & Hosting Link** | **Polling / Pending Sync** | At `checkTime: 2026-12-10T17:57:02.259639392Z`, Firebase Hosting API reports `hostState: "HOST_UNHOSTED"`, `ownershipState: "OWNERSHIP_MISSING"`, `issues: []`. Both records are already visible on `dns.google`, so Firebase's background verifier has not yet run its post-propagation cycle. |
| **4. SSL Certificate & HTTPS SPA Routes (`https://portal.sampriti.live`)** | **Pending Certificate (`CERT_VALIDATING`)** | `cert.type: "TEMPORARY"`, `cert.state: "CERT_VALIDATING"`. Until Firebase completes provisioning (`CERT_ACTIVE`), direct HTTPS checks to `/`, `/admin`, `/admin/website`, `/admin/system`, and `/website-preview` fail TLS hostname validation with **`ERR_TLS_CERT_ALTNAME_INVALID`**. |
| **5. Google OAuth & Super Admin Readiness** | **Verified Ready** | `authorizedDomains` includes `portal.sampriti.live`, `union-management-system-e455e.web.app`, `union-management-system-e455e.firebaseapp.com`, and `localhost`; `google.com` OAuth is enabled (`clientIdSet: true`); Super Admin `vyQyD9FUAYQlQ6psNkatF1BPR7o2` verified (`emailVerified: true`, `customClaims: { role: 'super_admin' }`, `memberRole: 'super_admin'`, `memberStatus: 'active'`, `bootstrapLocked: true`). |
| **6. Original `sampriti.live` Preservation** | **Verified Unchanged** | `sampriti.live` retains `A 199.36.158.100` and `TXT hosting-site=sampriti-d6fcf`; `https://sampriti.live/` returns `HTTP 200` (*"SAMPRITI \| The Scholarly Editorial of Shri Jagannath Medical College & Hospital (SJMCH), Puri"*); `sampriti-d6fcf` remains untouched. |
| **7. Spark Billing & Service Restraint** | **Verified Preserved (`$0/month`)** | `cloudbilling` confirms `billingEnabled: false`. Cloud Storage, Cloud Functions, and IAM remain untouched/disabled. |
| **8. Fallback Endpoint Availability** | **Verified Active (`HTTP 200`)** | `https://union-management-system-e455e.web.app/` returns `HTTP 200` matching `dist/index.html` (`matches dist:true`). |

---

## 2. Post-Provisioning Verification Checklist (Once `CERT_ACTIVE` Completes)

Do **not** alter the Name.com DNS records or delete/re-create `portal.sampriti.live` while `cert.state` is `CERT_VALIDATING` (re-creating resets the ACME challenge token). Once Firebase Hosting finishes provisioning (typically 15–60 minutes, up to 24 hours):

1. Confirm in Firebase Console (`union-management-system-e455e` → Hosting → Custom domains) that `portal.sampriti.live` shows **Connected** (`hostState: HOST_ACTIVE`, `ownershipState: OWNERSHIP_ACTIVE`, `certState: CERT_ACTIVE`).
2. Verify HTTPS `HTTP 200` + valid TLS across all SPA routes:
   - `https://portal.sampriti.live/`
   - `https://portal.sampriti.live/admin`
   - `https://portal.sampriti.live/admin/website`
   - `https://portal.sampriti.live/admin/system`
   - `https://portal.sampriti.live/website-preview`
3. Open `https://portal.sampriti.live` in Chrome, complete Google Sign-In as Super Admin (`vyQyD9FUAYQlQ6psNkatF1BPR7o2`), verify direct Dashboard entry and route refresh, and populate institutional asset metadata under **Admin Studio → System & Recovery → Asset Register** (keeping credentials/tokens out of Firestore).
4. Confirm `https://sampriti.live/` continues loading cleanly and **`https://union-management-system-e455e.web.app`** remains healthy as fallback.
