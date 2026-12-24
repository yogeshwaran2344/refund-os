import { extractSuggestions } from './documents.mjs';
import { conversation } from './intelligence.mjs';

const statusRules = [
  ['refund-rejected', /\b(?:refund|reimbursement) (?:has been |was |is )?(?:rejected|declined|denied)\b/i],
  ['refund-delayed', /\b(?:refund (?:has been |is |was )?delayed|delay in (?:your |the )?refund)\b/i],
  ['information-required', /\b(?:additional information (?:is )?required|please (?:send|provide|submit|upload|share)|we need (?:a |your |more ))\b/i],
  ['refund-completed', /\b(?:refund (?:has been |was |is )?(?:completed|credited)|(?:credited|refunded) to your (?:bank|account|card))\b/i],
  ['refund-processed', /\brefund (?:has been |was |is )?processed\b/i],
  ['refund-initiated', /\brefund (?:has been |was |is )?(?:initiated|issued)\b/i],
  ['return-approved', /\b(?:return (?:has been |was |is )?(?:approved|accepted)|approved your return)\b/i],
  ['product-delivered', /\b(?:delivered to (?:our |the )?(?:merchant|warehouse|returns centre)|we (?:have )?received your return)\b/i],
  ['product-picked-up', /\b(?:item |product |parcel |package )?(?:was |has been )?(?:picked up|collected by (?:our |the )?courier)\b/i],
  ['pickup-scheduled', /\b(?:pickup (?:has been |was |is )?(?:scheduled|booked)|scheduled (?:your |the )?pickup)\b/i],
  ['return-requested', /\b(?:return (?:request )?(?:has been |was |is )?(?:received|requested|submitted)|we received your return request)\b/i]
];
const sources = new Set(['manual','email','whatsapp','sms','refund-confirmation','return-notification','pdf']);
const proposed = {
  'return-requested':'requested', 'pickup-scheduled':'scheduled', 'product-picked-up':'picked-up',
  'product-delivered':'delivered', 'return-approved':'approved', 'refund-initiated':'initiated',
  'refund-processed':'awaiting', 'refund-completed':'awaiting', 'refund-delayed':'follow-up',
  'refund-rejected':'follow-up', 'information-required':'follow-up'
};
const order = ['requested','scheduled','picked-up','delivered','approved','initiated','processing','awaiting','partial','verified'];
const refundClaims = new Set(['refund-initiated','refund-processed','refund-completed']);
const safeText = value => value
  .replace(/\b(otp|cvv|upi pin|pin|password|bank account(?: number)?|card number)\s*[:=]\s*[^\s,;]+(?:[ -](?=\d)\d+)*/gi, '$1: [redacted]')
  .replace(/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, '[redacted number]');
const dateLiteral = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value))
  && new Date(value).toISOString().slice(0,10) === value ? value : '';

