const DAY = 86400000;
export const shift = (day, count) => new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
export const elapsed = (start, end) => (Date.parse(end) - Date.parse(start)) / DAY;
const lines = text => (text || '').split(/\r?\n|(?<=[.;])\s+/).map(line => line.trim()).filter(Boolean);
export const channels = ['Credit card','Debit card','UPI','Bank transfer','Wallet','Gift card','Store credit','Other'];

export function policyTerms(text) {
  const terms = [];
  for (const quote of lines(text)) {
    const timing = /(?:within|up to|in|after|takes?)\s+(\d{1,3})(?:\s*(?:-|–|to)\s*(\d{1,3}))?\s*(business\s+|working\s+|calendar\s+)?days?/i.exec(quote);
    const type = /exclu|non.refund|final sale|not eligible|no refund/i.test(quote) ? 'Exclusion'
      : /deduct|fee|charge|restock|less shipping/i.test(quote) ? 'Deduction'
      : /refund.*(?:original (?:payment|method)|store credit|wallet|gift card)/i.test(quote) ? 'Refund method'
      : /refund.*(?:credit|process|arriv|appear|return|receive|issue|take)|(?:credit|process|arriv|appear|receive|issue).*refund/i.test(quote) && timing ? 'Refund timing'
      : /cancell?ation|cancel/i.test(quote) ? 'Cancellation condition'
      : /return|exchange/i.test(quote) && timing ? 'Return window' : '';
    if (!type) continue;
    const high = timing ? Number(timing[2] || timing[1]) : null;
    const low = timing ? Number(timing[1]) : null;
    terms.push({ type, quote, low, high, business: Boolean(timing && /business|working/i.test(timing[3] || '')) });
    if (terms.length >= 24) break;
  }
  return terms;
}

