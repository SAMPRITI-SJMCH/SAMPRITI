# Contributing to SAMPRITI

Contributions are welcome subject to the project license and the repository's contribution and security policies.

## Local development

Use Node.js 22, npm, Git, Java 21 and Firebase CLI 15.37.0. See README.md for configuration. Use only independently controlled development projects or isolated emulators and synthetic data.

```sh
npm ci
npm ci --prefix functions
npm install --global firebase-tools@15.37.0
npx playwright install
```

Never connect development tests to institutional production resources. Keep environment files and credentials out of Git.

## Workflow

1. Discuss substantial changes with maintainers before implementation.
2. Create a focused branch and keep changes small.
3. Add regression tests for changed behavior, including authorization boundaries.
4. Update relevant documentation and describe limitations.
5. Submit a pull request with actual validation results.

## Validation

```sh
npm run typecheck
npm run test:unit
node rules/firestore/rebuild.mjs
firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"
npm run build
npm run functions:build
npm run test:browser
```

Run relevant checks before submission. Report any checks not run or failing. For Firestore rules changes, follow rules/firestore/README.md and preserve deterministic generation. Do not weaken test guards or authorization to make tests pass.

Never include real member records, private screenshots, credentials or institutional backups in issues, commits or test fixtures. See SECURITY.md for vulnerability reporting.
