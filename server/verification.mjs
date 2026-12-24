const dayMs = 86_400_000;
const normalize = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const daysBetween = (a, b) => (Date.parse(a) - Date.parse(b)) / dayMs;
export const isNoncash = method => ['Wallet', 'Gift card', 'Store credit'].includes(method);
export const componentCreditIds = component => component.creditIds || (component.creditId ? [component.creditId] : []);

export function verify(refund, credits, documents, today = new Date().toISOString().slice(0, 10), tolerance = 30, components = []) {
  const start = refund.initiated || refund.cancelled || refund.paid;
  const end = refund.due || start;
  const references = [refund.reference, refund.transaction, refund.orderId].map(normalize).filter(value => value.length >= 4);
  const candidates = credits.map(credit => {
    const reference = normalize(credit.reference);
    const identity = references.includes(reference);
    const merchant = normalize(refund.merchant).length >= 3 && normalize(credit.merchant) === normalize(refund.merchant);
    const method = credit.method === refund.method || components.some(component => !isNoncash(component.method) && credit.method === component.method);
    const timing = daysBetween(credit.date, start) >= 0 && daysBetween(credit.date, end) <= tolerance;
    const differentReference = Boolean(refund.reference && reference && !identity);
    const plausible = credit.date >= refund.paid && (identity || (timing && merchant && method));
    const accepted = credit.date >= refund.paid && credit.decision !== 'reject' &&
      (credit.decision === 'confirm' || (credit.decision === 'auto' && !credit.evidenceMismatch && identity && merchant && timing && method));
    const matched = [identity ? 'Reference' : '', merchant ? 'Merchant' : '', method ? 'Payment method' : '',
      timing ? 'Date window' : ''].filter(Boolean);
    const missing = [!identity ? 'Matching reference' : '', !merchant ? 'Matching merchant' : '',
      !method ? 'Matching payment method' : '', !timing ? 'Date within expected window' : ''].filter(Boolean);
    const reason = [
      identity ? 'Known reference' : '',
      merchant ? 'Merchant matches' : '',
      method ? 'Payment method matches' : '',
      timing ? 'Date within matching window' : '',
      differentReference ? 'Different reference' : '',
      credit.evidenceMismatch ? 'Entered details differ from extracted statement labels' : '',
      credit.decision === 'confirm' ? 'Confirmed by you' : '',
      credit.decision === 'reject' ? 'Rejected by you' : ''
    ].filter(Boolean).join(' · ');
    return { ...credit, accepted, plausible, differentReference, matched, missing, reason: reason || 'Insufficient identifying evidence' };
  });
  const accepted = candidates.filter(credit => credit.accepted);
  const sum = accepted.reduce((total, credit) => total + credit.amount, 0);
  const possible = candidates.filter(credit => credit.plausible && credit.decision === 'auto' && !credit.accepted);
  const duplicateCount = accepted.filter(credit => credit.amount === refund.expected).length + possible.filter(credit => credit.amount === refund.expected).length;
  const excess = sum > refund.expected || duplicateCount > 1;
  // Hold unconfirmed excess credits for review. Two separately confirmed entries remain visible.
  const observed = excess ? accepted.filter(credit => credit.decision === 'confirm') : accepted;
  const received = observed.reduce((total, credit) => total + credit.amount, 0);
  const pending = Math.max(0, refund.expected - received);
  const coversWindow = Boolean(refund.due && documents.some(doc => doc.kind === 'Bank statement' &&
    doc.coverageStart && doc.coverageEnd && doc.coverageStart <= start && doc.coverageEnd >= refund.due));
  let status = 'Submitted';
  let title = 'Verification pending';
  let explanation = 'Add bank evidence and record any credit shown on your statement.';
  let action = 'Upload a statement for the payment account and review the credit entries.';
  let confidence = 'Insufficient evidence';
  if (refund.stage === 'Closed') status = 'Closed';
  else if (excess) {
    status = 'Discrepancy Detected';
    title = duplicateCount > 1 ? 'Possible duplicate refund' : 'Credits exceed expected refund';
    explanation = 'The credit entries may include a duplicate or an unrelated payment. Review each entry before counting it.';
    action = 'Compare the credit references and confirm or reject each entry.';
    confidence = 'Review required';
  } else if (!pending) {
    status = 'Refund Verified';
    title = 'Refund verified';
    explanation = 'The accepted bank credits cover the expected refund.';
    action = 'Keep the case as a record of the refund.';
    confidence = 'Matched';
  } else if (received) {
    status = 'Partially Refunded';
    title = 'Refund amount discrepancy';
    explanation = 'Recorded matching credits total INR ' + (received / 100).toLocaleString('en-IN') +
      ' against INR ' + (refund.expected / 100).toLocaleString('en-IN') + ' expected. INR ' +
      (pending / 100).toLocaleString('en-IN') + ' remains unverified.';
    action = 'Check for additional credits or ask the merchant about the remaining amount.';
    confidence = 'Matched credits';
  } else if (possible.length) {
    status = 'Discrepancy Detected';
    title = possible.some(credit => credit.differentReference) ? 'Refund reference needs review' : 'Possible credit needs review';
    explanation = 'The available identifiers suggest a possible credit. Review the matching details to decide whether it belongs to this refund.';
    action = 'Confirm or reject the candidate credit.';
    confidence = 'Review required';
  } else if (refund.due && refund.due < today && coversWindow) {
    status = 'Follow-up Required';
    title = 'No matching credit recorded';
    explanation = 'The stated date range includes the refund period. No recorded credit matched the case. Statement completeness is unconfirmed; review the full statement.';
    action = 'Ask the merchant or payment provider to trace the refund.';
  } else if (refund.initiated) {
    status = 'Awaiting Bank Credit';
    title = 'Bank credit unverified';
    explanation = 'A refund initiation date is recorded. The available evidence has yet to establish receipt of the funds.';
  } else if (refund.due && refund.due < today) {
    status = 'Follow-up Required';
    title = 'Expected refund date has passed';
    explanation = 'Ask for an update and review a full statement. Available evidence is insufficient to assess whether the refund is missing.';
    action = 'Request a status update and a traceable refund reference.';
  } else if (refund.stage) status = refund.stage;
  if (refund.merchantRefund != null && refund.merchantRefund !== refund.expected) {
    explanation += ' The merchant-reported amount differs from the expected refund; review the confirmation.';
  }
  if (refund.stage === 'Dispute in Progress' && pending) status = refund.stage;
  return { status, title, explanation, action, confidence, received, pending, coversWindow, excess,
    candidates: candidates.map(credit => ({ ...credit, counted: observed.some(item => item.id === credit.id) })),
    completionDate: pending || excess ? null : accepted.map(credit => credit.date).sort().at(-1) };
}

