import { parentPort, workerData } from 'node:worker_threads';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { request } from 'node:http';

const dir = workerData.directory;
try {
  process.env.REFUNDOS_DATA_DIR = dir;
  process.env.REFUNDOS_CLOUD_WORKER = '1';
  process.env.REFUNDOS_HOST = '127.0.0.1';
  process.env.PORT = '0';
  process.env.NODE_ENV = 'production';
  process.env.REFUNDOS_ORIGIN = workerData.origin;
  if (workerData.snapshot) await writeFile(join(dir, 'refundos.sqlite'), Buffer.from(workerData.snapshot), { mode: 0o600 });
  const { server, closeCloudWorker } = await import('../server/index.mjs');
  if (!server.listening) await once(server, 'listening');
  const response = await new Promise((resolve, reject) => {
    const headers = { ...workerData.headers };
    delete headers['transfer-encoding'];
    headers['content-length'] = Buffer.byteLength(workerData.body || '');
    const req = request({ host: '127.0.0.1', port: server.address().port, path: workerData.url,
      method: workerData.method, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(Buffer.from(workerData.body || ''));
  });
  await closeCloudWorker();
  const snapshot = await readFile(join(dir, 'refundos.sqlite'));
  parentPort.postMessage({ response, snapshot });
} catch {
  parentPort.postMessage({ error: 'Refund service is unavailable.' });
}
