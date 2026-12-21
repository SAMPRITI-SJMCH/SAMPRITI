# Submission storage security report

Draft documents are private to the active owner. Writes require current task assignment. Rules bound the notes and links and reject additional fields. Reviewers and administrators have no draft access through the portal.

The Drive adapter uses server-side OAuth and verifies the URL of Google's resumable upload session. It refuses redirects and verifies completed file metadata against the reserved object. It creates no sharing permissions. The eventual Worker must use a private Drive root to prevent inherited access.

File declarations enforce a size ceiling and approved extensions. Prefix checks recognize container signatures only. OOXML requires ZIP structure and document family validation. Malware scanning and safe authenticated download responses remain separate concerns.

The adapter must remain disconnected from portal traffic until authentication, scoped authorization, attachment receipts, quotas, idempotency, and cleanup are enforced. The mock stores bytes in memory for local tests and loses its state on restart.
