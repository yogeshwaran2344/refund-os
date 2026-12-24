// Dashboard presentation uses only the owner-scoped snapshot returned by the API.
export function dashboardView(snapshot, ui) {
  const { cases, active, expected, received, awaiting, attention, updates } = snapshot;
  const { esc, money, date, icon, badge, link, start, empty } = ui;
  const amount = value => value == null ? 'Unknown' : money(value);
  const count = active.length;
  const metrics = [
    ['Expected refunds', money(expected), 'wallet', 'lavender', 'Across saved cases'],
    ['Verified bank credits', money(received), 'check', 'teal', 'Matched statement credits'],
    ['Active cases', String(count), 'receipt', 'blue', 'Open recovery cases']
  ];
  const metricCards = metrics.map(([label, value, glyph, color, note]) =>
    '<article class="dash-metric ' + color + '"><div class="dash-metric-icon">' + icon(glyph, 20) +
    '</div><div><span class="dash-metric-label">' + label + '</span><strong>' + value +
    '</strong><small>' + note + '</small></div></article>').join('');

  const rows = cases.map((item, index) => {
    const percent = item.expected > 0 && item.received != null
      ? Math.min(100, Math.max(0, Math.round(item.received / item.expected * 100))) : null;
    const merchant = item.merchant || 'Recovery draft';
    return '<article class="dash-case" data-case-row data-index="' + index +
      '" data-attention="' + Boolean(item.attention) + '" data-verified="' + Boolean(item.verified) +
      '" data-amount="' + (Number(item.pending) || 0) + '" data-merchant="' + esc(merchant) +
      '" data-search="' + esc(merchant + ' ' + (item.orderId || '')) + '">' +
      '<div class="dash-case-top"><span class="dash-monogram tone-' + (index % 5) + '">' +
      esc(merchant.slice(0, 1).toUpperCase()) + '</span><div class="dash-case-name"><a href="#' +
      esc(item.href) + '">' + esc(merchant) + '</a><small>' + esc(item.orderId || 'Order ID not recorded') +
      '</small></div>' + badge(item.status) + '</div>' +
      '<div class="dash-case-balance"><div><small>Unverified balance</small><strong>' + amount(item.pending) +
      '</strong></div><span>' + (percent == null ? 'Verification not started' : percent + '% matched') + '</span></div>' +
      (percent == null ? '' : '<progress class="dash-progress" max="100" value="' + percent +
        '" aria-label="Refund matched"></progress>') +
      '<div class="dash-case-bottom"><span>' + icon('activity', 15) +
      '<span>' + esc(item.recommendation || 'Review case') + '</span></span><a class="dash-open" href="#' +
      esc(item.href) + '" aria-label="Open ' + esc(merchant) + ' case">' + icon('arrow', 17) + '</a></div></article>';
  }).join('');
  const activity = updates.length ? '<ol class="dash-activity">' + updates.slice(0, 5).map(item =>
    '<li><span class="dash-activity-icon">' + icon('activity', 16) + '</span><div><time datetime="' +
    esc(item.created) + '">' + date(item.created) + '</time><a href="#' + esc(item.href) + '">' +
    esc(item.merchant) + '</a><p>' + esc(item.description) + '</p></div></li>').join('') + '</ol>'
    : '<div class="dash-activity-empty">' + icon('activity', 22) + '<p>Updates appear here as you add evidence and review cases.</p></div>';
  const filters = [['all','All cases'],['attention','Needs attention'],['verified','Verified']].map(([key,label],i) =>
    '<button type="button" data-overview-filter="' + key + '" aria-pressed="' + (i === 0) + '">' + label + '</button>').join('');
  return '<div class="dashboard-v2"><header class="dash-heading"><div><div class="dash-kicker"><i></i> PERSONAL WORKSPACE</div>' +
    '<h1>Refund overview</h1><p>Your recovery balances and latest case activity.</p></div>' +
    '<div class="dash-heading-action">' + start() + '</div></header>' +
    '<div class="dash-feature-grid"><section class="dash-balance"><div class="dash-balance-content">' +
    '<div class="dash-balance-label">' + icon('wallet', 17) + ' Awaiting verification</div>' +
    '<strong class="dash-balance-value">' + money(awaiting) + '</strong>' +
    '<p>Expected refunds minus matched bank credits.</p></div>' +
    '<svg class="dash-receipt-art" viewBox="0 0 190 150" aria-hidden="true" focusable="false">' +
    '<g transform="rotate(13 108 75)"><rect x="70" y="25" width="78" height="103" rx="10" fill="#8b75ef" opacity=".65"/></g>' +
    '<g transform="rotate(-9 91 75)"><path d="M49 31 Q49 22 59 22 H119 Q129 22 129 32 V122 L119 117 L109 124 L99 117 L89 124 L79 117 L69 124 L59 117 L49 122 Z" fill="#f0eaff"/>' +
    '<path d="M63 40 H103 M63 49 H113 M63 95 H112 M63 104 H99" stroke="#b5a5ec" stroke-width="4" stroke-linecap="round"/>' +
    '<circle cx="89" cy="72" r="13" fill="#6551d4"/><path d="m83 72 4 4 8-9" stroke="white" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></svg></section>' +
    '<section class="dash-attention"><div class="dash-attention-icon">' + icon('alert', 20) +
    '</div><div><span class="dash-attention-label">REVIEW QUEUE</span><h2>' + attention.length +
    (attention.length === 1 ? ' case needs' : ' cases need') + ' attention</h2>' +
    '<p>' + (attention.length ? 'Review the next step for cases with an open issue.' : 'No cases are currently flagged for review.') +
    '</p></div><button type="button" class="dash-review-button" data-action="dashboard-review">' +
    (attention.length ? 'Review cases' : 'View cases') + ' ' + icon('arrow', 16) + '</button></section></div>' +
    '<div class="dash-metrics">' + metricCards + '</div>' +
    '<div class="dash-work-grid"><section class="dash-cases panel" id="dashboard-cases" data-case-browser>' +
    '<div class="dash-section-heading"><div><div class="dash-kicker"><i></i> RECOVERY</div><h2>Refund cases</h2></div>' +
    link('refund-assistant', 'All cases', 'dash-text-link') + '</div>' +
    '<div class="dash-toolbar"><div class="filter-tabs" aria-label="Filter cases">' + filters + '</div>' +
    '<label class="case-search">' + icon('search', 16) + '<span class="sr-only">Search cases</span><input type="search" data-case-search placeholder="Search cases"></label>' +
    '<label class="case-sort"><span class="sr-only">Sort cases</span><select data-case-sort><option value="recent">Recent</option><option value="amount">Unverified amount</option><option value="merchant">Merchant A–Z</option></select></label></div>' +
    '<div class="dash-case-list" data-case-list>' + rows + '</div>' +
    (cases.length ? '' : empty('No refund cases yet', 'Start a recovery to track a return or cancellation.', start())) +
    '<p class="filter-empty" data-filter-empty hidden>No cases match your filters.</p><div class="case-result-count" data-result-count aria-live="polite">' +
    cases.length + ' cases</div></section><section class="dash-feed panel"><div class="dash-section-heading"><div class="dash-kicker"><i></i> ACTIVITY</div>' +
    '<h2>Recent updates</h2></div>' + activity + '</section></div></div>';
}
