import { analyse, channels, shift } from './intelligence.mjs';
import { isNoncash, componentCreditIds } from './verification.mjs';

export function migrateIntelligence(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY);
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS recovery_details(refund_id INTEGER PRIMARY KEY REFERENCES refunds ON DELETE CASCADE, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS opportunities(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      details TEXT NOT NULL, created TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS opportunities_owner ON opportunities(user_id, resolved);
    CREATE TABLE IF NOT EXISTS community_consent(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS households(id INTEGER PRIMARY KEY, name TEXT NOT NULL, owner INTEGER NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS household_members(household INTEGER NOT NULL REFERENCES households ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, role TEXT NOT NULL, sharing INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(household, user_id));
    CREATE INDEX IF NOT EXISTS household_member_owner ON household_members(user_id);
    CREATE TABLE IF NOT EXISTS household_invites(token TEXT PRIMARY KEY, household INTEGER NOT NULL REFERENCES households ON DELETE CASCADE,
      email TEXT NOT NULL, role TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS recovery_audit(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      action TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS household_cases(household INTEGER NOT NULL REFERENCES households ON DELETE CASCADE,
      refund_id INTEGER NOT NULL REFERENCES refunds ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      PRIMARY KEY(household,refund_id), FOREIGN KEY(household,user_id) REFERENCES household_members(household,user_id) ON DELETE CASCADE);
    INSERT OR IGNORE INTO schema_migrations VALUES (1);
    INSERT OR IGNORE INTO schema_migrations VALUES (2);
    COMMIT;
  `);
}

export const emptyDetails = () => ({ policy: '', communications: [], components: [], calculator: null, fx: null, subscription: null });
export function intelligenceService(deps) {
  const { all, get, run, fail, body, send, field, date, amount, choice, now, today, transaction, summary, owned,
    activity, refundInput, random, digest, attachment, createPdf, money, demoEvidence } = deps;
  const serialize = JSON.stringify;
  const parse = JSON.parse;
  const audit = (user, action) => run('INSERT INTO recovery_audit(user_id,action,created) VALUES (?,?,?)', user.id, action, now());
  const read = id => ({ ...emptyDetails(), ...parse(get('SELECT details FROM recovery_details WHERE refund_id=?', id)?.details || '{}') });
  const visibleDetails = id => { const { fx, ...visible } = read(id); return visible; };
  const documents = user => all('SELECT * FROM documents WHERE user_id=? ORDER BY created DESC', user.id).map(doc => ({ ...doc, extracted: parse(doc.extracted) }));
  const getCases = user => all('SELECT * FROM refunds WHERE user_id=? ORDER BY created DESC', user.id).map(row => summary(row, user, true));
  const compare = item => analyse(item, read(item.id), today());
  const value = (input, label, scale = 100) => {
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(String(input ?? 0)) || (scale === 1 && Number(input ?? 0) % 1)) fail(400, `Enter a valid ${label}.`);
    return Math.round(Number(input ?? 0) * scale);
  };
  const checkedDate = (input, label) => {
    const result = date(input, label, true);
    if (result > today()) fail(400, `${label} cannot be in the future.`);
    return result;
  };
  const attached = (item, id, kind) => {
    const match = item.documents.find(doc => doc.id === id && (!kind || doc.kind === kind));
    if (!match) fail(400, 'Choose an attached evidence file of the required type.');
    return match;
  };
  const isChecked = value => value === true || value === 'on';
  function save(item, section, action, input) {
    const details = read(item.id);
    if (section === 'policy') details.policy = field(input.text, 12000, 'policy text');
    else if (section === 'calculator') {
      details.calculator = Object.fromEntries(['price','discount','coupon','cancellation','shipping','other'].map(key => [key, value(input[key] || 0, key)]));
      if (!details.calculator.price) fail(400, 'Enter the original price.');
      details.calculator.override = input.override === '' || input.override === undefined ? null : value(input.override, 'manual expected amount');
      details.calculator.note = field(input.note, 800, 'manual correction note');
      if (details.calculator.override !== null && !details.calculator.note) fail(400, 'Explain why you are correcting the calculated refund.');
    } else if (section === 'communications') {
      if (action === 'remove') details.communications = details.communications.filter(entry => entry.id !== input.id);
      else {
        if (details.communications.length >= 100) fail(400, 'This case already has 100 communication entries.');
        const source = input.document ? attached(item, input.document, 'Support conversation') : null;
        const text = field(input.text || source?.extracted.text, 30000, 'conversation text', true);
        details.communications.push({ id: random(), text, date: checkedDate(input.date, 'Communication date'),
          direction: choice(input.direction, ['Received','Sent','Draft'], 'communication direction'), document: source?.id || null });
      }
    } else if (section === 'components') {
      const existing = input.id ? details.components.find(entry => entry.id === input.id) : null;
      if (input.id && !existing) fail(404, 'Payment component was not found.');
      if (action === 'remove') details.components = details.components.filter(entry => entry.id !== input.id);
      else {
        const others = details.components.filter(entry => entry !== existing);
        if (others.length >= 30) fail(400, 'This case already has 30 payment components.');
        const method = choice(input.method, channels, 'payment method');
        const expected = value(input.expected, 'component expected amount');
        const paid = amount(input.paid, 'component original amount');
        if (expected > paid || others.reduce((sum, item) => sum + item.paid, paid) > item.original ||
            others.reduce((sum, item) => sum + item.expected, expected) > item.expected) fail(400, 'Component amounts exceed the original payment or expected refund.');
        const noncash = isNoncash(method);
        const received = noncash ? value(input.received || 0, 'received credit') : 0;
        const creditIds = noncash ? [] : Array.isArray(input.creditIds) ? [...new Set(input.creditIds.map(Number))] :
          input.creditId ? [Number(input.creditId)] : [];
        const allocated = others.flatMap(componentCreditIds);
        if (creditIds.some(id => !item.candidates.some(credit => credit.id === id && credit.counted) ||
          allocated.includes(id))) fail(400, 'Select accepted credits that are not allocated to another component.');
        const source = noncash && input.document ? attached(item, input.document, 'Noncash credit evidence') : null;
        if (source && others.some(component => component.document === source.id)) fail(400, 'Use a separate evidence record for each noncash component.');
        const confirmed = noncash && isChecked(input.confirmed);
        const creditDate = noncash && input.creditDate ? checkedDate(input.creditDate, 'Noncash credit date') : null;
        if (confirmed && (!source || !received || !creditDate)) fail(400, 'Confirm a noncash credit only after selecting evidence, an amount and the credit date.');
        if (creditDate && creditDate < item.paid) fail(400, 'The noncash credit date cannot be before the payment date.');
        const component = { id: existing?.id || random(), method, expected, paid, creditIds, received, creditDate, document: source?.id || null, confirmed };
        details.components = existing ? details.components.map(entry => entry === existing ? component : entry) : [...others, component];
      }
    } else if (section === 'subscription') {
      if (action === 'configure') details.subscription = { cancelled: checkedDate(input.cancelled, 'Cancellation date'),
        promised: value(input.promised || 0, 'promised refund'), due: date(input.due, 'expected date'), charges: details.subscription?.charges || [] };
      else {
        if (!details.subscription) fail(400, 'Record your subscription cancellation first.');
        if (action === 'dismiss') details.subscription.charges = details.subscription.charges.map(charge => charge.id === input.id ? { ...charge, dismissed: true } : charge);
        else {
          const doc = attached(item, input.document, 'Bank statement');
          const day = checkedDate(input.date, 'Charge date');
          const reference = field(input.reference, 120, 'charge reference', true);
          if (doc.coverageStart && (day < doc.coverageStart || day > doc.coverageEnd)) fail(400, 'The charge date is outside the statement range.');
          if (details.subscription.charges.some(charge => charge.reference.toLowerCase() === reference.toLowerCase())) fail(409, 'This charge reference is already recorded.');
          details.subscription.charges.push({ id: random(), document: doc.id, date: day, amount: amount(input.amount, 'debit amount'), reference, dismissed: false });
        }
      }
    } else fail(404, 'Recovery tool was not found.');
    run('INSERT INTO recovery_details VALUES (?,?) ON CONFLICT(refund_id) DO UPDATE SET details=excluded.details', item.id, serialize(details));
    activity(item.id, 'Recovery information updated: ' + section);
    return details;
  }

  function supportDraft(item, user, variant) {
    const details = read(item.id);
    const pilotMessages = all(`SELECT m.analyzed,m.confirmed,m.created FROM assistant_communications m
      JOIN assistant_cases c ON c.id=m.case_id WHERE c.refund_id=? AND c.user_id=? AND m.confirmed IS NOT NULL`, item.id, user.id)
      .map(row => {
        const message = parse(row.analyzed);
        return { text: message.original, date: message.communicationDate || row.created.slice(0,10) };
      });
    const incoming = [...details.communications.filter(entry => entry.direction === 'Received'), ...pilotMessages]
      .filter(entry => entry.text).sort((a,b) => b.date.localeCompare(a.date))[0];
    const previous = item.complaints[0];
    const closings = {
      Polite: 'Could you please confirm the refund status and share a reference I can trace?',
      Firm: 'Please provide a written update, a traceable refund reference, and a date for resolving the outstanding amount.',
      Escalation: 'Please escalate this case to the payments or complaints team and confirm the escalation reference and next steps in writing.'
    };
    return [
      `Subject: Refund follow-up for ${item.merchant}`, '', 'Hello,', '',
      `I am following up on my ${item.paid} payment${item.orderId ? ' for order ' + item.orderId : ''}. I expected ${money(item.expected)}; the accepted credits recorded so far total ${money(item.received)} (${money(item.bankReceived)} bank, ${money(item.noncashReceived)} noncash). The outstanding balance is ${money(item.pending)}.`,
      previous ? 'My last saved complaint was dated ' + previous.updated.slice(0,10) + '. Relevant excerpt: “' + previous.content.slice(0, 360).trim() + '”' : '',
      incoming ? 'Your response on ' + incoming.date + ' said: “' + incoming.text.slice(0, 360).trim() + '”' : '',
      item.reference ? 'Refund reference: ' + item.reference : '',
      closings[variant], '', 'Regards,', user.name
    ].filter((line,index,array) => line || array[index - 1]).join('\n');
  }

  function report(user) {
    const items = getCases(user);
    const total = key => money(items.reduce((sum, item) => sum + item[key], 0));
    const months = [...new Set(items.flatMap(item => [item.created.slice(0,7), ...Object.keys(item.creditMonths)]))].sort();
    const header = [user.demo ? 'Illustrative demo workspace' : user.name, '',
      `Requests: ${items.length} | Verified: ${items.filter(item => item.status === 'Refund Verified').length} | Partial: ${items.filter(item => item.status === 'Partially Refunded').length}`,
      `Discrepancies: ${items.filter(item => item.status === 'Discrepancy Detected').length} | Expected: ${total('expected')} | Received: ${total('received')} | Pending: ${total('pending')}`,
      `Cash and bank credits: ${total('bankReceived')} | Noncash credits: ${total('noncashReceived')}`,
      '', 'Monthly recovery trends (requests opened / accepted credits in month)'];
    for (const month of months) header.push(`${month}: ${items.filter(item => item.created.startsWith(month)).length} cases / ${money(items.reduce((sum,item) => sum + (item.creditMonths[month] || 0), 0))}`);
    for (const item of items) {
      const advanced = compare(item);
      const journey = all(`SELECT e.stage,e.note,e.created FROM assistant_events e JOIN assistant_cases c ON c.id=e.case_id
        WHERE c.refund_id=? AND c.user_id=? ORDER BY e.id`, item.id, user.id);
      header.push('', item.merchant + ' | ' + item.status, `Payment: ${item.paid} | Return/cancellation: ${item.cancelled || 'Unknown'} | Initiation: ${item.initiated || 'Unknown'} | Verified: ${item.completionDate || 'Open'}`,
        `Expected: ${money(item.expected)} | Received: ${money(item.received)} | Pending: ${money(item.pending)}`,
        `Bank credits: ${money(item.bankReceived)} | Noncash credits: ${money(item.noncashReceived)}`,
        ...(item.split?.components || []).flatMap(component => [
          `${component.method}: Expected ${money(component.expected)} | Received ${money(component.received)} | Pending ${money(component.pending)}`,
          `  ${component.result}${component.recordedDate ? ' | ' + component.recordedDate : ''}`
        ]),
        ...item.documents.map(doc => `Evidence: ${doc.name} [${doc.kind}] added ${doc.created.slice(0,10)}`),
        ...journey.map(event => event.created.slice(0,10) + ' · Recovery milestone: ' + event.stage + (event.note ? ' · ' + event.note : '')),
        ...advanced.returnTimeline.map(event => `${event.date}: ${event.title} (${event.name})`),
        ...advanced.communications.map(entry => `${entry.date}: Communication ${entry.direction.toLowerCase()}`),
        ...item.activity.map(entry => entry.created.slice(0, 10) + ': ' + entry.description));
    }
    return createPdf('Refund recovery report', header.join('\n'));
  }

  async function handle(req, res, url, user) {
    const path = url.pathname.slice('/api/recovery'.length);
    const method = req.method;
    const itemRoute = /^\/case\/(\d+)(?:\/([a-z-]+))?$/.exec(path);
    if (itemRoute) {
      const row = owned(Number(itemRoute[1]), user);
      const item = summary(row, user, true);
      const tool = itemRoute[2];
      if (tool === 'fx') fail(410, 'Multi-currency tracking has been retired.');
      if (!tool && method === 'GET') return send(res, { item, details: visibleDetails(item.id), analysis: compare(item) });
      if (tool === 'chargeback' && method === 'GET') {
        const output = [user.demo ? 'Illustrative demo workspace' : user.name, '', item.merchant, `Payment: ${item.paid} | ${item.method} | ${money(item.original)}`,
          'Payment reference: ' + (item.transaction || 'Unrecorded'), 'Order: ' + (item.orderId || 'Unrecorded'),
          'Refund reference: ' + (item.reference || 'Unrecorded'), 'Return/cancellation: ' + (item.cancelled || 'Unrecorded'), 'Refund initiated: ' + (item.initiated || 'Unrecorded'),
          `Expected: ${money(item.expected)} | Recorded bank credits: ${money(item.bankReceived)} | Noncash credits: ${money(item.noncashReceived)}`,
          `Pending: ${money(item.pending)}`, '',
          'Check eligibility and filing deadlines with your issuing bank and the applicable card-network rules.', '',
          ...item.documents.map(doc => `Evidence: ${doc.name} (${doc.kind})`),
          ...read(item.id).communications.map(entry => `${entry.date} - ${entry.direction}: ${entry.text.slice(0, 1200)}`)
        ].join('\n');
        return attachment(res, createPdf('Card dispute evidence summary', output), 'refundos-card-dispute.pdf');
      }
      if (tool === 'follow-up' && method === 'POST') {
        const input = await body(req);
        return send(res, { text: supportDraft(item, user, choice(input.variant, ['Polite','Firm','Escalation'], 'message style')) });
      }
      if (tool && method === 'PUT') {
        const input = await body(req);
        transaction(() => save(item, tool, input.action, input));
        const updated = summary(owned(item.id, user), user, true);
        return send(res, { item: updated, details: visibleDetails(item.id), analysis: compare(updated) });
      }
    }
    if (path === '/vault' && method === 'GET') {
      if (url.searchParams.get('unassigned') === '1') return send(res, all(`SELECT d.id,d.name,d.kind FROM documents d
        WHERE d.user_id=? AND d.refund_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM assistant_evidence a WHERE a.document_id=d.id) ORDER BY d.created DESC`,user.id));
      return send(res, documents(user).map(doc => ({ ...doc, merchant: doc.refund_id ? parse(owned(doc.refund_id,user).details).merchant : null })));
    }
    if (path === '/report' && method === 'GET') return attachment(res, report(user), 'refundos-recovery-report.pdf');
    if (/^\/(?:dashboard|opportunities|community|household)(?:\/|$)/.test(path)) fail(410, 'This standalone feature has been retired.');
    fail(404, 'Recovery route was not found.');
  }

  function seedDemo(user) {
    if (!user.demo || get("SELECT id FROM recovery_audit WHERE user_id=? AND action='Demo recovery examples added'", user.id)) return;
    const items = getCases(user);
    transaction(() => {
      if (get("SELECT id FROM recovery_audit WHERE user_id=? AND action='Demo recovery examples added'", user.id)) return;
      const style = items.find(item => item.merchant === 'StyleStreet' && item.description.startsWith('Illustrative'));
      const stream = items.find(item => item.merchant === 'StreamPlus' && item.description.startsWith('Illustrative'));
      if (style) {
        const example = { ...emptyDetails(), policy: 'Returns are accepted within 30 calendar days after purchase. Refunds appear in 3 to 7 business days after initiation. Refunds are sent to the original payment method.',
          calculator: { price: 550000, discount: 50000, coupon: 0, cancellation: 0, shipping: 0, other: 0, override: null, note: '' },
          components: [{ id: random(), method: 'UPI', expected: 400000, paid: 400000, creditId: style.candidates[0]?.id, received: 0, document: null, confirmed: false },
            { id: random(), method: 'Gift card', expected: 100000, paid: 100000, creditId: null, received: 0, document: null, confirmed: false }],
          communications: [{ id: random(), text: 'Your refund will be credited within 7 business days. Refund reference: DEMO-RFD-101', date: style.initiated, direction: 'Received', document: null }] };
        run('INSERT OR IGNORE INTO recovery_details VALUES (?,?)', style.id, serialize(example));
        demoEvidence(user, style.id, 'Courier receipt', 'Illustrative return tracking.pdf',
          'Pickup date: ' + shift(style.initiated, -3) + '\nDelivered: ' + shift(style.initiated, -1));
      }
      if (stream) {
        const date = shift(stream.cancelled, 4);
        const document = demoEvidence(user, stream.id, 'Bank statement', 'Illustrative subscription debit.pdf',
          date + ' StreamPlus Debit INR 299 Reference: DEMO-DEBIT-42');
        run('INSERT OR IGNORE INTO recovery_details VALUES (?,?)', stream.id, serialize({
          ...emptyDetails(), subscription: { cancelled: stream.cancelled, promised: stream.expected, due: stream.due,
            charges: [{ id: random(), date, document, amount: 29900, reference: 'DEMO-DEBIT-42', dismissed: false }] }
        }));
      }
      audit(user, 'Demo recovery examples added');
    });
  }
  return { handle, seedDemo };
}