export function reconcileSplit(refund, verification, documents, components) {
  const bankReceived = verification.received;
  const counted = verification.candidates.filter(credit => credit.counted);
  if (!components.length) return { ...verification, bankReceived, noncashReceived: 0, split: null };

  const rows = components.map(component => {
    const isCash = !isNoncash(component.method);
    const linked = isCash ? counted.filter(credit => componentCreditIds(component).includes(credit.id)) : [];
    const matching = linked.filter(credit => credit.method === component.method);
    const document = !isCash && documents.find(doc => doc.id === component.document && doc.kind === 'Noncash credit evidence');
    const received = isCash ? matching.reduce((sum, credit) => sum + credit.amount, 0)
      : component.confirmed && document && (!component.creditDate || component.creditDate >= refund.paid) ? component.received : 0;
    const wrongMethod = matching.length !== linked.length;
    const difference = component.expected - received;
    const result = wrongMethod ? 'Credit uses a different method'
      : !received && component.expected > 0 ? 'Credit unverified'
      : difference > 0 ? 'Partial' : difference < 0 ? 'Possible overallocation' : 'Matched';
    return { ...component, isCash, received, difference, result, pending: Math.max(0, difference), wrongMethod,
      recordedDate: !isCash && received ? (component.creditDate || document.created.slice(0, 10)) : null };
  });
  const noncashReceived = rows.filter(component => !component.isCash).reduce((sum, component) => sum + component.received, 0);
  const expectedAllocated = rows.reduce((sum, component) => sum + component.expected, 0);
  const purchaseAllocated = rows.reduce((sum, component) => sum + component.paid, 0);
  const expectedUnallocated = Math.max(0, refund.expected - expectedAllocated);
  const cashAllocated = rows.filter(component => component.isCash).reduce((sum, component) => sum + component.received, 0);
  const unallocatedBank = Math.max(0, bankReceived - cashAllocated);
  const pending = expectedUnallocated + rows.reduce((sum, component) => sum + component.pending, 0);
  const received = bankReceived + noncashReceived;
  const inconsistent = expectedAllocated > refund.expected || purchaseAllocated > refund.original;
  const allocationIssue = inconsistent || rows.some(component => component.difference < 0 || component.wrongMethod) ||
    (unallocatedBank > 0 && expectedUnallocated === 0);
  const split = { components: rows, expectedAllocated, purchaseAllocated, expectedUnallocated, unallocatedBank, allocationIssue };
  let { status, title, explanation, action, confidence } = verification;
  if (verification.excess || allocationIssue) {
    status = 'Discrepancy Detected';
    if (!verification.excess) {
      title = 'Split payment allocation needs review';
      explanation = 'A credit is unallocated, assigned to a different method, or exceeds its component amount. Excess credits do not cover another component’s balance.';
      action = 'Review payment components and allocate each accepted credit to its payment method.';
      confidence = 'Review required';
    }
  } else if (!pending) {
    status = 'Refund Verified';
    title = 'Split refund verified';
    explanation = 'Accepted credits cover each expected payment component.';
    action = 'Keep the case as a record of the refund.';
    confidence = 'Matched';
  } else if (received) {
    status = 'Partially Refunded';
    title = 'Split refund partially received';
    explanation = unallocatedBank
      ? 'Some bank credits still need to be assigned to a payment component before they can reduce its balance.'
      : 'Bank and noncash credits cover part of the expected refund. The remaining amounts are tracked by payment component.';
    action = 'Review the outstanding components and check for additional credits.';
    confidence = 'Matched credits';
  }
  if (refund.stage === 'Closed') status = 'Closed';
  else if (refund.stage === 'Dispute in Progress' && pending) status = refund.stage;
  const completionDate = status === 'Refund Verified' ? [
    ...counted.map(credit => credit.date), ...rows.map(row => row.recordedDate).filter(Boolean)
  ].sort().at(-1) || null : null;
  return { ...verification, status, title, explanation, action, confidence, completionDate, received, pending, bankReceived, noncashReceived, split };
}
