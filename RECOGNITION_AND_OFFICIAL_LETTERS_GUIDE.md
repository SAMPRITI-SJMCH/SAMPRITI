# Recognition and official correspondence

## Configure the workspace

In Admin Studio, open **Certificates → Branding Kit**. Edit recognition categories, correspondence wording and the institutional letterhead. Save the configuration draft and have the authorized custodian publish it. Published changes apply to new nominations and drafts. Existing letters keep the wording and letterhead captured when prepared.

Appreciation, Recommendation, Appointment, Relieving, Participation confirmation, and Custom correspondence are available as starting templates. Administrators can edit their labels, subject and body defaults and disable templates. Use the existing Branding Kit for color and footer, and the published session signatories for names and designations.

## Nominate and review recognition

1. Open **Recognition → New nomination**. Pick the category and member. To nominate a team, supply the team name and select every recipient. The form supports up to four active members.
2. Enter a title, citation and one to three approved contribution claim IDs from the same academic session. The claims must belong to named recipients. Approved entries in **Contributions → My Claims** and the **Review Inbox** show their claim IDs.
3. Find pending records in the **Committee register** with the **Approval queue** filter. Two distinct eligible reviewers must approve. Nominators and recipients cannot decide the record. Use **Declare conflict** before voting if another conflict applies.
4. The nominator can withdraw a pending nomination. A reviewer records a reason when rejecting or revoking. The record retains its history.
5. After approval, select a recipient’s **Prepare certificate** action. The existing certificate wizard and approvals still apply. Members find their issued certificates in **My Documents**.

If the published configuration allows the showcase, recipients can choose **Consent to public display** from their approved recognition. Every team recipient must consent. A separate CMS publishing action displays the title, recipient or team label, category and session. Any recipient can withdraw consent. Officers can remove an existing projection even after disabling new publication.

## Issue or replace a letter

1. Open **Correspondence → New letter**. Pick a template, recipient and confidentiality classification. Enter the wording and save the draft. The preview uses the recorded letterhead.
2. Open the draft and choose **Submit for letter approval**. Two distinct officers who are neither the preparer nor the recipient must approve. Any edit to a submitted draft resets its approvals.
3. An authorized issuer selects **Issue letter**. The portal assigns a reference in the form `SESSION/LTR/sequence` and stores an immutable snapshot. The named recipient can open, preview and download recipient-visible letters in **My Documents → Official letters**.
4. An issuer can revoke an issued letter with a reason. **Prepare replacement** creates a new draft with the same recipient and confidentiality. When approved and issued, the replacement gets a new reference and the original is marked superseded. PDF previews identify current status.

| Permission | What it allows |
| --- | --- |
| `recognition.nominate` | Submit evidence-backed nominations and withdraw your pending nominations |
| `recognition.approve` | Review and decide nominations without a conflict, and revoke approved recognition |
| `cms.publish` | Publish a consented approved recognition you can access |
| `certificates.prepare` | Open an approved award in the certificate preparation wizard |
| `letters.prepare` | Prepare drafts and resubmit your own content revisions |
| `letters.approve` | Approve or request changes to a letter prepared for someone else by another officer |
| `letters.issue` | Issue, revoke and supersede eligible records |
| `letters.executive` | Access the executive classification when also holding an applicable letter permission |

## Archive, handover and backup

Filter the workspaces by academic session to read authorized history. Close pending decisions before rollover and review the credential checklist in the Handover Centre. The retained session records preserve the original classification and officer actions.

An active, email-verified Super Admin can export **Certificates, Recognition, Official Letters & Templates** in Backup Centre. The browser bundle includes eligible recipient-visible letters and immutable snapshots. Officers-only and executive-only records remain in Firestore and require an institutionally controlled disaster-recovery process. Recovering an older bundle through the browser cannot replay approvals, consent, correspondence or issuance history. See the [Backup and Disaster Recovery Guide](./BACKUP_AND_DISASTER_RECOVERY_GUIDE.md).
