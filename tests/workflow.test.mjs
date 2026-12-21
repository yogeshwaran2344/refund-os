import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { access, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { reconcileSplit, verify } from '../server/verification.mjs';
import { createPdf } from '../server/pdf.mjs';

const refund = { merchant: 'TechKart', expected: 2000000, original: 2000000, method: 'UPI', paid: '2025-04-01',
  cancelled: '2025-04-02', initiated: '2025-04-03', due: '2025-04-08', reference: 'RFD-4444' };
const credit = (id, amount, reference = refund.reference, decision = 'auto') => ({ id, amount, reference, decision,
  merchant: refund.merchant, method: 'UPI', date: '2025-04-06' });
test('credit reconciliation handles full, split, partial, missing, duplicate and mismatched evidence', () => {
  const check = (credits = [], docs = [], days = 30) => verify(refund, credits, docs, '2025-04-16', days);
  assert.equal(check([credit(1, 2000000)]).status, 'Refund Verified');
  assert.equal(check([credit(1, 1200000), credit(2, 800000, 'NEW-12', 'confirm')]).received, 2000000);
  assert.equal(check([credit(1, 1500000)]).pending, 500000);
  assert.equal(check().status, 'Awaiting Bank Credit');
  assert.equal(check([], [{ kind: 'Bank statement', coverageStart: '2025-04-04', coverageEnd: '2025-04-07' }]).status, 'Awaiting Bank Credit');
  assert.equal(check([], [{ kind: 'Bank statement', coverageStart: '2025-04-02', coverageEnd: '2025-04-08' }]).status, 'Follow-up Required');
  assert.equal(check([credit(1, 2000000), credit(2, 2000000, 'NEW-12')]).title, 'Possible duplicate refund');
  assert.equal(check([credit(1, 2000000, 'NEW-12')]).title, 'Refund reference needs review');
  assert.equal(check([{ ...credit(1, 2000000, 'NEW-12'), merchant: 'Unrelated' }]).received, 0);
  assert.equal(check([credit(1, 2000000, 'NEW-12', 'reject')]).status, 'Awaiting Bank Credit');
  assert.equal(check([{ ...credit(1, 2000000), date: '2025-04-10' }], [], 0).received, 0);
});

test('excess on one split component does not settle another component', () => {
  const split = { ...refund, expected: 500000 };
  const bank = [credit(1, 350000)];
  const documents = [{ id: 'gift', kind: 'Noncash credit evidence', created: '2025-04-06' }];
  const components = [
    { id: 'bank', method: 'UPI', expected: 300000, paid: 300000, creditIds: [1] },
    { id: 'gift', method: 'Gift card', expected: 200000, paid: 200000, received: 150000, confirmed: true, document: 'gift' }
  ];
  const result = reconcileSplit(split, verify(split, bank, documents), documents, components);
  assert.equal(result.received, 500000);
  assert.equal(result.pending, 50000);
  assert.equal(result.status, 'Discrepancy Detected');
  assert.equal(result.completionDate, null);
});

test('HTTP workflow stores owner-scoped cases, extracts a PDF, reconciles credits and exports drafts', { timeout: 45000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'refundos-test-'));
  const child = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT: '0', REFUNDOS_DATA_DIR: folder } });
  t.after(async () => {
    child.kill();
    await once(child, 'exit').catch(() => {});
    const { rm } = await import('node:fs/promises');
    await rm(folder, { recursive: true, force: true });
  });
  const [message] = await once(child.stdout, 'data');
  const origin = /http:\/\/\S+/.exec(String(message))[0];
  let cookie = '';
  async function call(path, method = 'GET', values, status = 200) {
    const response = await fetch(origin + '/api/' + path, { method, headers: { Cookie: cookie, ...(values ? { 'Content-Type': 'application/json' } : {}) }, body: values ? JSON.stringify(values) : undefined });
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
    if (response.headers.get('content-type').includes('json')) {
      const result = await response.json();
      assert.equal(response.status, status, JSON.stringify(result));
      return result;
    }
    assert.equal(response.status, status);
    return Buffer.from(await response.arrayBuffer());
  }
  const user = { name: 'Test User', email: 'owner@example.test', password: 'example-password-for-testing' };
  await call('refunds', 'GET', undefined, 401);
  await call('documents/' + 'a'.repeat(48), 'GET', undefined, 401);
  const register = await call('register', 'POST', user, 201);
  assert.ok(register.recoveryCode);
  const rawSession = await fetch(origin + '/api/session', { headers: { Cookie: cookie } });
  assert.equal(rawSession.headers.get('cache-control'), 'no-store');
  const sessionData = await rawSession.json();
  assert.deepEqual(Object.keys(sessionData.user).sort(), ['demo', 'email', 'id', 'name', 'retentionDays', 'tolerance']);
  for (const path of ['privacy', 'terms']) assert.equal((await fetch(origin + '/' + path)).status, 200);

  const oldCookie = cookie;
  await call('logout', 'POST', {});
  cookie = oldCookie;
  await call('refunds', 'GET', undefined, 401);
  await call('login', 'POST', { ...user, password: 'wrong-example-password' }, 401);
  await call('login', 'POST', user);
  const pdf = createPdf('Statement', 'Merchant: TechKart\nRefund reference: RFD-4444\nPayment amount: INR 20,000\nRefund amount: INR 20,000');
  await call('documents', 'POST', { name: 'statement.pdf', kind: 'Bank statement', data: pdf.toString('base64') }, 400);
  await call('documents', 'POST', { consent: true, name: 'statement.pdf', kind: 'Bank statement', data: 'invalid!' }, 400);
  await call('documents', 'POST', { consent: true, name: 'statement.pdf', kind: 'Bank statement', data: Buffer.from('plain text').toString('base64') }, 400);
  await call('documents', 'POST', { consent: true, name: 'statement.pdf', kind: 'Bank statement',
    data: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5 * 1024 * 1024)]).toString('base64') }, 413);
  const doc = await call('documents', 'POST', { consent: true, name: 'statement.pdf', kind: 'Bank statement', data: pdf.toString('base64'),
    coverageStart: '2025-04-01', coverageEnd: '2025-04-30' }, 201);
  assert.equal(doc.extracted.suggestions.reference.value, refund.reference);
  const item = await call('refunds', 'POST', { ...refund, expected: 20000, original: 20000, category: 'E-commerce return', documents: [doc.id] }, 201);
  const root = 'refunds/' + item.id;
  const entry = { ...credit(1, 2000000), amount: 20000, documentId: doc.id };
  const verified = await call(root + '/credits', 'POST', entry);
  assert.equal(verified.status, 'Refund Verified');
  assert.equal((await call('refunds'))[0].received, 2000000);
  await call(root + '/credits', 'POST', entry, 409);
  const draft = await call(root + '/complaints', 'POST', { type: 'Merchant support' });
  assert.match(draft.content, /TechKart/);
  const saved = await call(root + '/complaints', 'PUT', draft);
  assert.match((await call(root + '/complaints/' + saved.complaints[0].id + '/pdf')).toString(), /^%PDF/);
  assert.match((await call('report?month=2025-04&pdf=1')).toString(), /^%PDF/);
  assert.match((await call(root + '/evidence-report')).toString(), /^%PDF/);
  const tools = 'recovery/case/' + item.id;
  const policy = await call(tools + '/policy', 'PUT', { text: 'Returns are accepted within 30 calendar days after purchase. Refunds appear in 3 to 7 business days after initiation.' });
  assert.match(policy.analysis.eligibility, /within the extracted/);
  assert.equal(policy.analysis.predictions.start, '2025-04-08');
  const calc = await call(tools + '/calculator', 'PUT', { price: 20500, coupon: 300, shipping: 200 });
  assert.equal(calc.analysis.calculator.expected, 2000000);
  assert.equal(calc.analysis.calculator.difference, 0);
  await call(tools + '/fx', 'PUT', {}, 410);
  const ledger = await call(tools + '/components', 'PUT', { method: 'UPI', paid: 20000, expected: 20000, creditId: verified.candidates[0].id });
  assert.equal(ledger.analysis.components[0].result, 'Matched');
  const conversation = await call(tools + '/communications', 'PUT', { date: '2025-04-12', direction: 'Received',
    text: 'Your refund will be credited on 2025-04-15. Refund reference: BANK-9001' });
  assert.deepEqual(conversation.analysis.communications[0].extracted.references, ['BANK-9001']);
  assert.match((await call(tools + '/follow-up', 'POST', { variant: 'Firm' })).text, /BANK-9001/);
  assert.match((await call(tools + '/chargeback')).toString(), /^%PDF/);
  const bank = await call('documents', 'POST', { consent: true, refundId: item.id, name: 'debits.pdf', kind: 'Bank statement',
    data: createPdf('Statement', '2025-04-14 TechKart Debit INR 499 Reference: DEBIT-9999').toString('base64') }, 201);
  const subscription = await call(tools + '/subscription', 'PUT', { action: 'configure', cancelled: '2025-04-10' });
  assert.equal(subscription.analysis.subscription.suggestions[0].reference, 'DEBIT-9999');
  await call(tools + '/subscription', 'PUT', { document: bank.id, amount: 499, date: '2025-04-14', reference: 'DEBIT-9999' });
  assert.equal((await call(tools)).analysis.subscription.charges.length, 1);
  await call('recovery/dashboard', 'GET', undefined, 410);
  assert.match((await call('documents/' + bank.id + '/preview')).toString(), /^%PDF/);
  assert.match((await call('recovery/report')).toString(), /^%PDF/);
  const cancellation = await call('documents', 'POST', { consent: true, name: 'booking-cancellation.pdf', kind: 'Cancellation confirmation',
    data: createPdf('Cancellation confirmation', 'Merchant: Cedar Trail Rentals\nCancellation confirmed: 2025-04-02').toString('base64') }, 201);
  assert.equal(cancellation.extracted.suggestions.cancelled.value, '2025-04-02');
  const merchantPolicy = await call('documents', 'POST', { consent: true, name: 'booking-policy.pdf', kind: 'Merchant policy',
    data: createPdf('Merchant policy', 'Cancellation is accepted within 7 calendar days after purchase.').toString('base64') }, 201);
  await call('recovery/opportunities', 'POST', {}, 410);
  const created = await call('refunds', 'POST', { ...refund, merchant: 'Cedar Trail Rentals', transaction: 'BOOKING-23X',
    cancelled: cancellation.extracted.suggestions.cancelled.value, expected: 500, original: 500,
    category: 'Hotel booking cancellation', documents: [cancellation.id, merchantPolicy.id] }, 201);
  const adoption = await call('refund-assistant/adopt','POST',{refundId:created.id,confirm:true},201);
  assert.equal((await call('refunds/' + created.id)).assistantId,adoption.id);
  assert.equal((await call('refund-assistant/adopt','POST',{refundId:created.id,confirm:true},201)).id,adoption.id);
  const promoted = await call('recovery/case/' + created.id);
  assert.deepEqual(promoted.item.documents.map(doc => doc.id).sort(), [cancellation.id, merchantPolicy.id].sort());
  assert.match(promoted.analysis.eligibility, /within the extracted/);
  const recoveryReport = (await call('recovery/report')).toString();
  for (const text of ['Cedar Trail Rentals', 'booking-cancellation.pdf', 'booking-policy.pdf', 'Existing case linked by you.']) {
    assert.ok(recoveryReport.includes(text), 'Missing from exported recovery report: ' + text);
  }
  await call('refunds/' + created.id, 'DELETE');
  await call('recovery/household', 'POST', { action: 'create', name: 'Test family' }, 410);
  await call('recovery/community', 'PUT', { consent: true }, 410);
  const reminders = await call(root + '/reminders', 'POST', { date: '2025-04-15', frequency: 7, notes: 'Ask for RRN' });
  const completed = await call(root + '/reminders/' + reminders.reminders[0].id, 'PATCH', { notes: 'Confirmed' });
  assert.equal(completed.reminders.length, 2);
  await call('logout', 'POST', {});
  await call('register', 'POST', { ...user, email: 'other@example.test' }, 201);
  await call(root, 'GET', undefined, 404);
  await call(root, 'PATCH', refund, 404);
  await call(root, 'DELETE', undefined, 404);
  for (const path of ['documents/' + doc.id, 'documents/' + doc.id + '/preview']) await call(path, 'GET', undefined, 404);
  await call('documents/' + doc.id, 'DELETE', undefined, 404);
  await call('refund-assistant/adopt','POST',{refundId:item.id,confirm:true},404);
  await call(root, 'GET', null, 404);
  await call(tools, 'GET', null, 404);
  await call('documents/' + bank.id + '/preview', 'GET', null, 404);
  await call('documents/' + doc.id, 'GET', null, 404);
  await call('logout', 'POST', {});
  await call('reset', 'POST', { ...user, code: register.recoveryCode, password: 'replacement-example-password' });
  await call('login', 'POST', { ...user, password: 'replacement-example-password' });
  await call('documents/' + doc.id, 'DELETE');
  assert.equal((await call(root)).received, 0);
  await call(root, 'DELETE');
  assert.equal((await call('refunds')).length, 0);
  const mixed = await call('refunds', 'POST', { ...refund, merchant: 'Maple Outfitters', method: 'Credit card', reference: 'CARD-1200',
    original: 5000, expected: 5000, category: 'E-commerce return' }, 201);
  const mixedRoot = 'refunds/' + mixed.id;
  const mixedTools = 'recovery/case/' + mixed.id + '/components';
  const attach = (name, kind) => call('documents', 'POST', { consent: true, refundId: mixed.id, name, kind,
    data: createPdf('Refund statement', 'Merchant: Maple Outfitters').toString('base64') }, 201);
  const cardStatement = await attach('card-statement.pdf', 'Bank statement');
  const giftStatement = await attach('gift-credit.pdf', 'Noncash credit evidence');
  const cardEntry = { merchant: 'Maple Outfitters', method: 'Credit card', date: '2025-04-06', documentId: cardStatement.id };
  const automatic = await call(mixedRoot + '/credits', 'POST', { ...cardEntry, amount: 1200, reference: 'CARD-1200' });
  assert.equal(automatic.received, 120000);
  const uncertain = await call(mixedRoot + '/credits', 'POST', { ...cardEntry, amount: 800, reference: 'CARD-0800' });
  assert.equal(uncertain.received, 120000);
  const second = uncertain.candidates.find(entry => entry.reference === 'CARD-0800');
  const matched = await call(mixedRoot + '/credits/' + second.id, 'PATCH', { decision: 'confirm' });
  const expectedCard = { method: 'Credit card', paid: 3000, expected: 3000, creditIds: matched.candidates.map(entry => entry.id) };
  await call(mixedTools, 'PUT', expectedCard);
  const expectedGift = { method: 'Gift card', paid: 2000, expected: 2000, received: 750, document: giftStatement.id, creditDate: '2025-04-07', confirmed: true };
  const allocated = await call(mixedTools, 'PUT', expectedGift);
  assert.deepEqual([allocated.item.bankReceived, allocated.item.noncashReceived, allocated.item.received, allocated.item.pending],
    [200000, 75000, 275000, 225000]);
  assert.equal(allocated.item.status, 'Partially Refunded');
  assert.deepEqual(allocated.analysis.components.map(component => component.pending), [100000, 125000]);
  assert.equal((await call('refunds'))[0].pending, 225000);
  const monthly = await call('report?month=2025-04');
  assert.deepEqual([monthly.bankReceived, monthly.noncashReceived, monthly.received], [200000, 75000, 275000]);
  const mixedReport = (await call('recovery/report')).toString();
  for (const text of ['Maple Outfitters | Partially Refunded', 'Expected: INR 5,000.00 | Received: INR 2,750.00 | Pending: INR 2,250.00',
    'Bank credits: INR 2,000.00 | Noncash credits: INR 750.00', 'Pending INR 1,000.00', 'Pending INR 1,250.00']) assert.ok(mixedReport.includes(text), text);
  const reversed = await call(mixedRoot + '/credits/' + second.id, 'PATCH', { decision: 'reject' });
  assert.deepEqual([reversed.received,reversed.pending], [195000,305000]);
  await call(mixedRoot + '/credits/' + second.id, 'PATCH', { decision: 'confirm' });
  const edited = await call(mixedTools, 'PUT', { ...expectedGift, id: allocated.details.components[1].id, received: 2000 });
  assert.deepEqual([edited.item.received, edited.item.pending], [400000,100000]);
  const finalCredit = await call(mixedRoot + '/credits', 'POST', { ...cardEntry, amount: 1000, reference: 'CARD-1000' });
  const finalId = finalCredit.candidates.find(entry => entry.reference === 'CARD-1000').id;
  await call(mixedRoot + '/credits/' + finalId, 'PATCH', { decision: 'confirm' });
  const settled = await call(mixedTools, 'PUT', { ...expectedCard, id: allocated.details.components[0].id, creditIds: [...expectedCard.creditIds, finalId] });
  assert.deepEqual([settled.item.status, settled.item.received, settled.item.pending], ['Refund Verified',500000,0]);
  await call('documents/' + giftStatement.id, 'DELETE');
  const amended = await call(mixedRoot);
  assert.deepEqual([amended.status, amended.received, amended.pending], ['Partially Refunded',300000,200000]);
  await call('logout', 'POST', {});
  await call('demo', 'POST', {}, 201);
  assert.equal((await call('refunds')).length, 5);
  const wrongOrigin = await fetch(origin + '/api/logout', {
    method: 'POST', headers: { Cookie: cookie, Origin: 'https://untrusted.example.test', 'Content-Type': 'application/json' }, body: '{}'
  });
  assert.equal(wrongOrigin.status, 403);
  await wrongOrigin.text();
  await call('login', 'POST', { ...user, email: "o'neil@example.test" }, 401);
  let rejected = false;
  for (let attempt = 0; attempt < 16; attempt++) {
    const response = await fetch(origin + '/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...user, password: 'incorrect-test-password' })
    });
    assert.ok([401, 429].includes(response.status));
    await response.text();
    if (response.status === 429) { rejected = true; break; }
  }
  assert.ok(rejected, 'Repeated login failures should be throttled');


});

