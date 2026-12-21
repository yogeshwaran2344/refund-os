const questions = {
  ease: 'Was RefundOS easy to use?',
  extraction: 'Was the extracted transaction information correct?',
  verification: 'Was the verification result correct?',
  explanation: 'Was the explanation understandable?',
  timeSaved: 'Did RefundOS save you time?',
  useAgain: 'Would you use RefundOS again?'
};
const categories = {
  extraction: 'Incorrect document extraction', matching: 'Incorrect refund matching',
  calculation: 'Incorrect refund calculation', discrepancy: 'False discrepancy alert',
  upload: 'Upload error', technical: 'Technical issue'
};
const reviewed = ['Refund Verified', 'Partially Refunded', 'Discrepancy Detected', 'Closed', 'Follow-up Required'];

export function pilotViews({ api, esc, input, submit, button, modal }) {
  const warning = '<p class="form-note">Leave out personal and financial identifiers. Files are never included.</p>';
  const option = (value, label, selected = false) => `<option value="${value}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
  const notes = (name, label) => `<label>${label}<textarea name="${name}" maxlength="1000"></textarea></label>`;
  function notice() {
    return `<section class="panel padded"><h2>Join the RefundOS pilot</h2>
      <p>RefundOS compares expected refunds with payment credits from your evidence. Review the match before you rely on it.</p>
      <p>Upload redacted receipts, confirmations or bank statement excerpts as PDF, JPG or PNG up to 5 MB. Remove full card or account numbers, PINs, CVVs, OTPs and passwords.</p>
      <p>We collect account details, your refund evidence, limited usage events and optional feedback. Pilot administrators can see feedback and aggregate usage.</p>
      <p><a href="/privacy">Privacy and security</a> · <a href="/terms">Terms</a></p>
      ${button('Explore with fictional data', 'demo', 'button outline')}</section>`;
  }
  function consent() {
    return input('invite', 'Pilot invitation code', '', 'text', 'required maxlength="48" autocomplete="off"') +
      '<label><input name="pilotConsent" type="checkbox" value="yes" required> I have read the notice and agree to participate.</label>';
  }
  function caseActions(item) {
    const attrs = 'data-id="' + item.id + '"';
    return `<section class="panel padded roomy"><h2>Pilot feedback</h2><div class="row-actions">
      ${reviewed.includes(item.status) ? button('Share feedback', 'pilot-feedback', 'button outline', '', attrs) : ''}
      ${button('Report a problem', 'pilot-report', 'button outline', '', attrs)}</div></section>`;
  }
  function feedback(id) {
    modal('How did verification go?', `<form id="pilot-feedback" data-case="${id}">${warning}
      ${input('rating', 'Overall rating (1 to 5)', '', 'number', 'required min="1" max="5"')}
      ${Object.entries(questions).map(([key, label]) => `<label>${label}<select name="${key}" required>
        <option value="">Choose an answer</option>${option('yes', 'Yes')}${option('no', 'No')}${option('unsure', 'Unsure or not applicable')}</select></label>`).join('')}
      ${notes('problems', 'What problems did you experience?')}${notes('requests', 'What features would you like?')}
      ${notes('note', 'Anything else?')}${submit('Send feedback')}</form>`);
  }
  function report(id, category = '') {
    modal('Report a problem', `<form id="pilot-report" data-case="${id ?? ''}">
      ${id ? `<p>Refund case #${id}</p>` : ''}${warning}
      <label>Problem category<select name="category" required><option value="">Choose a category</option>
      ${Object.entries(categories).map(([key, label]) => option(key, label, key === category)).join('')}</select></label>
      ${notes('note', 'What happened? (optional)')}${submit('Send report')}</form>`);
  }
  async function submitForm(form, values) {
    if (form.id === 'pilot-invite') {
      const { token } = await api('pilot/admin/invites', 'POST', values);
      form.reset();
      form.querySelector('output').textContent = token;
      return;
    }
    const isFeedback = form.id === 'pilot-feedback';
    const payload = { ...values, caseId: form.dataset.case ? Number(form.dataset.case) : null };
    if (isFeedback) payload.rating = Number(values.rating);
    await api(isFeedback ? 'pilot/feedback' : 'pilot/reports', 'POST', payload);
  }
  async function dashboard() {
    const { metrics, participants, feedback, reports } = await api('pilot/admin/dashboard');
    const totals = [
      ['Pilot users', metrics.users], ['Active in 30 days', metrics.activeUsers],
      ['Refund cases created', metrics.casesCreated], ['Documents processed', metrics.documentsProcessed],
      ['Verified refunds', metrics.verified], ['Partial refunds', metrics.partial],
      ['Unresolved cases', metrics.unresolved], ['Discrepancy alerts', metrics.discrepancies],
      ['Reported errors', metrics.reportedErrors], ['Average rating (out of 5)', metrics.averageRating ?? 'No ratings yet']
    ];
    return `<h1>Pilot administration</h1><section class="panel padded roomy"><h2>Performance</h2>
      <dl class="fact-grid">${totals.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      <p>Case outcomes reflect the last stored verification. Usage totals cover retained pilot accounts.</p>
      <a class="button outline" href="/api/pilot/admin/export">Export aggregate metrics</a>
      <h3>Most frequently used features</h3><ul>${metrics.events.map(event =>
        `<li>${esc(event.event.replaceAll('_', ' '))}: ${event.count}</li>`).join('') || '<li>No activity yet</li>'}</ul></section>
      <section class="panel padded roomy"><h2>Invite a participant</h2><form id="pilot-invite">
      ${input('email', 'Invited email', '', 'email', 'required maxlength="254"')}${submit('Create invitation')}
      <p>Share the code privately. It is valid once for seven days.</p><output aria-live="polite"></output></form></section>
      <section class="panel padded roomy"><h2>Participants</h2><ul>${participants.map(person =>
        `<li>Participant #${person.id} · ${esc(person.joined.slice(0,10))} · ${person.disabled ? 'Disabled' : 'Enabled'}
        ${button(person.disabled ? 'Enable' : 'Disable', person.disabled ? 'pilot-enable' : 'pilot-disable',
          'button outline', '', 'data-id="' + person.id + '"')}</li>`).join('') || '<li>No participants yet</li>'}</ul></section>
      <section class="panel padded roomy"><h2>Feedback</h2>${feedback.map(entry => {
        const answers = JSON.parse(entry.answers);
        return `<article><h3>${entry.rating}/5 · ${esc(entry.created.slice(0,10))}</h3><ul>${Object.entries(questions).map(([key,label]) =>
          `<li>${label} ${esc(answers[key])}</li>`).join('')}</ul><p>Problems · ${esc(entry.problems || '—')}</p>
          <p>Requests · ${esc(entry.requests || '—')}</p><p>Notes · ${esc(entry.note || '—')}</p></article>`;
      }).join('') || '<p>No feedback yet.</p>'}</section>
      <section class="panel padded roomy"><h2>Problem reports</h2>${reports.map(entry =>
        `<article><h3>${esc(categories[entry.category])}</h3><p>${entry.caseId ? 'Case #' + entry.caseId + ' · ' : ''}${esc(entry.created.slice(0,10))}</p>
        <p>${esc(entry.note || '—')}</p></article>`).join('') || '<p>No reports yet.</p>'}</section>`;
  }
  return { notice, consent, caseActions, feedback, report, submitForm, dashboard };
}
