# Stage 2.5 Website Page Builder — Component & Template Catalog

All **19 component types** and **9 reusable page templates** in **Admin Studio → Website Manager → Pages & Layouts** are strictly schema-validated (`schemaVersion: 1`). Arbitrary HTML (`dangerouslySetInnerHTML`), `<script>`, `<iframe>`, inline event handlers, unsafe CSS, and `javascript:`/`data:text/html` URLs are rejected across [websiteEngine.ts](file:///d:/union/src/config/websiteEngine.ts) and [firestore.rules](file:///d:/union/firestore.rules).

---

## 1. Predefined Component Library (19 Schema-Validated Blocks)

| # | Type ID | Human Label | Category | Editable Content & Data Source |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `hero_banner` | Hero Banner | Layout & Story | Eyebrow, heading, subheading, body copy, primary/secondary page CTAs, Media Library banner image |
| 2 | `image_carousel` | Image Carousel | Layout & Story | Ordered slides array (`mediaAssetId`/`imageUrl`, `caption`, `altText`) |
| 3 | `rich_text` | Rich Text Section | Layout & Story | Structured multi-paragraph text array, pull quote, structured bullet list (zero raw HTML) |
| 4 | `image_text` | Image & Text Layout | Layout & Story | Left/right image toggle, Media Library asset + alt text, copy, internal page CTA |
| 5 | `info_cards` | Information Cards | Layout & Story | 2–3 column card grid (`title`, `body`, optional `linkSlug`) |
| 6 | `stats_counters` | Statistics Counters | Layout & Story | Structured figure + label counters |
| 7 | `publications_showcase` | Publications Showcase | Academic & People | Reads published `publications` filtered by category (`annual_magazine`, `journal_issue`, etc.), `featuredOnly`, and `maxItems` |
| 8 | `editorial_board` | Editorial Board Cards | Academic & People | Reads `approvedForPublicDisplay` entries from published `editorial_boards`, filtered by group (`office_bearers`, `editorial_committee`, `student_editors`, etc.) |
| 9 | `faculty_advisors` | Faculty Advisor Section | Academic & People | Displays `faculty_advisors` entries from selected published `editorial_boards` session board |
| 10 | `upcoming_events` | Upcoming Events | Events, Results & Interactive | Reads safe non-PII `public_events` (`publicRegistrationEnabled: false`) |
| 11 | `published_results` | Published Competition Results | Events, Results & Interactive | Reads **only** explicitly approved `public_results` backed by `status == 'published'` official `competition_results` |
| 12 | `photo_gallery` | Photo Galleries | Academic & People | Renders approved public images from `media_assets` with captions, alt text & photographer attribution |
| 13 | `achievements_showcase` | Achievements Showcase | Events, Results & Interactive | Displays curated `public_achievements` with optional featured filter |
| 14 | `timeline` | Timeline | Layout & Story | Chronological milestone list (`dateLabel`, `title`, `description`) |
| 15 | `faq` | Frequently Asked Questions | Events, Results & Interactive | Interactive accessible accordion (`question`, `answer` pairs) |
| 16 | `notice_banner` | Notice Banner | Events, Results & Interactive | Displays `public_announcements` headlines or fallback notice text with link button |
| 17 | `contact_info` | Contact Information | Events, Results & Interactive | Site default or custom public email, institutional address & office hours |
| 18 | `cta_buttons` | Buttons & Links | Events, Results & Interactive | Action buttons validated against internal page slugs or `https://` URLs |
| 19 | `divider_spacer` | Dividers & Spacing | Layout & Story | Visual horizontal rule (`subtle`/`none`) and height spacer |

---

## 2. Reusable Page Templates (9 Templates)

1. **Homepage** (`homepage` — `/home`): Hero Banner, Notice Banner, Statistics Counters, Publications Showcase, Upcoming Events, Achievements Showcase, Buttons & Links.
2. **About the Society** (`about` — `/about`): Hero Banner, Rich Text, Info Cards, Timeline, Buttons & Links.
3. **Publications** (`publications` — `/publications`): Notice Banner, Publications Showcase, Image & Text Spotlight, FAQ.
4. **Editorial Board** (`editorial_board` — `/editorial-board`): Faculty Advisors, Editorial Board Cards, Rich Text.
5. **Events & Competitions** (`events` — `/events`): Notice Banner, Upcoming Events, Published Competition Results, FAQ.
6. **Achievements** (`achievements` — `/achievements`): Statistics Counters, Achievements Showcase, Published Competition Results.
7. **Photo Gallery** (`gallery` — `/gallery`): Image Carousel, Photo Gallery Grid.
8. **Contact & Information** (`contact` — `/contact`): Contact Information, FAQ, Buttons & Links.
9. **General Custom Page** (`custom` — `/information`): Rich Text, Info Cards, Buttons & Links.

---

## 3. Unsupported Schema Handling

Every section carries `schemaVersion: 1`. If [WebsitePreviewRenderer.tsx](file:///d:/union/src/components/website/WebsitePreviewRenderer.tsx) encounters a higher or unrecognized schema version, it renders an explicit, non-crashing warning notice for that block instead of executing unverified config properties.
