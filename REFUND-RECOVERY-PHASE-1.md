# Refund Recovery Assistant · Phase 1 report

## What changed

- Added Refund Recovery to the existing navigation and Start Refund Recovery to the overview. The recovery view groups active cases, drafts and resolved cases. Users can describe a return or cancellation in ordinary language, enter information manually, and answer one missing-field question at a time.
- Reused the protected upload and extraction flow. PDF and image evidence are reviewed before confirmation. The assistant also accepts simple plain-text .eml files and stores a generated PDF of the message body. Users can assign evidence to a milestone.
- Added labels for user-provided, extracted, user-confirmed, estimated and unknown values. Drafts can retain unknown details. Starting verification requires the necessary financial details, confirmation of extracted values, and confirmation that a return or cancellation was requested. An optional order ID can be marked unknown.
- Added the 13 requested milestones, manual confirmation, a chronological timeline and stage-based next steps. Uploading evidence does not advance any milestone. Verified status requires matched bank credit covering the expected refund. An incomplete statement does not establish that money is missing. A supported expected date is displayed only while the associated evidence is present.
- Reused the current refund case for bank credits, existing split-payment logic, follow-ups, complaint drafts and reporting. Explicit resolution closes the shared refund case. A case can also be resolved with an outstanding amount.

## Files

| File | Change |
| --- | --- |
| `server/refund-assistant.mjs` | New intake, validation, evidence association, milestone history and recommendations |
| `server/index.mjs` | Registered protected routes and connected assistant uploads to existing processing and account ownership |
| `server/documents.mjs` | Shared extraction helper with product, return reference and supported-date suggestions |
| `server/recovery.mjs` | Kept assistant evidence from being reassigned by the existing opportunity workflow |
| `public/refund-assistant.js` | New recovery list, guided intake, case details, evidence and timeline |
| `public/app.js`, `public/style.css` | Existing navigation, upload integration and scoped presentation styles |
| `tests/refund-assistant.test.mjs` | Integration tests with temporary SQLite storage and synthetic documents |

## Database and API

Startup adds `assistant_cases` for intake data and provenance, `assistant_events` for recorded milestones, and `assistant_evidence` to link existing uploads. Foreign keys tie them to users, refunds and documents. Existing tables retain their schemas. A deletion trigger clears the expected refund date in the shared refund case when its supporting evidence is removed. Assistant uploads cannot be reassigned to another refund through the existing case or opportunity flow.

| Route | Purpose |
| --- | --- |
| GET /api/refund-assistant | List the signed-in user's cases and available milestones |
| POST /api/refund-assistant | Create a draft or start a complete, confirmed case |
| GET /api/refund-assistant/:id | Read case, provenance, recommended action, evidence and timeline |
| PATCH /api/refund-assistant/:id | Save reviewed details or activate a complete draft |
| PATCH /api/refund-assistant/:id/progress | Record a confirmed milestone and audit event |
| POST /api/documents | Existing endpoint accepts optional assistant case and evidence milestone identifiers |

## Verification

All six automated tests passed. The new integration test covers complete and incomplete intake, omitted order IDs, estimated amounts, invalid and duplicate data, PDF confirmation extraction, plain-text email evidence, milestone confirmation, evidence-date removal, partial and full bank credits, incomplete statements, and cross-user access. Existing workflow, privacy and pilot tests passed. Frontend modules passed syntax checks. Tests used temporary data. A browser walkthrough and OCR testing with representative real-world examples are pending.

## Known limitations

Extraction uses existing PDF text and local OCR with label matching. It does not call a language model or infer facts from an unstructured description. Users can correct or enter every field manually. Complex HTML, multipart and encoded email files should be saved as PDFs or screenshots. RefundOS checks credits entered from evidence and supports manual review. It does not connect directly to a bank or merchant, dispatch disputes, or guarantee payment. Duplicate review uses available merchant and return, refund or order identifiers. Cases with missing identifiers may need manual comparison.
