# RefundOS

RefundOS tracks expected refunds and compares them with credits recorded from bank evidence. It tracks merchant confirmation separately from accepted credits and shows what is pending, partial, or ready for follow-up.

## Run locally

Requirements are Node.js 24 or later and a browser. There are no npm packages to install.

```powershell
npm start
```

Open [RefundOS](http://127.0.0.1:4173). The first visit opens a personal demo session with five illustrative cases. Use the **Demo workspace** link to reach the [product landing page](http://127.0.0.1:4173/#welcome) and create a personal account. No shared demo credentials are required. Save the recovery code displayed during registration. The forgot-password page uses this code to reset the account and revoke existing sessions.

The server creates the SQLite database and evidence directory at startup. Run the application with the same data directory to retain existing cases. Back up the entire data directory while the server is stopped.

```powershell
npm test
```

## Core workflow

Open **My Recovery Cases** to find guided cases and existing refunds. Download recovery reports from each individual case. Start Refund Recovery collects a return or cancellation, lets you review extracted evidence and carry unfinished details in a draft, and opens the same refund record for bank credit verification.

- **Case memory** answers common questions from the signed-in user’s case and points to supporting sections.
- **Communication Intelligence** analyzes merchant messages, brings older communications and saved drafts into view, flags contradictory statements, and asks before applying a milestone change.
- **Intelligent Refund Journey** combines confirmed milestones, supported dates, arrival estimates, policy evidence, and next actions.
- **Evidence Management** keeps uploads, courier proof, pickup and delivery dates together in the case.
- **Actual Refund Verification** combines the refund calculator, partial refunds, accepted or disputed bank credits, split payments, and post-cancellation debit checks where relevant.
- **Smart Escalation** combines complaint drafts, follow-up drafts, reminders and card dispute summaries. RefundOS does not send messages.
- **Case Closure and Recovery Report** keeps the case timeline, explicit resolution, and the case PDF together.

The household, merchant rankings, opportunity finder, multi-currency, and standalone analytics and delay dashboards have been retired. Saved historical records were retained. Existing refund cases can be linked to the guided workflow from their case page.

## Architecture

| Path | Responsibility |
| --- | --- |
| `public/` | Responsive ES module frontend and consolidated case workflows |
| `server/index.mjs` | Node HTTP routing, session handling, owner checks, SQLite persistence, and reporting |
| `server/verification.mjs` | Deterministic credit matching, discrepancy findings, and refund statuses |
| `server/recovery.mjs` and `server/intelligence.mjs` | Recovery APIs, additive SQLite migrations, policy and evidence analysis, and aggregation |
| `public/recovery.js` | Case panels for timing, evidence, verification and escalation |
| `server/documents.mjs` | Upload format checks, PDF extraction, OCR adapter, and structured field extraction |
| `server/ocr.ps1` | Windows OCR for images and scanned PDF pages |
| `server/pdf.mjs` | PDF generation for reports and complaints |
| `tests/` | Temporary-database integration tests for cases, communications, privacy and pilot |

The frontend and REST API share one server. SQLite stores users, cases, document metadata, credit entries, verification results, reminders, complaint drafts, case activity, and recovery records. Additive migrations run at startup against the existing data directory. Evidence files are stored separately under generated names and served after an ownership check. The local Node.js and SQLite stack keeps setup independent of an external database or package registry.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4173` | HTTP listen port |
| `REFUNDOS_HOST` | `127.0.0.1` | Bind address |
| `REFUNDOS_DATA_DIR` | `data` | SQLite and private evidence directory |
| `REFUNDOS_ORIGIN` | Request HTTP origin | Set to your public HTTPS origin when using a reverse proxy |
| `REFUNDOS_SECURE_COOKIE` | Off for local HTTP | Set to `1` behind HTTPS |
| `REFUNDOS_PDFTOTEXT` | `pdftotext` on PATH | Optional Poppler utility for broader text-based PDF support |
| `REFUNDOS_TESSERACT` | `tesseract` on PATH | Optional OCR executable for image uploads outside Windows |

## Working limits

- Uploads are limited to 5 MB per file. Windows OCR needs an installed recognition language and reads up to the first six scanned PDF pages. Outside Windows, Tesseract can read image uploads. Unsupported layouts and weak scans fall back to manual review.
- Extracted fields are suggestions. Credit entries must be recorded from an attached bank statement and uncertain matches require review. The application has no direct bank feed.
- Split-payment balances on the case and reports include verified bank credits and confirmed noncash credits as separate amounts. Assign each accepted bank credit to its payment component. Excess on one component cannot reduce another component’s balance. Older noncash credits with no recorded credit date appear in the month their evidence was uploaded.
- Communication analysis and complaint drafts use deterministic findings and templates. There is no external AI model, email provider, SMS integration, or automated complaint submission.
- Monthly requests are grouped by case creation date. Credit totals use the accepted credit date or the noncash evidence upload date for older records. Pending amounts reflect the current balances of cases opened that month. Completion averages use the cancellation date when recorded and otherwise the original payment date.
- Local evidence uses operating-system filesystem protection. The standard-font PDF exporter supports Latin text with basic substitutions. Production hosting requires HTTPS, deployment-specific storage protections, and operational controls appropriate for financial documents.
