const sources = {
  manual: 'Manual text', email: 'Merchant email', whatsapp: 'WhatsApp', sms: 'SMS',
  'refund-confirmation': 'Refund confirmation', 'return-notification': 'Return or cancellation notice', pdf: 'PDF communication'
};
const labels = {
  merchant: 'Merchant', orderId: 'Order ID', transaction: 'Transaction ID', reference: 'Refund reference',
  original: 'Original payment amount', expected: 'Refund amount', due: 'Expected refund date'
};
const endpoint = id => 'refund-assistant/' + id + '/communications';
const statusName = value => value.replaceAll('-', ' ').replace(/^./, first => first.toUpperCase());

export function communicationUI({ api, input, textarea, submit, button, esc, date, docForm, modal, title }) {
  function sourceSelect(name, upload) {
    return `<label class="field"><span>Source type</span><select name="${name}" required>
      ${Object.entries(sources).filter(([key]) => !upload || key !== 'manual')
        .map(([key,label]) => `<option value="${key}">${esc(label)}</option>`).join('')}</select></label>`;
  }
  function upload(id) {
    const metadata = sourceSelect('communicationSource', true) + input('communicationDate', 'Message date (if known)', '', 'date');
    const form = docForm()
      .replace('data-refund=""', 'data-refund="" data-assistant="' + id + '"')
      .replace(/<label class="field"><span>Evidence type<\/span>[\s\S]*?<\/label>/, metadata)
      .replace('accept=".pdf,.png,.jpg,.jpeg"', 'accept=".pdf,.png,.jpg,.jpeg,.eml"')
      .replace('PDF, JPG or PNG (up to 5 MB)', 'PDF, JPG or PNG up to 5 MB, or plain-text EML up to 128 KB');
    modal('Upload communication', form);
  }
  function list(label, items) {
    return items.length ? `<h4>${label}</h4><ul>${items.map(item => '<li>' + esc(item) + '</li>').join('')}</ul>` : '';
  }
  function entryCard(entry, caseId) {
    return `<article class="panel padded roomy"><div class="section-head"><div>
      <h3>Message #${entry.id} · ${esc(sources[entry.source])}</h3><p>${entry.communicationDate ? date(entry.communicationDate) : 'Message date unknown'}</p>
      </div><strong>${entry.confirmed ? 'Confirmed by you' : 'Needs review'}</strong></div>
      ${entry.confirmed && entry.appliedStage ? '<p>Applied milestone · ' + esc(title(entry.appliedStage)) + '</p>' : ''}
      <p>Detected status · ${entry.statuses.length ? esc(entry.statuses.map(statusName).join(', ')) : 'Unclassified'}</p>
      <details><summary>Original message (sensitive values may be redacted)${entry.documentId ? ' and private attachment' : ''}</summary>
        ${entry.original ? '<pre class="communication-original">' + esc(entry.original) + '</pre>' : '<p>No text could be read. Open the attachment or paste a transcription.</p>'}
        ${entry.documentId ? '<a href="/api/documents/' + entry.documentId + '">Download original attachment</a>' : ''}
      </details>
      ${entry.comparison.length ? `<dl class="fact-grid">${entry.comparison.map(field => `<div><dt>${labels[field.key]}</dt><dd>${esc(field.value)} · ${esc(field.change)}
        ${field.change === 'different' ? '<small>Current case · ' + esc(field.current) + '</small>' : ''}</dd></div>`).join('')}</dl>` : '<p>No case details confidently extracted.</p>'}
      ${list('Merchant promises',entry.promises)}${list('Reasons given for delay',entry.reasons)}${list('Requested customer actions',entry.actions)}
      ${entry.suggestion ? `<p><strong>Suggested milestone</strong> · ${esc(title(entry.suggestion.from))} → ${esc(title(entry.suggestion.to))}</p>` : ''}
      ${!entry.confirmed ? `<form id="assistant-communication-review-${entry.id}" data-id="${caseId}" data-entry="${entry.id}"
        data-from="${esc(entry.suggestion?.from || '')}" data-to="${esc(entry.suggestion?.to || '')}">
        <label><input name="confirm" type="checkbox" required> I reviewed this communication.</label>
        <div class="row-actions">${submit('Confirm review only')}${entry.suggestion ? '<button type="submit" class="button primary" name="apply" value="yes">Confirm update</button>' : ''}</div>
      </form>` : ''}
    </article>`;
  }
  async function view(id) {
    const { entries, conflicts, legacy } = await api(endpoint(id));
    return `<section class="panel padded roomy"><div class="section-head"><div><h2>Communication Intelligence</h2>
      <p>Analyze merchant messages and confirm any change yourself. A merchant’s confirmation does not verify a bank credit.</p></div>
      ${button('Upload communication', 'assistant-communication-upload', 'button outline', '', 'data-id="' + id + '"')}</div>
      <form id="assistant-communication-text" data-id="${id}"><div class="field-grid">${sourceSelect('source', false)}
        ${input('communicationDate', 'Message date (if known)', '', 'date')}</div>
        ${textarea('text', 'Paste a message', '', 'required maxlength="30000"')}
        <label><input name="consent" type="checkbox" required> Process this message. I have removed unnecessary payment details and credentials.</label>
        <div class="form-actions">${submit('Analyze message')}</div></form>
      ${conflicts.length ? `<aside class="panel padded" aria-label="Possible contradictions"><h3>Possible contradictions</h3><ul>
        ${conflicts.map(conflict => `<li>Messages #${conflict.entries[0]} and #${conflict.entries[1]} · ${esc(conflict.reasons.join(' '))}</li>`).join('')}
        </ul><p>Review the original messages before deciding which update applies.</p></aside>` : ''}
      <h3>Communication timeline</h3>
      ${legacy.length ? '<details><summary>Earlier communications and saved drafts</summary>' + legacy.map(entry => '<article><h4>' + date(entry.date) + ' · ' + esc(entry.direction) + '</h4><pre class="communication-original">' + esc(entry.text) + '</pre></article>').join('') + '</details>' : ''}${entries.map(entry => entryCard(entry,id)).join('') || '<p>No communications added yet.</p>'}
    </section>`;
  }
  async function submitForm(form, values) {
    const id = Number(form.dataset.id);
    if (form.id === 'assistant-communication-text') {
      await api(endpoint(id), 'POST', { source: values.source, communicationDate: values.communicationDate,
        text: values.text, consent: values.consent === 'on' });
    } else {
      const result = await api(endpoint(id) + '/' + Number(form.dataset.entry) + '/review', 'PATCH',
        { confirm: values.confirm === 'on', apply: values.apply === true, from: form.dataset.from, to: form.dataset.to });
      return result;
    }
  }
  return { upload, view, submitForm };
}
