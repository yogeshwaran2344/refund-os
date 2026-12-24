import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardView } from '../frontend/dashboard.js';

const esc = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const ui = { esc, money: value => '₹' + value / 100, date: value => value,
  icon: () => '<svg></svg>', badge: status => '<span>' + esc(status) + '</span>',
  link: (route,label) => '<a href="#' + route + '">' + label + '</a>',
  start: () => '<button>Start recovery</button>', empty: title => '<p>' + title + '</p>' };

test('dashboard uses saved balances and exposes case filters and safe case links', () => {
  const item = { href:'refund-assistant/7', merchant:'Shop <One>', orderId:'A"1',
    expected:500000, received:300000, pending:200000, attention:true, status:'Partially Refunded', recommendation:'Review credit' };
  const html = dashboardView({ cases:[item], active:[item], expected:500000, received:300000, awaiting:200000,
    attention:[item], updates:[{ href:item.href, merchant:item.merchant, description:'Credit added', created:'2025-01-01' }] },ui);
  assert.match(html,/₹2000/);
  assert.match(html,/value="60"/);
  assert.match(html,/Shop &lt;One&gt;/);
  assert.doesNotMatch(html,/Shop <One>/);
  assert.match(html,/data-overview-filter="attention"/);
  assert.match(html,/data-action="dashboard-review"/);
  assert.match(html,/href="#refund-assistant\/7"/);
});

test('empty dashboard has useful states without invented balances', () => {
  const html = dashboardView({ cases:[],active:[],expected:0,received:0,awaiting:0,attention:[],updates:[] },ui);
  assert.match(html,/No refund cases yet/);
  assert.match(html,/Updates appear here/);
  assert.doesNotMatch(html,/dash-progress/);
});
