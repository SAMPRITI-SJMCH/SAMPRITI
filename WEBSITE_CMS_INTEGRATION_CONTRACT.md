# Stage 2.5 Website CMS Integration Contract (`sampriti.live`)

**Status:** Contract-first declarative Firestore & Storage specification.  
**Important Boundary:** The existing `sampriti.live` source code has **not** been inspected yet. Actual wiring into the live site is scheduled for **Stage 3** after repository inspection. Zero framework assumptions (works identically with React, Next.js, Astro, static SSG, or Firestore REST API).

---

## 1. Read-Only Public Collections Consumed by `sampriti.live`

External public visitors and the `sampriti.live` frontend must **ONLY** read the explicitly isolated public-safe collections below (never operational portal collections):

| Collection | Document Key / Query | Purpose | Security Invariants Enforced in Rules |
| :--- | :--- | :--- | :--- |
| `website_published` | `sampriti` (singleton) | Lightweight current release pointer (`currentReleaseId`, `currentReleaseNumber`, `appearance`, `navigation`, `seo`, `sitemapEntries`, `publicFeeds`). | `allow read: if resource != null`. Only `cms.publish` may update atomically paired with `website_releases`. `publicRegistrationEnabled` locked `false`. |
| `website_releases` | `sampriti_r0001`, ... (`where('siteId', '==', 'sampriti'), orderBy('releaseNumber', 'desc')`) | Append-only immutable full site release snapshots including compiled `pages[]`, appearance, nav, SEO, and sitemap entries so visitors never see partial updates. | `allow read: if resource != null`, `allow update, delete: if false`. |
| `website_page_versions` | `page_home_v0001`, ... | Immutable per-page snapshots referenced by `website_releases`. | `allow read: if resource != null`, `allow update, delete: if false`. |
| `publications` | `where('status', '==', 'published')` | Magazines, journal issues, newsletters, articles, and research publications. | Unauthenticated/public read strictly gated to `status == 'published'`. Draft/archived docs inaccessible without CMS role. |
| `editorial_boards` | `where('status', '==', 'published')` | Session-scoped faculty advisor and student office-bearer rosters (`approvedForPublicDisplay == true`). | Only explicitly curated public fields (`displayName`, `publicDesignation`, `departmentOrBatch`, `bio`, optional `photoUrl`). Private phones/credentials never imported. |
| `media_assets` | `where('status', '==', 'published')` | Approved public website banners, logos, gallery photos, and publication PDFs. | Draft media (`status != 'published'`) and Storage files under `/cms_media/draft/*` are inaccessible publicly. |
| `public_events` | All documents | Sanitized non-PII upcoming/active events & competitions. | Strips `meetingLink`, `organizerUids`, `roundRules`; enforces `publicRegistrationEnabled: false` until Stage 3 intake controls. |
| `public_announcements` | All documents | Curated public society notices explicitly promoted by CMS editors. | Internal announcements not explicitly promoted stay private inside `announcements`. |
| `public_achievements` | All documents | Curated society honors and student awards. | Non-PII display fields only (`recipientLabel`, `title`, `description`, `awardedDate`). |
| `public_results` | All documents | Officially finalized & published competition podiums (`winner`, `runner_up`, `third_place`). | Firestore Rules verify `competition_results/$(sourceResultId).data.status == 'published'`. Unofficial/draft client rankings are blocked. |

---

## 2. Forbidden Collections (Never Accessible by Public Website Visitors)

`sampriti.live` public readers must **never** request or depend upon:
- `members/*` or `members/*/private/*`
- `website_drafts/*` or `website_pages/*` (working page docs contain `draftSections` and are isolated strictly to CMS staff)
- `events/*`, `event_registrations/*`, `event_entry_links/*`, `competition_entries/*`, `judge_scores/*`
- `tasks/*`, `task_submissions/*`, `credit_transactions/*`, `audit_logs/*`, `config_drafts/*`

---

## 3. Storage Asset Separation & Production Billing Boundary

- **Draft Storage Path (`/cms_media/draft/{assetId}/{fileName}`):** Readable only by authenticated users holding an active Stage 2.5 CMS permission (`cms.media.manage`, etc.). Draft uploads do not mint public URLs until promoted.
- **Public Storage Path (`/cms_media/public/{assetId}/{fileName}`):** Readable publicly **only** when Firestore `media_assets/{assetId}.status == 'published'`. Direct deletions are rejected while `status == 'published'` or `activePublishedReleaseRefs > 0`.
- **Production Firebase Storage & Blaze Billing Caveat:** While Firebase Storage Rules execute transparently in local emulators, provisioning or scaling Firebase Storage buckets (`union-management-system-e455e`) in production is subject to Firebase project billing policies. Curated HTTPS external URLs (`sourceType: 'external_url'`) are supported as a documented non-Blaze option, with clear UI warnings that third-party links are not permanent Storage backups.
- **URL & Markup Guarantees:** All URLs require `https://` or relative `/` paths (plus `http://127.0.0.1:...` / `localhost:...` for local emulator testing only); SVG uploads containing potential scripts are blocked; `<script>`, `<iframe>`, `javascript:`, `vbscript:`, `data:text/html`, and inline `onerror`/`onload` attributes are rejected at both client validation and `firestore.rules`.

---

## 4. Stage 3 Wiring Checklist (For Future Inspection of `sampriti.live`)

1. Fetch `website_published/sampriti` → read `currentReleaseId`.
2. Fetch `website_releases/{currentReleaseId}` → hydrate navigation, appearance tokens, SEO tags, sitemap routes, and compiled `pages[]`.
3. Hydrate dynamic list components (`publications_showcase`, `editorial_board`, `upcoming_events`, `published_results`, `photo_gallery`, `achievements_showcase`, `notice_banner`) via filtered public queries (`status == 'published'`).
4. Before enabling unauthenticated external event registration forms on `sampriti.live`, enable **Firebase App Check** (reCAPTCHA Enterprise/v3) and deploy Blaze Cloud Functions intake verification with rate limiting and duplicate checks.
