# Changelog

This file records verified development milestones. It does not imply a public release.

## Unreleased

- Updated the Functions compiler to TypeScript 7 and preserved the `lib/index.js` entry point (#35).
- Updated React Router DOM, PostCSS and Autoprefixer (#34).
- Added private permission, workflow and form libraries, one combined build command and permission parity tests (#33).
- Aligned Firebase deployment checks with the four configured targets and added rejection tests for missing release settings (#14).
- Restricted meeting minutes notifications to active recipients in the audience of finalized, published minutes (#31).

### Earlier development milestones

- Expanded project overview and developer documentation (`cbd2c0a`).
- Improved CI reproducibility and browser failure diagnostics (`8b80dfa`).
- Corrected project-scoped task audit authorization and added regression coverage (`d2da2ee`).
- Isolated emulator connectivity diagnostics from production endpoints (`800502a`).
- Aligned emulator project identity and cross-service rules testing (`6ed6a91`).
- Modernized Firebase SDK dependencies (`cf0af82`).
