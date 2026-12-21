import { Worker } from 'node:worker_threads';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function runWorker(data, timeout = 40000) {
  const directory = await mkdtemp(join(tmpdir(), 'refundos-'));
  try {
    return await new Promise((resolve, reject) => {
    const env = {};
    for (const name of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'LANG', 'TZ']) {
      if (process.env[name]) env[name] = process.env[name];
    }
    const worker = new Worker(new URL('./worker.mjs', import.meta.url), { env, workerData: { ...data, directory } });
    let result;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      worker.terminate().catch(() => {});
    }, timeout);
    worker.on('message', message => { result = message; });
    worker.on('error', error => { result = { error: error.message }; });
    worker.on('exit', code => {
      clearTimeout(timer);
      if (timedOut || code || !result || result.error) reject(new Error('Worker failed.'));
      else resolve(result);
    });
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
