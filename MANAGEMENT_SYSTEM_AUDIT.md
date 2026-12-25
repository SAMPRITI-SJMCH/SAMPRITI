# Technical architecture and system audit

## Scope

This document describes the codebase architecture and engineering review areas at a high level. It intentionally excludes production account identifiers, personal information, local workstation paths, live resource inventories and private operational evidence.

## Architecture

SAMPRITI is a React and TypeScript application using Firebase Authentication and Cloud Firestore. Supporting components include Firebase Cloud Functions, Firebase Storage, a Cloudflare Worker-based submission service, and shared domain models.

The application separates presentation, authentication, data access, authorization rules and infrastructure adapters. Authorization is enforced through backend policies and Firestore/Storage rules rather than relying solely on UI visibility.

## Functional areas

- Membership, roles and leadership governance.
- Projects, tasks, teams and contribution records.
- Editorial workflows and publication planning.
- Events, meetings and announcements.
- Certificates, document management and recognition.
- Administrative settings, audit trails and continuity workflows.

## Review areas

The engineering audit considered authentication lifecycle, role and scope enforcement, data-model integrity, transactional operations, rules coverage, file handling, recovery, deployment separation and long-term maintainability.

## Limitations

A source-code review and automated tests do not establish that a live deployment is secure or compliant. Production configuration, access rights, operational records and recovery evidence require separate restricted review by authorized custodians.

## Development safety

Use isolated projects, emulators and synthetic identities for development and testing. Do not place institutional records, production exports, credentials or private screenshots in source control.
