import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../server/verification.mjs';
import { extractSuggestions, fileType } from '../server/documents.mjs';

const refund = { merchant:'Acme Store', expected:500000, original:500000, method:'UPI',
  paid:'2025-04-01', cancelled:'2025-04-02', initiated:'2025-04-03', due:'2025-04-10', reference:'REF1234' };
const credit = (id, amount, overrides = {}) => ({ id, amount, merchant:refund.merchant, method:'UPI',
  date:'2025-04-06', reference:'REF1234', decision:'auto', ...overrides });
const check = (credits = [], docs = []) => verify(refund, credits, docs, '2025-04-20');

test('full, partial and multiple credits calculate the outstanding amount', () => {
  assert.equal(check([credit(1,500000)]).status,'Refund Verified');
  assert.equal(check([credit(1,200000)]).pending,300000);
  const result = check([credit(1,200000),credit(2,150000)]);
  assert.equal(result.received,350000);
  assert.equal(result.pending,150000);
  assert.equal(result.status,'Partially Refunded');
});

test('duplicates, excess, mismatched references and uncertain merchants require review', () => {
  assert.equal(check([credit(1,500000),credit(2,500000)]).title,'Possible duplicate refund');
  assert.equal(check([credit(1,600000)]).status,'Discrepancy Detected');
  const mismatch = check([credit(1,500000,{ reference:'OTHER123' })]);
  assert.equal(mismatch.received,0);
  assert.equal(mismatch.title,'Refund reference needs review');
  const uncertain = check([credit(1,500000,{ merchant:'Other Store' })]);
  assert.equal(uncertain.received,0);
  assert.ok(uncertain.candidates[0].missing.includes('Matching merchant'));
  const inconsistent = check([credit(1,500000,{ evidenceMismatch:true })]);
  assert.equal(inconsistent.received,0);
  assert.match(inconsistent.candidates[0].reason,/differ from extracted statement labels/);
});

test('merchant initiation and incomplete statements never establish bank receipt', () => {
  const result = check([], [{ kind:'Bank statement', coverageStart:'2025-04-04', coverageEnd:'2025-04-08' }]);
  assert.equal(result.received,0);
  assert.equal(result.coversWindow,false);
  assert.notEqual(result.status,'Refund Verified');
  assert.equal(check().received,0);
});

test('invalid files are rejected and plain-language suggestions stay reviewable', () => {
  assert.equal(fileType(Buffer.from('MZ executable')),null);
  const fields = extractSuggestions('I bought shoes from Acme Store for ₹5,000. I paid ₹5,000. I expect refund of ₹3,500.');
  assert.equal(fields.merchant.value,'Acme Store');
  assert.equal(fields.original.value,'5000');
  assert.equal(fields.expected.value,'3500');
  assert.match(fields.expected.confidence,/review/i);
});

test('merchant promises and bank labels remain separate and ambiguous credits are not suggested', () => {
  const fields = extractSuggestions('Expected refund amount: INR 5000\nRefund amount: INR 3000\nExpected refund date: 2025-04-10\nRefund initiation date: 2025-04-04\nCredit amount: INR 3000\nCredit date: 2025-04-06\nBank reference: BANK1234');
  assert.equal(fields.expected.value,'5000');
  assert.equal(fields.merchantRefund.value,'3000');
  assert.equal(fields.initiated.value,'2025-04-04');
  assert.equal(fields.due.value,'2025-04-10');
  assert.equal(fields.creditAmount.value,'3000');
  assert.equal(fields.bankReference.value,'BANK1234');
  assert.equal(extractSuggestions('Credit amount: 100\nCredit amount: 200').creditAmount,undefined);
  assert.equal(extractSuggestions('Expected refund date: 2025-04-10').initiated,undefined);
});
