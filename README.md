# SAMPRITI

**Institutional Management and Editorial Operations Platform**

SAMPRITI is a student-led platform originally developed for the Journal Society of Shri Jagannath Medical College and Hospital, Puri, India. It brings governance, editorial collaboration, project management, publications and institutional administration into a unified system.

Its goal is to preserve institutional knowledge across leadership transitions while reducing dependence on fragmented spreadsheets, messaging platforms and individual administrators.

## Project principles

- **Continuity:** Preserve organizational knowledge across leadership terms.
- **Accountability:** Establish transparent responsibilities, approvals and audit trails.
- **Accessibility:** Enable administrators to manage operations without changing source code.
- **Security:** Enforce authorization and data integrity beyond the user interface.
- **Sustainability:** Support resource-constrained student organizations with cost-conscious infrastructure.

## Core capabilities

| Module | Capabilities |
| --- | --- |
| Governance | Membership, leadership roles and delegated responsibilities |
| Projects | Teams, milestones, tasks and submission workflows |
| Editorial operations | Publication planning and editorial collaboration |
| Events | Coordination, participation and organizational records |
| Contributions | Verified contributions, approvals and credit transactions |
| Website Studio | Content editing and publication workflows |
| Meetings | Coordination, records and documentation |
| Certificates | Design, issuance and verification workflows |
| Document Vault | Controlled institutional document management |
| Recognition | Credentials, recognition records and official letters |
| Academic sessions | Session-based organization and archival workflows |
| Continuity | Backup, recovery, portability and leadership handover |

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Storage | Firebase Storage and Cloudflare-based submission infrastructure |
| Backend | Firebase Cloud Functions |
| Testing | Vitest, Playwright, Firebase Emulator Suite |
| Automation | GitHub Actions, Gitleaks, Dependabot |

## Architecture

```mermaid
flowchart TD
    A[React application] --> B[Authentication layer]
    A --> C[Typed service layer]
    B --> D[Firebase Authentication]
    C --> E[Firestore repositories]
    C --> F[Storage services]
    C --> G[Cloud Functions]
    C --> H[Submission infrastructure]
    E --> I[Cloud Firestore]
    F --> J[Firebase Storage]
    G --> I
```

This conceptual diagram illustrates the separation of presentation, authentication, persistence and infrastructure services. Firebase member identities provide a consistent identity model. Authorization combines institutional roles, scoped responsibilities and server-enforced policies.

## Security and data integrity

- Role-based and project-scoped authorization.
- Firestore and Storage security rules.
- Server-validated operations where supported.
- Atomic credit transactions with deterministic identifiers.
- Institutional audit records and session-aware archival restrictions.
- Isolated emulator testing, automated dependency and secret scanning.
- Deterministic Firestore rules generation and verification.

These controls are evaluated through regression tests; they do not constitute independent security certification.

## Repository structure

```text
.github/              CI and repository automation
docs/                 Technical documentation
functions/            Firebase Cloud Functions
public/               Public application resources
rules/                Firestore rules source and tooling
scripts/              Development and administration utilities
shared/               Shared application resources
src/                  Frontend application
  components/         Application components
  config/             Application configuration
  contexts/           React context providers
  pages/              Application pages
  services/           Authentication and data services
  types/              TypeScript domain models
  utils/              Shared utilities
submission-storage/   Submission storage infrastructure
tests/                Unit, security and browser tests
firestore.rules       Generated Firestore security rules
storage.rules         Firebase Storage security rules
firebase.json         Firebase configuration
```

## Getting started

### Prerequisites

The hosted CI toolchain uses Node.js 22, npm, Git, Java 21 and Firebase CLI 15.37.0. The current main-branch Continuous Integration and Security Checks workflows passed on commit `f8238c5`; browser acceptance still requires a fresh run against the current main branch.

### Install dependencies

```sh
npm ci
npm ci --prefix functions
npm install --global firebase-tools@15.37.0
```

### Local configuration

Use `.env.example`, `.firebaserc.example` and `functions/.env.example` as configuration templates. Use an independently controlled development project where required. Never commit local environment files, credentials, service account keys or institutional records.

```sh
npm run dev
```

Production deployment is not required for contributing. Use isolated emulators and synthetic data for tests. Do not connect development environments to live institutional resources.

## Testing and validation

```sh
npm run typecheck
npm run test:unit
firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"
node rules/firestore/rebuild.mjs
npm run build
npm run functions:build
```

For browser acceptance testing:

```sh
npx playwright install
npm run test:browser
```

The browser runner uses an isolated Firebase emulator project and synthetic identities.

### Recorded engineering validation

| Validation | Recorded result |
| --- | --- |
| Unit tests | 108 passed |
| Firestore security rules tests | 60 passed |
| Storage security rules tests | 10 passed |
| TypeScript validation | Passed |
| Frontend and Functions builds | Passed |
| Deterministic rules verification | Passed |
| Targeted desktop and mobile browser tests | Passed |

The results above are previously recorded local validation, not a claim that every check ran on the current main commit. On `f8238c5`, hosted Continuous Integration passed TypeScript validation, unit tests, application build and Functions build. Security Checks also passed both dependency audits and the full Git-history secret scan. The complete browser acceptance suite and Firestore/Storage emulator rules suite still need verification against current main.

## Continuous integration

GitHub Actions workflows cover type checking, unit testing, application and Functions builds, security rules tests, browser acceptance, dependency auditing and Git history secret scanning. Dependabot assists with dependency maintenance.

## Institutional portability

SAMPRITI includes mechanisms for institutional configuration, data portability, recovery and leadership handover. These capabilities are intended to help successive student leadership teams maintain the platform without depending on its original developers.

## Roadmap

- Verify the complete browser acceptance and Firestore/Storage rules suites against current main.
- Finalize publication documentation and contributor onboarding.
- Improve reusable institutional configuration, accessibility and performance.
- Continue security, reliability and deployment portability improvements.

## Contributing

Documentation, accessibility, testing, security and usability are potential areas for contribution, subject to the project's publication and contribution policies. Use isolated development environments and synthetic data. Never access or modify production institutional resources during development.

## License

The source code is licensed under the [Apache License 2.0](LICENSE). Institutional branding, confidential records, production credentials and member data are not included in the software license.

---

Built to preserve institutional knowledge beyond individual leadership terms.
