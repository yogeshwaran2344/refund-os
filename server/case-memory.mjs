import { recoveryStages } from './refund-assistant.mjs';

const stages = new Map(recoveryStages.map(([key,label]) => [key,label]));
const source = (label, section) => ({ label, section });
const mask = value => value ? 'ending ' + String(value).slice(-4) : 'not recorded';
const statusLabel = value => value.replaceAll('-', ' ').replace(/^./, first => first.toUpperCase());

export function createCaseMemory({ all, body, send, fail, assistant, communications, money }) {
  function dashboard(user) {
    const snapshot = assistant.dashboard(user);
    const active = snapshot.cases.filter(item => !item.closed && !item.verified);
    const attention = active.filter(item => item.attention);
    const sum = (items, key) => items.reduce((total,item) => total + (item[key] ?? 0),0);
    return { cases:snapshot.cases, active, verifiedCount: snapshot.cases.filter(item => item.verified).length,
      expected:sum(snapshot.cases,'expected'), received:sum(snapshot.cases,'received'),
      awaiting:sum(snapshot.cases,'pending'), attention,
      updates: snapshot.updates.slice(0,8) };
  }

  function answer(item, history, question) {
    const q = question.toLowerCase();
    const fields = item.fields;
    const status = stages.get(item.stage) || 'Draft';
    const expected = fields.expected ? Math.round(Number(fields.expected) * 100) : null;
    const verified = Boolean(item.verification &&
      !item.verification.excess && item.remaining === 0 && expected > 0 && item.bankReceived >= expected);
    const latest = history.entries.at(-1);
    const statusLine = item.needsReview ? 'A previously recorded milestone needs review because its credit evidence changed.' :
      'The recorded milestone is ' + status + '.';
    const remaining = item.remaining == null ? 'The remaining amount is unknown until verification is set up.' :
      money(item.remaining) + ' remains unverified.';
    if (/\b(when|date)\b/.test(q) && /\b(initiat\w*|issued|started)\b/.test(q)) {
      return { answer:fields.initiated
        ? 'The recorded refund initiation date is ' + fields.initiated + '. This does not establish bank receipt.'
        : 'No refund initiation date is recorded in this case.',
        sources:[source('Case details','case-details')] };
    }
    if (/\b(summar\w*|overview)\b/.test(q)) {
      return { answer:(fields.merchant ? 'Merchant: ' + fields.merchant + '. ' : 'Merchant is unknown. ') +
        (expected == null ? 'Expected amount is unknown. ' : 'Expected refund: ' + money(expected) + '. ') +
        (item.bankReceived == null ? 'Bank verification has not started. ' : 'Matched bank credits: ' + money(item.bankReceived) + '. ') +
        remaining + ' ' + item.recommendation,
        sources:[source('Case summary','case-summary')] };
    }
    if (/\b(why|reason)\b/.test(q) && /\b(pending|unverified|partial\w*|credit|refund)\b/.test(q)) {
      return { answer:(item.verification?.explanation || 'Verification has not started.') + ' ' + remaining,
        sources:[source('Actual Refund Verification','verification')] };
    }
    if (/\b(missing|need|additional)\b/.test(q) && /\b(evidence|document\w*|proof|statement\w*)\b/.test(q)) {
      return { answer:'Case evidence: ' + (item.documents.length ? item.documents.map(doc => doc.kind).join(', ') : 'none attached') +
        '. ' + (item.documents.some(doc => doc.kind === 'Bank statement')
          ? 'Review the statement period and recorded credits.' : 'A relevant bank statement is needed to verify bank receipt.'),
        sources:[source('Evidence Management','evidence')] };
    }
    if (/\b(contradict\w*|conflict\w*|inconsistent|disagree\w*)\b/.test(q)) {
      return history.conflicts.length
        ? { answer: history.conflicts.slice(-3).map(conflict => 'Messages #' + conflict.entries.join(' and #') + ': ' + conflict.reasons.join(' ')).join(' ') +
          ' Review the original messages before deciding which applies.', sources:[source('Communication Intelligence','communications')] }
        : { answer:'The saved messages have no flagged contradictions. Review the originals for ambiguities the checks may miss.',
          sources:[source('Communication Intelligence','communications')] };
    }
    if (/\b(when|deadline|arrival|eta|expected date|due date|overdue|delay\w*)\b/.test(q) &&
        !/\b(last|latest|message|pickup|deliver\w*|paid|credited|received)\b/.test(q)) {
      return { answer:item.expectedDate
        ? 'The evidence-backed expected refund date is ' + item.expectedDate + '. It is a deadline to monitor. Receipt still depends on matched credits.'
        : 'This case has no evidence-backed expected refund date. Ask the merchant for a date or attach a confirmation.',
      sources:[source('Intelligent Refund Journey','journey')] };
    }
    if (/\b(merchant|seller|store)\b/.test(q) && /\b(who|which|name)\b/.test(q)) {
      return { answer:fields.merchant ? 'The case records ' + fields.merchant + ' as the merchant.' : 'The merchant is unknown.',
        sources:[source('Case details','case-details')] };
    }
    if (/\b(reference|order id|order number)\b/.test(q) && !/\b(message|latest|last)\b/.test(q)) {
      return { answer:'Order ID: ' + mask(fields.orderId) + '. Return reference: ' + mask(fields.returnReference) +
        '. Refund reference: ' + mask(fields.reference) + '.', sources:[source('Case details','case-details')] };
    }
    if (/\b(missing|no credit|never received)\b/.test(q)) {
      const evidence = item.verification?.coversWindow
        ? 'The recorded statement coverage includes the expected period. Review the complete statement before following up.'
        : 'The recorded evidence does not cover the full expected refund period.';
      return { answer: verified ? 'Verified bank credits cover the expected refund.' :
        (item.bankReceived == null ? 'Bank verification has not started.' : money(item.bankReceived) + ' in verified bank credits is recorded.') +
        ' ' + remaining + ' ' + evidence,
        sources:[source(item.refundId ? 'Actual Refund Verification' : 'Case details',item.refundId ? 'verification' : 'case-details')] };
    }
    if (/\b(how much|amount|balance|partial\w*|paid|received|credited|money|bank credit|duplicate)\b/.test(q) &&
        !/\b(merchant say|last message|latest message)\b/.test(q)) {
      const expectedLine = expected == null ? 'The expected amount is unknown.' :
        'The ' + (item.sources.expected?.type === 'estimated' ? 'estimated' : 'expected') + ' refund is ' + money(expected) + '.';
      const actual = item.bankReceived == null ? 'Bank verification has not started.' :
        'The case has ' + money(item.bankReceived) + ' in verified bank credits.' +
        (item.received > item.bankReceived ? ' An additional ' + money(item.received - item.bankReceived) + ' is recorded as noncash credit.' : '');
      const alert = item.verification?.excess ? ' Possible duplicate or excess credits need review.' : '';
      return { answer: [expectedLine,actual,remaining].join(' ') + alert,
        sources:[source(item.refundId ? 'Actual Refund Verification' : 'Case details',item.refundId ? 'verification' : 'case-details')] };
    }
    if (/\b(recover\w*|verif\w*|settled|resolved|success\w*|closed|complete|arrived|refunded|come through)\b/.test(q) &&
        !/\b(next|action|what should|how do|how can|status|progress)\b/.test(q)) {
      return { answer: verified ? 'Verified bank credits cover the expected refund of ' + money(expected) + '.'
        : statusLine + ' The records do not establish that the full refund was received as a bank credit. ' + remaining,
        sources:[source(item.refundId ? 'Actual Refund Verification' : 'Case details',item.refundId ? 'verification' : 'case-details')] };
    }
    if (/\b(latest|last|recent)\b/.test(q) && /\b(update|event|activity|change)\b/.test(q)) {
      const event = item.timeline.filter(entry => !entry.source?.includes('planned') &&
        entry.created.slice(0,10) <= new Date().toISOString().slice(0,10)).at(-1);
      return { answer:event ? 'Latest recorded update: ' + (event.type === 'stage' ? stages.get(event.stage) :
        event.type === 'evidence' ? 'Evidence attached' : event.description) + ' (' + event.created.slice(0,10) + ').'
        : 'No updates are recorded for this case.', sources:[source('Case history','journey')] };
    }
    if (/\b(latest|last|message|communication|promise\w*|request\w*)\b/.test(q) && !/\b(next|follow up|follow-up)\b/.test(q)) {
      return { answer: latest
        ? 'Message #' + latest.id + (latest.communicationDate ? ' dated ' + latest.communicationDate : ' has no known message date') +
          (latest.statuses.length ? ' reports: ' + latest.statuses.map(statusLabel).join(', ') + '.' : '. No status was detected.') +
          (latest.confirmed ? ' You reviewed it.' : ' It needs review.') +
          (latest.fields.due ? ' It mentions ' + latest.fields.due + ' as an expected date.' : '')
        : history.legacy.length ? 'Earlier messages are saved in Communication Intelligence. No new analyzed message is available.'
          : 'No merchant communication is recorded for this case.',
      sources:[source('Communication Intelligence','communications')] };
    }
    if (/\b(next|should|action|follow.?up|escalat\w*|complaint|remind\w*)\b/.test(q)) {
      const due = item.refundId ? all('SELECT date FROM reminders WHERE refund_id=? AND completed=0 ORDER BY date LIMIT 1', item.refundId)[0]?.date : '';
      return { answer: item.recommendation + (due ? ' Your next saved reminder is ' + due + '.' : ''),
        sources:[source('Intelligent Refund Journey','journey'), ...(item.refundId ? [source('Action Centre','case-actions')] : [])] };
    }
    if (/\b(evidence|document\w*|proof|statement\w*|receipt\w*|upload\w*)\b/.test(q)) {
      const kinds = [...new Set(item.documents.map(doc => doc.kind))];
      return { answer:kinds.length ? 'This case has ' + item.documents.length + ' evidence files. Types: ' + kinds.join(', ') + '.'
        : 'No evidence is attached to this case.', sources:[source('Evidence Management','evidence')] };
    }
    if (/\b(status|progress|stage|happen\w*|history|timeline|pickup|deliver\w*)\b/.test(q)) {
      const event = item.timeline.at(-1);
      const latestUpdate = event ? ' Latest recorded update: ' + (event.type === 'stage' ? stages.get(event.stage) :
        event.type === 'evidence' ? 'Evidence attached' : event.description) + ' (' + event.created.slice(0,10) + ').' : '';
      return { answer:statusLine + latestUpdate + ' ' + item.recommendation, sources:[source('Case history','case-history')] };
    }
    return { answer:'I could not answer that from the case records. Ask about the refund amount, bank credits, deadline, evidence, merchant updates, or next action.', sources:[] };
  }

  async function handle(req,res,url,user) {
    if (url.pathname === '/api/refund-assistant/dashboard' && req.method === 'GET') return send(res,dashboard(user));
    const match = /^\/api\/refund-assistant\/([1-9]\d*)\/questions$/.exec(url.pathname);
    if (!match || req.method !== 'POST') fail(404,'Case memory route was not found.');
    const record = assistant.find(Number(match[1]),user);
    const input = await body(req,4096);
    if (typeof input.question !== 'string' || !input.question.trim() || input.question.length > 350) {
      fail(400,'Enter a question of up to 350 characters.');
    }
    const item = assistant.details(record,user,false);
    const history = communications.history(record,user,item);
    return send(res,answer(item,history,input.question.trim()));
  }
  return { handle };
}
