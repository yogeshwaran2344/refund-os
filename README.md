# RefundOS

RefundOS tracks refund recovery cases, merchant communications and bank-credit evidence.

## Project layout

```
RefundOS/
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.ts
│   └── app.js, style.css and workflow modules
├── backend/
│   ├── main.py
│   └── requirements.txt
├── api/index.py
├── server/                 # Existing Node.js refund engine
├── tests/
└── README.md
```

The existing frontend modules remain in place under `frontend/`. The FastAPI entry point is a gateway to the existing Node.js engine. The refund logic and SQLite migrations have not been rewritten in Python.

## Run locally

Install Node.js 24 or later and Python 3.11 or later.

```powershell
python -m pip install -r backend/requirements.txt
npm --prefix frontend install
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

In a second terminal run `npm --prefix frontend run dev` and open the URL printed by Vite. The gateway starts the original Node service on port 4174 and uses the existing `data/` directory. For the original single-server workflow, `npm start` remains available.

Run the original integration tests with `npm test`. Build the frontend with `npm --prefix frontend run build`.

## Vercel

The Vite build produces `frontend/dist`. The Python function in `api/` forwards API requests to a persistent RefundOS service. Set `REFUNDOS_BACKEND_URL` to that service's HTTPS origin in the Vercel project. Without it, API requests return 503 on Vercel.

Deploy the existing Node service to a host with persistent disk before using real data. Configure its `REFUNDOS_ORIGIN` to the exact public Vercel HTTPS origin, set `NODE_ENV=production`, bind to the host's assigned port and set `REFUNDOS_HOST=0.0.0.0` where required. Use a private persistent data directory and secure backups. Vercel's function filesystem cannot provide durable SQLite or private evidence storage. A full Python backend and managed-storage migration remain separate work.

Do not commit `data/`, credentials or uploaded documents. The gateway does not send messages or provide a bank connection.

## Existing functionality

The existing recovery workflow, verification, communication analysis, evidence management, follow-ups, reports, pilot controls and privacy features remain in the Node engine. See the reports in this repository for detailed behavior and limitations.
