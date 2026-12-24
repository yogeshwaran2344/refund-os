import test from 'node:test';
import assert from 'node:assert/strict';
import { caseLayout } from '../frontend/case-layout.js';
import { recoveryUI } from '../frontend/recovery.js';
import { refundAssistantUI } from '../frontend/refund-assistant.js';

test('case layout has five ordered sections and stable navigation targets', () => {
  const html = caseLayout({ summary:'A', timeline:'B', evidence:'C', verification:'D', next:'E' });
  const ids = [...html.matchAll(/<section[^>]* id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(ids,['case-summary','journey','evidence','verification','case-actions']);
  for (const heading of ['Summary','Timeline','Evidence','Verification','Next Action']) assert.ok(html.includes(`<h2>${heading}</h2>`));
});

test('advanced verification tools are collapsed and card summaries are conditional', () => {
  const render = (...values) => values.join(' ');
  const ui = recoveryUI({ api:() => {}, date:render, today:() => '2025-01-01', money:render, esc:render, icon:render,
    input:render, select:render, textarea:render, submit:render, button:render, section:(title,copy,content) => title + content });
  const record = { item:{ id:1, method:'UPI', original:500000, expected:500000, received:0, bankReceived:0,
    noncashReceived:0, documents:[], candidates:[], category:'E-commerce return' }, details:{ components:[] },
    analysis:{ components:[] } };
  const html = ui.verification(record);
  assert.match(html,/<details[^>]*><summary>Adjust expected refund amount<\/summary>/);
  assert.match(html,/<details[^>]*><summary>Add a split payment<\/summary>/);
  assert.doesNotMatch(ui.escalation(record),/Download card dispute summary/);
  record.item.method = 'Credit card';
  assert.match(ui.escalation(record),/Download card dispute summary/);
});

test('guided cases render the same five sections for drafts and active cases', async () => {
  const item = { id:1, refundId:7, stage:'requested', fields:{ merchant:'Acme', expected:'5000' },
    sources:{}, textSuggestions:{}, documents:[], missing:[], timeline:[], received:0, remaining:500000, recommendation:'Review evidence' };
  const api = async path => path === 'refund-assistant' ? { stages:[{ key:'requested', label:'Return requested' }] }
    : path.endsWith('/communications') ? { entries:[], conflicts:[], legacy:[] } : item;
  const render = value => String(value ?? '');
  const ui = refundAssistantUI({ api, state:{ methods:[], categories:[] }, input:render, textarea:render,
    submit:render, link:render, button:render, pageHead:render, esc:render, money:render, date:render, badge:render,
    docForm:render, modal:render, openCase:async () => ({ item:{ id:7 } }), casePanels:() => ({ verification:'credits', escalation:'actions' }) });
  const active = await ui.view('refund-assistant/1', () => {});
  for (const heading of ['Summary','Timeline','Evidence','Verification','Next Action']) assert.ok(active.includes(`<h2>${heading}</h2>`));
  item.refundId = null;
  const draft = await ui.view('refund-assistant/1', () => {});
  assert.match(draft,/Complete the case details/);
  assert.match(draft,/Review case information/);
});

test('refund library and intake expose interactive controls', async () => {
  const calls = [];
  const api = async (path, method, body) => {
    calls.push({ path, method, body });
    if (path === 'refund-assistant/dashboard') return { cases:[{ merchant:'Acme', orderId:'ORDER1', href:'case/1',
      status:'Partially Refunded', expected:500000, received:350000, pending:150000, attention:true }] };
    if (method === 'POST') return { id:2 };
    return { stages:[] };
  };
  const render = value => String(value ?? '');
  let destination;
  const ui = refundAssistantUI({ api, state:{}, input:render, textarea:render, submit:render, link:render,
    button:render, pageHead:render, esc:render, money:render, date:render, badge:render, go:value => { destination = value; } });
  const library = await ui.view('refund-assistant', () => {});
  assert.match(library,/data-case-search/);
  assert.match(library,/data-case-row/);
  assert.match(library,/data-search="Acme ORDER1"/);
  const intake = await ui.view('refund-assistant/new', () => {});
  assert.match(intake,/name="intakeMode" value="manual"/);
  await ui.handleForm({ id:'assistant-create', dataset:{} },{ intakeMode:'manual', notes:'ignored' });
  assert.equal(calls.at(-1).body.notes,'');
  assert.equal(destination,'refund-assistant/2');
});
