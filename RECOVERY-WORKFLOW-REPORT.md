# RefundOS recovery workflow simplification

## User experience

The main navigation now contains Dashboard, Start Recovery, My Recovery Cases, and Settings. Notifications no longer have a standalone screen or shortcut. The Dashboard is limited to active cases, refunds verified by bank credit, amount awaiting verification on open cases, cases needing attention, and recent case activity.

Intake still supports descriptions, extraction, missing details, evidence review, and confirmation. A linked case presents return milestones and estimates, evidence, merchant communications, verification, and closure in the same view. The Action Centre groups reminders, follow-up drafts, complaints, escalation and dispute preparation. Complaint and follow-up drafts still require the user to send them. PDF recovery reports are available from individual cases. The aggregate PDF API remains available for older clients and has no dedicated dashboard or navigation link.

Older cases remain accessible and can be linked to guided recovery without duplicating their refund record. Existing security, pilot administration under Settings, evidence, credit matching, partial and duplicate credit checks, and account privacy controls remain in place.

## Case memory

Case questions read the authenticated owner's current fields, verification results, evidence, communications, reminders and timeline. The app can answer common questions about the balance, bank credits, deadline, status, evidence, conflicting communications and next actions. Answers point to the relevant case sections. Unsupported questions return a limited answer. Questions and answers are not stored, and no external model receives the question or case data.

New messages continue to be compared with earlier communications and current case details before the user can confirm a suggested milestone. Message recording and review now appear in the case timeline and in individual reports. An incomplete statement does not establish that a refund is missing. A closed case may still have an outstanding balance. The dashboard counts verified bank refunds independently of closure and does not count noncash value as bank credit.

## Implementation and APIs

- Updated public/app.js, public/refund-assistant.js and public/style.css for navigation, dashboard, case consolidation, and the case question panel.
- Added server/case-memory.mjs and updated server/index.mjs, server/refund-assistant.mjs and server/communications.mjs to reuse existing database models and authorization.
- GET /api/refund-assistant/dashboard returns the signed-in user's dashboard projection.
- POST /api/refund-assistant/:id/questions answers a bounded question using the owner's persisted case records and returns references to case sections. It does not change the case.
- The existing individual evidence report includes case message recording and review events. No database schema or user data was deleted.

## Verification and remaining checks

All eight automated tests passed on temporary test accounts and data. The end-to-end recovery test covers reporting a return, completing missing details, uploading confirmation and statement evidence, tracking a merchant message and milestones, distinguishing partial and full bank credits, and closing the case. It also checks dashboard figures before and after verification, owner-only question access, unsupported questions, incomplete evidence, duplicate cases, and the placement of current answers relative to records. Existing communication, pilot, security and retention regression tests passed.

A frontend rendering smoke test confirmed four navigation links, the five requested dashboard sections, the merged case sections, and an individual PDF link. This used a lightweight browser-API stub. An interactive browser walkthrough and representative-document OCR testing remain pending.
