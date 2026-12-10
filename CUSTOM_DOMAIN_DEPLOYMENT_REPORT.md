# Stage C Custom Subdomain Deployment Report (`portal.sampriti.live`)

**Execution Timestamp:** 2026-12-10T17:34Z (`2026-12-10T23:04+05:30`)  
**Baseline Preserved:** `b0f4d89` *(Stage B Hosting report; tags `c9272b3` and `ab8e989` preserved)*  
**Target Firebase Project:** `union-management-system-e455e` (Project Number `560916674912`)  
**Custom Domain Resource:** `projects/union-management-system-e455e/sites/union-management-system-e455e/customDomains/portal.sampriti.live`  
**Fallback Production URL (Active):** `https://union-management-system-e455e.web.app` *(Release `1796922124734000`, HTTP `200`)*  
**Current Execution State:** **PAUSED AT MANUAL DNS CONFIGURATION (Name.com)** — Awaiting domain owner DNS updates before SSL certificate issuance and live `https://portal.sampriti.live` smoke verification can complete.

---

## 1. Boundary & Resource Isolation Verification

| Resource / Control Plane | Verified State | Evidence Summary |
| :--- | :--- | :--- |
| **Spark Billing & Paid Services** | **Preserved (`$0/month`)** | Cloud Billing API verified `billingEnabled: false`. No Cloud Functions, Storage buckets, or Blaze billing activated; IAM unchanged. |
| **Original Website (`sampriti-d6fcf` / `sampriti.live`)** | **Untouched (`HTTP 200`)** | Targeted exclusively `union-management-system-e455e`. `https://sampriti.live/` continues returning `HTTP 200`; existing DNS (`@` `A 199.36.158.100`, `www` `CNAME sampriti.live`, `@` `TXT hosting-site=sampriti-d6fcf`, `NS ns1hwy.name.com`–`ns4ksy.name.com`) untouched. |
| **Fallback Hosting Endpoint** | **Active (`HTTP 200`)** | `https://union-management-system-e455e.web.app` remains live at release `1796922124734000` (`version 49ea0748812e877a`). |
| **Firebase Auth & Google OAuth** | **Verified Compatible** | `identitytoolkit` config confirms `google.com` OAuth enabled (`enabled: true`, `clientIdSet: true`) and `authorizedDomains` includes `localhost`, `union-management-system-e455e.firebaseapp.com`, `union-management-system-e455e.web.app`, and **`portal.sampriti.live`**. |

---

## 2. Firebase Hosting Custom Domain Status & Exact Required DNS Records

Firebase Hosting custom domain registration succeeded (`HTTP 200`, `createTime: 2026-12-10T17:34:28.587594540Z`):
- **Current State:** `hostState: "HOST_UNHOSTED"`, `ownershipState: "OWNERSHIP_MISSING"`, `cert.state: "CERT_VALIDATING"`, `certPreference: "GROUPED"`

To complete ownership verification, SSL provisioning, and routing without affecting `sampriti.live`, add **ONLY** the following two subdomain records at **Name.com**:

| Record # | DNS Record Type | Name.com **Host** Field *(relative to `sampriti.live`)* | Full Record Name (FQDN) | **Answer / Value** | TTL | Purpose |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **`CNAME`** | **`portal`** | `portal.sampriti.live` | `union-management-system-e455e.web.app` | `300` *(or Default)* | Routes `portal.sampriti.live` traffic & HTTP ACME check to the standalone portal Hosting site. |
| **2** | **`TXT`** | **`_acme-challenge.portal`** | `_acme-challenge.portal.sampriti.live` | `D7W_9WtwKNqoBHGtyd9tSaXXBUEnqy80NIIWEWBooEk` | `300` *(or Default)* | Proves ownership & authorizes managed Let's Encrypt/Google TLS certificate issuance for `portal.sampriti.live`. |

*(Note: Verify in Firebase Console → `union-management-system-e455e` → Hosting → Custom domains whether Firebase Console additionally prompts for a `hosting-site` check or transitions cleanly once `_acme-challenge.portal` `TXT` + `portal` `CNAME` propagate. Because RFC 1034 prohibits placing a `TXT` record directly on the same host `portal.sampriti.live` as a `CNAME`, `_acme-challenge.portal` + `portal` `CNAME` is the exact RFC-compliant pair returned by Firebase Hosting.)*

---

## 3. Manual Name.com DNS Execution Steps (Preserving `sampriti.live`)

1. Sign in to **Name.com** and open **My Domains → `sampriti.live` → Manage DNS Records**.
2. **Do NOT edit, pause, or delete** any existing records:
   - Keep `@` (`sampriti.live`) **`A`** `199.36.158.100`
   - Keep `@` (`sampriti.live`) **`TXT`** `hosting-site=sampriti-d6fcf`
   - Keep **`www`** **`CNAME`** `sampriti.live`
   - Keep all **`NS`**, **`MX`**, or email verification records intact.
3. Click **Add Record** for **Record 1 (`CNAME`)**:
   - **Type:** `CNAME`
   - **Host:** `portal`
   - **Answer:** `union-management-system-e455e.web.app`
   - **TTL:** `300`
4. Click **Add Record** for **Record 2 (`TXT`)**:
   - **Type:** `TXT`
   - **Host:** `_acme-challenge.portal`
   - **Answer:** `D7W_9WtwKNqoBHGtyd9tSaXXBUEnqy80NIIWEWBooEk`
   - **TTL:** `300`
5. Save both records and wait 5–15 minutes (up to DNS TTL propagation), then notify the agent to run Stage C Step 8–9 post-DNS checks (`HOST_ACTIVE`, `CERT_ACTIVE`, HTTPS SPA routes, Google OAuth on `https://portal.sampriti.live`, and `sampriti.live` integrity check).

---

## 4. Pending Post-DNS Checks (Will Run Immediately After You Confirm DNS Update)

1. Confirm `Resolve-DnsName` on `portal.sampriti.live` (`CNAME`) and `_acme-challenge.portal.sampriti.live` (`TXT`).
2. Poll Firebase Hosting `customDomains/portal.sampriti.live` until `hostState == "HOST_ACTIVE"`, `ownershipState == "OWNERSHIP_ACTIVE"`, and `cert.state == "CERT_ACTIVE"`.
3. Verify HTTPS (`HTTP 200` + valid TLS) for `https://portal.sampriti.live`, `/admin`, `/admin/website`, `/admin/system`, and `/website-preview`.
4. Confirm interactive Google Sign-In on `https://portal.sampriti.live` succeeds for Super Admin UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2`, verify `https://sampriti.live/` remains untouched, confirm `billingEnabled: false`, and finalize `CUSTOM_DOMAIN_DEPLOYMENT_REPORT.md`.