function candidateDebits(documents, refund, subscription) {
  const recorded = new Set(subscription.charges.map(charge => charge.reference.toLowerCase()));
  const merchant = refund.merchant.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (merchant.length < 3) return [];
  return documents.filter(doc => doc.kind === 'Bank statement').flatMap(doc =>
    lines(doc.extracted.text).flatMap(quote => {
      const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(quote)?.[1];
      const reference = /\b(?:reference|ref|utr)\s*[:#-]\s*([\w-]{4,80})\b/i.exec(quote)?.[1];
      const value = /(?:INR|₹|Rs\.?|amount\s*[:#-])\s*([\d,]+(?:\.\d{1,2})?)/i.exec(quote)?.[1];
      if (!date || date <= subscription.cancelled || !reference || !value || recorded.has(reference.toLowerCase()) ||
        !/\b(?:debit|debited|dr|charged)\b/i.test(quote) || !quote.toLowerCase().replace(/[^a-z0-9]/g, '').includes(merchant)) return [];
      return [{ document: doc.id, name: doc.name, date, amount: Math.round(Number(value.replaceAll(',', '')) * 100), reference }];
    })
  ).slice(0, 15);
}

function processingDate(day, days, weekdays) {
  if (!weekdays) return shift(day, days);
  while (days > 0) {
    day = shift(day, 1);
    if (![0, 6].includes(new Date(day).getUTCDay())) days--;
  }
  return day;
}

export function predict(refund, terms, today) {
  if (!refund.initiated) return null;
  const candidates = terms.filter(term => term.type === 'Refund timing' && term.low <= term.high &&
    /initiated|initiation|approved|processed/i.test(term.quote) &&
    (!/credit card|debit card|upi|bank transfer|wallet/i.test(term.quote) || term.quote.toLowerCase().includes(refund.method.toLowerCase())));
  const unique = new Set(candidates.map(term => JSON.stringify([term.low, term.high, term.business])));
  if (unique.size > 1) return { conflict: true, source: 'The supplied policy contains different processing windows. Review the terms before using an estimate.' };
  const defaults = { UPI: [1, 5], 'Credit card': [3, 10], 'Debit card': [3, 10], 'Bank transfer': [2, 7], Wallet: [1, 5], Other: [3, 10] };
  const explicit = candidates[0];
  const [min, max] = explicit ? [/within|up to/i.test(explicit.quote) && explicit.low === explicit.high ? 0 : explicit.low, explicit.high] : defaults[refund.method] || defaults.Other;
  return { start: processingDate(refund.initiated, min, explicit?.business ?? true),
    end: processingDate(refund.initiated, max, explicit?.business ?? true),
    elapsed: today > processingDate(refund.initiated, max, explicit?.business ?? true) && refund.pending > 0 && refund.status !== 'Closed',
    source: explicit ? explicit.quote : 'Illustrative planning window for this payment method. No dated merchant processing term was found.',
    unit: (explicit?.business ?? true) ? 'Weekdays, excluding weekends only' : 'Calendar days' };
}

export function conversation(text) {
  const entries = lines(text).slice(0, 100);
  return {
    promises: entries.filter(line => /\b(?:will|promise|expect|within|issued|initiated|processed|credited|approved)\b/i.test(line) && /refund|credit|reimburs/i.test(line)).slice(0, 10),
    dates: [...new Set(text.match(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\s+(?:Jan\w*|Feb\w*|Mar\w*|Apr\w*|May|Jun\w*|Jul\w*|Aug\w*|Sep\w*|Oct\w*|Nov\w*|Dec\w*)(?:\s+\d{4})?\b/gi) || [])],
    references: [...new Set([...text.matchAll(/\b(?:refund reference|refund id|arn|rrn|utr)\s*[:#-]\s*([\w-]{4,50})/gi)].map(match => match[1]))],
    questions: entries.filter(line => /\?$/.test(line)).slice(0, 10)
  };
}
export function evidenceDates(documents) {
  return documents.flatMap(doc => {
    const segments = lines(doc.extracted.text);
    return segments.flatMap(quote => {
      const match = /\b(\d{4}-\d{2}-\d{2})\b/.exec(quote);
      const title = /\b(?:delivered|delivery date)\b/i.test(quote) ? 'Delivery date in evidence'
        : /\b(?:picked up|pickup date|collected)\b/i.test(quote) ? 'Pickup date in evidence' : '';
      return title && match ? [{ document: doc.id, name: doc.name, date: match[1], title, quote }] : [];
    }).slice(0, 12);
  }).sort((a, b) => a.date.localeCompare(b.date));
}

function eligibilityFor(refund, terms) {
  const cancellation = /cancellation/i.test(refund.category);
  const eventName = cancellation ? 'cancellation' : 'return';
  const windows = terms.filter(term => term.type === (cancellation ? 'Cancellation condition' : 'Return window') && term.high !== null);
  const days = refund.cancelled ? elapsed(refund.paid, refund.cancelled) : null;
  const window = windows.find(term => /(?:from|after) (?:the )?(?:purchase|payment|order date)\b/i.test(term.quote) &&
    /\b(?:within|up to)\s+\d{1,3}\s*(?:calendar\s+)?days?\b/i.test(term.quote) && !term.business);
  return days === null || !Number.isFinite(days) || days < 0 || !window || windows.length !== 1
    ? 'Review the policy and confirm the date and conditions that apply.'
    : days <= window.high ? `The recorded ${eventName} falls within the extracted purchase-based window. Check conditions and exclusions separately.`
    : `The recorded ${eventName} is outside the extracted purchase-based window. Check whether exceptions apply.`;
}

export function analyse(refund, details, today) {
  const documents = refund.documents;
  const policy = [details.policy, ...documents.filter(doc => doc.kind === 'Merchant policy').map(doc => doc.extracted.text)].filter(Boolean);
  const terms = policy.flatMap(policyTerms).slice(0, 24);
  const eligibility = eligibilityFor(refund, terms);
  const returnTimeline = evidenceDates(documents.filter(doc => ['Courier receipt','Return proof','Pickup confirmation'].includes(doc.kind)));
  const delivered = returnTimeline.some(event => event.title.startsWith('Delivery'));
  const awaitingProcessing = delivered && !refund.initiated && !documents.some(doc => doc.kind === 'Refund confirmation');
  const communications = details.communications.map(entry => ({ ...entry, extracted: conversation(entry.text) }));
  const incoming = communications.filter(entry => entry.direction === 'Received');
  const differing = {
    dates: new Set(incoming.flatMap(entry => entry.extracted.dates)),
    references: new Set(incoming.flatMap(entry => entry.extracted.references)),
    denied: incoming.some(entry => /refund\s+(?:was |is )?(?:declined|denied|cancelled)|no refund/i.test(entry.text)),
    promised: incoming.some(entry => entry.extracted.promises.length)
  };
  const communicationReview = differing.dates.size > 1 || differing.references.size > 1 || (differing.denied && differing.promised);
  const predictions = predict(refund, terms, today);
  const calculator = details.calculator ? {
    deductions: ['discount','coupon','cancellation','shipping','other'].reduce((sum, key) => sum + details.calculator[key], 0),
    ...details.calculator
  } : null;
  if (calculator) {
    calculator.expected = calculator.override ?? Math.max(0, calculator.price - calculator.deductions);
    calculator.difference = calculator.expected - refund.received;
  }
  const components = refund.split?.components || [];
  const subscription = details.subscription ? { ...details.subscription,
    suggestions: candidateDebits(documents, refund, details.subscription),
    charges: details.subscription.charges.filter(charge => documents.some(doc => doc.id === charge.document && doc.kind === 'Bank statement'))
      .map(charge => ({ ...charge, flagged: charge.date > details.subscription.cancelled && !charge.dismissed }))
  } : null;
  const evidence = {
    payment: documents.some(doc => doc.kind === 'Payment receipt'),
    return: documents.some(doc => ['Cancellation confirmation','Return proof','Courier receipt','Pickup confirmation'].includes(doc.kind)),
    confirmation: documents.some(doc => doc.kind === 'Refund confirmation'),
    credit: documents.some(doc => doc.kind === 'Bank statement' || doc.kind === 'Noncash credit evidence')
  };
  return { terms, eligibility, predictions, calculator, components, subscription, evidence, communications, communicationReview,
    delivered, awaitingProcessing, returnTimeline };
}
