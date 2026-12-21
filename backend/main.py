"""Gateway for the existing RefundOS service. See README for deployment limits."""
import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path
import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

ROOT = Path(__file__).resolve().parents[1]
REMOTE = os.environ.get("REFUNDOS_BACKEND_URL", "").rstrip("/")
UPSTREAM = REMOTE or "http://127.0.0.1:4174"
HOP = {"connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
       "te", "trailer", "transfer-encoding", "upgrade", "content-length",
       "content-encoding", "host"}

@asynccontextmanager
async def lifespan(app):
    process = None
    if not REMOTE and not os.environ.get("VERCEL"):
        env = dict(os.environ, PORT="4174", REFUNDOS_HOST="127.0.0.1")
        process = await asyncio.create_subprocess_exec("node", "server/index.mjs", cwd=ROOT, env=env)
    try:
        yield
    finally:
        if process and process.returncode is None:
            process.terminate()
            await process.wait()

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
async def proxy(path: str, request: Request):
    if os.environ.get("VERCEL") and not REMOTE:
        return JSONResponse({"error": "Persistent RefundOS backend is not configured."}, status_code=503)
    headers = {k: v for k, v in request.headers.items() if k.lower() not in HOP}
    query = request.url.query
    url = UPSTREAM + "/api/" + path + ("?" + query if query else "")
    try:
        async with httpx.AsyncClient(timeout=60, follow_redirects=False) as client:
            upstream = await client.request(request.method, url, headers=headers, content=await request.body())
    except httpx.HTTPError:
        return JSONResponse({"error": "Refund service is unavailable."}, status_code=503)
    response = Response(upstream.content, status_code=upstream.status_code)
    for name, value in upstream.headers.multi_items():
        if name.lower() not in HOP:
            response.headers.append(name, value)
    return response