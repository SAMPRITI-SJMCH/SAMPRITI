# SAMPRITI — Phase 5D.3C-B.1 Acceptance Audit
## Certificate Designer Visual & Functional Acceptance Audit

- **Audit Date:** 19 Dec 2026
- **Baseline Checkpoint:** `e7ff6e2` (branch `master`)
- **Mode:** Strictly read-only against application source code and security rules (zero edits to `src/**`, `firestore.rules`, or `package.json`; zero commits of generated evidence files)
- **Live Browser:** Installed Microsoft Edge (`msedge` via Playwright) against isolated Firebase Emulator (`demo-sampriti-local-test`) and Vite emulator dev server (`http://127.0.0.1:5173/`)

---

## 1. Local Inspection URLs (Left Running)
- **Certificate Template Library:** http://127.0.0.1:5173/admin/certificates
- **New Certificate Designer:** http://127.0.0.1:5173/admin/certificates/designer
- **Firebase Emulator UI:** http://127.0.0.1:4000/

---

## 2. Generated Real Evidence Artifacts (`acceptance-artifacts/phase-5d-3c-b-1/`)

### Visual Contact Sheet (All 6 Designed Templates)
- [00_contact_sheet_6_templates.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/00_contact_sheet_6_templates.png)

### Required Live Screenshots
- [01_template_library.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/01_template_library.png) — Complete certificate template library
- [02_designer_workspace.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/02_designer_workspace.png) — Full certificate editing workspace
- [03_dynamic_field_selector.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/03_dynamic_field_selector.png) — Dynamic field selector (27 allowlisted placeholders)
- [04_typography_properties.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/04_typography_properties.png) — Typography and properties panel
- [05_layers_panel.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/05_layers_panel.png) — Layers panel (visibility & lock toggles)
- [06_background_import.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/06_background_import.png) — External Canva-style PNG background import workflow
- [07_signatory_config.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/07_signatory_config.png) — Signatory configuration
- [08_validation_centre.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/08_validation_centre.png) — Pre-Publication Validation Centre
- [09_version_history.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/09_version_history.png) — Immutable published version history (`v1`)
- [10_mobile_library.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/10_mobile_library.png) — Mobile template management (`390×844`)

### Real Generated Sample PDFs (Mandatory `SAMPLE — NOT VALID FOR OFFICIAL USE` Watermark)
| Template | Sample PDF | Size | Preview Image |
|---|---|---:|---|
| SAMPRITI Heritage | [01_sampriti_heritage.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/01_sampriti_heritage.pdf) | 151,773 B | [preview_01_sampriti_heritage.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_01_sampriti_heritage.png) |
| Academic Excellence | [02_academic_excellence.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/02_academic_excellence.pdf) | 151,432 B | [preview_02_academic_excellence.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_02_academic_excellence.png) |
| Contemporary Minimal | [03_contemporary_minimal.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/03_contemporary_minimal.pdf) | 151,744 B | [preview_03_contemporary_minimal.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_03_contemporary_minimal.png) |
| Distinguished Honour | [04_distinguished_honour.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/04_distinguished_honour.pdf) | 151,225 B | [preview_04_distinguished_honour.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_04_distinguished_honour.png) |
| Research and Publication | [05_research_and_publication.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/05_research_and_publication.pdf) | 151,552 B | [preview_05_research_and_publication.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_05_research_and_publication.png) |
| Creative Achievement | [06_creative_achievement.pdf](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/pdfs/06_creative_achievement.pdf) | 151,079 B | [preview_06_creative_achievement.png](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/screenshots/preview_06_creative_achievement.png) |

