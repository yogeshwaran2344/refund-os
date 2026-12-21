# RefundOS security and privacy report

## Scope and existing architecture

RefundOS serves a static browser frontend and a JSON API on the same Node HTTP server. SQLite stores account, session, refund, evidence metadata, and recovery information. Uploaded evidence is stored separately under generated filenames outside the public asset allowlist. Existing protections include parameterized SQLite queries, foreign keys, owner-scoped case and document lookups, attachment downloads, expiring hashed session tokens, logout revocation, login throttling, and request validation. Household sharing and community outputs require separate privacy review.

## Findings addressed in this pass

| Finding | Change |
|---|---|
| Passwords used an older scrypt-only storage format | New and reset passwords use Argon2id. Successful logins upgrade existing scrypt hashes. The login path checks for account changes before issuing a new session. |
| Secure session cookies depended on an optional flag | Production mode now sets Secure cookies, requires an explicit HTTPS frontend origin, and emits HSTS. Production still requires a correctly configured HTTPS reverse proxy. |
| Uploads could reach document extraction without explicit consent or an upload-specific throttle | The browser asks for consent and the API enforces it before processing. A per-account upload throttle runs before the JSON body is read. |
| Node base64 decoding accepted noncanonical inputs | The upload endpoint rejects malformed and noncanonical base64 and retains the decoded-file size limit and file signature checks. |
| Security events and disclosures were missing or incomplete | The app records event type, timestamp and, where appropriate, account ID. Added login outcomes, logout, registration, password reset, profile changes, refund creation and stage changes, document processing consent, evidence uploads and deletes, and complaint saves. Added privacy and terms pages for operator review. |

## Verification

Three automated tests passed on Node 24.21.0. The expanded HTTP workflow covered unauthenticated refund and document access, replay of a revoked session, invalid passwords, cross-user refund reads and writes, cross-user evidence reads and deletes, document consent, malformed base64, invalid file content, oversized uploads, no-store API responses, limited session fields, public privacy and terms pages, forged cross-origin logout rejection, repeated-login throttling, and a sign-in lookup containing an apostrophe. The workflow also exercised normal evidence extraction, refunds, and report exports. New fixtures and temporary test storage were used.

## Incomplete and production requirements

- Review the operator backup retention policy and verify evidence storage cleanup, including monitoring for persistent filesystem errors. The application cannot delete copies held outside its live storage.
- File headers and extensions are preliminary validation. Add an isolated processing service with resource limits, production malware scanning, quarantine and cleanup before accepting untrusted documents at scale. Complete the review of previews and parser safety.
- Review the full data flow for card and bank identifiers, including UI masking, extracted evidence, complaint and report exports, and historical data. Deploy protected storage with restricted service identities and file permissions, encryption at rest, managed keys, and tested encrypted backups. Those deployment controls were not verified.
- Throttling is in-process. Use deployment-wide rate limiting where multiple instances or reverse proxies are involved. Complete SQL-injection regression coverage, legacy hash migration tests, production TLS testing, and a review of all recovery routes. Complaint draft generation and all status transitions still need an event coverage review.
- Review audit retention and operator access, recovery-code handling, the published privacy disclosures and terms, and the account and evidence deletion policy before launch. Obtain an independent application security assessment and deployment review before processing real financial documents.

Passing these checks establishes the covered behavior in the test environment. It does not establish production readiness.

## Account deletion and evidence retention follow-up

The project owner explicitly authorized owner-initiated account deletion and automatic deletion of expired documents for users who opt into retention. Settings now offer 30, 90, or 365 days from the upload date. The default preserves existing behavior and keeps evidence until manually deleted. Saving a shorter policy applies to existing evidence and can remove files immediately. Startup and one-minute sweeps enforce the rule.

Account deletion requires an authenticated session and explicit confirmation, plus password verification for personal accounts. It removes the account, other sessions, refund records and related data via foreign keys. Anonymized security events may be retained. SQLite queues file removal in the same transaction as each document row deletion, including cascades. Failed filesystem removals are retried on later sweeps or restart. Previously generated downloads, external backups, and forensic erasure of database pages or storage media remain outside these controls.

Four automated tests passed. The added integration test verified opt-in isolation, invalid setting rejection, automatic expiry on restart, preservation of recent and non-opted-in evidence, account-deletion confirmation and password checks, removal of live rows and evidence files, revocation of another session, and preservation of another account even when its ID was sent in the deletion request. The suite used temporary data and the existing RefundOS data directory was untouched.
