export function recoveryUI(context) {
  const { api, date, today, money, esc, icon, input, select, textarea, submit, button, section,
    toast, modal, dialog, render, refresh, formData } = context;
  const route = path => 'recovery/' + path;
  const options = (entries, selected = []) => entries.map(([id, label]) => `<option value="${esc(id)}"${selected.includes(id) ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const dropdown = (name, label, entries, optional = false, selected) => `<label class="field"><span>${label}</span><select name="${name}" ${optional ? '' : 'required'}>${optional ? '<option value="">None</option>' : ''}${options(entries, [selected])}</select></label>`;
  const checkbox = (name, text, checked = false) => `<label class="check-field"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}> ${text}</label>`;
  const panel = (title, copy, content, action) => section(title, copy, '<div class="recovery-body">' + content + '</div>', action);
  const form = (target, fields, label, method = 'PUT') => `<form data-recovery="${target}" data-method="${method}"><div class="field-grid">${fields}</div><div class="form-actions">${submit(label)}</div></form>`;
  const linkPdf = (path, label) => `<a class="button outline" href="/api/recovery/${path}">${icon('download', 17)}${label}</a>`;
  const remove = (tool, id, action = 'remove', label = 'Remove') => `<form class="inline-form" data-recovery="${tool}"><input type="hidden" name="action" value="${action}"><input type="hidden" name="id" value="${esc(id)}"><button class="button outline" type="submit">${label}</button></form>`;
  const number = (name, label, value = '', required = false) => input(name, label, value, 'number', 'min="0" step=".01"' + (required ? ' required' : ''));
  const bodyCopy = value => `<p class="body-copy">${esc(value)}</p>`;
  const evidenceOptions = (item, type) => item.documents.filter(doc => doc.kind === type).map(doc => [doc.id, doc.name]);
  const componentMethods = ['Credit card','Debit card','UPI','Bank transfer','Wallet','Gift card','Store credit','Other'];
  let currentCase;
  const assignedIds = component => component.creditIds || (component.creditId ? [component.creditId] : []);
  function componentForm(item, components, editing) {
    const allocated = components.filter(component => component.id !== editing?.id).flatMap(assignedIds);
    const available = item.candidates.filter(credit => credit.counted && !allocated.includes(credit.id));
    const fields = (editing ? `<input type="hidden" name="id" value="${esc(editing.id)}">` : '') +
      select('method','Payment component',componentMethods,editing?.method || item.method) +
      number('paid','Original component amount (₹)',editing ? editing.paid / 100 : '',true) +
      number('expected','Expected component refund (₹)',editing ? editing.expected / 100 : '',true) +
      `<label class="field"><span>Accepted cash credits (select all that apply)</span><select name="creditIds" multiple size="3">${options(
        available.map(credit => [credit.id,credit.method + ' · ' + money(credit.amount)]), editing ? assignedIds(editing) : []
      )}</select></label>` +
      dropdown('document','Noncash credit evidence',evidenceOptions(item,'Noncash credit evidence'),true,editing?.document) +
      number('received','Noncash credit shown (₹)',editing?.received ? editing.received / 100 : '') +
      input('creditDate','Noncash credit date',editing?.creditDate || '', 'date','max="' + today() + '"') +
      checkbox('confirmed','I checked and confirmed the noncash credit against its evidence',editing?.confirmed);
    return form('case/' + item.id + '/components',fields,editing ? 'Save component' : 'Add component');
  }
  function factList(entries) {
    return `<dl class="fact-grid recovery-facts">${entries.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>`;
  }
  function policyTable(terms) {
    if (!terms.length) return bodyCopy('No explicit clauses found. Review the complete policy for qualifying conditions.');
    return `<div class="policy-quotes">${terms.map(term => `<blockquote><strong>${esc(term.type)}</strong><p>${esc(term.quote)}</p></blockquote>`).join('')}</div>`;
  }

  const open = id => api(route('case/' + id));
  function timing(record, journey = null) {
    const { item, details, analysis } = record;
    const prediction = analysis.predictions;
    const deadline = journey ? journey.expectedDate : item.due;
    return panel('Intelligent Refund Journey', 'Use documented deadlines and estimates to plan a follow-up.',
      factList([['Recorded refund deadline', deadline ? date(deadline) : 'Unknown']]) +
      (prediction ? (prediction.conflict ? bodyCopy(prediction.source) :
        factList([['Estimated window', date(prediction.start) + ' – ' + date(prediction.end)],
          ['Timing basis', prediction.unit], ['Source', prediction.source]]) +
          (prediction.elapsed ? bodyCopy('The estimated window has passed. Ask the merchant for an update.') : ''))
        : bodyCopy('Add a merchant initiation date and timing evidence to estimate arrival.')) +
      '<details><summary>Policy evidence</summary>' + bodyCopy(analysis.eligibility) + policyTable(analysis.terms) +
      form('case/' + item.id + '/policy', textarea('text','Paste relevant merchant policy',details.policy,'maxlength="12000"'),'Review policy') + '</details>');
  }
  function proof(record) {
    const { analysis } = record;
    return analysis.returnTimeline.length ? '<div class="recovery-body"><h3>Pickup and delivery evidence</h3><ul>' +
      analysis.returnTimeline.map(event => '<li><a href="/api/documents/' + event.document + '/preview">' +
        esc(date(event.date) + ' · ' + event.title + ' · ' + event.name) + '</a></li>').join('') +
      '</ul>' + bodyCopy('Review the dates against the original courier documents.') + '</div>' : '';
  }
  function escalation(record) {
    const prefix = 'case/' + record.item.id + '/';
    return '<div class="recovery-body">' +
      form(prefix + 'follow-up', select('variant','Follow-up tone',['Polite','Firm','Escalation'],'Polite'), 'Generate follow-up','POST') +
      (['Credit card','Debit card'].includes(record.item.method) ? linkPdf(prefix + 'chargeback','Download card dispute summary') : '') + '</div>';
  }
  function verification(record) {
    const { item, details, analysis } = record;
    currentCase = record;
    const prefix = 'case/' + item.id + '/';
    const calc = details.calculator || {};
    const major = cents => cents == null ? '' : cents / 100;
    const statementOptions = evidenceOptions(item,'Bank statement');
    const charges = analysis.subscription?.charges || [];
    const split = analysis.components.map(component => '<div class="vault-row"><span><strong>' +
      esc(component.method) + ' · ' + esc(component.result) + '</strong><small>Expected ' + money(component.expected) +
      ' · Recorded ' + money(component.received) + ' · Pending ' + money(component.pending) + '</small></span>' +
      button('Edit component','edit-component','button outline','', 'data-id="' + esc(component.id) + '"') +
      remove(prefix+'components',component.id) + '</div>').join('');
    const advanced = (label, content) => `<details class="advanced-tool"><summary>${label}</summary>${content}</details>`;
    return advanced('Adjust expected refund amount', panel('Expected refund calculator','Enter amounts supported by the receipt or policy. Corrections require a reason.',
        form(prefix+'calculator', [
          ['price','Original price (₹)'], ['discount','Discount (₹)'], ['coupon','Coupon (₹)'], ['cancellation','Cancellation fee (₹)'],
          ['shipping','Shipping deduction (₹)'], ['other','Other deductions (₹)'], ['override','Manual expected amount (₹)']
        ].map(([key,label]) => number(key,label,major(calc[key]) || (key === 'price' ? item.original/100 : ''),key==='price')).join('') +
          textarea('note','Correction reason or source',calc.note || '', 'maxlength="800"'),'Calculate refund') +
        (analysis.calculator ? factList([['Calculated expected',money(analysis.calculator.expected)],['Deductions',money(analysis.calculator.deductions)],
          ['Verified credits received',money(item.received)],['Unexplained difference',money(analysis.calculator.difference)]]) : ''))) +
      advanced(details.components.length ? 'Split payment details' : 'Add a split payment', panel('Split payment checker','Assign accepted bank credits to each payment component. Confirm noncash credits using their own evidence and credit date.',
        split + factList([['Allocated purchase',money(analysis.components.reduce((sum,x) => sum+x.paid,0)) + ' of ' + money(item.original)],
          ['Allocated expected refund',money(analysis.components.reduce((sum,x) => sum+x.expected,0)) + ' of ' + money(item.expected)],
          ['Bank recovered',money(item.bankReceived)],['Noncash recovered',money(item.noncashReceived)]]) +
        componentForm(item,details.components))) +
      (item.category === 'Subscription cancellation' || details.subscription ? panel('Credits and debits after cancellation','Review possible charges after cancellation using uploaded statement evidence.',
        form(prefix+'subscription','<input type="hidden" name="action" value="configure">' +
          input('cancelled','Cancellation date',details.subscription?.cancelled || item.cancelled,'date','required max="'+today()+'"') +
          number('promised','Promised refund (₹)',major(details.subscription?.promised)) +
          input('due','Promised refund date',details.subscription?.due || '','date'),'Save cancellation') +
        (details.subscription ? form(prefix+'subscription',dropdown('document','Bank statement',statementOptions) +
          input('date','Debit date',today(),'date','required max="'+today()+'"') + number('amount','Debit amount (₹)','',true) +
          input('reference','Charge reference','','text','required maxlength="120"'),'Check debit') : '') +
        (analysis.subscription?.suggestions || []).map(charge => `<div class="vault-row"><span><strong>${money(charge.amount)} · ${date(charge.date)}</strong><small>Possible debit in ${esc(charge.name)} · Review the original statement</small></span>
          ${form(prefix+'subscription',`<input type="hidden" name="document" value="${charge.document}"><input type="hidden" name="date" value="${esc(charge.date)}"><input type="hidden" name="amount" value="${charge.amount/100}"><input type="hidden" name="reference" value="${esc(charge.reference)}">`,'Confirm debit')}</div>`).join('') +
        charges.map(charge => `<div class="vault-row"><span><strong>${money(charge.amount)} · ${date(charge.date)}</strong><small>${charge.flagged ? 'Possible charge after cancellation' : 'Reviewed debit'} · •••• ${esc(charge.reference.slice(-4))}</small></span>
          ${charge.flagged ? remove(prefix+'subscription',charge.id,'dismiss','Dismiss alert') : ''}</div>`).join('')) : '');
  }
  async function handleForm(formNode) {
    const path = formNode.dataset.recovery;
    const values = formData(formNode);
    if (path.endsWith('/components')) values.creditIds = new FormData(formNode).getAll('creditIds');
    const result = await api(route(path), formNode.dataset.method || 'PUT', values);
    if (/^case\/\d+\/follow-up$/.test(path)) {
      modal('Follow-up draft', `<form data-recovery="${path.replace(/follow-up$/, 'communications')}" data-close="true">
        <input type="hidden" name="direction" value="Draft"><input type="hidden" name="date" value="${today()}">
        ${textarea('text','Editable support message',result.text,'required maxlength="30000"')}
        <div class="form-actions">${button('Copy','recovery-copy','button outline')}${button('Download text','recovery-download','button outline','download')}${submit('Save draft')}</div></form>`);
      return;
    }
    if (formNode.dataset.close) dialog.close();
    if (path.endsWith('/components')) await refresh();
    const scrollY = window.scrollY;
    await render();
    window.scrollTo(0, scrollY);
    toast('Recovery information updated');
  }
  async function handleAction(action, control) {
    if (action === 'edit-component') {
      const { item, details } = currentCase;
      const component = details.components.find(entry => entry.id === control.dataset.id);
      modal('Edit payment component', componentForm(item, details.components, component));
      dialog.querySelector('form').dataset.close = 'true';
    } else if (action === 'recovery-copy' || action === 'recovery-download') {
      const draft = dialog.querySelector('textarea').value;
      if (!draft.trim()) throw Error('Enter a message before exporting.');
      if (action === 'recovery-copy') { await navigator.clipboard.writeText(draft); toast('Copied to clipboard'); }
      else {
        const exportUrl = URL.createObjectURL(new Blob([draft],{ type: 'text/plain;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = exportUrl;
        anchor.download = 'refundos-follow-up.txt';
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(exportUrl),1000);
      }
    }
  }
  return { open, timing, proof, escalation, verification, handleForm, handleAction };
}
