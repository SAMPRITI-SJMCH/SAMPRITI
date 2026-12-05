# SAMPRITI Portal — Local Acceptance Testing Checklist (Isolated Emulators)

> **Environment Isolation Guarantee:** All commands and credentials below run against `http://127.0.0.1:5173/` using `.env.emulator.local` (`projectId=demo-sampriti-local-test`) connected solely to local Firebase Emulators (`Auth :9099`, `Firestore :8080`, `Storage :9199`, `Emulator UI :4000`). **Zero production data (`union-management-system-e455e`) or `sampriti.live` resources are accessed.**

---

## Quick Access Details

- **Portal URL:** http://127.0.0.1:5173/
- **Central Administration Studio URL:** http://127.0.0.1:5173/admin
- **Firebase Emulator UI URL:** http://127.0.0.1:4000/

### Emulator-Only Test Accounts
| Role | Email | Password | Notes |
| :--- | :--- | :--- | :--- |
| **Super Admin (Primary Owner)** | `superadmin.demo@sampriti.local` | `DemoPassword#2026` | Initial custodian (`bootstrapLocked: true`) |
| **Secretary (Nominee Account #2)** | `secretary.demo@sampriti.local` | `DemoPassword#2026` | Use to test Secretary draft restrictions & Step-2 Succession Acceptance |
| **Editorial Member** | `member.demo@sampriti.local` | `DemoPassword#2026` | Use to test standard member view & denied admin access |
| **Pending Applicant** | `applicant.demo@sampriti.local` | `DemoPassword#2026` | Pre-seeded in **Member Directory → Pending Access Requests** |

*(To reset demo data at any time without affecting production: run `node scripts/seed-emulator-demo.mjs`.)*

---

## Step-by-Step Verification Checklist

### 1. Authentication, Isolation & Security Locks
- [ ] Sign in at http://127.0.0.1:5173/ with **`superadmin.demo@sampriti.local`** / **`DemoPassword#2026`**.
- [ ] Confirm Dashboard loads synthetic metrics (`Annual Journal Volume Release`, `Copyedit Original Research Manuscripts`).
- [ ] Open **Member Directory** (`/members`) and confirm **Pending Access Requests (1)** shows `T. Behera (applicant.demo@sampriti.local)`.
- [ ] Open **Navigation** & `/admin/branding` — verify essential modules (**Dashboard**, **Member Directory**, **Admin Studio**) display `Locked Visible` checkboxes that cannot be disabled.

### 2. Draft → Live Preview → Publish → Instant App Updates (No Rebuild)
- [ ] Navigate to **Admin Studio → Branding & Nav** (`/admin/branding`).
- [ ] Edit **Masthead Short Name** (e.g., `"SAMPRITI BETA"`), pick a different **Primary Color**, and rename `"Events & Activities"` to `"Events Hub"`.
- [ ] Click **Preview Draft**:
  - [ ] Confirm amber `"Isolated Live Draft Preview Active"` banner appears.
  - [ ] Confirm sidebar immediately reflects `"SAMPRITI BETA"`, the new sidebar color, and `"Events Hub"`.
- [ ] Navigate to **Categories & Lists** (`/admin/taxonomy`) and add an event category (e.g., `"Clinical Debate"`). Click **Save Draft**.
- [ ] Navigate to **Policy & Leaderboard** (`/admin/policy`):
  - [ ] Change **Secretary Max Credit Award** from `50` to `40`.
  - [ ] Change **Top Podium Count** to `2` and add an Achievement Milestone.
- [ ] Enter a **Change Summary** and click **Publish Changes**:
  - [ ] Confirm `Live Version: v2` updates cleanly and preview banner exits.
  - [ ] Visit `/events` -> Click **New Event** -> Confirm `"Clinical Debate"` appears in the Category dropdown without any reload/rebuild.
  - [ ] Visit `/leaderboard` -> Confirm Podium displays **Top 2** only (`podiumSize: 2`).

### 3. Immutable Version History & One-Click Rollback
- [ ] Return to **Admin Studio → Versions** (`/admin/versions`).
- [ ] Confirm `v1` and `v2` both appear with timestamps, publisher name, and change summary.
- [ ] Click **Rollback** on **`v1`** -> Confirm prompt.
- [ ] Verify **Live Version** advances to **`v3`** (`rollback from sampriti_v0001`), and sidebar masthead + nav immediately restore back to `"SAMPRITI"` and `"Events & Activities"`.

### 4. Two-Step Super Admin Succession (Two Test Accounts)
- [ ] Navigate to **Admin Studio → Roles & Succession** (`/admin/roles`).
- [ ] Select **`R. Mohanty (secretary.demo@sampriti.local)`**, enter confirmation email **`secretary.demo@sampriti.local`**, leave outgoing transition as **Step Down to Secretary**, and click **Nominate Incoming Super Admin**.
- [ ] Confirm pending nomination panel displays, then click **Sign Out**.
- [ ] Sign in with **`secretary.demo@sampriti.local`** / **`DemoPassword#2026`**.
- [ ] Open **Admin Studio** (`/admin`) -> Confirm **Pending Super Admin Custody Invitation** banner appears.
- [ ] Click **Verify & Accept Super Admin Custody**:
  - [ ] Confirm custody succeeds cleanly (`R. Mohanty` is now `Super Admin`, `Primary Institutional Owner` updates to `secretary.demo@sampriti.local`, and `Dr. A. Patnaik` is now `Secretary`).
- [ ] Sign out and sign back in as **`superadmin.demo@sampriti.local`** -> Confirm `superadmin.demo@sampriti.local` now sees **Secretary** role (locked out of security fields in Policy tab and cannot publish/rollback or access Role Governance).

### 5. Mobile & Secretary Draft Checks
- [ ] Resize browser window to mobile width (~`390px`) and verify sidebar drawer (`Menu` button), Admin Studio toolbar buttons, tab pills, and tables scroll/wrap cleanly without layout breakage.
- [ ] Verify Secretary (`superadmin.demo` after step-down) sees `"Security fields locked to Super Admin"` on Policy tab and cannot publish or change `registrationMode`.
