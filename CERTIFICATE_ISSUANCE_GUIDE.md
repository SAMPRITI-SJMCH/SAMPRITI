# SAMPRITI Certificate Issuance Guide (For Future Secretaries)

Open **Certificate Issuance Centre** at `/certificates` (also linked directly from **Admin Studio → Certificate Designer → Open Issuance Centre**).

## 1. Issuing an Individual Certificate
1. Open **Issue Certificate**.
2. Choose **Active Society Member** or **External Non-Member Recipient** (no portal login required for guests/speakers/judges).
3. Select the **Certificate Category** and an **Approved Published Template** (draft templates cannot be used for issuance).
4. Choose the approval workflow (**Single**, **Joint**, **Sequential**, or **Committee 2-of-3**).
5. Click **Create & Submit for Approval** (or **Save Draft** to finish later).

## 2. Bulk Preparation with CSV
1. Open **Bulk Issuance (CSV)** and click **Download CSV Template**.
2. Fill rows using UTF-8 encoding (`registrationRef` distinguishes unrelated external guests with identical names).
3. Upload or paste the CSV. Fix any highlighted errors (export bad rows via **Export Error Rows CSV**).
4. Click **Prepare N Valid Drafts**. Keep the browser tab open until the progress indicator finishes — uploaded CSV files are never stored permanently.

## 3. Approving & Issuing
- **Non-Self-Approval:** The person who prepared a certificate (and the recipient) **cannot** approve their own slot.
- **Issuing:** Once approved, an officer with `certificates.issue` (or Super Admin) clicks **Issue Official Certificate** under **Approved & Ready**. A unique reference number (`SMP/2026-27/CERT/0001`), random 128-bit verification ID, and immutable snapshot are created atomically.

## 4. Register, Revocation & Internal Verification
- **Institutional Register:** Search/filter issued records, download regenerated PDFs, or export a formula-safe CSV.
- **Revocation:** Requires `certificates.revoke` (or Super Admin) and a mandatory justification (`>= 5` characters). Revoked certificates cannot be reactivated.
- **Internal Verification:** Signed-in users can verify a 32-character hex verification ID under **Internal Verification** (minimal disclosure; unauthenticated public QR verification remains disabled on Spark).
