# SAMPRITI Portal — Stage 2.2 Local Acceptance Testing Checklist (Isolated Emulators)

> **Environment Isolation Guarantee:** All URLs and credentials below connect solely to local Firebase Emulators (`Auth :9099`, `Firestore :8080`, `Storage :9199`, `Emulator UI :4000`) with `.env.emulator.local` (`projectId=demo-sampriti-local-test`). **Zero production data (`union-management-system-e455e`) or `sampriti.live` resources are accessed.**

---

## Quick Access Details

- **Portal URL:** http://127.0.0.1:5173/
- **Central Administration Studio URL:** http://127.0.0.1:5173/admin
- **Firebase Emulator UI URL:** http://127.0.0.1:4000/

### Emulator-Only Test Accounts
| Role | Email | Password | Seeded Session Ledger Credits |
| :--- | :--- | :--- | :--- |
| **Super Admin (Primary Owner)** | `superadmin.demo@sampriti.local` | `DemoPassword#2026` | `85` (2025–2026) + `35` (2026–2027) = `120` lifetime |
| **Secretary (Nominee #2)** | `secretary.demo@sampriti.local` | `DemoPassword#2026` | `50` (2025–2026) + `35` (2026–2027) = `85` lifetime |
| **Editorial Member** | `member.demo@sampriti.local` | `DemoPassword#2026` | `40` (2026–2027) = `40` lifetime |
| **Pending Applicant** | `applicant.demo@sampriti.local` | `DemoPassword#2026` | `0` (pending access request in `/members`) |

*(To reset demo data at any time: run `node scripts/seed-emulator-demo.mjs` against running local emulators.)*

---

## Step-by-Step Verification Checklist

### 1. Administration Studio Organization & Usability Refinements
- [ ] Sign in at http://127.0.0.1:5173/ with **`superadmin.demo@sampriti.local`** / **`DemoPassword#2026`**.
- [ ] Click **Admin Studio** in the sidebar to open `/admin`.
- [ ] Confirm the scalable left sidebar shows all 8 institutional sections (`Overview`, `Appearance & Branding`, `Members & Governance`, `Academic Sessions`, `Events & Competitions`, `Workflows & Credits`, `Website Manager`, `System & Recovery`) plus a prominent **Back to Portal** button.
- [ ] Confirm `Overview`, `Members & Governance`, `Academic Sessions`, `Website Manager`, and `System & Recovery` do **not** show the Draft/Preview/Publish toolbar.
- [ ] Open **Website Manager** (`/admin/website`) and confirm it transparently shows readiness status for Stage 2.4 without misleading placeholder buttons.

### 2. Unsaved Edits Warning, Direct Logo Upload & Confirmation Modals
- [ ] Open **Appearance & Branding** (`/admin/branding`).
- [ ] Upload a PNG/JPG logo using **Upload Logo** (or paste a safe `/logo.png` URL). Confirm thumbnail preview appears and upload errors fall back cleanly to the URL input if needed.
- [ ] Edit a label without saving -> Confirm the rose **Unsaved Browser Edits** badge appears.
- [ ] Click another Admin Studio section -> Confirm the styled **"Leave With Unsaved Edits?"** modal dialog intercepts accidental navigation. Stay, click **Save Draft**, confirm **Saved Draft Pending Publish** badge appears.
- [ ] Click **Preview Changes** -> Confirm **Preview Mode Active** badge and amber preview banner appear.
- [ ] Click **Publish Live** -> Confirm the styled **"Publish Changes Live?"** confirmation modal opens cleanly -> Confirm -> Verify live update without rebuild.
- [ ] Open **Reset to Live Settings** and confirm the confirmation modal opens before discarding edits.

### 3. Dashboard Charts, Empty States & Credit Ledger Accuracy
- [ ] Return to **Dashboard** (`/`).
- [ ] Verify **Top Credit Contributors** shows readable names (`A. Patnaik`, `R. Mohanty`, `S. Dash`) on the X-axis and rich tooltips displaying role, designation, session credits, and lifetime total.
- [ ] Verify **Verified Society Credits** card matches the exact sum of the ledger entries shown for the selected session (`75` in `2026–2027` across 3 entries; `245` cumulative lifetime sum across all active members).
- [ ] Switch the sidebar **Academic Session** selector to **`2025–2026 (Archived)`** -> Confirm historical navy archive banner renders cleanly, Dashboard shows Volume 3 archive stats (`135` session credits), and Leaderboard shows the frozen snapshot alongside lifetime totals. Switch back to `2026–2027`.

### 4. Academic Sessions, Resumable Annual Rollover & Handover
- [ ] Open **Admin Studio → Academic Sessions** (`/admin/sessions`).
- [ ] Review preflight summary under `2026–2027` (`1` unfinished task `Copyedit Original Research Manuscripts`, `1` ongoing/upcoming event `Annual Journal Volume Release`).
- [ ] Choose next session **`2027–2028`**, select **`Carry forward unfinished tasks into next session`**, click **Save Step 1 Checkpoint**. Reload the browser page (`F5`) and verify **"Saved Progress: preflight reviewed (Safe to Resume)"** persists cleanly!
- [ ] Click **Capture Snapshots Now** -> Confirm **Complete Annual Rollover** confirmation modal -> Confirm.
- [ ] Verify **`2026–2027`** moves to **Historical Session Archives** with frozen office bearers and session leaderboard snapshots, **`2027–2028`** becomes the single Active Session, the carried-forward task appears in `2027–2028`, and member lifetime totals (`120`, `85`, `40`) remain preserved intact without deletion or recalculation.

### 5. Audit Explorer, Rollback & Mobile Check
- [ ] Open **Admin Studio → System & Recovery** (`/admin/system`).
- [ ] Confirm **Security & Administrative Activity Log** shows plain-English activity headlines + descriptions, with a working **Technical Details** toggle that reveals raw JSON metadata.
- [ ] Test **Rollback** confirmation modal on configuration history (`v1`).
- [ ] Verify two-step Super Admin Succession in **Members & Governance** (`/admin/members`) works independently of session rollover.
- [ ] Resize viewport to ~`390px` width and confirm mobile Admin Studio horizontal pill bar, sidebar drawer, modals, and tables remain accessible without overflow.

---

## Stage 2.3 Verification — Dynamic Roles, Granular Permissions & Configurable Workflow Engine

### Demo Custom Role Account
- Sign in as `reviewer.demo@sampriti.local` (`DemoPassword#2026`), who holds `role: "member"` plus the custom **`Proofreading Lead`** (`proofreading_lead`) role granting **`submissions.review`** only.
- Confirm:
  - The member can access Tasks & Submissions, inspect peer submissions in the Review Queue, and approve or request revisions on workflows allowing `proofreading_lead` (e.g., `Journal Article Publication`).
  - Self-approval on own submissions is blocked, and non-granted controls (Event Management, Member Directory management, Publish Config, Academic Sessions, Roles) remain hidden and blocked at rule level.

### Role & Permission Matrix (`Admin Studio -> Members & Governance`)
- Sign in as `superadmin.demo@sampriti.local` (`DemoPassword#2026`) and open `/admin/members`.
- Open the **Custom Roles & Permissions Matrix** sub-tab (`RolePermissionDesigner`) and verify the 3 seeded roles (`Proofreading Lead`, `Event & Symposium Convener`, and archived `Previous Volume Liaison`).
- Verify reserved Website CMS permission (`website.manage_reserved`) is shown as locked/reserved and cannot be activated.
- Create or duplicate a custom role with selected permissions (e.g., `events.manage` + `announcements.manage`), click **Access Preview** to inspect granted vs. restricted capabilities, and assign it to `member.demo@sampriti.local`.
- Archive the temporary custom role and confirm active members assigned to it are immediately cleared and lose granted privileges.

### Visual Workflow Builder (`Admin Studio -> Workflows & Credits`)
- Open `/admin/policy` and verify the **Workflow Template Designer** sub-tab (`WorkflowDesignerTab`).
- Inspect the 6 seeded published workflow presets (`General Task Assignment`, `Journal Article Publication`, `Creative Writing`, `Photography`, `Research Activities`, `Editorial Review`).
- Load or edit a workflow template: add/rename/reorder a stage, configure transitions, toggle submission requirements (`requireAttachment`, `minSummaryLength`, `checklistPrompt`), and inspect live **Flow Preview** and validation checks (rejects missing start stage, unreachable completion stage, or dead-end non-terminal stage).
- Save Draft -> Publish -> verify new immutable `workflow_versions` entry -> test **1-Click Rollback** to `v1`.

### Workflow Task Binding, Validation & Archived Session Lock
- Navigate to **Tasks** (`/tasks`) and create a new task bound to a published workflow (e.g., `Photography` or `Journal Article Publication`) assigned to `member.demo@sampriti.local`.
- Verify editing the task later locks its pinned `workflowVersionId` / `workflowSnapshot` selector so in-flight rules cannot be mutated silently.
- Sign in as `member.demo@sampriti.local`, open the task submission dialog, and confirm submission requirements (e.g., checklist confirmation, minimum summary length, allowed attachment types) are enforced before submit.
- Verify tasks and submissions belonging to the archived academic session (`2025-2026` / `Academic Session 2025–2026 (Volume 3)`) cannot be edited or re-scored while historical credits remain intact.

