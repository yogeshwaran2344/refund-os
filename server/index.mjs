import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, argon2, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, readFile as fsReadFile, writeFile as fsWriteFile, unlink as fsUnlink } from 'node:fs/promises';
import { writeFileSync as fsWriteFileSync } from 'node:fs';
import { resolve, extname, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verify, reconcileSplit } from './verification.mjs';
import { kinds, fileType, extract } from './documents.mjs';
import { createPdf } from './pdf.mjs';
import { migrateIntelligence, intelligenceService } from './recovery.mjs';
import { createPilot } from './pilot.mjs';
import { createRecoveryAssistant } from './refund-assistant.mjs';
import { createCommunications } from './communications.mjs';
import { createCaseMemory } from './case-memory.mjs';

const scrypt = promisify(derive);
const argon = promisify(argon2);
const data = resolve(process.env.REFUNDOS_DATA_DIR || 'data');
const files = resolve(data, 'evidence');
const web = fileURLToPath(new URL('../frontend/', import.meta.url));
await mkdir(files, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(data, 'refundos.sqlite'));
// Cloud workers keep evidence in the encrypted database snapshot. Local installs
// continue using the existing private evidence directory.
const cloud = process.env.REFUNDOS_CLOUD_WORKER === '1';
if (cloud) db.exec('PRAGMA secure_delete=ON');
if (cloud) db.exec('CREATE TABLE IF NOT EXISTS evidence_content(name TEXT PRIMARY KEY, content BLOB NOT NULL)');
if (cloud) db.exec('CREATE TABLE IF NOT EXISTS cloud_rate_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL)');
const evidencePath = path => cloud && dirname(path) === files;
function writeFileSync(path, content, options) {
  if (evidencePath(path)) db.prepare('INSERT INTO evidence_content VALUES (?,?)').run(basename(path), content);
  else fsWriteFileSync(path, content, options);
}
async function writeFile(path, content, options) {
  if (!evidencePath(path)) return fsWriteFile(path, content, options);
  db.prepare('INSERT INTO evidence_content VALUES (?,?)').run(basename(path), content);
  // Extraction tools may need a temporary file. It is removed with the worker directory.
  await fsWriteFile(path, content, options);
}
async function readFile(path) {
  if (!evidencePath(path)) return fsReadFile(path);
  const row = db.prepare('SELECT content FROM evidence_content WHERE name=?').get(basename(path));
  if (!row) throw Object.assign(new Error('Evidence not found'), { code: 'ENOENT' });
  return Buffer.from(row.content);
}
async function unlink(path) {
  if (!evidencePath(path)) return fsUnlink(path);
  db.prepare('DELETE FROM evidence_content WHERE name=?').run(basename(path));
  await fsUnlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
}
db.exec(`
  PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL, recovery TEXT NOT NULL, demo INTEGER NOT NULL DEFAULT 0, tolerance INTEGER NOT NULL DEFAULT 30, created TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS refunds(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    details TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS refunds_owner ON refunds(user_id, created);
  CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    refund_id INTEGER REFERENCES refunds ON DELETE CASCADE, name TEXT NOT NULL, type TEXT NOT NULL,
    kind TEXT NOT NULL, extracted TEXT NOT NULL, coverageStart TEXT, coverageEnd TEXT, created TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS docs_case ON documents(user_id, refund_id);
  CREATE TABLE IF NOT EXISTS credits(id INTEGER PRIMARY KEY, refund_id INTEGER NOT NULL REFERENCES refunds ON DELETE CASCADE,
    document_id TEXT REFERENCES documents ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
    fingerprint TEXT NOT NULL, details TEXT NOT NULL, UNIQUE(user_id, fingerprint));
  CREATE INDEX IF NOT EXISTS credits_case ON credits(refund_id);
  CREATE TABLE IF NOT EXISTS verification_results(refund_id INTEGER PRIMARY KEY REFERENCES refunds ON DELETE CASCADE, result TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS reminders(id INTEGER PRIMARY KEY, refund_id INTEGER NOT NULL REFERENCES refunds ON DELETE CASCADE,
    date TEXT NOT NULL, frequency INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS reminders_case ON reminders(refund_id, completed, date);
  CREATE TABLE IF NOT EXISTS complaints(id INTEGER PRIMARY KEY, refund_id INTEGER NOT NULL REFERENCES refunds ON DELETE CASCADE,
    type TEXT NOT NULL, content TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS complaints_case ON complaints(refund_id);
  CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, refund_id INTEGER NOT NULL REFERENCES refunds ON DELETE CASCADE, description TEXT NOT NULL, created TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS activity_case ON activity(refund_id);
`);
const all = (sql, ...args) => db.prepare(sql).all(...args);
migrateIntelligence(db);
const get = (sql, ...args) => db.prepare(sql).get(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const now = () => new Date().toISOString();
const today = () => now().slice(0, 10);
const offset = (days, date = today()) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const digest = value => createHash('sha256').update(value).digest('hex');
const random = () => randomBytes(24).toString('hex');
const json = JSON.stringify;
const parse = JSON.parse;
const secureCookie = process.env.NODE_ENV === 'production' || process.env.REFUNDOS_SECURE_COOKIE === '1' ? '; Secure' : '';
const sessionAge = 7 * 86400;
const production = process.env.NODE_ENV === 'production';
const frontendOrigin = process.env.REFUNDOS_ORIGIN;
if (production && (!frontendOrigin || new URL(frontendOrigin).protocol !== 'https:' || new URL(frontendOrigin).origin !== frontendOrigin)) {
  throw new Error('Set REFUNDOS_ORIGIN to the exact production HTTPS origin.');
}
db.exec('CREATE TABLE IF NOT EXISTS security_audit(id INTEGER PRIMARY KEY, event TEXT NOT NULL, user_id INTEGER REFERENCES users ON DELETE SET NULL, created TEXT NOT NULL)');
db.exec(`
  CREATE TABLE IF NOT EXISTS privacy_settings(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    retention_days INTEGER NOT NULL CHECK(retention_days IN (0,30,90,365)));
  CREATE TABLE IF NOT EXISTS evidence_deletions(id TEXT PRIMARY KEY, type TEXT NOT NULL);
  CREATE TRIGGER IF NOT EXISTS queue_evidence_deletion AFTER DELETE ON documents
  BEGIN INSERT OR IGNORE INTO evidence_deletions(id,type) VALUES (OLD.id,OLD.type); END;
  CREATE TRIGGER IF NOT EXISTS invalidate_deleted_evidence AFTER DELETE ON documents
  BEGIN DELETE FROM verification_results WHERE refund_id=OLD.refund_id; END;
`);
let evidenceSweep = Promise.resolve();
function sweepEvidence() {
  evidenceSweep = evidenceSweep.then(async () => {
    const cutoff = now();
    run(`DELETE FROM documents WHERE EXISTS (
      SELECT 1 FROM privacy_settings WHERE user_id=documents.user_id AND retention_days > 0
      AND julianday(documents.created) <= julianday(?) - retention_days
    )`, cutoff);
    for (const doc of all('SELECT id,type FROM evidence_deletions')) {
      if (!/^[a-f0-9]{48}$/.test(doc.id) || !['pdf','jpg','png'].includes(doc.type)) continue;
      try { await unlink(resolve(files, doc.id + '.' + doc.type)); }
      catch (error) {
        if (error.code !== 'ENOENT') { console.error('Evidence file cleanup will be retried.'); continue; }
      }
      run('DELETE FROM evidence_deletions WHERE id=?', doc.id);
    }
  }).catch(() => console.error('Evidence cleanup failed and will be retried.'));
  return evidenceSweep;
}
setInterval(sweepEvidence, 60_000).unref();
sweepEvidence();
function audit(event, userId = null) {
  run('INSERT INTO security_audit(event,user_id,created) VALUES (?,?,?)', event, userId, now());
}
const categories = ['E-commerce return','Order cancellation','Failed UPI transaction','Failed card transaction','Debit/credit card refund','Subscription cancellation','Flight/train/bus booking cancellation','Hotel booking cancellation','Other refunds'];
const methods = ['UPI', 'Credit card', 'Debit card', 'Bank transfer', 'Wallet', 'Other'];
const stages = ['Submitted','Documents Required','Return/Cancellation Approved','Refund Initiated','Refund Processing','Awaiting Bank Credit','Follow-up Required','Dispute in Progress','Closed'];
const formats = ['Merchant support', 'Bank or payment provider', 'Consumer grievance'];
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
function transaction(action) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = action(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
function field(value, max, label, required = false) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length > max || (required && !clean)) fail(400, `Enter a valid ${label}.`);
  return clean;
}
function choice(value, values, label) {
  if (!values.includes(value)) fail(400, `Select a valid ${label}.`);
  return value;
}
function date(value, label, required = false) {
  if (!value && !required) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) fail(400, `Enter a valid ${label}.`);
  return value;
}
function amount(value, label) {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(String(value)) || Number(value) <= 0) fail(400, `Enter a valid ${label} greater than zero.`);
  return Math.round(Number(value) * 100);
}
async function body(req, limit = 8_000_000) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, 'The request is too large.');
    chunks.push(chunk);
  }
  try {
    const value = parse(Buffer.concat(chunks).toString());
    if (!value || Array.isArray(value) || typeof value !== 'object') throw Error();
    return value;
  } catch { fail(400, 'Invalid request data.'); }
}
function send(res, result, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(json(result));
}
const profile = user => ({ id: user.id, name: user.name, email: user.demo ? '' : user.email, demo: Boolean(user.demo), tolerance: user.tolerance, retentionDays: get('SELECT retention_days FROM privacy_settings WHERE user_id=?', user.id)?.retention_days ?? 0 });
function session(res, user) {
  const token = random();
  run('DELETE FROM sessions WHERE expires < ?', Date.now());
  run('INSERT INTO sessions VALUES (?, ?, ?)', digest(token), user.id, Date.now() + sessionAge * 1000);
  res.setHeader('Set-Cookie', `refundos=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionAge}${secureCookie}`);
}
const tokenOf = req => /(?:^|;\s*)refundos=([a-f0-9]{48})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
async function hash(password, salt = randomBytes(16).toString('hex')) {
  const tag = await argon('argon2id', { message: Buffer.from(password), nonce: Buffer.from(salt, 'hex'),
    parallelism: 1, tagLength: 32, memory: 19456, passes: 2 });
  return 'argon2id:' + salt + ':' + tag.toString('hex');
}
async function validPassword(password, stored) {
  if (/^[a-f0-9]{48}:[a-f0-9]{128}$/.test(stored || '')) {
    const [salt, tag] = stored.split(':');
    return timingSafeEqual(await scrypt(password, salt, 64), Buffer.from(tag, 'hex'));
  }
  const validFormat = /^argon2id:[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored || '');
  const [, salt, tag] = validFormat ? stored.split(':') : ['', '0'.repeat(32), '0'.repeat(64)];
  const candidate = await hash(password, salt);
  return timingSafeEqual(Buffer.from(candidate.split(':')[2], 'hex'), Buffer.from(tag, 'hex')) && validFormat;
}
const attempts = new Map();
function throttle(req, mode) {
  const time = Date.now();
  if (cloud) {
    const key = digest(mode + ':' + (req.headers['x-refundos-client-ip'] || 'unknown'));
    const entry = get('SELECT * FROM cloud_rate_limits WHERE key=?', key);
    if (!entry || time > entry.until) {
      run('INSERT OR REPLACE INTO cloud_rate_limits VALUES (?,?,?)', key, 1, time + 600000);
    } else {
      run('UPDATE cloud_rate_limits SET count=count+1 WHERE key=?', key);
      if (entry.count >= 15) fail(429, 'Too many attempts. Try again in ten minutes.');
    }
    run('DELETE FROM cloud_rate_limits WHERE until < ?', time);
    return;
  }
  if (attempts.size > 500) for (const [key, value] of attempts) if (time > value.until) attempts.delete(key);
  const key = mode + ':' + req.socket.remoteAddress;
  let entry = attempts.get(key);
  if (!entry || time > entry.until) { entry = { count: 0, until: time + 600000 }; attempts.set(key, entry); }
  if (++entry.count > 15) fail(429, 'Too many attempts. Try again in ten minutes.');
}
function activity(id, description) { run('INSERT INTO activity(refund_id, description, created) VALUES (?, ?, ?)', id, description, now()); }
function refundInput(input) {
  const value = {
    merchant: field(input.merchant, 100, 'merchant name', true), category: choice(input.category, categories, 'category'),
    transaction: field(input.transaction, 100, 'transaction ID'), orderId: field(input.orderId, 100, 'order ID'),
    method: choice(input.method, methods, 'payment method'), original: amount(input.original, 'original payment amount'),
    expected: amount(input.expected, 'expected refund amount'), paid: date(input.paid, 'payment date', true),
    merchantRefund: input.merchantRefund ? amount(input.merchantRefund, 'merchant refund amount') : null,
    cancelled: date(input.cancelled, 'cancellation date'), initiated: date(input.initiated, 'initiation date'),
    reference: field(input.reference, 100, 'refund reference'), due: date(input.due, 'expected credit date'),
    description: field(input.description, 3000, 'description'), stage: choice(input.stage || 'Submitted', stages, 'case stage')
  };
  if (value.expected > value.original) fail(400, 'The expected refund cannot exceed the original payment.');
  if ([value.cancelled, value.initiated, value.due].some(day => day && day < value.paid) ||
      (value.due && value.initiated && value.due < value.initiated) || value.paid > today() ||
      [value.cancelled, value.initiated].some(day => day > today())) fail(400, 'Check the order of your transaction and refund dates.');
  return value;
}
function owned(id, user) {
  const row = get('SELECT * FROM refunds WHERE id=? AND user_id=?', id, user.id);
  if (!row) fail(404, 'Refund case was not found.');
  return row;
}
function docsFor(id) { return all('SELECT * FROM documents WHERE refund_id=? ORDER BY created DESC', id); }
function summary(row, user, detail = false, persist = true) {
  const refund = parse(row.details);
  const docs = docsFor(row.id);
    const credits = all('SELECT id, document_id, details FROM credits WHERE refund_id=? AND user_id=? ORDER BY id', row.id, user.id).map(credit => {
      const value = parse(credit.details);
      const statement = docs.find(doc => doc.id === credit.document_id && doc.kind === 'Bank statement' && doc.user_id === user.id);
      const labels = statement ? parse(statement.extracted).suggestions || {} : {};
      const normalized = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const evidenceMismatch = Boolean(
        (labels.creditAmount && Math.round(Number(labels.creditAmount.value) * 100) !== value.amount) ||
        (labels.creditDate && labels.creditDate.value !== value.date) ||
        (labels.bankReference && normalized(labels.bankReference.value) !== normalized(value.reference))
      );
      const supported = Boolean(statement);
      return { ...value, decision: supported || (user.demo && value.illustrative) ? value.decision : 'reject',
        id: credit.id, documentId: credit.document_id, evidenceMismatch };
    });
  const components = parse(get('SELECT details FROM recovery_details WHERE refund_id=?', row.id)?.details || '{}').components || [];
  const result = reconcileSplit(refund, verify(refund, credits, docs, today(), user.tolerance, components), docs, components);
  const verification = json(result);
  const previous = get('SELECT result FROM verification_results WHERE refund_id=?', row.id);
  if (persist && previous?.result !== verification) transaction(() => {
    run('INSERT INTO verification_results VALUES (?, ?, ?) ON CONFLICT(refund_id) DO UPDATE SET result=excluded.result, updated=excluded.updated', row.id, verification, now());
    const lastStatus = previous && parse(previous.result).status;
    if (pilot.isParticipant(user.id) && ['Refund Verified','Partially Refunded','Discrepancy Detected','Closed','Follow-up Required'].includes(result.status) && lastStatus !== result.status) audit('verification_completed', user.id);
    if (lastStatus && lastStatus !== result.status) activity(row.id, 'Verification status changed from ' + lastStatus + ' to ' + result.status);
  });
  const reminders = all('SELECT * FROM reminders WHERE refund_id=? ORDER BY date', row.id);
  const { candidates, ...overview } = result;
  const creditMonths = {};
  const bankCreditMonths = {};
  const noncashCreditMonths = {};
  for (const credit of candidates.filter(item => item.counted)) {
    const month = credit.date.slice(0, 7);
    creditMonths[month] = (creditMonths[month] || 0) + credit.amount;
    bankCreditMonths[month] = (bankCreditMonths[month] || 0) + credit.amount;
  }
  for (const component of result.split?.components || []) {
    if (!component.recordedDate) continue;
    const month = component.recordedDate.slice(0, 7);
    noncashCreditMonths[month] = (noncashCreditMonths[month] || 0) + component.received;
    creditMonths[month] = (creditMonths[month] || 0) + component.received;
  }
  const draftCount = get('SELECT COUNT(*) AS total FROM complaints WHERE refund_id=?', row.id).total;
  const record = { ...refund, ...overview, id: row.id, created: row.created, updated: row.updated, reminders,
    creditMonths, bankCreditMonths, noncashCreditMonths, draftCount };
  if (detail) {
    const warnings = [];
    const confirmations = docs.filter(doc => doc.kind === 'Refund confirmation');
    if (confirmations.length > 1) warnings.push('More than one refund confirmation is attached. Check whether the files refer to the same credit or document separate payments.');
    const dates = confirmations.map(doc => parse(doc.extracted).suggestions.initiated?.value).filter(Boolean);
    if (new Set([...dates, refund.initiated].filter(Boolean)).size > 1) warnings.push('Refund dates differ across the case and extracted evidence. Review the original documents.');
      const promised = confirmations.map(doc => parse(doc.extracted).suggestions.merchantRefund?.value)
        .filter(value => value != null && /^\d+(\.\d{1,2})?$/.test(String(value))).map(value => Math.round(Number(value) * 100));
      if (promised.some(value => value !== refund.expected)) warnings.push('An extracted merchant refund amount differs from the expected amount. Check the original confirmation.');
    return { ...record, candidates, warnings, documents: docs.map(d => ({ ...d, extracted: parse(d.extracted) })),
      complaints: all('SELECT * FROM complaints WHERE refund_id=? ORDER BY id DESC', row.id),
      activity: all('SELECT * FROM activity WHERE refund_id=? ORDER BY id DESC', row.id) };
  }
  return record;
}
const money = cents => 'INR ' + (cents / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function complaint(user, item, type) {
  const greeting = { 'Merchant support': 'Customer Support', 'Bank or payment provider': 'Payments Dispute Team', 'Consumer grievance': 'Consumer Grievance Team' };
  return `Subject: Request to trace my refund from ${item.merchant}

Dear ${greeting[type]},

I am writing about a ${item.category.toLowerCase()} from ${item.merchant}. The original payment was ${money(item.original)} on ${item.paid} via ${item.method}.

Customer: ${user.name}${user.demo ? '' : '\nEmail: ' + user.email}
Order ID: ${item.orderId || 'Unavailable'}
Payment reference: ${item.transaction || 'Unavailable'}
Refund reference: ${item.reference || 'Unavailable'}

Payment date: ${item.paid}
Return or cancellation date: ${item.cancelled || 'Unavailable'}
Refund initiation date: ${item.initiated || 'Unavailable'}
Expected credit date: ${item.due || 'Unavailable'}
Expected refund: ${money(item.expected)}
Accepted bank credits: ${money(item.bankReceived)}
Confirmed noncash credits: ${money(item.noncashReceived)}
Amount pending verification: ${money(item.pending)}

${item.explanation}${item.description ? '\n\nCase notes: ' + item.description : ''}

Please trace the refund, confirm its date and reference, and arrange payment of any outstanding amount. Please let me know what additional evidence you need.

Kind regards,
${user.name}`;
}
function report(items, month) {
  const requested = items.filter(item => item.created.startsWith(month));
  const completed = items.filter(item => item.completionDate?.startsWith(month));
  const bankReceived = items.reduce((total, item) => total + (item.bankCreditMonths[month] || 0), 0);
  const noncashReceived = items.reduce((total, item) => total + (item.noncashCreditMonths[month] || 0), 0);
  const partial = requested.filter(item => item.status === 'Partially Refunded');
  const issues = requested.filter(item => item.status === 'Discrepancy Detected' || item.status === 'Follow-up Required' || partial.includes(item));
  const totalDays = completed.reduce((sum, item) => sum + (Date.parse(item.completionDate) - Date.parse(item.cancelled && item.cancelled <= item.completionDate ? item.cancelled : item.paid)) / 86400000, 0);
  return { month, requested: requested.length, expected: requested.reduce((sum, item) => sum + item.expected, 0),
    received: bankReceived + noncashReceived, bankReceived, noncashReceived,
    pending: requested.reduce((sum, item) => sum + item.pending, 0), issues: issues.length, partial: partial.length, completed: completed.length,
    averageDays: completed.length ? Math.round(totalDays / completed.length * 10) / 10 : null,
    merchants: [...new Set(issues.map(item => item.merchant))] };
}
function seed(user) {
  const examples = [
    ['TechKart', 20000, 20000, 3, 'E-commerce return', 'Credit card'],
    ['StyleStreet', 5000, 3500, 5, 'E-commerce return', 'UPI'],
    ['Skyline Travel', 8000, 0, 8, 'Flight/train/bus booking cancellation', 'Credit card'],
    ['QuickBite', 1200, 1200, 11, 'Order cancellation', 'UPI'],
    ['StreamPlus', 999, 0, 15, 'Subscription cancellation', 'Debit card']
  ];
  examples.forEach(([merchant, total, credit, age, category, method], index) => {
    const created = offset(-age) + 'T12:00:00.000Z';
    const refund = { merchant, category, method, original: total * 100, expected: total * 100, paid: offset(-age - 10),
      cancelled: offset(-age - 2), initiated: index === 4 ? '' : offset(-age), due: offset(index === 4 ? -3 : -age + 10),
      reference: index === 4 ? '' : 'DEMO-RFD-10' + index, transaction: 'DEMO-TXN-40' + index, orderId: 'DEMO-ORD-25' + index,
      stage: index === 4 ? 'Follow-up Required' : 'Submitted', description: 'Illustrative refund case for the demo workspace.' };
    const id = Number(run('INSERT INTO refunds(user_id,details,created,updated) VALUES (?,?,?,?)', user.id, json(refund), created, created).lastInsertRowid);
    activity(id, 'Illustrative refund case added');
    if (credit) {
      const entry = { merchant, method, amount: credit * 100, date: offset(-age + 2), reference: refund.reference, decision: 'auto', illustrative: true };
      run('INSERT INTO credits(refund_id,user_id,fingerprint,details) VALUES (?,?,?,?)', id, user.id, digest(refund.reference), json(entry));
      if (index === 3) {
        const duplicate = { ...entry, date: offset(-age + 3) };
        run('INSERT INTO credits(refund_id,user_id,fingerprint,details) VALUES (?,?,?,?)',
          id, user.id, digest(refund.reference + '-duplicate'), json(duplicate));
        activity(id, 'Illustrative duplicate credit added for review');
      }
    }
    if ([1, 2, 4].includes(index)) run('INSERT INTO reminders(refund_id,date,frequency,notes) VALUES (?,?,?,?)', id, offset(index === 4 ? 0 : index), 0, 'Check with ' + merchant + ' about the refund.');
  });
}
function attachment(res, content, filename, type = 'application/pdf') {
  res.writeHead(200, { 'Content-Type': type, 'Content-Disposition': `attachment; filename="${filename}"` });
  res.end(content);
}
function demoEvidence(user, refundId, kind, name, text) {
  const id = random();
  writeFileSync(resolve(files, id + '.pdf'), createPdf('Illustrative demo evidence', text), { flag: 'wx', mode: 0o600 });
  run('INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?,?)', id, user.id, refundId, name, 'pdf', kind,
    json({ text, suggestions: {}, method: 'Illustrative evidence' }), '', '', now());
  return id;
}
async function api(req, res, url) {
  const method = req.method;
  const path = url.pathname;
  if (method !== 'GET' && req.headers.origin && req.headers.origin !== (frontendOrigin || 'http://' + req.headers.host)) fail(403, 'Request origin is not allowed.');
  const token = tokenOf(req);
  const sessionUser = token && get('SELECT users.* FROM users JOIN sessions ON user_id=users.id WHERE token=? AND expires>?', digest(token), Date.now());
  const user = sessionUser && !pilot.unavailable(sessionUser.id) ? sessionUser : null;
  if (path === '/api/session' && method === 'GET') return send(res, { user: user ? profile(user) : null, ...(pilot.enabled ? { pilot: { enabled: true, admin: pilot.admin(user), participant: Boolean(user && pilot.isParticipant(user.id)) } } : {}), categories, methods, kinds, stages, formats });
  if (path === '/api/logout' && method === 'POST') {
    if (token) run('DELETE FROM sessions WHERE token=?', digest(token));
    if (user) audit('logout', user.id);
    res.setHeader('Set-Cookie', 'refundos=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secureCookie);
    return send(res, {});
  }
  if (path === '/api/demo' && method === 'POST') {
    if (user) return send(res, { user: profile(user) });
    throttle(req, 'demo');
    const demo = transaction(() => {
      const id = Number(run('INSERT INTO users(name,email,password,recovery,demo,created) VALUES (?,?,?,?,1,?)', 'Alex Morgan', random() + '@demo.invalid', '', '', now()).lastInsertRowid);
      const account = get('SELECT * FROM users WHERE id=?', id);
      seed(account);
      return account;
    });
    session(res, demo);
    recovery.seedDemo(demo);
    return send(res, { user: profile(demo) }, 201);
  }
  if (['/api/register', '/api/login', '/api/reset'].includes(path) && method === 'POST') {
    throttle(req, 'auth');
    const input = await body(req, 12000);
    const email = field(input.email, 254, 'email', true).toLowerCase();
    const password = field(input.password, 128, 'password', true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
    const account = get('SELECT * FROM users WHERE email=? AND demo=0', email);
    if (path.endsWith('/login')) {
      const valid = await validPassword(password, account?.password);
      if (!account || !valid || pilot.unavailable(account.id)) {
        audit('login_failed');
        fail(401, 'Email or password is incorrect.');
      }
      const upgraded = account.password.startsWith('argon2id:') ? null : await hash(password);
      transaction(() => {
        const current = get('SELECT password FROM users WHERE id=?', account.id);
        if (current?.password !== account.password || pilot.unavailable(account.id)) fail(401, 'Email or password is incorrect.');
        if (upgraded) run('UPDATE users SET password=? WHERE id=?', upgraded, account.id);
        audit('login_succeeded', account.id);
        session(res, account);
      });
      return send(res, { user: profile(account) });
    }
    if (password.length < 12) fail(400, 'Choose a password with at least 12 characters.');
    const recoveryCode = random();
    const hashed = await hash(password);
    if (path.endsWith('/reset')) {
      const changed = transaction(() => {
        const result = run('UPDATE users SET password=?,recovery=? WHERE id=? AND recovery=?', hashed, digest(recoveryCode), account?.id ?? 0, digest(field(input.code, 100, 'recovery code', true)));
        if (result.changes) run('DELETE FROM sessions WHERE user_id=?', account.id);
        return result.changes;
      });
      if (!changed) fail(400, 'Email or recovery code is incorrect.');
      audit('password_reset', account.id);
      return send(res, { recoveryCode });
    }
    if (get('SELECT id FROM users WHERE email=?', email)) fail(409, 'This email is already registered.');
    const id = transaction(() => pilot.register(input, email, () => Number(run(
      'INSERT INTO users(name,email,password,recovery,created) VALUES (?,?,?,?,?)',
      field(input.name, 80, 'name', true), email, hashed, digest(recoveryCode), now()).lastInsertRowid)));
    const created = get('SELECT * FROM users WHERE id=?', id);
    audit('account_registered', created.id);
    session(res, created);
    return send(res, { user: profile(created), recoveryCode }, 201);
  }
  if (!user) fail(401, 'Sign in to continue.');
  if (/^\/api\/refund-assistant\/(?:dashboard|[1-9]\d*\/questions)$/.test(path)) {
    if (method !== 'GET') throttle(req, 'case-question:' + user.id);
    return memory.handle(req,res,url,user);
  }
  if (/^\/api\/refund-assistant\/\d+\/communications(?:\/|$)/.test(path)) {
    if (method !== 'GET') throttle(req, 'communication:' + user.id);
    return communications.handle(req, res, url, user);
  }
  if (/^\/api\/refund-assistant(?:\/|$)/.test(path)) return assistant.handle(req, res, url, user);
  if (path.startsWith('/api/pilot/')) return pilot.handle(req, res, url, user);
  if (path.startsWith('/api/recovery/')) {
    recovery.seedDemo(user);
    return recovery.handle(req, res, url, user);
  }
  if (path === '/api/account' && method === 'DELETE') {
    throttle(req, 'account-delete:' + user.id);
    const input = await body(req, 1024);
    if (input.confirm !== 'DELETE') fail(400, 'Confirm account deletion.');
    if (!user.demo && !await validPassword(field(input.password, 128, 'password', true), user.password)) fail(403, 'Password is incorrect.');
    transaction(() => {
      if (!get('SELECT 1 FROM sessions WHERE token=? AND user_id=? AND expires>?', digest(token), user.id, Date.now())) {
        fail(401, 'Sign in again.');
      }
      if (!run('DELETE FROM users WHERE id=? AND password=?', user.id, user.password).changes) fail(409, 'Account changed. Sign in again.');
      run('DELETE FROM household_invites WHERE email=?', user.email);
      audit('account_deleted');
    });
    res.setHeader('Set-Cookie', 'refundos=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secureCookie);
    await sweepEvidence();
    return send(res, {});
  }
  if (path === '/api/profile' && method === 'PATCH') {
    const input = await body(req);
    const tolerance = Number(input.tolerance);
    if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 120) fail(400, 'Enter a matching window of 0 to 120 days.');
    const retention = input.retentionDays ?? profile(user).retentionDays;
    if (![0,30,90,365].includes(retention)) fail(400, 'Select a valid retention period.');
    transaction(() => {
      run('UPDATE users SET name=?, tolerance=? WHERE id=?', field(input.name, 80, 'name', true), tolerance, user.id);
      run('INSERT INTO privacy_settings VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET retention_days=excluded.retention_days', user.id, retention);
      audit('profile_updated', user.id);
    });
    await sweepEvidence();
    return send(res, { user: profile(get('SELECT * FROM users WHERE id=?', user.id)) });
  }
  if (path === '/api/refunds' && method === 'GET') return send(res, all('SELECT * FROM refunds WHERE user_id=? ORDER BY created DESC,id DESC', user.id).map(row => summary(row, user)));
  if (path === '/api/refunds' && method === 'POST') {
    const input = await body(req);
    const details = refundInput(input);
    const documents = Array.isArray(input.documents) ? [...new Set(input.documents)] : [];
    if (documents.length > 20 || documents.some(id => typeof id !== 'string')) fail(400, 'Attach up to 20 documents per case.');
    const id = transaction(() => {
      const newId = Number(run('INSERT INTO refunds(user_id,details,created,updated) VALUES (?,?,?,?)', user.id, json(details), now(), now()).lastInsertRowid);
      for (const doc of documents) if (!run('UPDATE documents SET refund_id=? WHERE id=? AND user_id=? AND refund_id IS NULL AND NOT EXISTS (SELECT 1 FROM assistant_evidence WHERE document_id=documents.id)', newId, doc, user.id).changes) fail(404, 'An evidence file is unavailable.');
      activity(newId, 'Refund case submitted');
      audit('refund_created', user.id);
      return newId;
    });
    return send(res, summary(owned(id, user), user, true), 201);
  }
  if (path === '/api/documents' && method === 'POST') {
    if (pilot.enabled && user.demo) fail(403, 'The demo uses fictional evidence. Use your invited pilot account to upload evidence.');
    throttle(req, 'upload:' + user.id);
    const input = await body(req, 7_100_000);
    if (input.consent !== true) fail(400, 'Confirm consent before processing this document.');
    let assistantTarget = assistant.uploadTarget(input, user);
    let row = assistantTarget?.refund ?? (input.refundId ? owned(Number(input.refundId), user) : null);
    const communication = input.communication;
    if (communication !== undefined) {
      if (!assistantTarget || !communication || typeof communication !== 'object') fail(400, 'Select a recovery case and communication source.');
      communications.validate(communication, true);
    }
    const kind = communication ? 'Merchant message' : choice(input.kind, kinds, 'document category');
    const name = field(input.name, 160, 'file name', true);
    if (/[\x00-\x1f/\\]/.test(name)) fail(400, 'Invalid file name.');
    const encoded = field(input.data, 7_000_000, 'file', true);
    if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail(400, 'Invalid file encoding.');
    let buffer = Buffer.from(encoded, 'base64');
    if (buffer.toString('base64') !== encoded) fail(400, 'Invalid file encoding.');
    let filename = name;
    let ext = extname(filename).slice(1).toLowerCase();
    if (assistantTarget && ext === 'eml') {
      if (buffer.length > 128 * 1024) fail(413, 'Email files can be up to 128 KB.');
      const email = new TextDecoder().decode(buffer).replace(/\r\n/g, '\n');
      const divider = email.indexOf('\n\n');
      const headers = email.slice(0, divider);
      const text = email.slice(divider + 2);
      if (divider < 0 || !text.trim() || /\x00|\ufffd/.test(email) ||
          (/^content-type:/im.test(headers) && !/^content-type:\s*text\/plain\b/im.test(headers)) ||
          (/^content-transfer-encoding:/im.test(headers) && !/^content-transfer-encoding:\s*(?:7bit|8bit)\s*$/im.test(headers))) {
        fail(400, 'Use a plain-text email or save the message as a PDF or screenshot.');
      }
      buffer = createPdf('Return email', text.slice(0, 30000));
      filename = name.slice(0, -4) + '.pdf';
      ext = 'pdf';
    }
    const type = fileType(buffer);
    if (!type || (ext !== type && !(ext === 'jpeg' && type === 'jpg'))) fail(400, 'Upload a valid PDF, JPG, or PNG file.');
    if (buffer.length > (cloud ? 3 : 5) * 1024 * 1024) fail(413, cloud ? 'Files can be up to 3 MB online.' : 'Files can be up to 5 MB.');
    const coverageStart = date(input.coverageStart, 'statement start');
    const coverageEnd = date(input.coverageEnd, 'statement end');
    if (Boolean(coverageStart) !== Boolean(coverageEnd) || coverageEnd < coverageStart || coverageEnd > today()) fail(400, 'Enter a complete, valid statement range.');
    const id = random();
    const disk = resolve(files, id + '.' + type);
    await writeFile(disk, buffer, { flag: 'wx', mode: 0o600 });
    try {
      const extracted = await extract(disk, type, buffer);
      transaction(() => {
        if (pilot.unavailable(user.id)) fail(403, 'This account is disabled.');
        if (assistantTarget) {
          assistantTarget = assistant.uploadTarget(input, user);
          row = assistantTarget.refund;
        }
        if (!assistantTarget && get('SELECT COUNT(*) AS n FROM documents WHERE user_id=? AND refund_id IS ?', user.id, row?.id ?? null).n >= 20) fail(400, 'You can attach up to 20 documents.');
        run('INSERT INTO documents VALUES (?,?,?,?,?,?,?,?,?,?)', id, user.id, row?.id ?? null, filename, type, kind, json(extracted), coverageStart, coverageEnd, now());
        if (assistantTarget) assistant.addDocument(assistantTarget, id);
        if (communication) communications.add(assistantTarget.record, communication, extracted.text, id, digest(buffer));
        if (row) activity(row.id, 'Evidence attached');
        audit('document_processing_consented', user.id);
        audit('document_uploaded', user.id);
        if (pilot.isParticipant(user.id)) audit('extraction_completed', user.id);
      });
      return send(res, { id, name: filename, kind, extracted, coverageStart, coverageEnd }, 201);
    } catch (error) { await unlink(disk).catch(() => {}); throw error; }
  }
  const documentPath = /^\/api\/documents\/([a-f0-9]{48})(\/preview)?$/.exec(path);
  if (documentPath) {
    const doc = get('SELECT * FROM documents WHERE id=? AND user_id=?', documentPath[1], user.id);
    if (!doc) fail(404, 'Evidence file was not found.');
    const disk = resolve(files, doc.id + '.' + doc.type);
    if (method === 'GET' && documentPath[2]) {
      const mime = { png: 'image/png', jpg: 'image/jpeg', pdf: 'application/pdf' };
      const content = await readFile(disk);
      res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
      res.writeHead(200, { 'Content-Type': mime[doc.type], 'Content-Disposition': 'inline' });
      return res.end(content);
    }
    if (method === 'GET') return attachment(res, await readFile(disk), 'evidence.' + doc.type, 'application/octet-stream');
    if (method === 'DELETE') {
      transaction(() => {
        run('DELETE FROM documents WHERE id=? AND user_id=?', doc.id, user.id);
        audit('document_deleted', user.id);
        if (doc.refund_id) activity(doc.refund_id, 'Evidence and linked credits removed');
      });
      await sweepEvidence();
      return send(res, {});
    }
  }
  if (path === '/api/report' && method === 'GET') {
    const month = url.searchParams.get('month') || today().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(400, 'Select a valid month.');
    const result = report(all('SELECT * FROM refunds WHERE user_id=?', user.id).map(row => summary(row, user, true)), month);
    if (url.searchParams.has('pdf')) {
      const content = [
        user.demo ? 'Illustrative demo workspace' : user.name, 'Month: ' + month, '',
        'Cases opened: ' + result.requested, 'Expected from cases opened: ' + money(result.expected),
        'Bank credits dated in month: ' + money(result.bankReceived), 'Noncash credits dated or recorded in month: ' + money(result.noncashReceived),
        'Currently pending from cases opened: ' + money(result.pending),
        'Cases requiring review: ' + result.issues, 'Partial refunds: ' + result.partial, 'Refunds completed in month: ' + result.completed,
        'Average completion: ' + (result.averageDays === null ? 'Unavailable' : result.averageDays + ' days'), '',
        'Merchants in your recorded cases: ' + (result.merchants.join(', ') || 'None')
      ].join('\n');
      return attachment(res, createPdf('Monthly refund report', content), 'refundos-' + month + '.pdf');
    }
    return send(res, result);
  }
  const route = /^\/api\/refunds\/(\d+)(?:\/(credits|reminders|complaints|evidence-report)(?:\/(\d+)(\/pdf)?)?)?$/.exec(path);
  if (!route) fail(404, 'Route was not found.');
  const row = owned(Number(route[1]), user);
  const id = row.id;
  const [, , section, child, pdf] = route;
  if (section === 'evidence-report' && !child && method === 'GET') {
    const item = summary(row, user, true);
    const content = [
      user.demo ? 'Illustrative demo workspace' : user.name,
      `Merchant: ${item.merchant}`, `Status: ${item.status}`, `Payment date: ${item.paid}`,
      `Refund initiation: ${item.initiated || 'Unrecorded'}`, `Expected credit date: ${item.due || 'Unrecorded'}`, '',
      `Original payment: ${money(item.original)}`, `Expected: ${money(item.expected)}`, `Received: ${money(item.received)}`,
      `Bank credits: ${money(item.bankReceived)} | Noncash credits: ${money(item.noncashReceived)}`,
      `Pending: ${money(item.pending)}`, '', item.title, item.explanation, item.action, '',
      ...(item.split?.components || []).map(component => `${component.method}: expected ${money(component.expected)}, received ${money(component.received)}, pending ${money(component.pending)}`),
      'Attached evidence:', ...item.documents.map(document => `- ${document.name} (${document.kind})`), '',
      'Reviewed credits:', ...item.candidates.map(credit => `- ${credit.date}: ${money(credit.amount)}; ${credit.reason}; ${credit.counted ? 'Counted' : 'Excluded'}`),
      '', 'Case history:', ...item.activity.slice().reverse().map(event => event.created.slice(0,10) + ' · ' + event.description),
      ...all(`SELECT e.stage,e.note,e.created FROM assistant_events e JOIN assistant_cases c ON c.id=e.case_id
        WHERE c.refund_id=? AND c.user_id=? ORDER BY e.id`, id, user.id).map(event =>
        event.created.slice(0,10) + ' · ' + event.stage + (event.note ? ': ' + event.note : '')),
      ...all(`SELECT m.id,m.created,m.confirmed FROM assistant_communications m JOIN assistant_cases c ON c.id=m.case_id
        WHERE c.refund_id=? AND c.user_id=? ORDER BY m.created`, id, user.id).map(entry =>
        entry.created.slice(0,10) + ' · Merchant message #' + entry.id + (entry.confirmed ? ' reviewed' : ' recorded')),
      '', ...item.warnings
    ].join('\n');
    return attachment(res, createPdf('Refund evidence report', content), 'refundos-evidence-' + id + '.pdf');
  }
  if (!section && method === 'GET') return send(res, { ...summary(row, user, true), assistantId: assistant.linkedId(id, user) });
  if (!section && method === 'PATCH') {
    const input = await body(req);
    const previous = parse(row.details);
    if (!Object.hasOwn(input, 'merchantRefund') && previous.merchantRefund != null) input.merchantRefund = String(previous.merchantRefund / 100);
    const updated = refundInput(input);
    const components = parse(get('SELECT details FROM recovery_details WHERE refund_id=?', id)?.details || '{}').components || [];
    if (components.reduce((sum, component) => sum + component.paid, 0) > updated.original ||
        components.reduce((sum, component) => sum + component.expected, 0) > updated.expected) {
      fail(400, 'Reduce the split payment component amounts before lowering the case totals.');
    }
    transaction(() => {
      run('UPDATE refunds SET details=?,updated=? WHERE id=?', json(updated), now(), id);
      activity(id, 'Refund information updated');
      if (parse(row.details).stage !== updated.stage) {
        audit('refund_stage_changed', user.id);
        if (updated.stage === 'Closed' && pilot.isParticipant(user.id)) audit('refund_closed', user.id);
      }
    });
    return send(res, summary(owned(id, user), user, true));
  }
  if (!section && method === 'DELETE') {
    run('DELETE FROM refunds WHERE id=? AND user_id=?', id, user.id);
    await sweepEvidence();
    return send(res, {});
  }
  if (section === 'credits') {
    if (!child && method === 'POST') {
      const input = await body(req);
      const doc = get("SELECT * FROM documents WHERE id=? AND refund_id=? AND kind='Bank statement'", field(input.documentId, 48, 'bank statement', true), id);
      if (!doc) fail(400, 'Attach and select a bank statement for the credit.');
      const value = { amount: amount(input.amount, 'credit amount'), merchant: field(input.merchant, 100, 'merchant'),
        method: choice(input.method, methods, 'payment method'), date: date(input.date, 'credit date', true),
        reference: field(input.reference, 100, 'bank reference', true), decision: 'auto' };
      if (value.date < parse(row.details).paid || value.date > today() || (doc.coverageStart && (value.date < doc.coverageStart || value.date > doc.coverageEnd))) fail(400, 'The credit date must fall within the payment and statement range.');
      const normalized = value.reference.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (normalized.length < 4) fail(400, 'Enter a bank reference with at least four letters or digits.');
      const key = digest(normalized);
      if (get('SELECT id FROM credits WHERE user_id=? AND fingerprint=?', user.id, key)) fail(409, 'This bank reference is already recorded in your workspace.');
      transaction(() => {
        run('INSERT INTO credits(refund_id,document_id,user_id,fingerprint,details) VALUES (?,?,?,?,?)', id, doc.id, user.id, key, json(value));
        activity(id, 'Bank credit recorded from statement');
      });
    } else if (child && method === 'PATCH') {
      const credit = get('SELECT * FROM credits WHERE id=? AND refund_id=?', Number(child), id);
      if (!credit) fail(404, 'Credit was not found.');
      const input = await body(req);
      const decision = choice(input.decision, ['confirm', 'reject', 'auto'], 'credit decision');
      transaction(() => {
        run('UPDATE credits SET details=? WHERE id=?', json({ ...parse(credit.details), decision }), credit.id);
        activity(id, 'Bank credit decision updated');
      });
    } else if (child && method === 'DELETE') {
      run('DELETE FROM credits WHERE id=? AND refund_id=?', Number(child), id);
      activity(id, 'Bank credit removed');
    } else fail(405, 'Unsupported request.');
    return send(res, summary(row, user, true));
  }
  if (section === 'reminders') {
    if (!child && method === 'POST') {
      const input = await body(req);
      const frequency = Number(input.frequency ?? 0);
      if (![0, 1, 7, 14, 30].includes(frequency)) fail(400, 'Choose a valid repeat frequency.');
      run('INSERT INTO reminders(refund_id,date,frequency,notes) VALUES (?,?,?,?)', id, date(input.date, 'follow-up date', true), frequency, field(input.notes, 2000, 'notes'));
      activity(id, 'Follow-up scheduled');
    } else if (child && method === 'PATCH') {
      const reminder = get('SELECT * FROM reminders WHERE id=? AND refund_id=?', Number(child), id);
      if (!reminder) fail(404, 'Follow-up was not found.');
      const input = await body(req);
      transaction(() => {
        const result = run('UPDATE reminders SET completed=1,notes=? WHERE id=? AND completed=0',
          typeof input.notes === 'string' ? field(input.notes, 2000, 'notes') : reminder.notes, reminder.id);
        if (result.changes && reminder.frequency) {
          run('INSERT INTO reminders(refund_id,date,frequency,notes) VALUES (?,?,?,?)', id, offset(reminder.frequency, reminder.date > today() ? reminder.date : today()), reminder.frequency, reminder.notes);
        }
        if (result.changes) activity(id, 'Follow-up completed');
      });
    } else if (child && method === 'DELETE') run('DELETE FROM reminders WHERE id=? AND refund_id=?', Number(child), id);
    else fail(405, 'Unsupported request.');
    return send(res, summary(row, user, true));
  }
  if (section === 'complaints') {
    if (child && pdf && method === 'GET') {
      const saved = get('SELECT * FROM complaints WHERE id=? AND refund_id=?', Number(child), id);
      if (!saved) fail(404, 'Complaint was not found.');
      return attachment(res, createPdf(saved.type, (user.demo ? 'Illustrative demo workspace\n\n' : '') + saved.content), 'refundos-complaint.pdf');
    }
    if (!child && method === 'POST') {
      const input = await body(req);
      const type = choice(input.type, formats, 'complaint format');
      const content = complaint(user, summary(row, user), type);
      if (pilot.isParticipant(user.id)) audit('complaint_generated', user.id);
      return send(res, { type, content });
    }
    if (method === 'PUT') {
      const input = await body(req);
      const type = choice(input.type, formats, 'complaint format');
      const content = field(input.content, 18000, 'complaint text', true);
      if (child) {
        if (!run('UPDATE complaints SET type=?,content=?,updated=? WHERE id=? AND refund_id=?', type, content, now(), Number(child), id).changes) fail(404, 'Complaint was not found.');
      } else run('INSERT INTO complaints(refund_id,type,content,created,updated) VALUES (?,?,?,?,?)', id, type, content, now(), now());
      activity(id, 'Complaint draft saved');
      audit('complaint_saved', user.id);
      return send(res, summary(row, user, true));
    }
  }
  fail(405, 'Unsupported request.');
}
const recovery = intelligenceService({ all, get, run, fail, body, send, field, date, amount, choice, now, today, transaction,
  summary, owned, activity, refundInput, random, digest, attachment, createPdf, money, demoEvidence });
const assistant = createRecoveryAssistant({ db, all, get, run, fail, body, send, field, date, amount, choice, now, today,
  transaction, summary, owned, activity, refundInput, audit, categories, methods });
const communications = createCommunications({ db, all, get, run, fail, body, send, date, now, today, digest, transaction, audit, assistant });
const memory = createCaseMemory({ all, body, send, fail, assistant, communications, money });
const pilot = createPilot({ db, all, get, run, body, send, fail, throttle, digest, audit, summary, owned });
const staticFiles = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/privacy': ['privacy.html', 'text/html'], '/terms': ['terms.html', 'text/html'], '/communications.js': ['communications.js', 'text/javascript'], '/refund-assistant.js': ['refund-assistant.js', 'text/javascript'], '/pilot.js': ['pilot.js', 'text/javascript'], '/recovery.js': ['recovery.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'] };
Object.assign(staticFiles, {
  '/case-layout.js': ['case-layout.js', 'text/javascript'],
  '/dashboard.js': ['dashboard.js', 'text/javascript'],
  '/landing.js': ['landing.js', 'text/javascript'],
  '/workspace-theme.css': ['workspace-theme.css', 'text/css'],
  '/workspace-polish.css': ['workspace-polish.css', 'text/css']
});
export const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (production) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const asset = staticFiles[url.pathname];
    if (req.method !== 'GET' || !asset) return send(res, { error: 'Page was not found.' }, 404);
    const content = await readFile(resolve(web, asset[0]));
    res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' });
    res.end(content);
  } catch (error) {
    if (!error.status) console.error('Request failed:', error.code || error.name);
    if (!res.headersSent) send(res, { error: error.status ? error.message : 'Something went wrong. Please try again.' }, error.status || 500);
    else res.end();
  }
});
server.listen(Number(process.env.PORT || 4173), process.env.REFUNDOS_HOST || '127.0.0.1', () => {
  if (!cloud) console.log(`RefundOS listening on http://${server.address().address}:${server.address().port}`);
});
export async function closeCloudWorker() {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await evidenceSweep;
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
}
