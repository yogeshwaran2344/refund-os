# RefundOS

RefundOS tracks refund recovery cases, merchant communications and bank-credit evidence. The existing Node engine provides authentication, owner checks, verification, reports and pilot tools.

## Local development

Use Node.js 24. The original local SQLite and private evidence directory remain available.

```powershell
npm install
npm start
npm test
```

Open http://127.0.0.1:4173. Keep the data directory private and back it up securely. Do not commit it.

## Vercel pilot

The Vite frontend builds to `frontend/dist`. Vercel routes API requests to `api/handler.mjs`. The cloud adapter runs the existing SQLite engine in an isolated worker and stores an AES-256-GCM encrypted database snapshot in PostgreSQL. Evidence is included in that encrypted snapshot. This design is intended for a small pilot and has a 32 MB total database limit. It serializes requests using a PostgreSQL advisory lock and is unsuitable for high traffic. It does not use Vercel Blob.

1. Create a Neon PostgreSQL Free project, or install the Neon integration on the Vercel project.
2. Set `DATABASE_URL` to its TLS connection string in Vercel Production environment variables.
3. Generate a unique 32-byte encryption key, represented as 64 hex characters, and set it as `REFUNDOS_STORAGE_KEY` in Vercel Production. Keep a secure backup of the key. Losing it makes the stored data unreadable. Never commit it.
4. Set `REFUNDOS_ORIGIN` to the exact public HTTPS origin, such as `https://refund-os.vercel.app`.
5. Redeploy and verify registration, cross-account access, uploads, download, deletion and persistence across requests.

For example, generate a key locally with `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"`. Enter it directly in the Vercel environment settings. Do not share it in chat.

The cloud environment starts with an empty database. Local records and documents are never uploaded automatically. Online uploads are limited to 3 MB. OCR utilities are optional and may be unavailable on Vercel, so manual review may be needed. Existing local data can be retained locally.

Neon and Vercel free allowances have usage limits. Monitor usage and backups. Provider backups may retain historical snapshots after deletion. A production rollout needs a reviewed relational database and private object-storage design, distributed operational monitoring, and a security review.

## Tests and reports

See [Feature improvement report](FEATURE-IMPROVEMENT-REPORT.md) for the latest workflow changes, limitations and deployment steps.

Run `npm test` for the local workflow and cloud-worker tests. Run `npm --prefix frontend ci` followed by `npm --prefix frontend run build` for the frontend build. A live Neon integration must also be verified after configuration. The existing security and pilot reports describe the earlier local implementation.
