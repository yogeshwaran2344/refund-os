import { processCloudRequest } from '../cloud/store.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.DATABASE_URL || !process.env.REFUNDOS_STORAGE_KEY) {
    return res.status(503).json({ error: 'Cloud storage is not configured.' });
  }
  try {
    const origin = process.env.REFUNDOS_ORIGIN || 'https://refund-os.vercel.app';
    const url = new URL(req.url, 'https://localhost');
    // Rewrites pass the original API path through the query parameter.
    const path = url.searchParams.get('__path');
    url.searchParams.delete('__path');
    const route = path === null ? url.pathname : '/api/' + path;
    if (!/^\/api\/[a-zA-Z0-9/_-]+$/.test(route)) return res.status(404).json({ error: 'Not found.' });
    const chunks = [];
    let size = 0;
    if (req.body !== undefined && req.body !== null) {
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
      size = body.length;
      chunks.push(body);
    } else {
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4400000) return res.status(413).json({ error: 'Request too large.' });
        chunks.push(chunk);
      }
    }
    if (size > 4400000) return res.status(413).json({ error: 'Request too large.' });
    const headers = { ...req.headers, 'x-refundos-client-ip': String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim() };
    const output = await processCloudRequest({ origin, method: req.method, url: route + (url.search ? url.search : ''), headers, body: Buffer.concat(chunks) });
    for (const [name, value] of Object.entries(output.headers)) if (value !== undefined && !['connection', 'transfer-encoding'].includes(name)) res.setHeader(name, value);
    res.statusCode = output.status;
    res.end(Buffer.from(output.body));
  } catch {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Refund service is temporarily unavailable.' }));
  }
}
