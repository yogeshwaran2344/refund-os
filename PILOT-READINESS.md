# RefundOS pilot readiness

## Status

Pilot features are implemented and passed API integration and existing regression tests with temporary data. No users were recruited, no invites were sent, and no production or customer data was used in testing. A supervised browser walkthrough and secure deployment review are pending.

## Start the pilot

1. Use a dedicated pilot data directory and a supported Node runtime. The test runtime is Node 24.21.0.
2. Before enabling pilot mode, provision the operator’s personal account in the dedicated environment while registration is isolated from the public. Verify its identity out of band. In a trusted local SQLite client, use `SELECT id, created FROM users WHERE email = ? AND demo = 0` with the operator’s email. Use the exact ID and creation timestamp returned.
3. Set `REFUNDOS_PILOT=1` and `REFUNDOS_PILOT_ADMINS=<id>@<creation timestamp>`. Use comma-separated descriptors for multiple administrators. The timestamp binds each grant to the existing account identity. Leave pilot mode off to preserve normal registration.
4. For public access configure an HTTPS reverse proxy, `NODE_ENV=production`, and the exact HTTPS `REFUNDOS_ORIGIN`. Restrict the backend port, data directory and administrative environment access. Keep the prior security report’s outstanding deployment controls in scope.
5. Sign in as the operator and open Settings, then Pilot administration. Generate an invitation for each authorized address and share the registration page and one-time code privately. Codes expire after seven days. Creating another invitation for the same address invalidates the earlier code. Do not enable public access before this configuration is verified.
6. Begin with fictional data. Allow personal evidence only after the operator has checked deployment isolation, storage controls, privacy disclosures, and parser safety. Invite the planned 20–30 participants in batches and confirm that each understands document redaction and consent.

## Included in pilot mode

- Invitation-only registration, email-bound codes, onboarding and processing consent, and a fictional demo. Demo accounts in pilot mode cannot upload files.
- Feedback across six questions, an overall rating, and optional comments on problems, desired features and other feedback. One response per reviewed case can be updated by its owner.
- Categorical problem reports with an optional owner-checked case ID and comment. Reports never accept attachments. Basic guards reject common sensitive patterns, but free text cannot be guaranteed free of private information.
- Admin-only pseudonymous participant list, session revocation on disabling a participant, report and feedback review, and aggregate JSON export. An administrator does not receive access to someone else’s cases or evidence.
- Usage totals for retained pilot accounts, excluding demo. Active means qualifying activity in the last 30 days. Verified, partial, unresolved and discrepancy numbers reflect the last stored case outcome. Documents processed counts completed extractor runs, including manual-review results. Metrics can drop when participants delete their accounts. Feedback and report views show the latest 100 records.

## Verification

`node --test tests/*.test.mjs` passed all five tests. The pilot integration test covers missing, mismatched and consumed invitations, consent, role checks, configured administrator access, case feedback, problem reports, rejection of attachment fields and a sample card-like identifier, aggregate analytics and export, denied cross-user evidence download, account disable and re-enable, and fictional verified, partial, missing and duplicate-credit scenarios with a complaint and a timeline. Frontend modules passed syntax checks. Conduct the browser walkthrough with a pilot administrator and participant before sending invitations.

Use the existing security report to track unresolved production concerns, including isolated document parsing, malware scanning, encryption and backup retention. This implementation is preparation for a pilot. It does not establish real-user validation or production security.
