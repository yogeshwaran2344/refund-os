# RefundOS feature improvement report

## What changed

- Verification now records the merchant-reported amount and initiation date separately from the expected amount and bank credits. Partial results explain the unverified balance. A credit that conflicts with a single extracted statement label is held for review unless explicitly confirmed.
- Evidence extraction distinguishes expected and merchant-reported amounts and avoids suggesting ambiguous bank labels. The case form can fill unambiguous empty fields for review before saving. The bank-credit form can also fill labeled statement details.
- The case timeline includes recorded purchase, return, initiation, expected dates, bank credits, communications and reminders, with sources where available. A planned date or merchant claim does not establish receipt.
- Case questions now include initiation, missing evidence, latest updates, summaries and explanations. Quick questions are available inside each case. Answers use the selected owner's saved case records.
- The dashboard shows active cases, expected refunds, verified bank credits, amounts awaiting verification, attention and recent activity. Navigation now focuses on Dashboard, Start Recovery, My Recovery Cases and Settings. Standalone verification and recovery-assistant links redirect to cases. Existing saved evidence remains accessible in Settings.
- The landing page no longer creates a fictional demo automatically. The explicitly labeled demo remains available on request. The interface uses simpler status labels, status explanations, responsive layouts and reduced decorative elements.
- Fixed local static routes for the case layout module and theme stylesheet. Replaced inline progress styling with a native progress element.

## Data and API compatibility

Existing owner checks, upload limits, private document routes and cloud persistence remain in place. The new optional fields are stored in the existing case JSON, so there is no SQL migration or record deletion. Existing cases without these fields display unknown values. Existing APIs remain available; the case endpoints accept the optional fields and return the updated timeline and verification details.

## Verification

- `npm test` passed 20 tests, including reconciliation, partial and duplicate credits, incomplete statements, mismatched references, owner isolation, document uploads, cloud-worker persistence, case questions and the new extraction checks.
- `npm run build --prefix frontend` completed successfully.
- HTTP tests exercise the local server and simulated cloud worker. A live Vercel/Neon deployment and real-device visual testing were not performed in this change.

## Limitations

OCR depends on the installed system tools. Scanned documents may require manual entry. Extraction uses conservative labels and rules, and case answers use deterministic case-record logic rather than an external language model. Statements with multiple entries need manual selection. A user can explicitly confirm a reviewed credit, including one with conflicting extracted labels. Provider-backed bank connectivity is not implemented.

## Deploy on Vercel

1. Import or open `yogeshwaran2344/refund-os` in Vercel and select the `main` branch.
2. Use the repository root. The checked-in `vercel.json` builds the frontend and routes `/api/*` to the backend handler.
3. Set `DATABASE_URL` to the TLS PostgreSQL connection string, `REFUNDOS_STORAGE_KEY` to the existing 64-character hex encryption key, and `REFUNDOS_ORIGIN` to the exact public HTTPS origin in Production environment variables. Preserve the existing key for existing data.
4. Redeploy. Test registration, login, a private evidence upload, a credit review and a second-account access check on the deployed URL. Verify persistence after signing out and back in.
5. Keep the key and database backups private. The current encrypted snapshot architecture is intended for a small pilot and has the size and concurrency limits described in the README.
