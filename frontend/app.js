import { refundAssistantUI } from '/refund-assistant.js';
import { pilotViews } from '/pilot.js';
import { recoveryUI } from './recovery.js';
import { caseLayout } from './case-layout.js';

const icons = {
  logo: '<path d="M7 11a6 6 0 0 1 10-3l2 2m0-5v5h-5m3 3a6 6 0 0 1-10 3l-2-2m0 5v-5h5"/><path d="m11 12 1 1 2-2"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  receipt: '<path d="M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2zM9 9h6m-6 4h6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/>',
  spark: '<path d="M10 2c0 5-3 8-8 8 5 0 8 3 8 8 0-5 3-8 8-8-5 0-8-3-8-8zm9 12v8m-4-4h8"/>',
  report: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.32 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09A1.65 1.65 0 0 0 19.4 15z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  wallet: '<path d="M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-2M3 8h17a1 1 0 0 1 1 1v6h-6a3 3 0 1 1 0-6m0 3h.01"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="m10 4-8 14a2 2 0 0 0 2 3h16a2 2 0 0 0 2-3L14 4a2.3 2.3 0 0 0-4 0zm2 5v4m0 4h.01"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  shop: '<path d="M5 7h14l1 14H4zm4 2V5a3 3 0 0 1 6 0v4"/>',
  plane: '<path d="M22 2 9 15m13-13-5 20-5-9-10-4z"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h3"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7zm0 10 9-5m-9 5L3 7m9 5v10"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  logout: '<path d="M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',
  activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>'
};
const icon = (name, size = 19) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.receipt}</svg>`;
const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const state = { list: [] };
let routeVersion = 0;
let timer;
let pendingFocus = '';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const today = () => new Date().toISOString().slice(0, 10);
const money = cents => '₹' + ((cents || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const date = value => value ? new Date(value.length === 10 ? value + 'T00:00:00Z' : value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
const mask = value => value ? '•••• ' + esc(value.slice(-4)) : '—';
const options = (values, value) => values.map(name => `<option${name === value ? ' selected' : ''} value="${esc(name)}">${esc(name)}</option>`).join('');
const page = () => location.hash.slice(1) || (state.user ? 'overview' : 'welcome');
const go = view => { if (page() === view && location.hash) render(); else location.hash = view; };
const link = (view, label, type = 'button', glyph = '') => `<a class="${type}" href="#${view}">${glyph ? icon(glyph, 17) : ''}${label}</a>`;
const button = (label, action, type = 'button', glyph = '', attrs = '') => `<button type="button" class="${type}" data-action="${action}" ${attrs}>${glyph ? icon(glyph, 17) : ''}${label}</button>`;
const brand = (target = 'overview') => `<a class="brand" href="#${target}"><span class="brand-icon">${icon('logo', 24)}</span><span>Refund<span class="brand-os">OS</span></span></a>`;
const empty = (title, copy, action = '') => `<div class="empty"><span class="tile-icon mint">${icon('receipt')}</span><strong>${title}</strong><p>${copy}</p>${action}</div>`;
async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, { method, headers: data === undefined ? {} : { 'Content-Type': 'application/json' }, body: data === undefined ? undefined : JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Unable to complete the request.');
  return result;
}
function toast(message, error = false) {
  const target = document.querySelector('#toast');
  target.className = error ? 'shown error-toast' : 'shown';
  target.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { target.className = ''; }, 4200);
}
function modal(title, content) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-btn" data-action="dismiss" aria-label="Close">${icon('close')}</button></div>${content}`;
  if (!dialog.open) dialog.showModal();
}
const nav = [
  ['overview', 'Dashboard', 'grid'], ['refund-assistant', 'My Recovery Cases', 'receipt'],
  ['refund-assistant/new', 'Start Recovery', 'plus'], ['settings', 'Settings', 'settings']
];
const userInitials = user => user.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
function shell(active, content) {
  const profile = state.user;
  const current = active === 'detail' ? 'refund-assistant' : active;
  const navLinks = entries => entries.map(([key, label, glyph]) => `<a href="#${key}" class="nav-link ${key === current ? 'active' : ''}" ${key === current ? 'aria-current="page"' : ''}>${icon(glyph, 18)}<span>${label}</span></a>`).join('');
  return `<div class="workspace">
    <button class="nav-backdrop" type="button" data-action="menu" aria-label="Close navigation" tabindex="-1"></button>
    <aside class="sidebar" id="sidebar" aria-label="Workspace navigation">${brand()}
      <div class="sidebar-nav"><div class="nav-label">WORKSPACE</div><nav aria-label="Main navigation">${navLinks(nav)}</nav></div>
      <div class="sidebar-bottom"><div class="privacy-tile"><span class="privacy-icon">${icon('lock', 17)}</span><div><strong>Private by design</strong><p>Evidence stays in your workspace.</p></div></div>
      <a href="#settings" class="sidebar-profile"><span class="avatar">${esc(userInitials(profile))}</span><span><strong>${esc(profile.name)}</strong><small>${profile.demo ? 'Demo account' : 'Personal account'}</small></span>${icon('chevron', 16)}</a></div>
    </aside>
    <section class="main-shell"><header class="topbar"><button type="button" class="icon-btn mobile-toggle" data-action="menu" aria-controls="sidebar" aria-expanded="false" aria-label="Toggle navigation">${icon('menu')}</button>
      <div class="breadcrumb"><span>Workspace</span>${icon('chevron', 14)}<strong>${nav.find(item => item[0] === current)?.[1] || 'Dashboard'}</strong></div>
      <div class="top-actions">${profile.demo ? `<a class="demo-badge" href="#welcome" aria-label="Demo workspace"><i></i><span class="demo-full">Demo workspace</span><span class="demo-short">Demo</span></a>` : ''}
      <a class="top-profile" href="#settings" aria-label="Profile"><span class="avatar">${esc(userInitials(profile))}</span>${icon('down', 14)}</a></div></header>
      <main class="content">${content}</main>
    </section></div>`;
}
const pageHead = (heading, description, actions = '') => `<div class="page-head"><div><h1>${heading}</h1><p>${description}</p></div><div class="page-actions">${actions}</div></div>`;
async function workspaceTool(view) {
  if (view === 'evidence-vault') {
    const docs = await api('recovery/vault');
    return pageHead('Evidence Vault', 'Private evidence saved in your workspace.') +
      (docs.length ? `<section class="panel padded roomy" data-vault><div class="section-head"><h2>Saved evidence <span class="count-pill">${docs.length}</span></h2>
        <label class="case-search">${icon('search',17)}<span class="sr-only">Search evidence</span><input type="search" data-vault-search placeholder="Search files"></label></div>
        <div class="vault-grid">${docs.map(doc => `<article class="vault-card" data-vault-item><span class="metric-symbol indigo">${icon('report',20)}</span>
          <div><strong>${esc(doc.name)}</strong><small>${esc(doc.kind)} · ${esc(doc.merchant || 'Unassigned or draft')}</small><small>${date(doc.created)}</small></div>
          <a class="button outline" href="/api/documents/${esc(doc.id)}">${icon('download',16)} Open file</a></article>`).join('')}</div>
        <p class="filter-empty" data-vault-empty hidden>No files match your search.</p></section>` :
        empty('No evidence yet', 'Open a refund case to upload evidence.', assistantUI.start()));
  }
  const { cases } = await api('refund-assistant/dashboard');
  const verify = view === 'verification';
  const title = verify ? 'Verify a Refund' : 'Recovery Assistant';
  const rows = cases.map((item,index) => `<a class="panel tool-card" href="#${esc(item.href)}" data-tool-target="${verify ? 'verification' : 'case-actions'}" data-case-row data-index="${index}" data-merchant="${esc(item.merchant)}" data-search="${esc(item.merchant + ' ' + (item.orderId || ''))}" data-attention="${Boolean(item.attention)}" data-verified="${Boolean(item.verified)}" data-amount="${Number(item.pending) || 0}">
    <span class="metric-symbol indigo">${icon(verify ? 'shield' : 'spark',19)}</span><strong>${esc(item.merchant)}</strong>${badge(item.status)}<small>${esc(verify ? 'Review bank credits for this case.' : item.recommendation)}</small><span class="tool-open">Open case ${icon('arrow',16)}</span></a>`).join('');
  return pageHead(title, verify ? 'Open a case to compare recorded bank credits with its expected refund.' : 'Open a case to prepare a follow-up or complaint using its saved details.', assistantUI.start()) +
    (cases.length ? `<section data-case-browser><div class="case-toolbar library-toolbar"><label class="case-search">${icon('search',17)}<span class="sr-only">Search cases</span><input type="search" data-case-search placeholder="Search merchant or order"></label>
      <label class="case-sort"><span class="sr-only">Sort cases</span><select data-case-sort><option value="recent">Recent</option><option value="amount">Unverified amount</option><option value="merchant">Merchant A–Z</option></select></label></div>
      <div class="library-grid" data-case-list>${rows}</div><p class="filter-empty" data-filter-empty hidden>No cases match your search.</p><div class="case-result-count" data-result-count aria-live="polite">${cases.length} cases</div></section>` : empty('No refund cases yet', 'Start a recovery to use this tool.', assistantUI.start()));
}
function tone(status) {
  if (status === 'Refund Verified') return 'mint';
  if (status === 'Partially Refunded') return 'amber';
  if (['Discrepancy Detected','Follow-up Required','Dispute in Progress'].includes(status)) return 'rose';
  if (status === 'Closed') return 'muted';
  return 'blue';
}
const statusName = status => ({
  'Refund Verified':'Verified', 'Partially Refunded':'Partially Verified', 'Awaiting Bank Credit':'Awaiting Bank Credit',
  'Submitted':'Verification Incomplete', 'Documents Required':'Verification Incomplete',
  'Discrepancy Detected':'Needs Attention', 'Follow-up Required':'Needs Attention',
  'Dispute in Progress':'Needs Attention', 'Closed':'Resolved'
})[status] || status;
const badge = status => `<span class="status ${tone(status)}"><i></i>${esc(statusName(status))}</span>`;
function merchantIcon(item, index = item.id || 0) {
  const glyph = item.category.includes('booking') ? 'plane' : item.category.includes('Subscription') ? 'card' : item.category.includes('Order') ? 'box' : 'shop';
  const colors = ['violet', 'sky', 'peach', 'indigo', 'mint'];
  return `<span class="merchant-icon ${colors[(index + 3) % colors.length]}">${icon(glyph, 18)}</span>`;
}
function table(items, compact = false) {
  if (!items.length) return empty('No refunds found', 'Add a case or change your filters.', assistantUI.start());
  return `<div class="table-scroll"><table><thead><tr><th>Merchant</th><th>Expected</th>${compact ? '' : '<th>Received</th>'}<th>Status</th><th>Date added</th><th><span class="sr-only">View case</span></th></tr></thead>
    <tbody>${items.map(item => `<tr><td><a class="merchant-cell" href="#case/${item.id}">${merchantIcon(item)}<span><strong>${esc(item.merchant)}</strong><small>${esc(item.category)}</small></span></a></td>
    <td class="amount-cell">${money(item.expected)}</td>${compact ? '' : `<td>${money(item.received)}</td>`}<td>${badge(item.status)}</td><td class="date-cell">${date(item.created)}</td><td><a href="#case/${item.id}" class="row-link" aria-label="View ${esc(item.merchant)}">${icon('chevron', 16)}</a></td></tr>`).join('')}</tbody></table></div>`;
}
function overview({ cases, active, expected, received, awaiting, attention, updates }) {
  const amount = value => value == null ? 'Unknown' : money(value);
  const metrics = [['Active cases',active.length,'receipt','indigo'],['Expected refunds',money(expected),'wallet','indigo'],['Verified bank credits',money(received),'check','mint'],
    ['Awaiting verification',money(awaiting),'clock','amber'],['Needs attention',attention.length,'alert','rose']];
  const rows = cases.map((item,index) => `<tr data-case-row data-index="${index}" data-attention="${Boolean(item.attention)}" data-verified="${Boolean(item.verified)}" data-amount="${Number(item.pending) || 0}">
    <td><a class="merchant-cell" href="#${esc(item.href)}"><span class="merchant-monogram">${esc((item.merchant || '?').slice(0,1).toUpperCase())}</span><span><strong>${esc(item.merchant)}</strong><small>${esc(item.orderId || 'Order ID unknown')}</small></span></a></td>
    <td data-label="Expected">${amount(item.expected)}</td><td data-label="Verified">${amount(item.received)}</td><td data-label="Unverified">${amount(item.pending)}</td>
    <td data-label="Status">${badge(item.status)}</td><td class="next-cell" data-label="Next action">${esc(item.recommendation || 'Review case')}</td></tr>`).join('');
  const recent = updates.length ? `<ol class="activity-feed">${updates.slice(0,5).map(item => `<li><span class="activity-dot">${icon('activity',16)}</span><div><a href="#${esc(item.href)}"><strong>${esc(item.merchant)}</strong></a><p>${esc(item.description)}</p></div><time datetime="${esc(item.created)}">${date(item.created)}</time></li>`).join('')}</ol>` : '<p class="body-copy">Your case updates will appear here.</p>';
  return `<div class="overview-view"><section class="overview-hero"><div class="hero-content"><div class="eyebrow"><span class="live-dot"></span> REFUND WORKSPACE</div>
    <h1>Your refunds, at a glance.</h1><p>Track your recovery cases and see which credits are verified.</p><div class="hero-actions">${assistantUI.start()}<span>${active.length} active ${active.length === 1 ? 'case' : 'cases'}</span></div></div>
      </section>
    <div class="overview-metrics">${metrics.map(([label,value,glyph,color]) => `<section class="panel overview-metric"><span class="metric-symbol ${color}">${icon(glyph,20)}</span><div><h2>${label}</h2><strong>${value}</strong></div></section>`).join('')}</div>
    <section class="panel overview-cases" data-case-browser><div class="panel-heading"><div><div class="eyebrow muted-eyebrow">CASE WORKSPACE</div><h2>Refund cases <span class="count-pill">${cases.length}</span></h2></div>${link('refund-assistant','All cases','button outline')}</div>
    <div class="case-toolbar"><div class="filter-tabs" aria-label="Filter cases">${[['all','All'],['attention','Needs attention'],['verified','Verified']].map(([key,label],i) => `<button type="button" data-overview-filter="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
    <label class="case-search">${icon('search',17)}<span class="sr-only">Search cases</span><input type="search" data-case-search placeholder="Search merchant or order"></label>
    <label class="case-sort"><span class="sr-only">Sort cases</span><select data-case-sort><option value="recent">Recent</option><option value="amount">Unverified amount</option><option value="merchant">Merchant A–Z</option></select></label></div>
    ${cases.length ? `<div class="table-scroll"><table class="case-summary-table"><thead><tr><th>Merchant / order</th><th>Expected</th><th>Verified</th><th>Unverified</th><th>Status</th><th>Next action</th></tr></thead><tbody data-case-list>${rows}</tbody></table></div>` : empty('No refund cases yet','Start a recovery to track a return or cancellation.',assistantUI.start())}
    <p class="filter-empty" data-filter-empty hidden>No cases match your filters.</p><div class="case-result-count" data-result-count aria-live="polite">${cases.length} cases</div></section>
    <section class="panel recent-panel"><div class="panel-heading"><div><div class="eyebrow muted-eyebrow">ACTIVITY</div><h2>Recent updates</h2></div></div>${recent}</section></div>`;
}

const input = (name, label, value = '', type = 'text', attrs = '') => `<label class="field"><span>${label}</span><input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (name, label, values, value, attrs = '') => `<label class="field"><span>${label}</span><select name="${name}" ${attrs}>${options(values, value)}</select></label>`;
const textarea = (name, label, value = '', attrs = '') => `<label class="field wide"><span>${label}</span><textarea name="${name}" rows="3" ${attrs}>${esc(value)}</textarea></label>`;
const submit = (label, glyph = '') => `<button class="button primary" type="submit">${glyph ? icon(glyph, 17) : ''}${label}</button>`;
const formData = form => Object.fromEntries(new FormData(form));
function caseFields(item = {}) {
  const amountValue = key => item[key] && item.id ? item[key] / 100 : (item[key] || '');
  const maximum = 'max="' + today() + '"';
  return `<div class="field-grid">
    ${input('merchant', 'Merchant name *', item.merchant, 'text', 'required maxlength="100" placeholder="e.g. Skyline Travel"')}
    ${select('method', 'Payment method *', state.methods, item.method)}
    ${input('original', 'Original amount (₹) *', amountValue('original'), 'number', 'required min=".01" step=".01"')}
    ${input('expected', 'Expected refund (₹) *', amountValue('expected'), 'number', 'required min=".01" step=".01"')}
    ${input('merchantRefund', 'Merchant-reported refund (₹, optional)', amountValue('merchantRefund'), 'number', 'min=".01" step=".01"')}
    ${input('paid', 'Payment date *', item.paid, 'date', 'required ' + maximum)}
    ${input('cancelled', 'Return or cancellation date', item.cancelled, 'date', maximum)}
    ${input('transaction', 'Original transaction ID', item.transaction, 'text', 'maxlength="100"')}
    ${input('orderId', 'Order ID', item.orderId, 'text', 'maxlength="100"')}
    ${input('initiated', 'Refund initiation date', item.initiated, 'date', maximum)}
    ${input('due', 'Expected refund date', item.due, 'date')}
    ${input('reference', 'Merchant refund reference', item.reference, 'text', 'maxlength="100"')}
    ${select('stage', 'Case stage', state.stages, item.stage)}
    ${textarea('description', 'Case notes', item.description, 'maxlength="3000"')}
  </div>`;
}
const docForm = (refundId = '') => `<form id="document-form" data-refund="${refundId}"><div class="field-grid">
  ${select('kind', 'Evidence type', state.kinds, state.kinds[0])}
  ${input('file', 'PDF, JPG or PNG (up to 3 MB)', '', 'file', 'required accept=".pdf,.png,.jpg,.jpeg"')}
  <div class="field-grid wide statement-range" hidden>${input('coverageStart', 'Statement start', '', 'date')}${input('coverageEnd', 'Statement end', '', 'date')}</div>
  </div><p class="form-note">RefundOS uses this file to help verify your case. Remove unrelated sensitive information before uploading.</p>
  <div class="form-actions">${submit('Upload evidence', 'upload')}</div></form>`;
function evidenceCards(documents) {
  return documents.length ? documents.map(doc => {
    const suggestions = Object.entries(doc.extracted.suggestions);
    return `<article class="evidence-card"><div class="list-row"><span class="tile-icon mint">${icon('report', 17)}</span><span><strong>${esc(doc.name)}</strong><small>${esc(doc.kind)} · ${esc(doc.extracted.method)}${doc.coverageStart ? ' · ' + date(doc.coverageStart) + ' to ' + date(doc.coverageEnd) : ''}</small></span>
      <a class="icon-btn" href="/api/documents/${doc.id}" aria-label="Download ${esc(doc.name)}">${icon('download', 17)}</a>
      ${button('Remove', 'delete-document', 'button danger-quiet', '', 'data-id="' + doc.id + '"')}</div>
      ${suggestions.length ? `<details class="evidence-detail"><summary>Review extracted details</summary><dl>${suggestions.map(([key, suggestion]) => `<div><dt>${esc(fieldLabel(key))}</dt><dd>${['reference', 'bankReference', 'transaction', 'orderId'].includes(key) ? mask(suggestion.value) : esc(suggestion.value)} <small>${esc(suggestion.confidence)}</small></dd></div>`).join('')}</dl>
        </details>` : '<p class="evidence-note">No structured fields were extracted. Review the original file and enter any relevant details manually.</p>'}
      ${doc.extracted.text ? `<details class="evidence-detail"><summary>View extracted text</summary><pre>${esc(doc.extracted.text.replace(/\b\d[\d -]{8,}\d\b/g, value => '•••• ' + value.replace(/\D/g, '').slice(-4)))}</pre></details>` : ''}
    </article>`;
  }).join('') : empty('No evidence attached', 'Add receipts, confirmations, or bank statements.');
}
function fieldLabel(key) {
  return ({ merchant: 'Merchant', transaction: 'Transaction ID', orderId: 'Order ID', original: 'Payment amount', expected: 'Expected refund', paid: 'Payment date',
    cancelled: 'Return or cancellation date', initiated: 'Refund initiation date', method: 'Payment method', reference: 'Refund reference', bankReference: 'Bank credit reference' })[key] || key;
}
function reminderRows(reminders, controls = true, fixedId = 0) {
  return reminders.length ? reminders.map(reminder => `<div class="list-row"><span class="tile-icon ${reminder.completed ? 'mint' : 'amber'}">${icon(reminder.completed ? 'check' : 'calendar', 17)}</span><span>
    <strong>${reminder.merchant ? `<a href="#case/${reminder.itemId}">${esc(reminder.merchant)}</a>` : date(reminder.date)}${reminder.completed ? ' · Completed' : ''}</strong>
    <small>${reminder.merchant ? date(reminder.date) + (reminder.date <= today() ? ' · Due' : '') : esc(reminder.notes || 'Follow up on your refund')}${reminder.frequency ? ' · Every ' + reminder.frequency + 'd' : ''}</small></span>
    ${controls && !reminder.completed ? button('Done', 'complete-reminder', 'button outline', 'check', `data-id="${reminder.id}" data-case="${fixedId || reminder.itemId}"`) : ''}</div>`).join('') : empty('No follow-ups', 'Scheduled refund reminders will appear here.');
}
function credits(item) {
  return item.candidates.length ? item.candidates.map(credit => `<div class="credit-row"><div class="list-row"><span class="tile-icon ${credit.counted ? 'mint' : 'blue'}">${icon('card', 18)}</span><span><strong>${money(credit.amount)} · ${date(credit.date)}${credit.illustrative ? ' · Illustrative' : ''}</strong><small>${mask(credit.reference)} · ${esc(credit.reason)}</small></span><b>${credit.counted ? 'Counted' : 'Excluded'}</b></div>
      <p class="form-note">Matched: ${esc(credit.matched?.join(', ') || 'No fields matched')}. ${credit.missing?.length ? 'Needs review: ' + esc(credit.missing.join(', ')) + '.' : ''}</p>
      <div class="row-actions">${credit.documentId ? `<a href="/api/documents/${credit.documentId}" class="text-link">Statement ${icon('download', 15)}</a>` : ''}
      ${credit.decision !== 'confirm' && !credit.counted ? button('Confirm', 'credit-decision', 'button outline', 'check', `data-id="${credit.id}" data-decision="confirm"`) : ''}
      ${credit.decision !== 'reject' ? button('Reject', 'credit-decision', 'button outline', '', `data-id="${credit.id}" data-decision="reject"`) : ''}
      ${credit.decision !== 'auto' ? button('Reset decision', 'credit-decision', 'button outline', '', `data-id="${credit.id}" data-decision="auto"`) : ''}
      ${button('Remove', 'delete-credit', 'button danger-quiet', '', `data-id="${credit.id}"`)}</div></div>`).join('') : empty('No recorded bank credits', 'Add a credit from a statement to check the amount, date, and reference.');
}
function section(title, copy, content, action = '') {
  return `<section class="panel detail-section"><div class="section-head padded"><div><h2>${title}</h2>${copy ? '<p>' + copy + '</p>' : ''}</div>${action}</div>${content}</section>`;
}
function casePanels(record, journey = null) {
  const { item } = record;
    const evidenceTypes = [
      ['Original payment proof', ['Payment receipt']], ['Return confirmation', ['Return proof','Cancellation confirmation','Pickup confirmation','Courier receipt']],
      ['Merchant refund confirmation', ['Refund confirmation']], ['Bank statement', ['Bank statement']]
    ];
    const checklist = `<div class="analysis-content"><strong>Evidence available</strong><ul>${evidenceTypes.map(([label,kinds]) =>
      `<li>${esc(label)} · ${item.documents.some(doc => kinds.includes(doc.kind)) ? 'Uploaded' : 'Not uploaded'}</li>`).join('')}</ul><p>File presence alone does not establish that a refund was received.</p></div>`;
  const complaints = item.complaints.length ? item.complaints.map(saved => `<div class="list-row"><span class="tile-icon mint">${icon('report', 17)}</span><span><strong>${esc(saved.type)}</strong><small>Updated ${date(saved.updated)}</small></span>
    ${button('Edit', 'edit-complaint', 'button outline', '', `data-id="${saved.id}"`)}<a class="icon-btn" aria-label="Download complaint PDF" href="/api/refunds/${item.id}/complaints/${saved.id}/pdf">${icon('download', 18)}</a></div>`).join('') : empty('No saved complaints', 'Generate an editable draft when you need to follow up.');

  const assessment = '<div class="analysis-content"><strong>' + esc(item.title) + '</strong><p>' + esc(item.explanation) +
    '</p><p>' + esc(item.action) + '</p>' + item.warnings.map(warning => '<p>' + esc(warning) + '</p>').join('') + '</div>';
  return {
    timing: recovery.timing(record, journey),
    proof: recovery.proof(record),
      verification: '<div><h3>Bank credit matching</h3>' + assessment +
        `<div class="analysis-content"><strong>Calculation</strong><p>Original payment ${money(item.original)} · Expected ${money(item.expected)} · Bank credits counted ${money(item.bankReceived)} · Remaining bank amount ${money(Math.max(0,item.expected - item.bankReceived))}</p></div>` + checklist + credits(item) +
      button('Add credit', 'credit-dialog', 'button outline', 'plus') + recovery.verification(record) + '</div>',
    escalation: '<div><p>Prepare an editable follow-up or complaint. Nothing is sent automatically.</p>' +
      recovery.escalation(record) + (item.complaints.length ? '<h3>Saved complaints</h3>' + complaints : '') +
      '<div class="recovery-body row-actions">' + button('Generate complaint', 'complaint-dialog', 'button outline', 'spark') +
      button('Schedule follow-up', 'reminder-dialog', 'button outline', 'calendar') + '</div>' +
      (item.reminders.length ? reminderRows(item.reminders, true, item.id) : '') + '</div>',
    tools: '<div class="row-actions">' + button('Edit transaction', 'edit-case', 'button outline') +
      button('Delete case', 'delete-case', 'button danger-quiet') + '</div>',
    pilot: state.pilot?.participant ? pilotUi.caseActions(item) : ''
  };
}

function casePage(item, record) {
  const panels = casePanels(record);
  const open = item.assistantId ? link('refund-assistant/' + item.assistantId, 'Open refund journey', 'button primary', 'activity') :
    button('Start guided recovery', 'assistant-adopt', 'button primary', 'activity', 'data-id="' + item.id + '"');
  const summary = `<div class="section-head">${badge(item.status)}</div><dl class="fact-grid">
    <div><dt>Expected refund</dt><dd>${money(item.expected)}</dd></div>
    <div><dt>Verified bank credits</dt><dd>${money(item.bankReceived)}</dd></div>
    <div><dt>Remaining bank amount</dt><dd>${money(Math.max(0,item.expected - item.bankReceived))}</dd></div></dl>
    <p>${esc(item.action)}</p>`;
  const timeline = '<ol class="assistant-timeline">' + item.activity.slice().reverse()
    .map(event => '<li>' + date(event.created) + ' · ' + esc(event.description) + '</li>').join('') +
    '</ol><details><summary>Timing and policy</summary>' + panels.timing + '</details>';
  const messages = (record.details.communications || []).map(entry => `<article><h3>${date(entry.date)} · ${esc(entry.direction)}</h3><pre class="communication-original">${esc(entry.text)}</pre></article>`).join('');
  const evidence = button('Upload evidence', 'upload-dialog', 'button outline', 'upload') + evidenceCards(item.documents) + panels.proof +
    (messages ? '<h3>Saved communications</h3>' + messages : '');
  const next = panels.escalation + `<div class="row-actions">${open}<a class="button outline" href="/api/refunds/${item.id}/evidence-report">Download case report</a></div>` + panels.pilot;
  return pageHead(esc(item.merchant), esc(item.category), panels.tools) +
    caseLayout({ summary, timeline, evidence, verification:panels.verification, next });
}

function settings() {
  return pageHead('Settings', 'Manage your profile and refund matching preferences.') +
    (state.pilot?.admin ? '<p><a class="button outline" href="#pilot-admin">Pilot administration</a></p>' : '') +
    (state.pilot?.participant ? '<p>' + button('Report a problem', 'pilot-report', 'button outline') + '</p>' : '') +
    `<section class="panel padded roomy settings-panel"><h2>Personal profile</h2><form id="settings-form"><div class="field-grid">${input('name', 'Full name', state.user.name, 'text', 'required maxlength="80"')}
    ${input('email', 'Email', state.user.email || 'Demo workspace', 'text', 'disabled')}${input('tolerance', 'Matching tolerance after expected date (days)', state.user.tolerance, 'number', 'min="0" max="120" required')}</div>
    <label>Document retention <select name="retentionDays"><option value="0" ${state.user.retentionDays === 0 ? 'selected' : ''}>Until I delete them</option><option value="30" ${state.user.retentionDays === 30 ? 'selected' : ''}>30 days</option><option value="90" ${state.user.retentionDays === 90 ? 'selected' : ''}>90 days</option><option value="365" ${state.user.retentionDays === 365 ? 'selected' : ''}>365 days</option></select></label>
    <p class="form-note">Retention starts at upload and applies to existing evidence. Expiration also removes linked credits.</p>
    <p class="form-note">Credits dated outside this window can be reviewed manually from the case.</p><div class="form-actions">${submit('Save settings')}</div></form></section>
    <section class="panel padded roomy settings-panel"><h2>Workspace access</h2><p><a href="/privacy">Privacy and security</a> · <a href="/terms">Terms</a></p>
    <p>${link('evidence-vault','Review saved evidence','text-link')}</p><p class="body-copy">${state.user.demo ? 'This workspace includes illustrative refund cases. Create a personal account for your own records.' : 'Your documents are available only while signed into this account.'}</p><div class="row-actions">${state.user.demo ? link('register', 'Create personal account', 'button primary') : ''}${button('Sign out', 'logout', 'button outline', 'logout')}${button('Delete account', 'delete-account', 'button outline')}</div>
    ${state.user.demo ? '' : input('delete-account-password', 'Password for account deletion', '', 'password', 'autocomplete="current-password"')}</section>`;
}
function welcome() {
  return `<div class="welcome"><header class="welcome-nav">${brand('welcome')}<nav>${link('login', 'Sign in', 'button outline')}${link('register', 'Create account', 'button primary')}</nav></header>
    <p class="welcome-legal"><a href="/privacy">Privacy and security</a> · <a href="/terms">Terms</a></p><section class="welcome-hero"><div><div class="hero-kicker">${icon('shield', 16)} REFUND INTELLIGENCE</div><h1>Make sure your money actually comes back.</h1><p>Track refunds, match them to bank credits, and prepare a follow-up with your evidence in one place.</p><div class="row-actions">${link('register', 'Get started', 'button primary', 'arrow')}${button('Explore fictional demo', 'demo', 'button outline')}</div></div>
      <div class="welcome-example panel padded roomy"><div class="eyebrow muted-eyebrow">HOW IT WORKS</div><h2>From promise to bank credit</h2>
        <ol class="welcome-steps"><li><strong>Record the return</strong><span>Add purchase and merchant confirmation details.</span></li>
        <li><strong>Check the credit</strong><span>Compare the expected refund with your statement.</span></li>
        <li><strong>Follow up</strong><span>Review any unverified balance and prepare a message.</span></li></ol></div></section>
    <section class="welcome-sections"><h2>From payment to verified refund</h2><div class="metric-grid">${[
      ['receipt', 'Track a refund', 'Record your original payment, expected refund, and the merchant’s confirmation.'],
      ['shield', 'Verify the credit', 'Compare statement credits with the refund reference, date, and payment method.'],
      ['report', 'Follow up with evidence', 'Set a reminder or generate a complaint with case details and the amount due.']
    ].map(([glyph, label, copy]) => `<article class="panel padded roomy"><span class="tile-icon mint">${icon(glyph)}</span><h3>${label}</h3><p class="body-copy">${copy}</p></article>`).join('')}</div><section class="panel padded roomy"><h3>Private evidence</h3><p class="body-copy">Uploaded documents are stored in your workspace for refund verification. Use receipts and statements with PINs, CVVs, or other unnecessary sensitive details removed.</p></section></section></div>`;
}
const pilotUi = pilotViews({ api, esc, input, submit, button, modal });

function auth(view) {
  const signup = view === 'register';
  const reset = view === 'reset';
  return `<div class="auth-shell"><header class="welcome-nav">${brand('welcome')}${link('welcome', 'About RefundOS', 'button outline')}</header><main class="panel padded roomy auth-panel">
    <span class="tile-icon mint">${icon('lock')}</span><h1>${signup ? 'Create your account' : reset ? 'Reset your password' : 'Sign in to RefundOS'}</h1>
    <p class="body-copy">${signup ? 'Keep your refund cases and supporting evidence in one workspace.' : reset ? 'Use the recovery code you saved when you created or recovered your account.' : 'Open your personal refund workspace.'}</p>
    ${signup && state.pilot?.enabled ? pilotUi.notice() : ''}
    <form id="auth-form" data-view="${view}">${signup ? input('name', 'Full name', '', 'text', 'required maxlength="80" autocomplete="name"') : ''}
    ${input('email', 'Email address', '', 'email', 'required maxlength="254" autocomplete="email"')}
    ${reset ? input('code', 'Recovery code', '', 'text', 'required maxlength="100"') : ''}
    ${input('password', reset ? 'New password' : 'Password', '', 'password', 'required maxlength="128" ' + (signup || reset ? 'minlength="12" autocomplete="new-password"' : 'autocomplete="current-password"'))}
    ${signup && state.pilot?.enabled ? pilotUi.consent() : ''}
    ${submit(signup ? 'Create account' : reset ? 'Reset password' : 'Sign in', 'arrow')}</form>
    <div class="auth-links">${view === 'login' ? link('reset', 'Forgot password?', 'text-link') : link('login', 'Back to sign in', 'text-link')}${view === 'login' ? link('register', 'Create account', 'text-link') : ''}</div></main></div>`;
}

async function render() {
  const version = ++routeVersion;
  app.setAttribute('aria-busy','true');
  const view = page();
  let content;
  try {
    if (view === 'welcome') { app.innerHTML = welcome(); return; }
    if (['login', 'register', 'reset'].includes(view)) { app.innerHTML = auth(view); return; }
    if (!state.user) { go('welcome'); return; }
    const match = /^(?:case|recovery\/case)\/(\d+)$/.exec(view);
    if (match) {
      const [item, record] = await Promise.all([api('refunds/' + match[1]), recovery.open(match[1])]);
      if (version !== routeVersion) return;
      state.item = item;
      if (item.assistantId) { go('refund-assistant/' + item.assistantId); return; }
      content = casePage(item, record);
    } else if (['verification','recovery-assistant'].includes(view)) {
      go('refund-assistant'); return;
    } else if (view === 'evidence-vault') {
      content = await workspaceTool(view);
    } else if (view === 'overview') {
      const dashboard = await api('refund-assistant/dashboard');
      if (version !== routeVersion) return;
      content = overview(dashboard);
    }
    else if (view === 'add') { go('refund-assistant/new'); return; }
    else if (view === 'notifications') { go('overview'); return;
    } else if (/^refund-assistant(?:\/(?:new|\d+))?$/.test(view)) {
      content = await assistantUI.view(view, item => { if (version === routeVersion) state.item = item; });
    } else if (['refunds','verification','insights','reports','recovery'].includes(view) || view.startsWith('recovery/')) {
      go('refund-assistant'); return;
    } else if (view === 'pilot-admin' && state.pilot?.admin) content = await pilotUi.dashboard();
    else if (view === 'settings') content = settings();
    else { go('overview'); return; }
    if (version !== routeVersion) return;
    app.innerHTML = shell(match ? 'detail' : view === 'refund-assistant/new' ? view : view.startsWith('refund-assistant/') ? 'refund-assistant' : view, content);
    if (pendingFocus) {
      document.getElementById(pendingFocus)?.scrollIntoView({ block:'start' });
      pendingFocus = '';
    }
  } catch (error) {
    if (version !== routeVersion) return;
    app.innerHTML = shell('overview', empty('Unable to open this page', esc(error.message), link('overview', 'Return to dashboard', 'button primary')));
  } finally {
    if (version === routeVersion) app.removeAttribute('aria-busy');
  }
}
async function refresh() {
  state.list = state.user ? await api('refunds') : [];
}
async function refreshPage() {
  await refresh();
  await render();
}
const caseApi = (section = '', id = state.item?.id) => 'refunds/' + id + (section ? '/' + section : '');
function confirmAction(title, description, action, attributes = '') {
  modal(title, `<p class="body-copy">${description}</p><div class="form-actions">${button('Cancel', 'dismiss', 'button outline')}${button('Remove', action, 'button danger', '', attributes)}</div>`);
}
function creditDialog() {
  const item = state.item;
  const docs = item.documents.filter(doc => doc.kind === 'Bank statement');
  if (!docs.length) {
    modal('Add a bank credit', `<p class="body-copy">First upload a bank statement showing the credit. You can then record the relevant entry and verify it against this case.</p>${button('Upload statement', 'upload-statement', 'button primary', 'upload')}`);
    return;
  }
  modal('Record a statement credit', `<form id="credit-form"><div class="field-grid">
    <label class="field wide"><span>Bank statement *</span><select name="documentId">${docs.map(doc => `<option value="${doc.id}">${esc(doc.name)}</option>`).join('')}</select></label>
    ${input('amount', 'Credit amount (₹) *', '', 'number', 'required min=".01" step=".01"')}
    ${input('date', 'Credit date *', '', 'date', 'required max="' + today() + '"')}
    ${input('merchant', 'Merchant as shown on statement', '', 'text', 'maxlength="100"')}
    ${select('method', 'Payment method', state.methods, item.method)}
    ${input('reference', 'Bank credit reference *', '', 'text', 'required maxlength="100"')}
      </div><p class="form-note">Enter a credit shown on the selected statement. Suggestions require your review before saving.</p>
      <div class="form-actions">${button('Fill from statement', 'fill-credit', 'button outline')}${submit('Check credit', 'check')}</div></form>`);
}
function complaintDialog(saved) {
  modal(saved ? 'Edit complaint draft' : 'Generate a complaint', `<form id="complaint-form" data-id="${saved?.id || ''}">${select('type', 'Recipient', state.formats, saved?.type)}
    <p class="form-note">Review the facts and add any missing evidence before sharing the draft.</p>
    ${textarea('content', 'Complaint draft', saved?.content || '', 'maxlength="18000" placeholder="Generate a draft from this case"')}
    <div class="form-actions">${button('Generate draft', 'generate-complaint', 'button outline', 'spark')}${button('Copy', 'copy-complaint', 'button outline')}${submit('Save draft')}</div></form>`);
}
function recoveryDialog(code) {
  modal('Save your recovery code', `<p class="body-copy">Use this code to reset your password. Store it somewhere private. You’ll receive a new code after each reset.</p><code class="recovery-code">${esc(code)}</code><div class="form-actions">${button('Copy code', 'copy-recovery', 'button outline')}${button('Done', 'dismiss', 'button primary')}</div>`);
}
async function upload(form) {
  const fields = formData(form);
  const file = fields.file;
  if (!file?.size || file.size > 3 * 1024 * 1024) throw Error('Choose a PDF, JPG, or PNG file up to 3 MB.');
  if (!window.confirm('Allow RefundOS to store and process this evidence to verify your refund? Redact full card and account numbers. Remove any passwords, PINs, CVVs or OTPs before uploading.')) throw Error('Upload cancelled.');
  const encoded = await new Promise((done, reject) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const { kind, coverageStart, coverageEnd, assistantStage } = fields;
  return api('documents', 'POST', { consent: true, kind, coverageStart, coverageEnd, name: file.name, data: encoded, refundId: form.dataset.refund,
    ...(form.dataset.assistant ? { assistantId: Number(form.dataset.assistant), assistantStage } : {}),
    ...(fields.communicationSource ? { communication: { source: fields.communicationSource, communicationDate: fields.communicationDate } } : {}) });
}
document.addEventListener('submit', async event => {
  const form = event.target;
  event.preventDefault();
  const submitter = event.submitter;
  if (submitter?.disabled) return;
  if (submitter) submitter.disabled = true;
  try {
    const values = formData(form);
    if (form.id === 'auth-form') {
      const view = form.dataset.view;
      const response = await api(view, 'POST', values);
      if (response.user) {
        Object.assign(state, await api('session'));
        await refresh();
        go('overview');
      } else go('login');
      if (response.recoveryCode) recoveryDialog(response.recoveryCode);
    } else if (form.id.startsWith('assistant-')) {
      await assistantUI.handleForm(form, values, submitter);
    } else if (form.id.startsWith('pilot-')) {
      await pilotUi.submitForm(form, values);
      if (form.id === 'pilot-invite') return;
      dialog.close();
      toast(form.id === 'pilot-feedback' ? 'Feedback saved' : 'Problem report sent');
    } else if (form.id === 'document-form') {
      if (submitter) submitter.textContent = 'Reading document…';
      try {
        let doc;
        try { doc = await upload(form); }
        catch (error) {
          if (state.pilot?.participant && error.message !== 'Upload cancelled.') pilotUi.report(Number(form.dataset.refund) || null, 'upload');
          throw error;
        }
        dialog.close();
        await refreshPage();
        toast(doc.extracted.text ? 'Evidence uploaded. Review the extracted details.' : 'Evidence uploaded. Enter any details manually.');
      } finally { if (submitter) submitter.textContent = 'Upload evidence'; }
    } else if (form.id === 'edit-form') {
      await api(caseApi(), 'PATCH', values);
      dialog.close();
      await refreshPage();
      toast('Case updated');
    } else if (form.id === 'credit-form') {
      await api(caseApi('credits'), 'POST', values);
      dialog.close();
      await refreshPage();
      toast('Credit added and verification updated');
    } else if (form.id === 'reminder-form') {
      await api(caseApi('reminders'), 'POST', values);
      dialog.close();
      await refreshPage();
      toast('Follow-up scheduled');
    } else if (form.id === 'complete-form') {
      await api(caseApi('reminders/' + form.dataset.id, form.dataset.case), 'PATCH', values);
      dialog.close();
      await refreshPage();
      toast('Follow-up completed');
    } else if (form.id === 'complaint-form') {
      await api(caseApi('complaints' + (form.dataset.id ? '/' + form.dataset.id : '')), 'PUT', values);
      dialog.close();
      await refreshPage();
      toast('Complaint draft saved');
    } else if (form.dataset.recovery) {
      await recovery.handleForm(form);
    } else if (form.id === 'settings-form') {
      const result = await api('profile', 'PATCH', { ...values, retentionDays: Number(values.retentionDays) });
      state.user = result.user;
      await refreshPage();
      toast('Settings saved');
    }
  } catch (error) { toast(error.message, true); }
  finally { if (submitter) submitter.disabled = false; }
});
function updateCaseBrowser(browser) {
  const query = browser.querySelector('[data-case-search]')?.value.trim().toLowerCase() || '';
  const filter = browser.querySelector('[data-overview-filter][aria-pressed="true"]')?.dataset.overviewFilter || 'all';
  const sort = browser.querySelector('[data-case-sort]')?.value || 'recent';
  const body = browser.querySelector('[data-case-list]');
  const rows = [...browser.querySelectorAll('[data-case-row]')];
  rows.sort((a,b) => sort === 'amount' ? Number(b.dataset.amount) - Number(a.dataset.amount) || Number(a.dataset.index) - Number(b.dataset.index)
    : sort === 'merchant' ? (a.dataset.merchant || a.cells?.[0]?.textContent || '').localeCompare(b.dataset.merchant || b.cells?.[0]?.textContent || '') : Number(a.dataset.index) - Number(b.dataset.index));
  let visible = 0;
  for (const row of rows) {
    const matches = (!query || (row.dataset.search || row.cells?.[0]?.textContent || '').toLowerCase().includes(query)) &&
      (filter === 'all' || (filter === 'attention' ? row.dataset.attention === 'true' : row.dataset.verified === 'true'));
    row.hidden = !matches;
    if (matches) visible++;
    body?.append(row);
  }
  const empty = browser.querySelector('[data-filter-empty]');
  if (empty) empty.hidden = visible > 0 || rows.length === 0;
  const count = browser.querySelector('[data-result-count]');
  if (count) count.textContent = `${visible} of ${rows.length} cases`;
}
document.addEventListener('input', event => {
  if (event.target.matches('[data-case-search]')) updateCaseBrowser(event.target.closest('[data-case-browser]'));
  if (event.target.matches('[data-vault-search]')) {
    const vault = event.target.closest('[data-vault]');
    const query = event.target.value.trim().toLowerCase();
    let visible = 0;
    vault.querySelectorAll('[data-vault-item]').forEach(item => {
      item.hidden = !item.textContent.toLowerCase().includes(query);
      if (!item.hidden) visible++;
    });
    vault.querySelector('[data-vault-empty]').hidden = visible > 0;
  }
});
document.addEventListener('change', event => {
  if (event.target.matches('[data-case-sort]')) updateCaseBrowser(event.target.closest('[data-case-browser]'));
  if (event.target.name === 'intakeMode') {
    const notes = event.target.form.querySelector('[data-intake-notes]');
    if (notes) notes.hidden = event.target.value === 'manual';
  }
});
let scrollFrame = 0;
window.addEventListener('scroll', () => {
  if (scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    const nav = document.querySelector('.case-nav');
    if (!nav) return;
    const buttons = [...nav.querySelectorAll('[data-target]')];
    let current = buttons[0];
    for (const button of buttons) {
      if (document.getElementById(button.dataset.target)?.getBoundingClientRect().top <= 165) current = button;
    }
    for (const button of buttons) {
      if (button === current) button.setAttribute('aria-current','location');
      else button.removeAttribute('aria-current');
    }
  });
}, { passive:true });
document.addEventListener('click', async event => {
  const filter = event.target.closest('[data-overview-filter]');
  if (filter) {
    const browser = filter.closest('[data-case-browser]');
    browser.querySelectorAll('[data-overview-filter]').forEach(button => button.setAttribute('aria-pressed',String(button === filter)));
    updateCaseBrowser(browser);
    return;
  }
  const toolLink = event.target.closest('[data-tool-target]');
  if (toolLink && !event.ctrlKey && !event.metaKey && !event.shiftKey) pendingFocus = toolLink.dataset.toolTarget;
  const control = event.target.closest('[data-action]');
  if (!control || control.disabled) return;
  const { action, id, decision } = control.dataset;
  control.disabled = true;
  try {
    if (action === 'case-section') {
      const target = document.getElementById(control.dataset.target);
      target?.focus({ preventScroll:true });
      target?.scrollIntoView({ behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block:'start' });
    }
    else if (action === 'dismiss') dialog.close();
    else if (action.startsWith('assistant-')) await assistantUI.handleAction(action, control);
    else if (action === 'pilot-feedback') pilotUi.feedback(Number(id));
    else if (action === 'pilot-report') pilotUi.report(id ? Number(id) : null);
    else if (action === 'pilot-disable' || action === 'pilot-enable') {
      const disabled = action === 'pilot-disable';
      if (!window.confirm(disabled ? 'Disable this pilot account and end its sessions?' : 'Enable this pilot account?')) return;
      await api('pilot/admin/participants/' + Number(id), 'PATCH', { disabled });
      await render();
    }
    else if (action === 'menu') {
      const workspace = document.querySelector('.workspace');
      const expanded = workspace.classList.toggle('menu-open');
      const toggle = workspace.querySelector('.mobile-toggle');
      toggle.setAttribute('aria-expanded', String(expanded));
      if (expanded) workspace.querySelector('.nav-link.active')?.focus();
      else toggle.focus();
    }
    else if (action === 'demo') {
      await api('demo', 'POST', {});
      Object.assign(state, await api('session'));
      await refresh();
      go('overview');
    } else if (action === 'logout' || action === 'delete-account') {
      if (action === 'delete-account') {
        const password = state.user.demo ? '' : document.querySelector('[name="delete-account-password"]')?.value;
        if (!state.user.demo && !password) throw Error('Enter your password to delete the account.');
        if (!window.confirm('Permanently delete your account, refund records and evidence?')) return;
        await api('account', 'DELETE', { confirm: 'DELETE', password });
      } else await api('logout', 'POST', {});
      state.user = null;
      if (state.pilot) state.pilot = { enabled: true };
      state.list = [];
      go('welcome');
    } else if (action === 'edit-case') {
      modal('Edit refund details', `<form id="edit-form">${select('category', 'Category', state.categories, state.item.category)}${caseFields(state.item)}<div class="form-actions">${submit('Save changes')}</div></form>`);
    } else if (action === 'upload-dialog' || action === 'upload-statement') {
      modal('Upload supporting evidence', docForm(state.item.id));
      if (action === 'upload-statement') {
        const kind = document.querySelector('#document-form select[name="kind"]');
        kind.value = 'Bank statement';
        kind.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } else if (action === 'delete-case') confirmAction('Delete refund case?', 'This permanently removes the case, its evidence, and related records.', 'confirm-case');
    else if (action === 'confirm-case') {
      await api(caseApi(), 'DELETE');
      dialog.close();
      await refresh();
      go('refund-assistant');
      toast('Refund case removed');
    } else if (action === 'delete-document') {
      confirmAction('Remove document?', 'This permanently removes the file and any bank credits linked to it.', 'confirm-document', `data-id="${id}"`);
    } else if (action === 'confirm-document') {
      await api('documents/' + id, 'DELETE');
      dialog.close();
      await refreshPage();
      toast('Evidence removed');
    } else if (action === 'credit-dialog') creditDialog();
    else if (action === 'fill-credit') {
      const form = document.querySelector('#credit-form');
      const doc = state.item.documents.find(entry => entry.id === form.elements.documentId.value);
      const suggestions = doc?.extracted?.suggestions || {};
      const keys = { amount:'creditAmount', date:'creditDate', reference:'bankReference' };
      if (!Object.values(keys).some(key => suggestions[key])) throw Error('No single labeled credit was extracted. Enter the statement details manually.');
      for (const [field,key] of Object.entries(keys)) if (suggestions[key]) form.elements[field].value = suggestions[key].value;
      toast('Review the suggested credit against the statement before saving.');
    }
    else if (action === 'credit-decision') {
      await api(caseApi('credits/' + id), 'PATCH', { decision });
      await refreshPage();
      toast('Verification updated');
    } else if (action === 'delete-credit') confirmAction('Remove bank credit?', 'The case balance will be recalculated.', 'confirm-credit', `data-id="${id}"`);
    else if (action === 'confirm-credit') {
      await api(caseApi('credits/' + id), 'DELETE');
      dialog.close();
      await refreshPage();
      toast('Credit removed');
    } else if (action === 'reminder-dialog') {
      modal('Schedule a follow-up', `<form id="reminder-form"><div class="field-grid">${input('date', 'Follow-up date', today(), 'date', 'required')}
        <label class="field"><span>Repeat</span><select name="frequency"><option value="0">Once</option><option value="1">Daily</option><option value="7">Weekly</option><option value="14">Every two weeks</option><option value="30">Every 30 days</option></select></label>
        ${textarea('notes', 'Notes', '', 'maxlength="2000"')}</div><div class="form-actions">${submit('Schedule', 'calendar')}</div></form>`);
    } else if (action === 'complete-reminder') {
      const caseId = control.dataset.case;
      const reminder = state.list.find(item => item.id === Number(caseId))?.reminders.find(item => item.id === Number(id));
      modal('Complete follow-up', `<form id="complete-form" data-id="${id}" data-case="${caseId}">${textarea('notes', 'Conversation notes', reminder?.notes || '', 'maxlength="2000"')}<div class="form-actions">${submit('Mark completed', 'check')}</div></form>`);
    } else if (action === 'complaint-dialog') complaintDialog();
    else if (action === 'edit-complaint') complaintDialog(state.item.complaints.find(saved => saved.id === Number(id)));
    else if (action === 'generate-complaint') {
      const form = document.querySelector('#complaint-form');
      const result = await api(caseApi('complaints'), 'POST', { type: form.elements.type.value });
      form.elements.content.value = result.content;
      form.elements.content.focus();
    } else if (action === 'copy-complaint' || action === 'copy-recovery') {
      const value = action === 'copy-recovery' ? document.querySelector('.recovery-code').textContent : document.querySelector('#complaint-form textarea').value;
      if (!value.trim()) throw Error('Generate or enter a draft first.');
      await navigator.clipboard.writeText(value);
      toast('Copied to clipboard');
    } else await recovery.handleAction(action, control);
  } catch (error) { toast(error.message, true); }
  finally { control.disabled = false; }
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.closest('#document-form') && target.name === 'kind') {
    const range = target.form.querySelector('.statement-range');
    range.hidden = target.value !== 'Bank statement';
    if (range.hidden) range.querySelectorAll('input').forEach(field => { field.value = ''; });
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') document.querySelector('.menu-open .nav-backdrop')?.click();
});
const assistantUI = refundAssistantUI({ api, state, input, textarea, submit, link, button, pageHead, esc, money, date, badge,
  docForm, modal, go, refresh, render, toast, openCase: id => recovery.open(id), casePanels });
const recovery = recoveryUI({ api, date, today, money, esc, icon, input, select, textarea, submit, link, button, section, empty, pageHead,
  toast, go, modal, dialog, state, render, refresh, caseFields, docForm, badge, formData });
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });
try {
  Object.assign(state, await api('session'));
  await refresh();
  await render();
} catch (error) {
  app.innerHTML = `<div class="loading">${esc(error.message)} <a href="/">Reload RefundOS</a></div>`;
}
