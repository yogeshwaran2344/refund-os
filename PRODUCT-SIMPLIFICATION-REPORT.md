# RefundOS product simplification

## Scope and plan

The existing Node/SQLite engine, Vite frontend and Vercel/Neon adapter were inspected. The work retained the current architecture, account controls and stored records. The plan was to simplify navigation, use the existing case workflow, improve evidence explanations and test reconciliation and isolation.

## 1. Interfaces removed from the main navigation

The sidebar now contains Overview, My Refunds, Verify a Refund, Evidence Vault, Recovery Assistant and Settings. Older standalone routes remain retired or redirect to the case list. Authorized pilot administration remains in Settings. No customer records or database tables were deleted.

## 2. Consolidation

Existing communications, milestone tracking, evidence, verification, follow-up drafts, complaints and reports remain inside individual cases. The verification and assistant navigation entries select a case and jump to its existing tools. Evidence Vault lists the signed-in user's files.

## 3. Improvements

Overview shows active cases, expected amounts, counted bank credits, unverified bank amounts, attention cases and recent updates. Its case table shows order, amounts, status and recommended action. Amounts cover saved cases, including unresolved closed cases. Draft amounts are unknown until activation.

Verification displays matched and missing fields, the calculation and evidence presence. Case history includes recorded purchase and cancellation dates, counted credits, expected dates and reminders. Dates for reminders and expected credits are scheduled dates, not proof of receipt. Existing communication review, case questions and editable follow-ups remain available.

## 4. Newly implemented

The dashboard case summary, tool entry pages, evidence checklist and conservative plain-language intake suggestions reuse existing APIs and records. Extraction uses local rules and optional OCR. No language model is connected. Suggested values require review.

## 5. Bugs addressed

Automatic matching now requires a matching merchant as well as reference, method and date. Credits without an owned bank statement cannot count, except explicitly illustrative demo entries. A changed or deleted verification no longer displays a previously verified milestone without a review warning. Merchant confirmation amount differences are flagged for review. Statement date coverage alone never proves completeness or receipt.

## 6. Database changes

No schema migrations or destructive operations were introduced. Existing SQLite records and the encrypted cloud snapshot format are preserved.

## 7. API changes

`GET /api/refund-assistant/dashboard` adds case amounts, order IDs, recommendations and aggregate amounts. Existing verification candidate responses include matched and missing fields. Existing authenticated vault, communication, credit, document and case endpoints are reused.

## 8. Tests

`npm test` passed 15 tests. Coverage includes full, partial, multiple, duplicate, excess, mismatched and uncertain credits, incomplete statement coverage, invalid file signatures, upload validation, owner isolation, session persistence, cloud worker restarts, communication conflicts and privacy deletion. The HTTP workflow exercises case creation through verification and closure. JavaScript syntax checks and `git diff --check` passed.

The production Vite build could not complete on this Windows machine because Application Control blocked Rollup's native binary. Run the build in the deployment environment before release. Browser visual testing and a live PostgreSQL/production authentication check were not performed for these changes.

## 9. Remaining issues

Bank entries are entered and reviewed by users, with optional extraction suggestions. RefundOS does not connect directly to banks or independently authenticate statement documents. Date coverage is recorded but statement completeness is not independently verified. OCR depends on installed utilities and may be unavailable on Vercel. A language-model extraction service is not configured. Consider a professional security review, accessibility and mobile testing, and a scalable private object-storage design before a broad launch. The existing encrypted snapshot has a 32 MB pilot limit and serializes requests.

## 10. Deployment

1. Use Node.js 24. In the repository root run `npm ci`, then `npm test`.
2. Run `npm --prefix frontend ci` followed by `npm --prefix frontend run build`. The output is `frontend/dist`.
3. Import the repository root into Vercel. Use the checked-in `vercel.json` build command, output directory and API rewrite. The backend runs in `api/handler.mjs` with files from `server/` and `cloud/`.
4. Set `DATABASE_URL` to the Neon PostgreSQL TLS connection string, `REFUNDOS_STORAGE_KEY` to the existing 64-hex-character storage key, and `REFUNDOS_ORIGIN` to the exact public HTTPS origin. Preserve the existing storage key and database when updating a deployed instance. Keep secrets in Vercel environment settings.
5. Deploy and verify sign-in, case creation, upload/download, owner isolation, reconciliation and persistence after refresh using test accounts. Check the deployment logs and storage limits. Local data is never uploaded automatically.

These changes are local. No production deployment or production database modification was performed.
