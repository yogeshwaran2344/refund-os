export function caseLayout({ summary, timeline, evidence, verification, next }) {
  const block = (id, title, content) => `<section class="panel padded roomy case-section" id="${id}" tabindex="-1"><h2>${title}</h2>${content}</section>`;
  return block('case-summary', 'Summary', summary) +
    block('journey', 'Timeline', timeline) +
    block('evidence', 'Evidence', evidence) +
    block('verification', 'Verification', verification) +
    block('case-actions', 'Next Action', next);
}
