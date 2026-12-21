# RefundOS Communication Intelligence · Phase 1

## Working features

Open Refund Recovery, choose a case, and find Communication Intelligence. Paste a message or upload a private attachment with its source type. Supported routes cover merchant emails, SMS and WhatsApp screenshots, merchant refund or return notifications, PDF communications and manually pasted text. The upload path accepts PDF, PNG, JPEG and simple plain-text EML.

The local analyzer reuses the existing PDF text, OCR and communication helpers. It extracts explicit identifiers, INR amounts, labeled dates, merchant promises, reasons and requested actions. It detects supported merchant statuses and shows unclassified messages when no status applies. It leaves missing fields blank. Pasted and extracted text is treated as data. This phase uses deterministic local rules and does not call an LLM or send communication.

History shows message dates when known, source, redacted original text, protected attachment links, extracted details and review state. It compares extracted information against the case and flags potentially conflicting dates, amounts, references, rejection, or a pending inspection reported after refund progress. Conflicts require review. Repeated normalized text and identical unreadable uploads are rejected within the case.

Users can confirm review without updating the case, or confirm an eligible current milestone suggestion. Applying a suggestion checks that the displayed source and target stages are still valid. The action writes to the existing recovery timeline and audit log. A merchant completion claim can suggest awaiting bank credit, never verified or resolved. Financial fields remain editable through the existing review flow.

## Files and data changes

- Added server/communications.mjs for local analysis, private persistence, comparison and review.
- Updated server/index.mjs and server/refund-assistant.mjs to route requests, reuse protected uploads and verify case ownership.
- Added public/communications.js and updated public/app.js and public/refund-assistant.js to integrate the case UI.
- Added tests/communications.test.mjs.
- Startup adds assistant_communications with case and optional document foreign keys, a per-case duplicate key, source and analysis, review time and applied milestone. Existing features, records and older Recovery Tools communications were preserved. Older communications remain available through their original workflow.

## APIs

| Route | Purpose |
| --- | --- |
| GET /api/refund-assistant/:id/communications | Read case history, comparisons and possible contradictions |
| POST /api/refund-assistant/:id/communications | Analyze and record consented text |
| PATCH /api/refund-assistant/:id/communications/:entryId/review | Confirm review and optionally apply the current eligible milestone |
| POST /api/documents | Accept existing assistant case ID and communication source/date for upload and analysis |

## Verification

All eight automated tests passed. New tests cover all eleven categories, unknown and negative statements, explicitly labeled extraction, common credential redaction, consent, normalized duplicates, PDF and EML extraction, PNG and JPEG upload paths, malformed files, contradictory communications, stale confirmation rejection, owner-only case and attachment access, and no proof of received money from a merchant message. The screenshot fixtures verify upload and unreadable-text behavior. They do not establish OCR accuracy on representative WhatsApp or SMS screenshots. Frontend modules passed syntax checks. Browser walkthrough and real-world OCR evaluation remain pending.

## Known limitations

Analysis is rules-based. Unstructured phrasing, date formats other than labeled ISO dates, ambiguous messages and OCR errors may need manual review. Use simple text EML or save complex email as PDF. Files stay in the existing owner-scoped storage, and downloaded originals may contain sensitive material. The display redacts common credential labels and long number patterns, which does not guarantee detection of every sensitive value. Source text is never sent to a model or another recipient. Contradiction flags indicate a potential conflict and do not establish which statement is correct.
