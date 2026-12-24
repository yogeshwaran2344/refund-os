import { extractSuggestions } from './documents.mjs';

export const recoveryStages = [
  ['requested', 'Return requested', 'Wait for pickup confirmation or the merchant’s return instructions.'],
  ['scheduled', 'Pickup scheduled', 'Keep the pickup confirmation and hand over the item at the agreed time.'],
  ['picked-up', 'Product picked up', 'Upload pickup proof or a courier receipt.'],
  ['delivered', 'Product delivered to merchant', 'Check for the merchant’s inspection or approval.'],
  ['approved', 'Return approved', 'Ask when the merchant expects to initiate the refund.'],
  ['initiated', 'Refund initiated', 'Monitor the original payment account for the credit.'],
  ['processing', 'Refund processing', 'Keep the merchant’s update and check your payment account.'],
  ['awaiting', 'Awaiting bank credit', 'Review a complete statement for the expected refund period.'],
  ['partial', 'Refund partially received', 'Review the remaining balance and check for additional credits.'],
  ['verified', 'Refund verified', 'Keep the evidence and resolve the case when you are ready.'],
  ['follow-up', 'Follow-up required', 'Ask the merchant for a status update and a traceable refund reference.'],
  ['dispute', 'Dispute in progress', 'Record the dispute reference and keep evidence of the latest response.'],
  ['resolved', 'Case resolved', 'No further action is required unless the case needs to be reopened.']
];
const byStage = new Map(recoveryStages.map(stage => [stage[0], stage]));
const requiredFields = [
  ['merchant', 'Which merchant did you buy from?'], ['category', 'What kind of refund is this?'],
  ['product', 'What product or service did you return or cancel?'], ['orderId', 'What is the order ID, if available?'],
  ['original', 'How much did you originally pay?'], ['expected', 'What refund amount can you confirm?'],
  ['paid', 'When did you originally pay?'], ['cancelled', 'When did you request the return or cancellation?'],
  ['method', 'How did you pay?']
];
const optional = new Set(['orderId']);
const cleanKey = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function createRecoveryAssistant(deps) {
  const { db, all, get, run, fail, body, send, field, date, amount, choice, now, today, transaction,
    summary, owned, activity, refundInput, audit, categories, methods } = deps;
  db.exec(`
    CREATE TABLE IF NOT EXISTS assistant_cases (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      refund_id INTEGER UNIQUE REFERENCES refunds ON DELETE CASCADE, details TEXT NOT NULL,
      stage TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS assistant_owner ON assistant_cases(user_id, updated);
    CREATE TABLE IF NOT EXISTS assistant_events (
      id INTEGER PRIMARY KEY, case_id INTEGER NOT NULL REFERENCES assistant_cases ON DELETE CASCADE,
      previous_stage TEXT, stage TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS assistant_evidence (
      document_id TEXT PRIMARY KEY REFERENCES documents ON DELETE CASCADE,
      case_id INTEGER NOT NULL REFERENCES assistant_cases ON DELETE CASCADE, stage TEXT
    );
    CREATE INDEX IF NOT EXISTS assistant_evidence_case ON assistant_evidence(case_id);
    CREATE TRIGGER IF NOT EXISTS clear_deleted_assistant_due BEFORE DELETE ON documents
    BEGIN
      UPDATE refunds SET details=json_set(details,'$.due','') WHERE id IN (
        SELECT refund_id FROM assistant_cases WHERE json_extract(details,'$.dueEvidence')=OLD.id
        AND json_extract(refunds.details,'$.due')=json_extract(details,'$.fields.due')
      );
    END;
  `);

  function find(id, user) {
    const record = get('SELECT * FROM assistant_cases WHERE id=? AND user_id=?', id, user.id);
    if (!record) fail(404, 'Recovery case was not found.');
    return record;
  }

  function documents(record, user) {
    return all(`SELECT d.id,d.name,d.kind,d.extracted,d.created,e.stage
      FROM documents d LEFT JOIN assistant_evidence e ON e.document_id=d.id
      WHERE d.user_id=? AND (e.case_id=? OR (d.refund_id IS NOT NULL AND d.refund_id=?))
      ORDER BY d.created,d.id`, user.id, record.id, record.refund_id)
      .map(doc => ({ ...doc, suggestions: JSON.parse(doc.extracted).suggestions || {}, extracted: undefined }));
  }

  function uploadTarget(input, user) {
    if (input.assistantId === undefined) return null;
    if (input.refundId || !Number.isSafeInteger(input.assistantId) || input.assistantId < 1) fail(400, 'Choose a valid recovery case.');
    const record = find(input.assistantId, user);
    const stage = input.assistantStage || null;
    if (stage && !byStage.has(stage)) fail(400, 'Select a valid evidence milestone.');
    if (documents(record, user).length >= 20) fail(400, 'You can attach up to 20 documents per case.');
    return { record, stage, refund: record.refund_id ? owned(record.refund_id, user) : null };
  }

  function addDocument(target, id) {
    run('INSERT INTO assistant_evidence VALUES (?,?,?)', id, target.record.id, target.stage);
    run('UPDATE assistant_cases SET updated=? WHERE id=?', now(), target.record.id);
  }

  function gaps(values, sources) {
    return requiredFields.filter(([key]) => !values[key] || (key === 'expected' && sources.expected?.type === 'estimated'))
      .filter(([key]) => !optional.has(key) || sources.orderId?.type !== 'unknown')
      .map(([key, question]) => ({ key, question, optional: optional.has(key) }));
  }

  function details(record, user, persist = true) {
    const saved = JSON.parse(record.details);
    const docs = documents(record, user);
    const refundRow = record.refund_id && owned(record.refund_id, user);
    const currentRefund = refundRow && JSON.parse(refundRow.details);
    const fields = { ...saved.fields };
    const sources = { ...saved.sources };
    if (currentRefund) {
      for (const key of ['merchant','category','orderId','original','expected','merchantRefund','paid','cancelled','initiated','method','reference']) {
        const value = ['original','expected','merchantRefund'].includes(key)
          ? currentRefund[key] == null ? '' : String(currentRefund[key] / 100) : currentRefund[key];
        if (String(fields[key] || '') !== String(value || '')) sources[key] = { type: value ? 'user' : 'unknown' };
        fields[key] = value;
      }
    }
    const supportedDue = docs.some(doc => doc.id === saved.dueEvidence) && fields.due
      && (!currentRefund || currentRefund.due === fields.due) ? fields.due : '';
    const item = refundRow && summary(supportedDue ? refundRow : {
      ...refundRow, details: JSON.stringify({ ...currentRefund, due: '' })
    }, user, true, persist && Boolean(supportedDue || !currentRefund.due));
    const stage = record.stage;
    const invalidated = stage === 'verified' && (!item || item.bankReceived < item.expected || item.excess);
    let recommendation = byStage.get(stage)[2];
    if (!item) recommendation = 'Answer the remaining questions and review the details before starting verification.';
    else if (invalidated) recommendation = 'The saved verification no longer has sufficient bank credit evidence. Review the credits and update progress.';
    else if (stage !== 'resolved' && item.excess) recommendation = 'Review possible duplicate or excess credits before counting them.';
    else if (stage !== 'resolved' && item.bankReceived >= item.expected) recommendation = 'Bank credits cover the expected amount. Confirm the verified milestone or resolve the case.';
    else if (stage !== 'resolved' && item.noncashReceived > 0 && item.pending === 0) recommendation = 'Noncash credits are recorded. Review the payment method and evidence before resolving the case.';
    else if (stage !== 'resolved' && item.received > 0) recommendation = 'Review the remaining balance and check for additional credits.';
    else if (supportedDue && supportedDue < today() && ['initiated','processing','awaiting','approved','follow-up'].includes(stage)) {
      recommendation = 'The supported date has passed. Ask the merchant for an update and check a complete statement.';
    }
    return { id: record.id, refundId: record.refund_id, stage: record.refund_id ? stage : null, fields, sources, notes: saved.notes,
      dueEvidence: saved.dueEvidence || '', expectedDate: supportedDue, documents: docs,
      missing: gaps(fields, sources), received: item ? item.received : null, remaining: item ? item.pending : null,
      bankReceived: item ? item.bankReceived : null, needsReview: Boolean(invalidated), recommendation,
      verification: item ? { status: item.status, explanation: item.explanation, coversWindow: item.coversWindow, excess: item.excess } : null,
      textSuggestions: extractSuggestions(saved.notes || ''),
      timeline: [
        { type: 'case', description: 'Recovery intake started', created: record.created },
          ...(currentRefund?.paid ? [{ type:'case', description:'Purchase payment', amount:currentRefund.original, source:'Case details', created:currentRefund.paid }] : []),
          ...(currentRefund?.cancelled ? [{ type:'case', description:'Return or cancellation requested', source:'Case details', created:currentRefund.cancelled }] : []),
          ...(currentRefund?.initiated ? [{ type:'case', description:'Refund initiation reported', amount:currentRefund.merchantRefund,
            source:'Merchant claim · not bank credit', created:currentRefund.initiated }] : []),
          ...(supportedDue ? [{ type:'case', description:'Expected refund date', source:'Merchant evidence · planned', created:supportedDue }] : []),
          ...(item?.candidates || []).filter(credit => credit.counted).map(credit => ({ type:'case',
            description:'Matched bank credit', amount:credit.amount, source:docs.find(doc => doc.id === credit.documentId)?.name || 'Bank statement',
            documentId:credit.documentId, created:credit.date })),
          ...(item?.reminders || []).map(reminder => ({ type:'case', description:reminder.completed ? 'Follow-up reminder completed' : 'Follow-up reminder scheduled',
            source:'Reminder', created:reminder.date })),
        ...all('SELECT previous_stage AS previousStage,stage,note,created FROM assistant_events WHERE case_id=? ORDER BY id', record.id)
          .map(event => ({ ...event, type: 'stage' })),
        ...all('SELECT id,created,confirmed,source,analyzed FROM assistant_communications WHERE case_id=? ORDER BY id', record.id)
          .flatMap(entry => [
            { type:'case',description:'Merchant message #' + entry.id + ' recorded',source:entry.source,recordedAt:entry.created,
              created:JSON.parse(entry.analyzed).communicationDate || entry.created },
            ...(entry.confirmed ? [{ type:'case',description:'Merchant message #' + entry.id + ' reviewed',created:entry.confirmed }] : [])
          ]),
        ...docs.map(doc => ({ type: 'evidence', stage: doc.stage, name: doc.name, documentId: doc.id, created: doc.created })),
        ...(record.refund_id ? all('SELECT description,created FROM activity WHERE refund_id=? ORDER BY id', record.refund_id)
          .map(event => ({ ...event, type: 'case' })) : [])
      ].sort((a,b) => a.created.localeCompare(b.created)) };
  }

  function duplicate(user, record, values) {
    const other = all('SELECT details FROM assistant_cases WHERE user_id=? AND id IS NOT ?', user.id, record?.id ?? null)
      .map(row => JSON.parse(row.details).fields);
    other.push(...all('SELECT details FROM refunds WHERE user_id=? AND id IS NOT ?', user.id, record?.refund_id ?? null)
      .map(row => JSON.parse(row.details)));
    if (other.some(value => cleanKey(values.merchant) && cleanKey(values.merchant) === cleanKey(value.merchant) &&
      (['returnReference','reference'].some(key => cleanKey(values[key]) && cleanKey(values[key]) === cleanKey(value[key])) ||
       (cleanKey(values.orderId) && cleanKey(values.orderId) === cleanKey(value.orderId) &&
        cleanKey(values.product) && cleanKey(values.product) === cleanKey(value.product) &&
        !(values.returnReference && value.returnReference && cleanKey(values.returnReference) !== cleanKey(value.returnReference)))))) {
      fail(409, 'A case already exists with this merchant and return, refund, or order reference. Open that case to continue.');
    }
  }

  function save(input, user, record = null) {
    const previous = record ? details(record, user) : { fields: {}, sources: {}, documents: [], notes: '', dueEvidence: '' };
    const values = { ...previous.fields };
    const sources = { ...previous.sources };
    const docs = previous.documents;
    const incoming = input.fields ?? {};
    if (typeof incoming !== 'object' || Array.isArray(incoming)) fail(400, 'Enter valid refund details.');
    const validators = {
      merchant: value => field(value, 100, 'merchant'), product: value => field(value, 150, 'product or service'),
      category: value => choice(value, categories, 'category'), method: value => choice(value, methods, 'payment method'),
      orderId: value => field(value, 100, 'order ID'), returnReference: value => field(value, 100, 'return reference'),
      reference: value => field(value, 100, 'refund reference'),
      original: value => String(amount(value, 'original amount') / 100),
      expected: value => String(amount(value, 'expected refund') / 100),
      merchantRefund: value => String(amount(value, 'merchant refund amount') / 100),
      paid: value => date(value, 'purchase date'), cancelled: value => date(value, 'return date'),
      initiated: value => date(value, 'refund initiation date'),
      due: value => date(value, 'expected refund date')
    };
    for (const [key, raw] of Object.entries(incoming)) {
      if (!Object.hasOwn(validators, key)) fail(400, 'Unknown refund detail.');
      if (typeof raw !== 'string' && typeof raw !== 'number') fail(400, 'Enter valid refund details.');
      const value = String(raw).trim() ? validators[key](String(raw).trim()) : '';
      const claimed = input.sources?.[key];
      if (claimed?.type === 'confirmed' && !claimed.documentId && (String(previous.fields[key] || '') !== String(value) ||
          !['extracted','confirmed'].includes(previous.sources[key]?.type) || !value)) {
        fail(400, 'Review the original extracted value before confirming it.');
      }
      if (claimed?.type === 'extracted' || (claimed?.type === 'confirmed' && claimed.documentId)) {
        const doc = docs.find(entry => entry.id === claimed.documentId);
        const suggestion = doc?.suggestions[key]?.value;
        if (!value || suggestion == null || validators[key](suggestion) !== value) fail(400, 'Review the original evidence or enter this detail manually.');
        sources[key] = { type: claimed.type, documentId: doc.id };
      } else if (claimed?.type === 'estimated' && ['expected','due'].includes(key) && value) {
        sources[key] = { type: 'estimated' };
      } else if (claimed?.type === 'confirmed') {
        sources[key] = { ...previous.sources[key], type: 'confirmed' };
      } else if (value !== String(previous.fields[key] || '') || !sources[key] || claimed?.type === 'unknown' || claimed?.type === 'user') {
        sources[key] = { type: value ? 'user' : 'unknown' };
      }
      values[key] = value;
    }
    if (input.skipOrderId === true && !values.orderId) sources.orderId = { type: 'unknown' };
    if (values.original && values.expected && Number(values.expected) > Number(values.original)) fail(400, 'The expected refund cannot exceed the original payment.');
    if (values.paid > today() || values.cancelled > today() || (values.paid && values.cancelled && values.cancelled < values.paid) ||
        (values.due && values.cancelled && values.due < values.cancelled)) fail(400, 'Check the order of the purchase, return and expected refund dates.');
    const requestedEvidence = input.dueEvidence ?? previous.dueEvidence;
    const dueDoc = docs.find(doc => doc.id === requestedEvidence);
    if (input.dueEvidence && !dueDoc) fail(404, 'Expected date evidence was not found.');
    const dueEvidence = dueDoc && values.due && sources.due?.type !== 'estimated' &&
      (dueDoc.suggestions.due?.value === values.due || input.confirmDueEvidence === true ||
        (requestedEvidence === previous.dueEvidence && values.due === previous.fields.due)) ? dueDoc.id : '';
    const notes = input.notes === undefined ? previous.notes : field(input.notes, 3000, 'return description');
    const missing = gaps(values, sources);
    const coreMissing = missing.some(gap => !gap.optional);
    const activate = Boolean(record?.refund_id || input.activate === true);
    if (activate && (coreMissing || Object.values(sources).some(source => source.type === 'extracted'))) {
      fail(400, 'Supply the required details and confirm extracted values before starting verification.');
    }
    const confirmed = input.confirm === true;
    if (activate && !record?.refund_id && !confirmed) fail(400, 'Confirm that you requested the return or cancellation.');
    return transaction(() => {
      duplicate(user, record, values);
      let refundId = record?.refund_id;
      const timestamp = now();
      const stage = record?.stage || 'requested';
      if (activate) {
        const original = refundId ? JSON.parse(owned(refundId, user).details) : {};
        const value = refundInput({ ...original, ...values, due: dueEvidence ? values.due : '', description: notes });
        if (refundId) {
          const components = JSON.parse(get('SELECT details FROM recovery_details WHERE refund_id=?', refundId)?.details || '{}').components || [];
          if (components.reduce((sum, item) => sum + item.paid, 0) > value.original ||
              components.reduce((sum, item) => sum + item.expected, 0) > value.expected) fail(400, 'Reduce the split payment amounts before lowering case totals.');
          run('UPDATE refunds SET details=?,updated=? WHERE id=? AND user_id=?', JSON.stringify(value), timestamp, refundId, user.id);
        } else {
          refundId = Number(run('INSERT INTO refunds(user_id,details,created,updated) VALUES (?,?,?,?)',
            user.id, JSON.stringify(value), timestamp, timestamp).lastInsertRowid);
          activity(refundId, 'Refund case started from the recovery assistant');
          audit('refund_created', user.id);
          if (record) run(`UPDATE documents SET refund_id=? WHERE user_id=? AND refund_id IS NULL
            AND id IN (SELECT document_id FROM assistant_evidence WHERE case_id=?)`, refundId, user.id, record.id);
        }
      }
      const serialized = JSON.stringify({ fields: values, sources, notes, dueEvidence });
      const caseId = record?.id ?? Number(run('INSERT INTO assistant_cases(user_id,refund_id,details,stage,created,updated) VALUES (?,?,?,?,?,?)',
        user.id, refundId ?? null, serialized, stage, timestamp, timestamp).lastInsertRowid);
      if (record) {
        run('UPDATE assistant_cases SET refund_id=?,details=?,updated=? WHERE id=? AND user_id=?', refundId ?? null, serialized, timestamp, caseId, user.id);
        if (record.refund_id && serialized !== record.details) activity(record.refund_id, 'Recovery case details updated');
      }
      if (activate && !record?.refund_id) run('INSERT INTO assistant_events(case_id,stage,note,created) VALUES (?,?,?,?)',
        caseId, stage, 'Return or cancellation request confirmed by you.', timestamp);
      return caseId;
    });
  }

  async function handle(req, res, url, user) {
    if (url.pathname === '/api/refund-assistant/adopt' && req.method === 'POST') {
      const input = await body(req, 1024);
      if (!Number.isSafeInteger(input.refundId) || input.confirm !== true) fail(400, 'Choose your case and confirm the return or cancellation was requested.');
      const row = owned(input.refundId, user);
      const caseId = transaction(() => {
        const existing = get('SELECT id FROM assistant_cases WHERE refund_id=? AND user_id=?', row.id, user.id);
        if (existing) return existing.id;
        const original = JSON.parse(row.details);
        const fields = Object.fromEntries(['merchant','category','orderId','original','expected','paid','cancelled','method','reference'].map(key =>
          [key, ['original','expected'].includes(key) ? String(original[key] / 100) : original[key]]));
        const sources = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { type: value ? 'user' : 'unknown' }]));
        const legacyStages = { 'Closed':'resolved', 'Refund Initiated':'initiated', 'Return/Cancellation Approved':'approved',
          'Refund Processing':'processing','Awaiting Bank Credit':'awaiting', 'Follow-up Required':'follow-up', 'Dispute in Progress':'dispute' };
        const stage = legacyStages[original.stage] || 'requested';
        const created = now();
        const id = Number(run('INSERT INTO assistant_cases(user_id,refund_id,details,stage,created,updated) VALUES (?,?,?,?,?,?)',
          user.id,row.id,JSON.stringify({ fields, sources, notes:original.description || '', dueEvidence:'' }),stage,created,created).lastInsertRowid);
        run('INSERT INTO assistant_events(case_id,stage,note,created) VALUES (?,?,?,?)', id,stage,'Existing case linked by you.',created);
        audit('recovery_case_linked',user.id);
        return id;
      });
      return send(res, { id: caseId }, 201);
    }
    const match = /^\/api\/refund-assistant(?:\/(\d+)(\/progress)?)?$/.exec(url.pathname);
    if (!match) fail(404, 'Recovery route was not found.');
    const [, id, progress] = match;
    if (!id && req.method === 'GET') {
      const records = all('SELECT * FROM assistant_cases WHERE user_id=? ORDER BY updated DESC,id DESC', user.id);
      const cases = records.map(row => {
        const item = details(row, user);
        const { documents, timeline, ...overview } = item;
        return overview;
      });
      const existing = all(`SELECT r.id,json_extract(r.details,'$.merchant') AS merchant FROM refunds r
        WHERE r.user_id=? AND NOT EXISTS (SELECT 1 FROM assistant_cases c WHERE c.refund_id=r.id)
        ORDER BY r.updated DESC,r.id DESC`, user.id);
      return send(res, { stages: recoveryStages.map(([key, label]) => ({ key,label })), cases, existing });
    }
    if (!id && req.method === 'POST') {
      const caseId = save(await body(req, 16000), user);
      return send(res, details(find(caseId, user), user), 201);
    }
    if (id && !progress && req.method === 'GET') return send(res, details(find(Number(id), user), user));
    if (id && req.method === 'PATCH') {
      const input = await body(req, 16000);
      const row = find(Number(id), user);
      if (!progress) return send(res, details(find(save(input, user, row), user), user));
      if (!row.refund_id) fail(409, 'Complete the case details before updating progress.');
      if (!byStage.has(input.stage) || input.confirm !== true) fail(400, 'Choose a milestone and confirm it.');
      const item = details(row, user);
      if (input.stage === 'partial' && !(item.received > 0 && item.remaining > 0)) fail(409, 'Record and verify a partial credit first.');
      if (input.stage === 'verified' && !(item.bankReceived > 0 && item.remaining === 0 && !item.verification.excess &&
        item.bankReceived >= Math.round(Number(item.fields.expected) * 100))) fail(409, 'Bank credit evidence must cover the expected refund.');
      if (input.stage !== row.stage) transaction(() => {
        const note = field(input.note, 1000, 'progress note');
        const timestamp = now();
        run('UPDATE assistant_cases SET stage=?,updated=? WHERE id=? AND user_id=?', input.stage, timestamp, row.id, user.id);
        run('INSERT INTO assistant_events(case_id,previous_stage,stage,note,created) VALUES (?,?,?,?,?)', row.id, row.stage, input.stage, note, timestamp);
        if (input.stage === 'resolved' || row.stage === 'resolved') {
          const normal = owned(row.refund_id, user);
          const refund = JSON.parse(normal.details);
          refund.stage = input.stage === 'resolved' ? 'Closed' : 'Submitted';
          run('UPDATE refunds SET details=?,updated=? WHERE id=? AND user_id=?', JSON.stringify(refund), timestamp, row.refund_id, user.id);
          if (input.stage === 'resolved') audit('refund_closed', user.id);
        }
        audit('recovery_stage_changed', user.id);
      });
      return send(res, details(find(row.id, user), user));
    }
    fail(405, 'Unsupported request.');
  }
  function dashboard(user) {
    const recoveries = all('SELECT * FROM assistant_cases WHERE user_id=? ORDER BY updated DESC,id DESC',user.id);
    const refunds = all('SELECT * FROM refunds WHERE user_id=? ORDER BY updated DESC,id DESC',user.id);
    const linked = new Map(recoveries.filter(row => row.refund_id).map(row => [row.refund_id,row]));
    const cases = [];
    const updates = [];
    for (const row of refunds) {
      const recovery = linked.get(row.id);
      const item = summary(row,user,false,false);
      const view = recovery && details(recovery,user,false);
      const status = item.status;
      const verified = !item.excess && item.pending === 0 && item.bankReceived >= item.expected;
      const closed = recovery?.stage === 'resolved' || item.stage === 'Closed';
      const href = recovery ? 'refund-assistant/' + recovery.id : 'case/' + row.id;
      const due = item.reminders.some(reminder => !reminder.completed && reminder.date <= today());
        cases.push({ href, merchant:item.merchant, orderId:item.orderId || '', expected:item.expected,
          received:item.bankReceived, recommendation:view?.recommendation || item.action, status:view?.needsReview ? 'Verification needs review' :
        status === 'Refund Verified' && !verified ? 'Noncash credit recorded' : status,
          pending:Math.max(0,item.expected - item.bankReceived), verified, closed, attention:!closed && !verified && (due || view?.needsReview ||
          ['Partially Refunded','Discrepancy Detected','Follow-up Required','Dispute in Progress'].includes(status)) });
      const history = view ? view.timeline : all('SELECT description,created FROM activity WHERE refund_id=? ORDER BY id',row.id);
      for (const event of history.filter(entry => entry.recordedAt).concat(history.slice(-8))) {
        updates.push({ href, merchant:item.merchant, created:event.recordedAt || event.created, description:event.type === 'stage'
          ? 'Milestone recorded: ' + byStage.get(event.stage)?.[1]
          : event.type === 'evidence' ? 'Evidence attached' : event.description });
      }
    }
    for (const row of recoveries.filter(record => !record.refund_id)) {
      const item = details(row,user,false);
      const href = 'refund-assistant/' + row.id;
      const merchant = item.fields.merchant || 'Recovery draft';
        cases.push({ href, merchant, orderId:item.fields.orderId || '', expected:null, received:null,
          recommendation:item.recommendation, status:'Draft', pending:null, closed:false, verified:false, attention:true });
      updates.push({ href, merchant, created:row.updated, description:'Recovery draft updated' });
      for (const event of item.timeline.filter(entry => entry.type === 'case' && entry.description.startsWith('Merchant message')).slice(-8)) {
        updates.push({ href, merchant, created:event.created, description:event.description });
      }
    }
    const unique = [...new Map(updates.map(event => [JSON.stringify([event.href,event.created,event.description]),event])).values()]
      .sort((a,b) => b.created.localeCompare(a.created));
    const latest = new Map();
    for (const event of unique) if (!latest.has(event.href)) latest.set(event.href,event.created);
    cases.sort((a,b) => (latest.get(b.href) || '').localeCompare(latest.get(a.href) || ''));
    return { cases, updates:unique };
  }

  const linkedId = (refundId, user) => get('SELECT id FROM assistant_cases WHERE refund_id=? AND user_id=?', refundId, user.id)?.id ?? null;
  return { handle, uploadTarget, addDocument, find, details, linkedId, dashboard };
}
