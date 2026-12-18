# SAMPRITI — Phase 5D.3C-B Design Studio Report
## Visual Certificate Design Studio

- **Baseline Checkpoint:** `12ab6de` (branch `master`)
- **Workspace:** `D:\union`
- **Scope:** Subphase 5D.3C-B only (no official issuance, bulk issuance, public verification, vault UI, or production changes)

---

## 1. Architecture & Dependency Decisions

- **Canvas + PDF Parity:** Single declarative millimeter-based element model rendered identically by `src/components/admin/certificates/CertificateTemplateCanvas.tsx` (live interactive DOM canvas + library thumbnails) and `src/utils/certificatePdfRenderer.ts` (`jsPDF` vector PDF + `qrcode`).
- **Zero New Dependencies:** Reused existing `jspdf ^4.2.1`, `qrcode ^1.5.4`, `lucide-react`, and React 18 `React.lazy()` code-splitting.
- **Licensing & Maintenance:** All dependencies remain permissive open-source (`MIT`/`Apache-2.0`); no proprietary editors or external design APIs introduced.

## 2. Complete Feature Matrix

| Feature | Status | Source Reference |
|---|---|---|
| Template Library (`/admin/certificates`) | Implemented | `src/components/admin/certificates/CertificateStudioTab.tsx` |
| Full-Width Designer (`/admin/certificates/designer[/:id]`) | Implemented | `src/pages/CertificateDesignerPage.tsx` |
| 7 Distinct Editable System Templates | Implemented | `src/config/certificateTemplates.ts` |
| Dynamic Placeholder Picker (27 approved keys) | Implemented | `src/utils/credentialsEngine.ts`, `src/utils/certificateDesignerEngine.ts` |
| External Background Import (Canva/Photoshop PNG/JPEG/WebP) | Implemented | `CertificateDesignerPage.tsx`, `compressImageFileToDataUrl` |
| Drag, Resize, Snap Guides, Grid, Safe Margins, Zoom/Fit | Implemented | `CertificateTemplateCanvas.tsx`, `CertificateDesignerPage.tsx` |
| Layers (hide/show, lock/unlock), Undo/Redo, Shortcuts | Implemented | `CertificateDesignerPage.tsx` |
| Live Preview (short vs. long synthetic names) | Implemented | `CertificateTemplateCanvas.tsx` |
| Sample Test PDF with mandatory `SAMPLE` watermark | Implemented | `src/utils/certificatePdfRenderer.ts` |
| Pre-Publication Validation Centre (blocking vs. warnings) | Implemented | `validateTemplateForPublish` |
| Debounced Autosave + UID Recovery + Conflict Detection | Implemented | `saveCertificateTemplateDraftWithConflictCheck` |
| Immutable Published Versions & Restore as New Version | Implemented | `publishCertificateTemplateVersion`, `CertificateStudioTab.tsx` |
| Portable JSON Export/Import with SHA-256 Checksum | Implemented | `exportPortableTemplatePackage`, `validateAndImportPortableTemplatePackage` |
| Odia / Hindi Unicode Font Embedding | **Deferred** | Standard `jsPDF` built-in fonts (`helvetica`, `times`, `courier`) cover Latin; complex Indic script shaping requires bundled TTF/HarfBuzz/WASM shaping (evaluated & deferred honestly). |
| Multi-Page / Single-Page PDF Background Import | **Deferred** | Raster PNG/JPEG/WebP import supported; PDF-to-raster requires heavy PDF.js worker bundle. |

## 3. Seven Built-In System Templates
1. **SAMPRITI Heritage** (A4 landscape, navy `#0F2942`, ivory `#FBF8F1`, gold `#B5903B`, institutional border)
2. **Academic Excellence** (A4 landscape, restrained scholarly serif hierarchy)
3. **Contemporary Minimal** (A4 landscape, modern editorial left navy stripe)
4. **Distinguished Honour** (A4 landscape, ceremonial dark navy header band & gold accents)
5. **Research and Publication** (A4 portrait, formal scholarly certificate)
6. **Creative Achievement** (A4 landscape, warm literary & cultural theme)
7. **Blank Canvas** (A4 landscape, clean starter layout)

## 4. Asset Storage & Spark Limitations
- Production Cloud Storage remains disabled (`STORAGE_UPLOADS_ENABLED = false`).
- External Canva/Photoshop backgrounds are auto-compressed client-side to JPEG (`max 1600×1130`, `q=0.78`) and metered against Firestore's 1 MiB document limit (warn at **700 KB**, block at **900 KB**).
- Portable template exports automatically strip elements labelled as private signatures; public template files never expose personal credentials or recipient data.
- Clearly distinguishes temporary local recovery (`localStorage`), portable `.sampriti-template.json` packages, and shared institutional Firestore templates.

## 5. Security Boundaries
- **Database-Enforced (`firestore.rules`):** `certificate_templates` writes require `super_admin` or explicit `certificates.templates.manage` (`isRestrictedBuiltInPerm`); `certificate_template_versions` enforces `allow update, delete: if false`; deletion disabled on both collections.
- **Route & UI Guard:** `CertificateDesignerRouteGuard` in `src/App.tsx` blocks unauthorized members from `/admin/certificates/designer`.
- **Application-Level Validation:** Placeholder allowlist, HTML/SVG/script rejection, image MIME allowlist (`png`/`jpeg`/`webp` only), safe margins, long-name overflow, QR size, overlap checks, and SHA-256 package checksums.

## 6. Performance Observations
- Both `CertificateStudioTab` and `CertificateDesignerPage` are lazy-loaded via `React.lazy()` so normal portal logins do not download designer code or open Firestore listeners.
- Drag/resize updates stay in React state only; Firestore writes occur strictly on manual save or 4-second debounced autosave.

## 7. Exact Observed Test Results
- `npm run typecheck` — **PASS (0 errors)**
- `npm run test:unit` — **PASS (72/72 tests across 6 files; +6 new tests in `tests/unit/certificateDesigner.test.ts`)**
- `npm --prefix functions run build` — **PASS (0 errors)**
- `npm run build` — **PASS (`built in 46.14s`; lazy chunks: `CertificateStudioTab` 4.04 kB gzip, `CertificateDesignerPage` 9.01 kB gzip, `CertificateTemplateCanvas` 13.36 kB gzip)**
- `npx firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` — **PASS (56/56 tests: 46 Firestore + 10 Storage)**
- `npm run test:browser` — **PASS (54/54 tests across desktop & mobile in 5.2m; +4 new `certificateDesigner.spec.ts` runs)**
- **Total Verified Automated Tests:** **182 / 182 PASS**

## 8. Remaining Limitations & Deferred Work
- Official certificate issuance, bulk issuance, member document vault, and internal verification UI belong to Subphases 5D.3C-C through 5D.3C-E.
- Complex Indic script (Odia/Hindi) PDF shaping requires an embedded OpenType shaper in a future phase.
- Unauthenticated public verification and PKI/DSC signing remain deferred pending a trusted backend.
