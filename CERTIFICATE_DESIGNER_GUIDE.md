# SAMPRITI Certificate Designer Guide (For Future Secretaries)

Welcome to the **SAMPRITI Certificate Design Studio**. You can design, customize, preview, and publish reusable society certificates directly in your browser—no coding or redeployment required.

## 1. Opening the Studio
1. Sign in with an account holding **Super Admin** authority or the explicit **Manage Certificate & Letter Templates** (`certificates.templates.manage`) permission.
2. Open **Admin Studio → Certificate Designer** (`/admin/certificates`).

## 2. Starting From a Built-In Template
- The 7 built-in **System Templates** (*SAMPRITI Heritage*, *Academic Excellence*, *Contemporary Minimal*, *Distinguished Honour*, *Research and Publication*, *Creative Achievement*, and *Blank Canvas*) are protected originals.
- Click **Use Editable Copy** on any preset to clone it into your own editable draft in the full-width designer.

## 3. Using the Visual Designer
- **Left Panel:** Insert dynamic fields (`{{recipientName}}`, `{{eventName}}`, `{{academicSession}}`, etc.), static headings/body text, QR verification placeholder, shapes/borders, logos, signatory blocks, or manage layers (hide/show/lock).
- **Canvas:** Drag elements to move them, drag the bottom-right blue corner handle to resize, toggle **Grid**, **Margins**, and **Snap**, and use **Zoom** / **Fit**.
- **Right Panel:** Fine-tune exact position (mm), width/height (mm), rotation, opacity, font family/size/weight, alignment, colors, and **Auto-fit long text inside box**.
- **Shortcuts:** `Ctrl+S` (Save Draft), `Ctrl+Z` (Undo), `Ctrl+Shift+Z` (Redo), `Delete` (remove selected unlocked element).

## 4. Importing a Canva / Photoshop Background
1. Export your background design from Canva or Photoshop as **PNG, JPEG, or WebP** (leave blank space for recipient names, dates, reference numbers, signatories, and QR code).
2. In the designer, open **Left Panel → BG → Import Background**.
3. The portal automatically compresses the image to fit within Firebase Spark's document size limit and locks it behind your editable dynamic fields.
4. Keep the **Size meter** (top bar) below **700 KB**.

## 5. Testing Long Names & Sample PDFs
- Toggle **Sample: Short Name / Long Name** to verify long names wrap or auto-fit cleanly.
- Click **Preview** to inspect the full-size certificate, or **Test PDF** to download a sample PDF.
- Every test PDF displays **`SAMPLE — NOT VALID FOR OFFICIAL USE`** and never consumes an official reference number.

## 6. Validation & Publishing
- Click the validation badge (top bar, e.g., `0E / 1W`) to review blocking **Errors** and advisory **Warnings**.
- Once all blocking errors are cleared, click **Publish** to save an immutable published version (`v1`, `v2`, …).
- If two administrators edit the same template simultaneously, a conflict banner prevents silent overwrites—choose **Load Server Version** or **Keep Mine & Retry Save**.

## 7. Portable Export & Import
- Click the **Download** icon on any saved template in `/admin/certificates` to export a `.sampriti-template.json` file with a SHA-256 integrity checksum. Private signature images are never included.
- Click **Import Package** to load a portable template as a new draft for review.
