import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPdf } from '../server/pdf.mjs';

test('pilot onboarding, reports, feedback, analytics, demo and administrator boundaries', { timeout: 45_000 }, async t => {
  const data = await mkdtemp(join(tmpdir(), 'refundos-pilot-test-'));
  let child;
  let origin;
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  t.after(async () => {
    await stop();
    await rm(data, { recursive: true, force: true });
  });
  async function start(pilot, admins = '') {
    child = spawn(process.execPath, ['server/index.mjs'], {
      env: { ...process.env, NODE_ENV: 'test', PORT: '0', REFUNDOS_DATA_DIR: data,
        REFUNDOS_PILOT: pilot ? '1' : '0', REFUNDOS_PILOT_ADMINS: admins }
    });
    const [message] = await once(child.stdout, 'data');
    origin = /http:\/\/\S+/.exec(String(message))[0];
  }
  async function call(account, path, method = 'GET', values, expected = 200) {
    const response = await fetch(origin + '/api/' + path, {
      method, headers: { Cookie: account.cookie || '', ...(values ? {'Content-Type': 'application/json'} : {}) },
      body: values ? JSON.stringify(values) : undefined
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) account.cookie = cookie.split(';')[0];
    const result = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.arrayBuffer();
    assert.equal(response.status, expected, path + ': ' + JSON.stringify(result));
    return result;
  }
  const administrator = { name: 'Administrator', email: 'admin@example.test', password: 'test-administrator-password' };
  const participant = { name: 'Participant', email: 'pilot@example.test', password: 'test-participant-password' };
  const other = { name: 'Other', email: 'other@example.test', password: 'test-other-password' };
  await start(false);
  const adminId = (await call(administrator, 'register', 'POST', administrator, 201)).user.id;
  const db = new DatabaseSync(join(data, 'refundos.sqlite'));
  const created = db.prepare('SELECT created FROM users WHERE id=?').get(adminId).created;
  db.close();
  await stop();
  await start(true, adminId + '@' + created);
  assert.equal((await call(administrator, 'session')).pilot.admin, true);
  assert.equal((await call({}, 'session')).pilot.enabled, true);
  await call({}, 'pilot/admin/dashboard', 'GET', undefined, 401);
  await call(participant, 'register', 'POST', participant, 403);
  const { token } = await call(administrator, 'pilot/admin/invites', 'POST', { email: participant.email }, 201);
  await call(other, 'register', 'POST', { ...other, invite: token, pilotConsent: 'yes' }, 403);
  await call(participant, 'register', 'POST', { ...participant, invite: token }, 403);
  const participantId = (await call(participant, 'register', 'POST', { ...participant, invite: token, pilotConsent: 'yes' }, 201)).user.id;
  assert.equal((await call(participant, 'session')).pilot.participant, true);
  const stored = new DatabaseSync(join(data,'refundos.sqlite'));
  try { assert.equal(stored.prepare('SELECT COUNT(*) AS n FROM pilot_invites').get().n, 0); }
  finally { stored.close(); }
  const second = await call(administrator, 'pilot/admin/invites', 'POST', { email: other.email }, 201);
  await call(other, 'register', 'POST', { ...other, invite: second.token, pilotConsent: 'yes' }, 201);
  await call(participant, 'pilot/admin/dashboard', 'GET', undefined, 403);
  await call(participant, 'pilot/admin/export', 'GET', undefined, 403);
  await call(participant, 'pilot/admin/participants/' + participantId, 'PATCH', { disabled: true }, 403);

  const day = new Date();
  const date = n => new Date(day.getTime() - n * 86400000).toISOString().slice(0,10);
  const refund = { merchant: 'Pilot sample', category: 'E-commerce return', method: 'UPI', original: 100,
    expected: 100, paid: date(10), initiated: date(4), due: date(1), reference: 'TEST-PILOT-REF' };
  const createdCase = await call(participant, 'refunds', 'POST', refund, 201);
  const caseId = createdCase.id;
  const evidenceText = 'PRIVATE-EVIDENCE-MARKER';
  const pdf = createPdf('Statement', evidenceText);
  const doc = await call(participant, 'documents', 'POST', { consent: true, refundId: caseId, name: 'statement.pdf',
    kind: 'Bank statement', data: pdf.toString('base64'), coverageStart: date(15), coverageEnd: date(0) }, 201);
  const report = { caseId, category: 'extraction', note: 'The extracted merchant label was incorrect.' };
  await call(other, 'pilot/reports', 'POST', report, 404);
  await call(participant, 'pilot/reports', 'POST', { ...report, document: pdf.toString('base64') }, 400);
  await call(participant, 'pilot/reports', 'POST', { ...report, note: '4111 1111 1111 1111' }, 400);
  await call(participant, 'pilot/reports', 'POST', report, 201);
  await call(administrator, 'documents/' + doc.id, 'GET', undefined, 404);
  await call(administrator, 'refunds/' + caseId, 'GET', undefined, 404);
  const verified = await call(participant, 'refunds/' + caseId + '/credits', 'POST', {
    amount: 100, date: date(2), merchant: refund.merchant, method: 'UPI', reference: refund.reference, documentId: doc.id
  });
  assert.equal(verified.status, 'Refund Verified');
  const feedback = { caseId, rating: 4, ease: 'yes', extraction: 'no', verification: 'yes', explanation: 'yes',
    timeSaved: 'unsure', useAgain: 'yes', problems: 'Merchant label', requests: 'Clearer labels' };
  await call(other, 'pilot/feedback', 'POST', feedback, 404);
  await call(participant, 'pilot/feedback', 'POST', feedback, 201);
  await call(participant, 'refunds/' + caseId + '/complaints', 'POST', { type: 'Merchant support' });
  const dashboard = await call(administrator, 'pilot/admin/dashboard');
  assert.equal(dashboard.metrics.users, 2);
  assert.equal(dashboard.metrics.activeUsers, 2);
  assert.equal(dashboard.metrics.casesCreated, 1);
  assert.equal(dashboard.metrics.verified, 1);
  assert.equal(dashboard.metrics.documentsProcessed, 1);
  assert.equal(dashboard.metrics.averageRating, 4);
  assert.equal(dashboard.metrics.reportedErrors, 1);
  assert.equal(dashboard.reports[0].caseId, caseId);
  for (const event of ['account_registered','refund_created','document_uploaded','extraction_completed','verification_completed','complaint_generated']) {
    assert.ok(dashboard.metrics.events.some(item => item.event === event), event);
  }
  const text = JSON.stringify(dashboard);
  for (const privateValue of [evidenceText, doc.id, participant.email, participant.password, refund.reference]) assert.ok(!text.includes(privateValue), privateValue);
  const exported = await call(administrator, 'pilot/admin/export');
  assert.deepEqual(exported.metrics, dashboard.metrics);
  assert.ok(!JSON.stringify(exported).includes(report.note));
  await call(participant, 'refunds/' + caseId, 'PATCH', { ...refund, stage: 'Closed' });
  assert.ok((await call(administrator, 'pilot/admin/dashboard')).metrics.events.some(item => item.event === 'refund_closed'));
  const demo = {};
  assert.equal((await call(demo, 'demo', 'POST', {}, 201)).user.demo, true);
  const examples = await call(demo, 'refunds');
  for (const status of ['Refund Verified','Partially Refunded','Discrepancy Detected']) assert.ok(examples.some(item => item.status === status), status);
  const missing = examples.find(item => item.received === 0);
  assert.ok(missing);
  const example = await call(demo, 'refunds/' + missing.id);
  assert.ok(example.activity.length);
  assert.ok((await call(demo, 'refunds/' + missing.id + '/complaints', 'POST', { type: 'Merchant support' })).content);
  await call(demo, 'pilot/reports', 'POST', report, 403);
  await call(demo, 'documents', 'POST', { consent: true, data: pdf.toString('base64') }, 403);
  assert.equal((await call(administrator, 'pilot/admin/dashboard')).metrics.casesCreated, 1);
  await call(administrator, 'pilot/admin/participants/' + participantId, 'PATCH', { disabled: true });
  await call(participant, 'refunds', 'GET', undefined, 401);
  await call(participant, 'login', 'POST', participant, 401);
  await call(administrator, 'pilot/admin/participants/' + participantId, 'PATCH', { disabled: false });
  await call(participant, 'login', 'POST', participant);
  await call(participant, 'refunds');
});
