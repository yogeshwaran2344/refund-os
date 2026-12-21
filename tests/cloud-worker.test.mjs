import test from 'node:test';
import assert from 'node:assert/strict';
import { runWorker } from '../cloud/run-worker.mjs';
import { seal, open, storageKey } from '../cloud/snapshot.mjs';
import { createPdf } from '../server/pdf.mjs';

const origin = 'https://refund-os.vercel.app';
async function call(snapshot, method, url, cookie = '', body = '') {
  return runWorker({ snapshot, origin, method, url, body,
    headers: { origin, cookie, 'content-type': 'application/json', 'x-refundos-client-ip': 'test' } });
}
test('encrypted snapshots reject the wrong key and tampering', () => {
  const key = storageKey('a'.repeat(64));
  const sealed = seal(Buffer.from('private'), key);
  assert.equal(open(sealed, key).toString(), 'private');
  assert.throws(() => open(sealed, storageKey('b'.repeat(64))));
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => open(sealed, key));
});
test('cloud workers preserve sessions, cases and evidence across requests', async () => {
  const first = await call(null, 'POST', '/api/demo');
  assert.equal(first.response.status, 201);
  const cookie = first.response.headers['set-cookie'][0].split(';')[0];
  const cases = await call(first.snapshot, 'GET', '/api/refunds', cookie);
  assert.equal(cases.response.status, 200);
  const list = JSON.parse(Buffer.from(cases.response.body));
  assert.ok(list.length > 0);
  const unauthorized = await call(cases.snapshot, 'GET', '/api/refunds');
  assert.equal(unauthorized.response.status, 401);
  const other = await call(unauthorized.snapshot, 'POST', '/api/demo');
  const otherCookie = other.response.headers['set-cookie'][0].split(';')[0];
  const cross = await call(other.snapshot, 'GET', '/api/refunds/' + list[0].id, otherCookie);
  assert.equal(cross.response.status, 404);
});
test('cloud evidence survives a worker restart and is owner restricted', async () => {
  const first = await call(null, 'POST', '/api/demo');
  const cookie = first.response.headers['set-cookie'][0].split(';')[0];
  const pdf = createPdf('Test evidence', 'Illustrative merchant message');
  const upload = await call(first.snapshot, 'POST', '/api/documents', cookie, JSON.stringify({
    consent: true, kind: 'Other evidence', name: 'test.pdf', data: pdf.toString('base64')
  }));
  assert.equal(upload.response.status, 201);
  const { id } = JSON.parse(Buffer.from(upload.response.body));
  const download = await call(upload.snapshot, 'GET', '/api/documents/' + id, cookie);
  assert.equal(download.response.status, 200);
  assert.deepEqual(Buffer.from(download.response.body), pdf);
  const forbidden = await call(download.snapshot, 'GET', '/api/documents/' + id);
  assert.equal(forbidden.response.status, 401);
  const deleted = await call(forbidden.snapshot, 'DELETE', '/api/documents/' + id, cookie);
  assert.equal(deleted.response.status, 200);
  const missing = await call(deleted.snapshot, 'GET', '/api/documents/' + id, cookie);
  assert.equal(missing.response.status, 404);
});
