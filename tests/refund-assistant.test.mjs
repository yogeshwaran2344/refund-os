import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPdf } from '../server/pdf.mjs';

test('assistant guides drafts, checks ownership and verifies money before recording milestones', { timeout: 30_000 }, async t => {
  const data = await mkdtemp(join(tmpdir(), 'refundos-assistant-test-'));
  const child = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, NODE_ENV: 'test', PORT: '0',
    REFUNDOS_PILOT: '0', REFUNDOS_DATA_DIR: data } });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(data, { recursive: true, force: true });
  });
  const [message] = await once(child.stdout, 'data');
  const origin = /http:\/\/\S+/.exec(String(message))[0];
  const as = user => async (path, method = 'GET', body, status = 200) => {
    const response = await fetch(origin + '/api/' + path, {
      method, headers: { Cookie: user.cookie || '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) user.cookie = cookie.split(';')[0];
    const result = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.arrayBuffer();
    assert.equal(response.status, status, path + ': ' + JSON.stringify(result));
    return result;
  };
  const alice = as({});
  const bob = as({});
  await as({})('refund-assistant', 'GET', undefined, 401);
  await as({})('refund-assistant/dashboard', 'GET', undefined, 401);
  for (const [name, call] of [['alice',alice],['bob',bob]]) {
    await call('register', 'POST', { name, email: name + '@example.test', password: 'test-recovery-password' }, 201);
  }
  const stamp = new Date().getTime();
  const date = days => new Date(stamp + days * 86400000).toISOString().slice(0,10);
  const common = { merchant: 'Shop', category: 'E-commerce return', product: 'Keyboard',
    orderId: 'ORDER-1234', original: '150', expected: '100', paid: date(-16), cancelled: date(-12), method: 'UPI',
    returnReference: 'RETURN-1234', reference: 'REFUND-1234' };
  await alice('refund-assistant', 'POST', { fields: { ...common, expected: '200' } }, 400);
  await alice('refund-assistant', 'POST', { fields: common, activate: true }, 400);
  const complete = await alice('refund-assistant', 'POST', { fields: { ...common, merchantRefund:'90', initiated:date(-10) }, activate: true, confirm: true }, 201);
  assert.ok(complete.refundId);
  assert.equal(complete.stage, 'requested');
  assert.equal(complete.fields.merchantRefund,'90');
  assert.equal(complete.fields.initiated,date(-10));
  assert.equal(complete.received,0);
  assert.match(complete.verification.explanation,/merchant-reported amount differs/i);
  const questionRoot = 'refund-assistant/' + complete.id + '/questions';
  assert.match((await alice(questionRoot,'POST',{ question:'When was the refund initiated?' })).answer,new RegExp(date(-10)));
  assert.match((await alice(questionRoot,'POST',{ question:'Why is my refund still pending?' })).answer,/unverified/i);
  assert.match((await alice(questionRoot,'POST',{ question:'What evidence do I need?' })).answer,/bank statement/i);
  await bob(questionRoot,'POST',{ question:'When was the refund initiated?' },404);
  for (const asset of ['/case-layout.js','/workspace-theme.css','/app.js']) {
    assert.equal((await fetch(origin + asset)).status,200,asset);
  }
  assert.equal(complete.timeline.filter(event => event.type === 'stage').length, 1);
  await alice('refund-assistant', 'POST', { fields: common }, 409);
  await bob('refund-assistant/' + complete.id, 'GET', undefined, 404);
  await bob('refund-assistant/' + complete.id + '/progress', 'PATCH', { stage: 'approved', confirm: true }, 404);
  assert.deepEqual((await bob('refund-assistant')).cases, []);

  const draft = await alice('refund-assistant', 'POST', { notes: 'I returned a lamp.\nMerchant: Sample Store' }, 201);
  const root = 'refund-assistant/' + draft.id;
  assert.equal(draft.textSuggestions.merchant.value, 'Sample Store');
  assert.equal(draft.refundId, null);
  assert.equal(draft.stage, null);
  assert.equal(draft.received, null);
  const ask = question => alice('refund-assistant/' + draft.id + '/questions','POST',{question});
  assert.match((await ask('How much has been received?')).answer,/amount is unknown/i);
  assert.match((await ask('What is tomorrow’s weather?')).answer,/could not answer/);
  await bob('refund-assistant/' + draft.id + '/questions','POST',{question:'What is the balance?'},404);
  assert.deepEqual((await bob('refund-assistant/dashboard')).active,[]);
  const before = await alice('refund-assistant/dashboard');
  assert.equal(before.verifiedCount,0);
  assert.equal(before.awaiting,10000);
  assert.ok(before.attention.some(entry => entry.status === 'Draft'));
  assert.ok(draft.missing.some(gap => gap.key === 'expected'));
  const answered = await alice(root, 'PATCH', { fields: { merchant: 'Sample Store' }, skipOrderId: true });
  assert.ok(!answered.missing.some(gap => ['merchant','orderId'].includes(gap.key)));
  assert.equal(answered.sources.orderId.type, 'unknown');
  const estimated = await alice(root, 'PATCH', { fields: { expected: '90' }, sources: { expected: { type: 'estimated' } } });
  assert.equal(estimated.sources.expected.type, 'estimated');
  assert.ok(estimated.missing.some(gap => gap.key === 'expected'));
  await alice(root, 'PATCH', { activate: true, confirm: true }, 400);

  const returnPdf = createPdf('Return confirmation', 'Merchant: Sample Store\nProduct: Lamp\nReturn reference: RETURN-9000\nExpected refund date: ' + date(-2));
  const upload = { consent: true, name: 'return.pdf', kind: 'Return proof', assistantId: draft.id, assistantStage: 'requested', data: returnPdf.toString('base64') };
  await bob('documents', 'POST', upload, 404);
  const doc = await alice('documents', 'POST', upload, 201);
  await bob('documents/' + doc.id, 'GET', undefined, 404);
  assert.equal(doc.extracted.suggestions.product.value, 'Lamp');
  await alice(root, 'PATCH', { fields: { product: 'Other' }, sources: { product: { type: 'extracted', documentId: doc.id } } }, 400);
  const imported = await alice(root, 'PATCH', { fields: { product: 'Lamp' }, sources: { product: { type: 'extracted', documentId: doc.id } } });
  assert.equal(imported.sources.product.type, 'extracted');
  const first = await alice(root, 'PATCH', { fields: { ...common, merchant: 'Sample Store', product: 'Lamp',
    orderId: '', returnReference: 'RETURN-9000', reference: 'REFUND-9000', due: date(-2) },
    sources: { product: { type: 'confirmed' }, expected: { type: 'user' } },
    activate: true, confirm: true, dueEvidence: doc.id });
  assert.equal(first.sources.product.type, 'confirmed');
  assert.equal(first.expectedDate, date(-2));
  assert.match((await ask('When is the refund due?')).answer,new RegExp(date(-2)));
  assert.match((await ask('Has my refund arrived?')).answer,/do not establish/);
  const communication = await alice(root + '/communications','POST',{
    source:'email',communicationDate:date(-3),consent:true,text:'Your refund has been initiated.'
  },201);
  assert.ok(communication.id);
  assert.match((await ask('What is the latest merchant message?')).answer,/Refund initiated/);
  const updated = await alice('refund-assistant/dashboard');
  assert.ok(updated.updates.some(entry => entry.description.includes('Merchant message')));
  assert.equal(updated.verifiedCount,0);
  assert.equal(first.received, 0);
  assert.equal(first.remaining, 10000);
  assert.equal(first.documents[0].stage, 'requested');
  assert.equal((await alice('refunds/' + first.refundId)).documents[0].id, doc.id);
  await alice(root + '/progress', 'PATCH', { stage: 'picked-up' }, 400);
  const picked = await alice(root + '/progress', 'PATCH', { stage: 'picked-up', confirm: true, note: 'Courier collected the item.' });
  assert.equal(picked.stage, 'picked-up');
  assert.ok(picked.timeline.some(event => event.previousStage === 'requested' && event.stage === 'picked-up'));
  const eml = Buffer.from('Subject: Pickup\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nMerchant: Sample Store\r\nPickup confirmed by courier.');
  const pickup = await alice('documents', 'POST', { ...upload, name: 'pickup.eml', data: eml.toString('base64'), assistantStage: 'picked-up' }, 201);
  assert.equal(pickup.name, 'pickup.pdf');
  assert.equal(pickup.extracted.suggestions.merchant.value, 'Sample Store');
  const initiated = await alice(root + '/progress', 'PATCH', { stage: 'initiated', confirm: true });
  assert.equal(initiated.received, 0);
  assert.match(initiated.recommendation, /date has passed/);
  await alice(root + '/progress', 'PATCH', { stage: 'verified', confirm: true }, 409);
  const statement = await alice('documents', 'POST', { ...upload, kind: 'Bank statement', assistantStage: 'awaiting',
    coverageStart: date(-3), coverageEnd: date(-1) }, 201);
  const pending = await alice(root);
  assert.equal(pending.stage, 'initiated');
  assert.equal(pending.verification.coversWindow, false);
  assert.match((await ask('Is the refund missing?')).answer,/does not cover the full expected refund period/);
  assert.match(pending.verification.explanation, /insufficient|upload|add bank/i);
  const addCredit = (amount, days, reference = 'REFUND-9000') => alice('refunds/' + first.refundId + '/credits', 'POST', {
    amount, date: date(days), merchant: 'Sample Store', method: 'UPI', reference, documentId: statement.id
  });
  await addCredit(40, -3);
  const partial = await alice(root + '/progress', 'PATCH', { stage: 'partial', confirm: true });
  assert.equal(partial.remaining, 6000);
  const partialAnswer = await ask('How much is left?');
  assert.match(partialAnswer.answer,/40.00 in verified bank credits/);
  assert.match(partialAnswer.answer,/60.00 remains unverified/);
  assert.equal(partialAnswer.sources[0].section,'verification');
  const second = await addCredit(60, -1, 'SECOND-CREDIT-9000');
  const candidate = second.candidates.find(credit => credit.reference === 'SECOND-CREDIT-9000');
  await alice('refunds/' + first.refundId + '/credits/' + candidate.id, 'PATCH', { decision: 'confirm' });
  const verified = await alice(root + '/progress', 'PATCH', { stage: 'verified', confirm: true });
  assert.equal(verified.stage, 'verified');
  assert.equal(verified.bankReceived, 10000);
  assert.match((await ask('Has my refund arrived?')).answer,/Verified bank credits cover/);
  const finalDashboard = await alice('refund-assistant/dashboard');
  assert.equal(finalDashboard.verifiedCount,1);
  assert.ok(finalDashboard.cases.some(entry => entry.href === root && entry.expected === 10000 &&
    entry.received === 10000 && entry.pending === 0 && entry.recommendation));
  assert.ok(finalDashboard.expected >= 10000);
  assert.ok(finalDashboard.received >= 10000);
  assert.equal(finalDashboard.awaiting,10000);
  assert.ok(!finalDashboard.active.some(entry => entry.href === root));
  const resolved = await alice(root + '/progress', 'PATCH', { stage: 'resolved', confirm: true });
  assert.equal(resolved.stage, 'resolved');
  assert.equal((await alice('refunds/' + first.refundId)).status, 'Closed');
  await alice('documents/' + doc.id, 'DELETE');
  assert.equal((await alice(root)).expectedDate, '');
  assert.equal((await alice('refunds/' + first.refundId)).due, '');
  assert.equal((await alice('refund-assistant')).stages.length, 13);
  for (const path of ['/refund-assistant.js', '/app.js']) assert.equal((await fetch(origin + path)).status, 200);
});
