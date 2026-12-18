# SAMPRITI — Phase 5D.3C-B Implementation Specification
## Visual Certificate Design Studio

- **Baseline Checkpoint:** `12ab6de` (branch `master`)
- **Workspace:** `D:\union`
- **Scope:** Subphase 5D.3C-B only — browser-based, no-code Visual Certificate Design Studio integrated into Admin Studio (`/admin/certificates`, `/admin/certificates/designer`, `/admin/certificates/designer/:templateId`).
- **Out of Scope:** Official certificate issuance, bulk issuance, public verification, member document vault, ID cards, CMS redesign, production Firebase writes, deployments, Blaze billing, DNS/IAM/`sampriti.live`.

## Architecture Decision (Part A)
- **Selected Rendering Model:** Declarative millimeter-based React/DOM canvas (`CertificateTemplateCanvas.tsx`) paired 1:1 with a shared vector `jsPDF` + `qrcode` renderer (`certificatePdfRenderer.ts`).
- **Zero New Dependencies:** Reuses already-installed `jsPDF ^4.2.1`, `qrcode ^1.5.4`, `lucide-react`, React 18, and Tailwind CSS. No proprietary editors, paid APIs, or external design services.
- **Lazy Loading:** Both `CertificateStudioTab` and `CertificateDesignerPage` are `React.lazy()` code-split chunks so normal portal login incurs zero designer bundle or Firestore listener overhead.

## Implemented Capabilities (Parts B–P)
- **Template Library (`/admin/certificates`):** Search, status filter, 7 protected built-in system templates (clone-to-edit), saved society templates with live thumbnails, duplicate, preview, version history, restore as new version, archive/restore, portable JSON import/export.
- **Full-Width Designer (`/admin/certificates/designer[/:templateId]`):** Distraction-free fullscreen toggle, Undo/Redo, Ctrl+S / Ctrl+Z / Delete shortcuts, collapsible left & right panels, grid, safe margins, snap guides, zoom/fit, drag & resize, rotation/opacity/typography/auto-fit, layers panel (hide/lock), external Canva/Photoshop PNG/JPEG/WebP background import (auto-compressed & locked).
- **Dynamic Placeholders:** 27 approved tokens (`ALLOWED_CREDENTIAL_PLACEHOLDERS`), mixed static + dynamic text, strict allowlist blocking unknown tokens and executable HTML/SVG/JS.
- **Pre-Publication Validation Centre:** Blocking errors vs. advisory warnings (missing recipient field, off-page elements, safe margins, long-name overflow, QR size, overlapping critical fields, invalid image URIs, Firestore doc-size metering warn at 700 KB / block at 900 KB).
- **Autosave & Version Control:** Debounced draft autosave (4s), UID-scoped `localStorage` interruption recovery, transactional `revisionToken` concurrent-edit conflict detection, immutable published versions (`allow update, delete: if false`).
- **Portable Packages:** Versioned `.sampriti-template.json` with SHA-256 checksum; strips private signatures and rejects tampered/oversized/unsafe imports.
- **Sample PDFs:** Mandatory `SAMPLE — NOT VALID FOR OFFICIAL USE` watermark; never allocates counters or active verification IDs.