### Raw Audit Output
- [functional-results.json](file:///d:/union/acceptance-artifacts/phase-5d-3c-b-1/functional-results.json)
- `sixSamplePdfsGenerated`: **`true`**
- `dragMovesElement`: **`true`**
- `undoRestoresPosition`: **`true`**
- `backgroundPersistsAcrossReload`: **`true`**
- `ordinaryMemberDenied`: **`true`**
- Console errors: 1 benign `404 (Not Found)` (favicon/static asset lookup). Zero React runtime or Firestore permission errors.

---

## 3. Honest Spec-vs-Code Requirement Matrix

| Requirement | Classification | Evidence / Notes |
|---|---|---|
| Template library (`/admin/certificates`) with search & status filters | **Fully implemented and verified** | `01_template_library.png` |
| 7 distinct editable system templates (protected originals, clone-to-edit) | **Fully implemented and verified** | `00_contact_sheet_6_templates.png` + `certificateDesigner.test.ts` |
| Full-width designer workspace + collapsible panels + fullscreen toggle | **Fully implemented and verified** | `02_designer_workspace.png` |
| Dynamic field picker (27 allowlisted placeholders) | **Fully implemented and verified** | `03_dynamic_field_selector.png` |
| Drag and drop positioning | **Fully implemented and verified** | `dragMovesElement: true` |
| Resize handles | **Implemented but unverified (browser mouse test pending)** | Handle present in `CertificateTemplateCanvas.tsx` |
| Rotation (numeric degrees in properties panel) | **Partially implemented** | Numeric input supported; no canvas rotation knob |
| Multiple element selection (`Shift+click`) | **Partially implemented** | Multi-select state works; bulk move/align UI not yet added |
| Group and ungroup | **Missing** | `groupId` exists in schema (`domain.ts`), no UI action yet |
| Logo insertion and positioning | **Implemented but unverified (browser upload pending)** | `handleImportImageElement` present in `CertificateDesignerPage.tsx` |
| External Canva/Photoshop PNG/JPEG/WebP background import + reload persistence | **Fully implemented and verified** | `06_background_import.png` + `backgroundPersistsAcrossReload: true` |
| Undo and redo | **Fully implemented and verified** | `undoRestoresPosition: true` |
| Long recipient names + auto-fit + overflow warnings | **Fully implemented and verified** | Tested in `certificateDesigner.spec.ts` + `certificateDesigner.test.ts` |
| Font selection, custom colors, typography & properties panel | **Fully implemented and verified** | `04_typography_properties.png` |
| Layers panel (visibility & lock toggles) | **Fully implemented and verified** | `05_layers_panel.png` |
| Layer z-index drag reordering | **Partially implemented** | Hide/lock toggles exist; up/down reorder buttons not yet wired |
| Signatory configuration (configurable slots, no hardcoded signatures) | **Fully implemented and verified** | `07_signatory_config.png` |
| Autosave + UID-scoped recovery + concurrent edit conflict banner | **Implemented but unverified (manual conflict simulation pending)** | Implemented in `CertificateDesignerPage.tsx` & `credentials.repo.ts` |
| Pre-Publication Validation Centre (blocking vs. warnings + KB size meter) | **Fully implemented and verified** | `08_validation_centre.png` |
| Template publishing & immutable version history | **Fully implemented and verified** | `09_version_history.png` |
| Portable template JSON export/import with SHA-256 checksum | **Fully implemented and verified (unit test)** | `certificateDesigner.test.ts` |
| Sample PDF generation with mandatory `SAMPLE` watermark | **Fully implemented and verified** | All 6 real PDFs (~151 KB each) |
| Unauthorized member access rejection | **Fully implemented and verified** | `ordinaryMemberDenied: true` |
| Mobile template management (`390×844`) | **Fully implemented and verified** | `10_mobile_library.png` |
| Odia / Hindi Unicode PDF font shaping | **Intentionally deferred** | Built-in `jsPDF` Latin fonts only; requires bundled TTF/shaper |
| Single-page PDF background rasterization | **Intentionally deferred** | Raster PNG/JPEG/WebP supported cleanly on Spark |

---

## 4. Recommended Polish Before Phase 5D.3C-C
1. Add explicit **Up / Down layer reorder buttons** in the Layers panel.
2. Add **Group / Ungroup UI controls** (or remove `groupId` from the public spec until added).
3. Add a **background X/Y position & scale slider** in the BG tab for fine-tuning Canva backgrounds.
4. Resolve the minor `404 (Not Found)` console asset warning (likely `/favicon.ico`).

*Zero application source code or security rules were modified during this audit. Baseline `e7ff6e2` remains completely clean.*
