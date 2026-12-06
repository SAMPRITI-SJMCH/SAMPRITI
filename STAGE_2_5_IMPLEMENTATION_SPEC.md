# Stage 2.5 Complete Implementation Specification — Website CMS, Visual Page Builder & Central Media Management Studio

**Baseline Checkpoint:** Commit `ee69294` (`pre-stage-2-5`)  
**Baseline Test Count:** 24 unit tests + 28 emulator security rules tests (52 total automated tests)  
**Permanent Governance Objective:** The original developer must be the last Secretary who needs to modify source code for routine society administration. Build a self-sustaining, WordPress-like website administration experience tailored for SAMPRITI so future Secretaries can manage supported website content, pages, layouts, publications, editorial boards, media, navigation, and appearance entirely in the browser without coding, AI subscriptions, terminal commands, or manual redeployment.

---

## Integration & Safety Boundaries (Non-Negotiable)

1. The original `sampriti.live` source code is NOT currently available.
   - Build the CMS and data contracts independently with an isolated local website preview renderer.
   - Do NOT assume `sampriti.live`'s framework or source structure.
   - Do NOT replace or modify `sampriti.live`, DNS records, hosting, production Firebase records, or live IAM settings.
   - Do NOT activate Blaze billing or deploy anything to production (`firebase deploy`).
   - Actual `sampriti.live` integration occurs during Stage 3 after its source code is inspected.
2. Keep unauthenticated public registration disabled (`publicRegistrationEnabled == false`) until appropriate secure backend + abuse protection requirements are satisfied.
3. Preserve the distinction between client-computed competition rankings and authoritative finalized results — never automatically expose unofficial/draft rankings through the CMS.
4. Preserve Stage 2.4 Git checkpoint `ee69294` (`pre-stage-2-5`) and all existing management system functionality (`PROJECT_VISION.md` and `AGENTS.md`).
5. Do not implement Stage 2.6 yet. Do not weaken security rules to achieve Spark compatibility.

---

## Stage 2.5A — Core Website CMS Architecture

- Versioned website configuration and content management engine supporting:
  - Website drafts (`website_drafts`) & Published website configuration (`website_published` + consolidated release manifest `website_releases`).
  - Immutable page and content versions (`website_page_versions`, `website_releases`).
  - Draft previews isolated from public visitors.
  - Explicit publication, publication history, concurrent editing conflict detection (`baseReleaseVersion` / `baseVersionNumber`), safe rollback by creating a new release from historical content, authenticated publisher identity, and audit history.
- Strict Firestore/Storage separation across public content (`website_releases`, `website_published`, `publications` published, `editorial_boards` published, `cms_media` published, `public_events`), administrative drafts, private operational records, and unpublished media.
- Use a release manifest (`website_releases/{releaseId}` pointed to by `website_published/sampriti`) so visitors never observe a partially published website.
- Respect Firestore document-size, transaction, and rules 20-doc-access limits; store individual pages in `website_pages/{pageId}` rather than giant consolidated documents.
- Extend the existing configuration engine where appropriate instead of duplicating logic.

## Stage 2.5B — Visual Website Page Builder

Under **Admin Studio → Website Manager → Pages & Layouts**:
- Create, rename, duplicate, and archive pages.
- Configure page titles and URL slugs (validated safe lowercase slugs).
- Select homepage; reorder sections; add/remove/hide component blocks without deleting content; edit block content & appearance; drag-and-drop plus accessible move-up / move-down buttons; preview desktop, tablet, and mobile layouts; save drafts, publish pages, and restore previous page versions.
- Reusable page templates:
  1. Homepage
  2. About the Society
  3. Publications
  4. Editorial Board
  5. Events & Competitions
  6. Achievements
  7. Photo Gallery
  8. Contact & Information
  9. General Custom Page
- Predefined schema-validated component library (no arbitrary JS, no `dangerouslySetInnerHTML`, no unrestricted CSS, no `javascript:` / `data:text/html` URLs, no uncontrolled external embeds):
  1. Hero Banner (`hero_banner`)
  2. Image Carousel (`image_carousel`)
  3. Rich Text Section (`rich_text`) — safe structured blocks / plain paragraphs & formatted list items (zero raw HTML)
  4. Image & Text Layout (`image_text`)
  5. Information Cards (`info_cards`)
  6. Statistics Counters (`stats_counters`)
  7. Publications Showcase (`publications_showcase`)
  8. Editorial Board Cards (`editorial_board`)
  9. Faculty Advisor Section (`faculty_advisors`)
  10. Upcoming Events (`upcoming_events`)
  11. Published Competition Results (`published_results`)
  12. Photo Galleries (`photo_gallery`)
  13. Achievements Showcase (`achievements_showcase`)
  14. Timeline (`timeline`)
  15. Frequently Asked Questions (`faq`)
  16. Notice Banner (`notice_banner`)
  17. Contact Information (`contact_info`)
  18. Buttons & Links (`cta_buttons`)
  19. Dividers & Spacing (`divider_spacer`)

## Stage 2.5C — Publications & Editorial Board

- **Publications Manager** (`publications` collection + `publication_versions` where needed):
  - Categories: Annual College Magazines, Journal Issues, Newsletters, Articles, Research Publications, plus custom publication categories.
  - Volume & issue numbers, publication dates, cover images, PDF Storage attachments or verified HTTPS external links (labeled honestly), descriptions, tables of contents, author/contributor info, featured flag, `draft` / `published` / `archived` states, academic session association (`sessionId`), and search/filter.