test('privacy controls scope account deletion and expire evidence only after opt-in', { timeout: 45000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'refundos-privacy-test-'));
  let child;
  async function start() {
    child = spawn(process.execPath, ['server/index.mjs'], {
      env: { ...process.env, NODE_ENV: 'test', PORT: '0', REFUNDOS_DATA_DIR: folder }
    });
    const [message] = await once(child.stdout, 'data');
    return /http:\/\/\S+/.exec(String(message))[0];
  }
  async function stop() {
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    child.kill();
    await exited;
  }
  let db;
  t.after(async () => {
    await stop();
    db?.close();
    const { rm } = await import('node:fs/promises');
    await rm(folder, { recursive: true, force: true });
  });
  let origin = await start();
  db = new DatabaseSync(join(folder, 'refundos.sqlite'));
  async function call(path, method, status, account, values) {
    const response = await fetch(origin + '/api/' + path, {
      method, headers: { Cookie: account.cookie || '', ...(values ? { 'Content-Type': 'application/json' } : {}) },
      body: values ? JSON.stringify(values) : undefined
    });
    const session = response.headers.get('set-cookie');
    if (session) account.cookie = session.split(';')[0];
    assert.equal(response.status, status, path);
    if (response.headers.get('content-type').includes('application/json')) return response.json();
    return response.arrayBuffer();
  }
  const alice = { name: 'Alice', email: 'alice@example.test', password: 'alice-testing-password' };
  const bob = { name: 'Bob', email: 'bob@example.test', password: 'bob-testing-password' };
  const create = async account => (await call('register', 'POST', 201, account, account)).user.id;
  const aliceId = await create(alice);
  const bobId = await create(bob);
  const upload = account => call('documents', 'POST', 201, account, { consent: true, name: 'receipt.pdf',
    kind: 'Payment receipt', data: createPdf('Receipt', 'Test evidence.').toString('base64') });
  const oldAlice = await upload(alice);
  const oldBob = await upload(bob);
  const currentAlice = await upload(alice);
  const setOld = db.prepare('UPDATE documents SET created=? WHERE id=?');
  for (const doc of [oldAlice, oldBob]) setOld.run(new Date(Date.now() - 40 * 86400000).toISOString(), doc.id);
  const file = doc => join(folder, 'evidence', doc.id + '.pdf');
  const hasNoFile = doc => assert.rejects(access(file(doc)), { code: 'ENOENT' });
  await call('documents/' + oldAlice.id, 'GET', 200, alice);
  await call('profile', 'PATCH', 400, alice, { name: alice.name, tolerance: 5, retentionDays: 7 });
  await call('profile', 'PATCH', 200, alice, { name: alice.name, tolerance: 5, retentionDays: 30 });
  await call('documents/' + oldAlice.id, 'GET', 404, alice);
  await hasNoFile(oldAlice);
  await call('documents/' + oldBob.id, 'GET', 200, bob);
  await call('documents/' + currentAlice.id, 'GET', 200, alice);
  const ageAfterOptIn = await upload(alice);
  setOld.run(new Date(Date.now() - 40 * 86400000).toISOString(), ageAfterOptIn.id);
  await stop();
  origin = await start();
  await call('documents/' + ageAfterOptIn.id, 'GET', 404, alice);
  await hasNoFile(ageAfterOptIn);
  await access(file(oldBob));
  const caseData = { ...refund, category: 'E-commerce return', documents: [currentAlice.id] };
  const item = await call('refunds', 'POST', 201, alice, caseData);
  const secondSession = { ...alice };
  await call('login', 'POST', 200, secondSession, alice);
  await call('account', 'DELETE', 401, {}, { confirm: 'DELETE', password: alice.password });
  await call('account', 'DELETE', 400, alice, { password: alice.password });
  await call('account', 'DELETE', 403, alice, { confirm: 'DELETE', password: 'wrong-testing-password' });
  await call('account', 'DELETE', 200, alice, { confirm: 'DELETE', password: alice.password, userId: bobId });
  await call('refunds/' + item.id, 'GET', 401, secondSession);
  await call('login', 'POST', 401, alice, alice);
  await hasNoFile(currentAlice);
  assert.equal(db.prepare('SELECT id FROM users WHERE id=?').get(aliceId), undefined);
  assert.equal(db.prepare('SELECT id FROM refunds WHERE id=?').get(item.id), undefined);
  assert.equal(db.prepare('SELECT id FROM documents WHERE user_id=?').get(aliceId), undefined);
  assert.equal(db.prepare('SELECT 1 FROM privacy_settings WHERE user_id=?').get(aliceId), undefined);
  assert.equal(db.prepare('SELECT 1 FROM security_audit WHERE user_id=?').get(aliceId), undefined);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  await call('documents/' + oldBob.id, 'GET', 200, bob);
  await access(file(oldBob));
});