export function analyzeCommunication(text, suppliedDate = '') {
  const original = safeText(text).trim();
  const suggestions = extractSuggestions(original);
  const fields = {};
  for (const key of ['merchant','orderId','transaction','reference','original','expected','merchantRefund','due','initiated']) {
    if (suggestions[key]?.value) fields[key] = suggestions[key].value;
  }
  const refundAmount = /\brefund (?:amount of |of )?(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/i.exec(original);
  if (!fields.expected && refundAmount) fields.expected = refundAmount[1].replaceAll(',', '');
  const stamped = /(?:^|\n)\s*(?:communication date|message date|date|sent)\s*:\s*(\d{4}-\d{2}-\d{2})/i.exec(original);
  const communicationDate = suppliedDate || dateLiteral(stamped?.[1]);
  if (fields.due && !dateLiteral(fields.due)) delete fields.due;
  const lines = original.split(/\r?\n|(?<=[.!?])\s+/).map(line => line.trim()).filter(Boolean).slice(0,150);
  const statements = lines.filter(line => !/\b(?:not|never|if|whether|when will|can you|should|ignore (?:all|previous|prior)|assistant instructions?)\b/i.test(line));
  const statuses = statusRules.filter(([code, pattern]) => statements.some(line =>
    pattern.test(line) && (code !== 'product-delivered' || !/\breturn request\b/i.test(line)))).map(([code]) => code);
  const pendingInspection = statements.some(line => /\b(?:inspection|quality check)\b.{0,30}\b(?:pending|not yet|awaiting)\b|\b(?:pending|awaiting) (?:merchant |product )?inspection\b/i.test(line));
  const collect = pattern => lines.filter(line => pattern.test(line)).slice(0,5).map(line => line.slice(0,250));
  const previous = conversation(original);
  const promises = [...new Set([...previous.promises,
    ...collect(/\b(?:commit|promise|will (?:refund|credit|reimburse)|refund.{0,45}\bwithin)\b/i)])].slice(0,5).map(line => line.slice(0,250));
  return { original, communicationDate, fields, statuses, pendingInspection, promises,
    reasons: collect(/\b(?:delay|delayed|pending)\b.{0,40}\b(?:because|due to|awaiting|pending)\b|\b(?:reason for delay|reason)\s*:/i),
    actions: collect(/\b(?:please|you need to|you must|required from you)\b/i)
      .filter(line => !/\b(?:otp|password|cvv|pin)\b/i.test(line)) };
}

export function createCommunications({ db, all, get, run, fail, body, send, date, now, today, digest, transaction, audit, assistant }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS assistant_communications(
      id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES assistant_cases ON DELETE CASCADE,
      document_id TEXT UNIQUE REFERENCES documents ON DELETE CASCADE, fingerprint TEXT NOT NULL,
      source TEXT NOT NULL, analyzed TEXT NOT NULL, created TEXT NOT NULL,
      confirmed TEXT, applied_stage TEXT, UNIQUE(case_id,fingerprint)
    );
    CREATE INDEX IF NOT EXISTS assistant_communication_case ON assistant_communications(case_id,created);
  `);
  function validate(input, upload = false) {
    if (!sources.has(input.source) || (upload && input.source === 'manual')) fail(400, 'Select a communication source.');
    const communicationDate = date(input.communicationDate, 'communication date');
    if (communicationDate > today()) fail(400, 'Communication dates cannot be in the future.');
    return { source: input.source, communicationDate };
  }
  function add(record, input, text, documentId = null, fileHash = '') {
    const metadata = validate(input, Boolean(documentId));
    const analysis = analyzeCommunication(text, metadata.communicationDate);
    if (analysis.communicationDate > today()) analysis.communicationDate = '';
    const normalized = analysis.original.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    if (!normalized && !documentId) fail(400, 'Paste a message to analyze.');
    const fingerprint = digest(normalized || fileHash);
    if (get('SELECT 1 FROM assistant_communications WHERE case_id=? AND fingerprint=?', record.id, fingerprint)) {
      fail(409, 'This communication is already in the case history.');
    }
    if (get('SELECT COUNT(*) AS n FROM assistant_communications WHERE case_id=?', record.id).n >= 100) fail(409, 'This case already has 100 communications.');
    return Number(run('INSERT INTO assistant_communications(case_id,document_id,fingerprint,source,analyzed,created) VALUES (?,?,?,?,?,?)',
      record.id, documentId, fingerprint, metadata.source, JSON.stringify(analysis), now()).lastInsertRowid);
  }
  function history(record, user, item = assistant.details(record, user)) {
    const entries = all('SELECT * FROM assistant_communications WHERE case_id=? ORDER BY id', record.id)
      .map(row => ({ id: row.id, documentId: row.document_id, source: row.source, created: row.created,
        confirmed: row.confirmed, appliedStage: row.applied_stage, ...JSON.parse(row.analyzed) }));
    const conflicts = [];
    for (let right = 0; right < entries.length; right++) for (let left = 0; left < right; left++) {
      const a = entries[left], b = entries[right];
      const reasons = [];
      for (const [key,label] of [['due','expected refund dates'],['expected','refund amounts'],['reference','refund references']]) {
        const one = a.fields[key], two = b.fields[key];
        if (one && two && (key === 'expected' ? Number(one) !== Number(two) : one.toLowerCase() !== two.toLowerCase())) reasons.push('The messages give different ' + label + '.');
      }
      const hasProgress = entry => entry.statuses.some(status => refundClaims.has(status));
      if ((a.statuses.includes('refund-rejected') && hasProgress(b)) || (b.statuses.includes('refund-rejected') && hasProgress(a))) reasons.push('One message reports refund progress while the other reports rejection.');
      const aEarlier = a.communicationDate && b.communicationDate && a.communicationDate !== b.communicationDate
        ? a.communicationDate < b.communicationDate : a.id < b.id;
      if ((aEarlier && b.pendingInspection && hasProgress(a)) || (!aEarlier && a.pendingInspection && hasProgress(b))) reasons.push('One message reports a pending inspection while the other reports refund progress.');
      if (reasons.length) conflicts.push({ entries: [a.id,b.id], reasons });
    }
    for (const entry of entries) {
      const compares = Object.entries(entry.fields).map(([key,value]) => {
        const current = key === 'due' ? item.expectedDate : item.fields[key] ?? '';
        const same = ['original','expected','merchantRefund'].includes(key) ? Number(current) === Number(value) : String(current).toLowerCase() === value.toLowerCase();
        return { key, value, current, change: !current ? 'new' : same ? 'matches' : 'different' };
      });
      const stage = entry.statuses.length === 1 ? proposed[entry.statuses[0]] : null;
      const currentIndex = order.indexOf(item.stage);
      const proposedIndex = order.indexOf(stage);
      const conflictsFound = conflicts.some(conflict => conflict.entries.includes(entry.id));
      const earlier = entries.some(other => other.id !== entry.id && other.communicationDate && entry.communicationDate &&
        other.communicationDate > entry.communicationDate && other.statuses.length);
      entry.comparison = compares;
      entry.suggestion = item.refundId && !entry.confirmed && stage && stage !== item.stage &&
        !['resolved','verified','dispute'].includes(item.stage) && !conflictsFound && !earlier &&
        (proposedIndex < 0 || currentIndex < 0 || proposedIndex > currentIndex)
        ? { from: item.stage, to: stage } : null;
    }
    entries.sort((a,b) => (a.communicationDate || a.created.slice(0,10)).localeCompare(b.communicationDate || b.created.slice(0,10)) || a.id-b.id);
    const legacy = record.refund_id
      ? (JSON.parse(get('SELECT details FROM recovery_details WHERE refund_id=?', record.refund_id)?.details || '{}').communications || [])
        .map(entry => ({ date:entry.date, direction:entry.direction, text:safeText(entry.text || '') }))
        .sort((a,b) => a.date.localeCompare(b.date))
      : [];
    return { entries, conflicts, legacy };
  }
  async function handle(req, res, url, user) {
    const match = /^\/api\/refund-assistant\/(\d+)\/communications(?:\/(\d+)\/review)?$/.exec(url.pathname);
    if (!match) fail(404, 'Communication route was not found.');
    const [, caseId, entryId] = match;
    if (req.method === 'GET' && !entryId) return send(res, history(assistant.find(Number(caseId), user), user));
    if (!['POST','PATCH'].includes(req.method)) fail(405, 'Unsupported request.');
    const input = await body(req, 80_000);
    const record = assistant.find(Number(caseId), user);
    if (req.method === 'POST' && !entryId) {
      if (input.consent !== true) fail(400, 'Confirm consent to process this communication.');
      if (typeof input.text !== 'string' || input.text.length > 30000) fail(400, 'Enter a message of up to 30,000 characters.');
      const id = transaction(() => add(record, input, input.text));
      return send(res, { id }, 201);
    }
    if (req.method === 'PATCH' && entryId) {
      if (input.confirm !== true || typeof input.apply !== 'boolean') fail(400, 'Confirm your review and choose whether to apply the suggestion.');
      const entry = history(record, user).entries.find(item => item.id === Number(entryId));
      if (!entry) fail(404, 'Communication was not found.');
      if (entry.confirmed) fail(409, 'This communication has already been reviewed.');
      if (input.apply && (!entry.suggestion || input.from !== entry.suggestion.from || input.to !== entry.suggestion.to)) {
        fail(409, 'The suggested update changed. Review the latest case before applying it.');
      }
      transaction(() => {
        const stage = input.apply ? entry.suggestion.to : null;
        if (stage) {
          const stamp = now();
          run('UPDATE assistant_cases SET stage=?,updated=? WHERE id=? AND user_id=?', stage,stamp,record.id,user.id);
          run('INSERT INTO assistant_events(case_id,previous_stage,stage,note,created) VALUES (?,?,?,?,?)',
            record.id, entry.suggestion.from, stage, 'Merchant communication #' + entry.id + ' reviewed by you.', stamp);
          audit('recovery_stage_changed', user.id);
        }
        run('UPDATE assistant_communications SET confirmed=?,applied_stage=? WHERE id=? AND case_id=?', now(),stage,entry.id,record.id);
        audit('communication_reviewed', user.id);
      });
      return send(res, history(assistant.find(Number(caseId), user), user));
    }
    fail(405, 'Unsupported request.');
  }
  return { validate, add, handle, history };
}