- **Editorial Board Manager** (`editorial_boards` / session-pinned snapshots):
  - Current office bearers, faculty advisors, editorial committees, custom designations/groups, profile photographs, display ordering, short biographies, session-specific historical boards.
  - Authorized import of selected member info into public profiles WITHOUT exposing private member records (`members/{uid}/private/*`, private email/phone opt-in only with explicit consent/admin selection).
  - Changing a member's current designation never rewrites historical editorial board records.

## Stage 2.5D — Central Media Library

- Reusable media library (`media_assets` collection + Storage paths separating `cms_media/draft/{assetId}/...` from `cms_media/public/{assetId}/...`):
  - Types: Images, Logos, Website Banners, Event Photographs, Publication PDFs, Supported Documents.
  - Folders/categories, search & filtering, captions & alt text, attribution, file metadata (`sizeBytes`, `contentType`, dimensions if known, `storagePath` / `externalUrl`), and media usage references (`usedByPages`, `usedByPublications`, `usedByBoards`).
  - Client-side optional image resize/compression before upload where practical, image previews, asset reuse across pages/sections.
  - Prevent deletion of assets referenced by active published website releases or published publications/boards.
  - Strictly separate private operational attachments and unpublished draft media (`allow read: if hasCmsPerm(...)`) from explicitly approved public assets (`status == 'published'` -> public read), verifying Storage production/billing realities separately from emulator behavior. Support verified external HTTPS URLs cleanly with honest permanence caveats. Do not activate Blaze billing.

## Stage 2.5E — Website Appearance & Navigation

- Website-specific branding, logo & favicon, theme presets, primary & secondary colours, supported typography choices (safe allowlisted font pairs), header & footer configuration, navigation menu builder (bounded 1-level dropdown nesting), internal page links + approved HTTPS external links, social media links, contact information, page visibility controls.
- SEO config: page titles, meta descriptions, social sharing image, canonical URL base, sitemap data contract, indexing visibility controls (`allowIndexing` / per-page `noIndex`).
- Disabled or archived pages must never produce broken published navigation links. Retain institutional visual identity by default.

## Stage 2.5F — Management System Integration

- Connect website components cleanly to safe public projections:
  - Public events (`public_events`), approved public announcements (`public_announcements` / approved projection — never raw internal notices unless explicitly projected as public), published `publications`, approved `editorial_boards`, explicitly approved `public_achievements`, and explicitly published official `competition_results` (`public_competition_results` / explicitly published non-PII standings).
- Administrators select which eligible content appears on each page.
- Never expose raw member records, private contact details, registrations, confidential submissions, judge assignments, unpublished scores, internal meetings, or admin records; keep `publicRegistrationEnabled: false` and never present client-computed rankings as independently verified results.

## Stage 2.5G — Preview & Publishing Experience

- Isolated local website preview renderer (dedicated route `/website-preview` + responsive iframe/viewport toggle):
  - Renders all 19 implemented component types cleanly with Desktop, Tablet, and Mobile preview modes.
  - Draft vs. Published toggle, unpublished-change indicators, release summaries & change history, confirmation before publishing, pre-publish validation (missing assets, broken nav/button links, unpublished target pages), 1-click rollback creating a new release from historical snapshot, clear publishing error messages, safe handling of unsupported schema versions, and consistent release manifest snapshots.

## Stage 2.5H — Permissions & Security

- Replace/migrate `website.manage_reserved` safely into granular implemented website capabilities:
  - `cms.content.edit` (Website Content & Page Draft Editing)
  - `cms.pages.manage` (Page Creation, Slugs & Layouts)
  - `cms.publications.manage` (Publications Manager)
  - `cms.board.manage` (Editorial Board & Public Profiles)
  - `cms.media.manage` (Central Media Library)
  - `cms.publish` (Website Publishing & Rollback — explicitly authorized, separate from editing!)
- Enforce in `firestore.rules`, `storage.rules`, and client guards. Keep editing separate from publishing, protect institutional custody & Super Admin ceilings from custom-role escalation, enforce draft isolation, immutable versions, concurrent publish conflict rejection, media deletion lock when referenced, immediate permission revocation, and strict URL/content validation (zero JS/raw HTML/unsafe CSS/unsafe URL schemes/uncontrolled embeds).

## Stage 2.5I — Administration Experience

- Organize **Admin Studio → Website Manager** into 9 structured sub-sections:
  1. Website Overview
  2. Pages & Layouts
  3. Publications
  4. Editorial Board
  5. Media Library
  6. Events & Public Content
  7. Appearance & Navigation
  8. SEO & Website Settings
  9. Preview & Publishing History
- Clear human labels, contextual guidance, reusable templates, helpful empty states, responsive navigation, progressive disclosure, zero raw JSON/DB paths for routine Secretaries, SAMPRITI visual identity preserved.

## Testing, Deliverables & Verification Requirements

- Retain all 52 baseline tests (24 unit + 28 rules) and add comprehensive new unit + emulator rules tests covering all 15 named Stage 2.5 security & functional scenarios.
- Seed a realistic synthetic SAMPRITI website (pages, publications, editorial boards, media assets, public events/announcements/achievements/results) and restart the local dev environment with an accessible local preview URL.
- Produce:
  - `STAGE_2_5_IMPLEMENTATION_REPORT.md` (with full Stage 2.5A–2.5I Acceptance Matrix)
  - `WEBSITE_CMS_INTEGRATION_CONTRACT.md`
  - `WEBSITE_COMPONENT_CATALOG.md`
  - Updated `ACCEPTANCE_TESTING_CHECKLIST.md`
  - Updated `PHASE_2_CONFIGURATION_ENGINE_PLAN.md`
