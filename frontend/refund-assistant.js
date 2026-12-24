import { communicationUI } from './communications.js';
import { caseLayout } from './case-layout.js';

const fields = {
  merchant: ['Merchant', 'text'], category: ['Refund category', 'choice'], product: ['Product or service', 'text'],
  orderId: ['Order ID', 'text'], original: ['Original payment (₹)', 'amount'], expected: ['Expected refund (₹)', 'amount'],
  merchantRefund: ['Merchant-reported refund (₹, optional)', 'amount'],
  paid: ['Purchase date', 'date'], cancelled: ['Return or cancellation date', 'date'], method: ['Payment method', 'choice'],
  initiated: ['Refund initiation date (optional)', 'date'], returnReference: ['Return reference', 'text'],
  reference: ['Refund reference', 'text'], due: ['Expected refund date', 'date']
};
const sourceNames = {
  confirmed: 'Confirmed by you', user: 'User-provided', extracted: 'Extracted from evidence · review', estimated: 'Estimated', unknown: 'Unknown'
};

export function refundAssistantUI({ api, state, input, textarea, submit, link, button, pageHead, esc, money, date, badge, docForm, modal, go, refresh, render, toast, openCase, casePanels }) {
  let stages = [];
  const messages = communicationUI({ api, input, textarea, submit, button, esc, date, docForm, modal, title: key => title(key) });
  const title = key => stages.find(stage => stage.key === key)?.label || key;
  const option = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
  const pathOf = id => 'refund-assistant/' + id;
  const action = (label, name, id) => button(label, name, 'button outline', '', 'data-id="' + id + '"');
  const start = () => link('refund-assistant/new', 'Start Recovery', 'button primary', 'plus');
  const listLink = () => link('refund-assistant', 'Back to recovery cases', 'button outline');
  const moneyOrUnknown = value => value === null || value === '' || value === undefined ? 'Unknown' : money(value);
  const asMinor = value => value ? Math.round(Number(value) * 100) : null;
  function fieldControl(key, value = '') {
    const [label, type] = fields[key];
    const safeValue = value ?? '';
    if (type === 'choice') {
      const choices = key === 'method' ? state.methods : state.categories;
      return `<label class="field"><span>${label}</span><select name="${key}">${option('', 'Unknown', !safeValue)}
        ${choices.map(choice => option(choice, choice, choice === safeValue)).join('')}</select></label>`;
    }
    const attributes = type === 'amount' ? 'min=".01" max="999999999.99" step=".01"' : type === 'text' ? 'maxlength="150"' : '';
    return input(key, label, safeValue, type === 'amount' ? 'number' : type, attributes);
  }

  function suggestions(item, key) {
    const matches = item.documents.filter(doc => doc.suggestions[key]);
    const current = item.fields[key];
    const result = matches.map(doc => {
      const value = doc.suggestions[key].value;
      return `<li><strong>${esc(value)}</strong> · ${esc(doc.name)} ${button(item.refundId ? 'Use and confirm value' : 'Use extracted value', 'assistant-suggestion', 'button outline', '',
        `data-id="${item.id}" data-doc="${esc(doc.id)}" data-key="${key}"`)}</li>`;
    });
    const text = item.textSuggestions[key]?.value;
    if (text && String(current || '') !== String(text)) result.push(`<li><strong>${esc(text)}</strong> · Your description
      ${button('Use this detail', 'assistant-suggestion', 'button outline', '', `data-id="${item.id}" data-key="${key}"`)}</li>`);
    return result.length ? `<details><summary>Review available suggestions</summary><ul>${result.join('')}</ul></details>` : '';
  }

  function detailsForm(item) {
    const gap = item.missing[0];
    const nextQuestion = !item.refundId && gap ? `<section class="panel padded roomy">
      <h2>Next question</h2><p>${esc(gap.question)}</p>
      <form id="assistant-answer" data-id="${item.id}" data-key="${gap.key}">
        ${fieldControl(gap.key, item.fields[gap.key])}
        <div class="row-actions">${submit('Save answer')}${gap.optional ? action('I don’t have it', 'assistant-skip-order', item.id) : ''}</div>
      </form></section>` : '';
    return nextQuestion + `<div id="case-details">
      <h3>Review case information</h3><p>Review any suggestions against the original evidence. You can leave an unknown field blank and return later.</p>
      <form id="assistant-details" data-id="${item.id}">
        ${item.documents.some(doc => Object.keys(doc.suggestions).some(key => key in fields)) ? action('Fill empty fields from evidence', 'assistant-fill', item.id) : ''}
        <div class="field-grid">${Object.keys(fields).map(key => `<div>${fieldControl(key, item.fields[key])}
          <small>${sourceNames[item.sources[key]?.type || 'unknown']}${item.sources[key]?.documentId
            ? ' · ' + esc(item.documents.find(doc => doc.id === item.sources[key].documentId)?.name || 'Evidence removed') : ''}</small>${suggestions(item,key)}</div>`).join('')}</div>
        ${textarea('notes', 'What did you return or cancel?', item.notes || '', 'maxlength="3000"')}
        ${!item.refundId ? `<label><input name="estimate" type="checkbox"${item.sources.expected?.type === 'estimated' ? ' checked' : ''}> The expected amount is an estimate. I’ll verify it before activating the case.</label>` : ''}
        <label class="field"><span>Evidence for expected refund date</span><select name="dueEvidence">
          ${option('', 'No supporting evidence', !item.dueEvidence)}
          ${item.documents.map(doc => option(doc.id, doc.name, item.dueEvidence === doc.id)).join('')}
        </select></label>
        <label><input type="checkbox" name="confirmDueEvidence"> I checked that this document supports the date entered.</label>
        <label><input type="checkbox" name="reviewExtracted"> I checked the extracted values against the original evidence.</label>
        ${!item.refundId ? '<label><input type="checkbox" name="confirm"> I confirm the return or cancellation has been requested.</label>' : ''}
        <div class="form-actions">${submit(item.refundId ? 'Save details' : 'Save draft')}
          ${!item.refundId ? '<button class="button primary" type="submit" name="activate" value="yes">Start verification</button>' : ''}
        </div>
      </form></div>`;
  }

  function progress(item) {
    if (!item.refundId) return '';
    const visited = new Set(item.timeline.filter(event => event.type === 'stage').map(event => event.stage));
    return `<div><h3>Return milestones</h3>
      <ol class="assistant-progress">${stages.map(stage => `<li${stage.key === item.stage ? ' aria-current="step"' : ''}>
        <span>${esc(stage.label)}</span><small>${stage.key === item.stage ? 'Current' : visited.has(stage.key) ? 'Recorded' : 'Unrecorded'}</small></li>`).join('')}</ol>
      <form id="assistant-progress" data-id="${item.id}">
        <label class="field"><span>Update milestone</span><select name="stage">${stages.map(stage => option(stage.key, stage.label, stage.key === item.stage)).join('')}</select></label>
        ${textarea('note', 'Progress note (optional)', '', 'maxlength="1000"')}
        <label><input name="confirm" type="checkbox" required> I confirm this milestone happened.</label>
        <div class="form-actions">${submit('Save progress')}</div>
      </form></div>`;
  }
  function evidence(item, proof = '') {
    return `<div><h3>Documents</h3>
      <p>Upload receipts, invoices, confirmations, screenshots or plain-text email files. Remove unnecessary financial details first.</p>
      ${action('Upload evidence', 'assistant-upload', item.id)}${proof}
      ${item.documents.length ? `<ul>${item.documents.map(doc => `<li><a href="/api/documents/${doc.id}">${esc(doc.name)}</a>
        · ${esc(doc.kind)}${doc.stage ? ' · ' + esc(title(doc.stage)) : ''}</li>`).join('')}</ul>` : '<p>No evidence attached yet.</p>'}
    </div>`;
  }
  function history(item) {
    if (!item.timeline.length) return '';
    return `<div id="case-history"><ol class="assistant-timeline">
      ${item.timeline.map(event => `<li><time datetime="${esc(event.created)}">${date(event.created.slice(0,10))}</time> ·
        ${event.type === 'stage' ? esc(title(event.stage)) + (event.note ? ' · ' + esc(event.note) : '') :
            event.type === 'evidence' ? '<a href="/api/documents/' + event.documentId + '">' + esc(event.name) + '</a>' +
              (event.stage ? ' · ' + esc(title(event.stage)) : '') : esc(event.description)}
          ${event.amount != null ? '<strong class="timeline-amount"> · ' + money(event.amount) + '</strong>' : ''}
          ${event.source ? '<small class="timeline-source">Source: ' + esc(event.source) + '</small>' : ''}</li>`).join('')}</ol></div>`;
  }
  function caseMemory(item) {
    return '<div><h3>Ask about this case</h3>' +
      '<p>Ask about your balance, evidence, latest merchant update, or what to do next. Answers use your saved case records.</p>' +
      '<div class="question-shortcuts">' + ['How much have I received?', 'How much is unverified?', 'When was the refund initiated?',
        'What evidence have I uploaded?', 'What is the latest update?', 'What should I do next?'].map(question =>
        button(esc(question), 'assistant-question-preset', 'button outline', '', 'data-question="' + esc(question) + '"')).join('') + '</div>' +
      '<form id="assistant-question" data-id="' + item.id + '">' +
      input('question','Your question','','text','required maxlength="350" placeholder="Has my refund arrived?"') +
      '<div class="form-actions">' + submit('Ask RefundOS') + '</div></form><div data-answer aria-live="polite"></div></div>';
  }
  const region = (id, content) => '<div id="' + id + '" tabindex="-1">' + content + '</div>';
  function detail(item, communication, panels = {}) {
    const verificationStatus = item.needsReview ? 'Needs Attention' :
      item.verification?.status === 'Refund Verified' && item.bankReceived < asMinor(item.fields.expected)
        ? 'Verification Incomplete' : item.verification?.status || 'Draft';
    const summary = `<div class="section-head"><p>${esc(item.recommendation)}</p>${badge(verificationStatus)}</div>
      <dl class="fact-grid"><div><dt>Original payment</dt><dd>${moneyOrUnknown(asMinor(item.fields.original))}</dd></div>
        <div><dt>Expected refund</dt><dd>${moneyOrUnknown(asMinor(item.fields.expected))}</dd></div>
          <div><dt>Merchant-reported refund</dt><dd>${moneyOrUnknown(asMinor(item.fields.merchantRefund))}</dd></div>
          <div><dt>Verified amount received</dt><dd>${moneyOrUnknown(item.received)}</dd></div>
        <div><dt>Remaining unverified</dt><dd>${moneyOrUnknown(item.remaining)}</dd></div>
        <div><dt>Expected refund date</dt><dd>${item.expectedDate ? date(item.expectedDate) : 'Unknown · evidence required'}</dd></div></dl>
        ${item.verification ? '<p class="status-reason"><strong>Why this status?</strong> ' + esc(item.verification.explanation) +
          (verificationStatus === 'Verification Incomplete' && item.bankReceived < asMinor(item.fields.expected)
            ? ' Noncash credits do not establish bank receipt.' : '') + '</p>' : ''}
        ${item.needsReview ? '<p role="status">The recorded verification milestone needs review.</p>' : ''}
      ${item.refundId ? '<details><summary>Edit case details</summary>' + detailsForm(item) + '</details>' : ''}`;
    const timeline = history(item) + (item.refundId ? '<details><summary>Update milestones</summary>' + progress(item) + '</details>' +
      '<details><summary>Timing and policy</summary>' + (panels.timing || '') + '</details>' : '');
    const next = (item.refundId ? (panels.escalation || '') +
      '<div class="row-actions"><a class="button outline" href="/api/refunds/' + item.refundId + '/evidence-report">Download case report</a>' +
      (item.stage !== 'resolved' ? action('Resolve case', 'assistant-close', item.id) : '') + '</div>' : detailsForm(item)) +
        '<section class="case-memory">' + caseMemory(item) + '</section>' + (panels.pilot || '');
    return pageHead(esc(item.fields.merchant || 'Refund recovery case'), esc(item.fields.product || 'Return or cancellation'), listLink() + (panels.tools || '')) +
      caseLayout({ summary, timeline, evidence:evidence(item, panels.proof) + region('communications', communication),
        verification:item.refundId ? panels.verification : '<p>Complete the case details to verify bank credits.</p>', next });
  }

  async function view(route, onCase) {
    if (route === 'refund-assistant/new') return pageHead('Start Recovery', 'Tell us what you returned or cancelled, or enter the details manually.', listLink()) +
      `<ol class="intake-progress" aria-label="Recovery steps"><li aria-current="step"><span>1</span> Start</li><li><span>2</span> Review details</li><li><span>3</span> Verify credits</li></ol>
      <section class="panel padded roomy intake-panel"><div class="eyebrow muted-eyebrow">NEW RECOVERY</div><h2>How would you like to start?</h2>
      <p>Choose a starting point. You can review details and upload evidence in the next step.</p><form id="assistant-create">
        <div class="intake-choices"><label class="intake-choice"><input type="radio" name="intakeMode" value="describe" checked><span><strong>Describe what happened</strong><small>Write a short description to help fill in your case.</small></span></label>
        <label class="intake-choice"><input type="radio" name="intakeMode" value="manual"><span><strong>Enter details manually</strong><small>Start with a blank case and answer the guided questions.</small></span></label></div>
        <div data-intake-notes>
        ${textarea('notes', 'What happened? (optional)', '', 'maxlength="3000" placeholder="I returned my order after it arrived damaged…"' )}
        <p>You can upload evidence and review any extracted values before starting verification. RefundOS helps you track the outcome. The merchant or payment provider decides whether to issue the refund.</p>
        </div><div class="form-actions">${submit('Continue')}</div>
      </form></section>`;
    if (!stages.length || route === 'refund-assistant') {
      const result = await api('refund-assistant');
      stages = result.stages;
      if (route === 'refund-assistant') {
        const { cases } = await api('refund-assistant/dashboard');
        const cards = cases.map((item,index) => {
          const percent = item.expected > 0 && item.received != null ? Math.min(100,Math.max(0,Math.round(item.received / item.expected * 100))) : 0;
          return `<article class="panel library-card" data-case-row data-index="${index}" data-attention="${Boolean(item.attention)}" data-verified="${Boolean(item.verified)}" data-amount="${Number(item.pending) || 0}" data-merchant="${esc(item.merchant)}" data-search="${esc(item.merchant + ' ' + (item.orderId || ''))}">
            <div class="section-head"><span class="merchant-monogram">${esc((item.merchant || '?').slice(0,1).toUpperCase())}</span>${badge(item.status)}</div>
            <h3>${esc(item.merchant)}</h3><p>${esc(item.orderId || 'Order ID unknown')}</p>
            <div class="library-amount"><span>Unverified</span><strong>${item.pending == null ? 'Unknown' : money(item.pending)}</strong></div>
            ${item.expected != null ? `<progress class="credit-progress" max="100" value="${percent}" aria-label="Expected refund counted as bank credit"></progress><small>${percent}% counted as bank credit</small>` : ''}
            <p class="library-action">${esc(item.recommendation || 'Review case')}</p><a class="button outline" href="#${esc(item.href)}">Open case →</a></article>`;
        }).join('');
        return pageHead('My Recovery Cases', 'Browse your cases, balances and next steps.', start()) + `<div data-case-browser>
          <div class="case-toolbar library-toolbar"><div class="filter-tabs" aria-label="Filter cases">${[['all','All'],['attention','Needs attention'],['verified','Verified']].map(([key,label],i) => `<button type="button" data-overview-filter="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>
          <label class="case-search"><span class="sr-only">Search cases</span><input type="search" data-case-search placeholder="Search merchant or order"></label>
          <label class="case-sort"><span class="sr-only">Sort cases</span><select data-case-sort><option value="recent">Recent</option><option value="amount">Unverified amount</option><option value="merchant">Merchant A–Z</option></select></label></div>
          <div class="library-grid" data-case-list>${cards}</div>${cases.length ? '' : '<p class="body-copy">No refund cases yet. Start a recovery to add one.</p>'}
          <p class="filter-empty" data-filter-empty hidden>No cases match your filters.</p><div class="case-result-count" data-result-count aria-live="polite">${cases.length} cases</div></div>`;
      }
    }
    const [item, communication] = await Promise.all([api(route), messages.view(Number(route.split('/')[1]))]);
    if (!item.refundId) return detail(item, communication);
    const record = await openCase(item.refundId);
    onCase(record.item);
    return detail(item, communication, casePanels(record, item));
  }

  async function handleForm(form, values, submitter) {
    const id = Number(form.dataset.id);
    if (form.id === 'assistant-question') {
      const result = await api(pathOf(id) + '/questions','POST',{ question:values.question });
      const output = form.parentElement.querySelector('[data-answer]');
      output.innerHTML = '<p>' + esc(result.answer) + '</p>' + (result.sources.length ?
        '<ul>' + result.sources.map(reference => '<li>' + button(esc(reference.label), 'assistant-jump','button outline','',
          'data-section="' + esc(reference.section) + '"') + '</li>').join('') + '</ul>' : '');
      return;
    }
    if (form.id.startsWith('assistant-communication')) {
      await messages.submitForm(form, { ...values, apply: submitter?.name === 'apply' });
      toast(form.id.startsWith('assistant-communication-review-') ? 'Review saved' : 'Communication analyzed');
      await render();
      return;
    }
    if (form.id === 'assistant-create') {
      const item = await api('refund-assistant', 'POST', { notes: values.intakeMode === 'manual' ? '' : values.notes });
      go(pathOf(item.id));
      return;
    }
    if (form.id === 'assistant-progress') {
      await api(pathOf(id) + '/progress', 'PATCH', { stage: values.stage, note: values.note, confirm: values.confirm === 'on' });
      toast('Progress saved');
    } else if (form.id === 'assistant-answer') {
      const key = form.dataset.key;
      if (!values[key]) throw Error('Enter an answer before continuing.');
      await api(pathOf(id), 'PATCH', { fields: { [key]: values[key] }, sources: { [key]: { type: 'user' } } });
      toast('Answer saved');
    } else {
      const item = await api(pathOf(id));
      const prior = item.sources;
      const sources = {};
      const incoming = Object.fromEntries(Object.keys(fields).map(key => [key, values[key] || '']));
      for (const key of Object.keys(fields)) {
        const suggestion = JSON.parse(form.dataset.suggestions || '{}')[key];
        if (suggestion && incoming[key] === String(suggestion.value) && suggestion.documentId) {
          sources[key] = { type: values.reviewExtracted ? 'confirmed' : 'extracted', documentId: suggestion.documentId };
        } else if (key === 'expected' && values.estimate) sources[key] = { type: 'estimated' };
        else if (String(item.fields[key] || '') !== incoming[key] || (key === 'expected' && prior.expected?.type === 'estimated' && !values.estimate)) sources[key] = { type: 'user' };
        else if (prior[key]?.type === 'extracted' && values.reviewExtracted) sources[key] = { type: 'confirmed' };
      }
      await api(pathOf(id), 'PATCH', { fields: incoming, sources, notes: values.notes,
        dueEvidence: values.dueEvidence, confirmDueEvidence: values.confirmDueEvidence === 'on',
        activate: submitter?.name === 'activate', confirm: values.confirm === 'on' });
      toast('Recovery details saved');
    }
    await refresh();
    await render();
  }

  async function handleAction(actionName, control) {
    const id = Number(control.dataset.id);
    if (actionName === 'assistant-question-preset') {
      const form = document.getElementById('assistant-question');
      form.elements.question.value = control.dataset.question;
      form.requestSubmit();
      return;
    }
    if (actionName === 'assistant-jump') {
      const target = document.getElementById(control.dataset.section);
      if (target) {
        for (let parent = target.parentElement; parent; parent = parent.parentElement) {
          if (parent.tagName === 'DETAILS') parent.open = true;
        }
        target.setAttribute('tabindex','-1');
        target.focus();
        target.scrollIntoView({ block:'start' });
      }
      return;
    }
    if (actionName === 'assistant-adopt') {
      if (!window.confirm('Confirm the return or cancellation was requested for this refund.')) return;
      const result = await api('refund-assistant/adopt', 'POST', { refundId: id, confirm: true });
      go(pathOf(result.id));
      return;
    }
    if (actionName === 'assistant-close') {
      if (!window.confirm('Resolve this case? Any outstanding amount will remain in the recovery report.')) return;
      await api(pathOf(id) + '/progress', 'PATCH', { stage:'resolved', confirm:true });
      await refresh();
      await render();
      return;
    }
    if (actionName === 'assistant-communication-upload') { messages.upload(id); return; }
    const item = await api(pathOf(id));
    if (actionName === 'assistant-fill' || actionName === 'assistant-suggestion') {
      const form = document.getElementById('assistant-details');
      if (!form) throw Error('Open the case details form first.');
      const saved = JSON.parse(form.dataset.suggestions || '{}');
      let filled = 0;
      const setSuggestion = (key, value, documentId) => {
        const input = form.elements.namedItem(key);
        if (!input || !Object.hasOwn(fields, key)) return;
        input.value = value;
        saved[key] = { value, documentId };
        filled++;
        const hint = input.closest('div')?.querySelector('small');
        if (hint) hint.textContent = documentId ? 'Extracted from evidence · review before saving' : 'Suggested from your description';
      };
      if (actionName === 'assistant-fill') {
        for (const key of Object.keys(fields)) {
          const input = form.elements.namedItem(key);
          const matches = item.documents.filter(doc => doc.suggestions[key]);
          const distinct = new Set(matches.map(doc => String(doc.suggestions[key].value)));
          if (input && !input.value && distinct.size === 1) setSuggestion(key, matches[0].suggestions[key].value, matches[0].id);
        }
      } else {
        const { key, doc } = control.dataset;
        const entry = doc ? item.documents.find(entry => entry.id === doc)?.suggestions[key] : item.textSuggestions[key];
        if (!entry) throw Error('This suggestion is no longer available.');
        setSuggestion(key, entry.value, doc || '');
      }
      form.dataset.suggestions = JSON.stringify(saved);
      form.elements.reviewExtracted.checked = false;
      toast(filled ? 'Suggestions filled. Review the values before saving.' : 'No unambiguous suggestions for empty fields. Review the evidence individually.');
      return;
    }
    if (actionName === 'assistant-upload') {
      const milestone = `<label class="field"><span>Evidence milestone</span><select name="assistantStage">
        ${option('', 'General evidence', !item.refundId)}${stages.map(stage => option(stage.key, stage.label, Boolean(item.refundId && stage.key === item.stage))).join('')}</select></label>`;
      modal('Upload recovery evidence', docForm()
        .replace('data-refund=""', 'data-refund="" data-assistant="' + id + '"')
        .replace('accept=".pdf,.png,.jpg,.jpeg"', 'accept=".pdf,.png,.jpg,.jpeg,.eml"')
        .replace('PDF, JPG or PNG (up to 5 MB)', 'PDF, JPG or PNG up to 5 MB, or plain-text EML up to 128 KB')
        .replace('<div class="field-grid">', milestone + '<div class="field-grid">'));
      return;
    }
    if (actionName === 'assistant-skip-order') await api(pathOf(id), 'PATCH', { skipOrderId: true });
    await render();
  }
  return { view, handleForm, handleAction, start };
}
