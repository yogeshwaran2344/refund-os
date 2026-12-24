export function caseLayout({ summary, timeline, evidence, verification, next }) {
  const block = (id, title, content) => `<section class="panel padded roomy case-section" id="${id}" tabindex="-1"><h2>${title}</h2>${content}</section>`;
  const sections = [['case-summary','Summary'],['journey','Timeline'],['evidence','Evidence'],['verification','Verification'],['case-actions','Next Action']];
  const navigation = `<nav class="case-nav" aria-label="Case sections">${sections.map(([id,label],index) =>
    `<button type="button" data-action="case-section" data-target="${id}"${index === 0 ? ' aria-current="location"' : ''}>${label}</button>`).join('')}</nav>`;
  return navigation + block('case-summary', 'Summary', summary) +
    block('journey', 'Timeline', timeline) +
    block('evidence', 'Evidence', evidence) +
    block('verification', 'Verification', verification) +
    block('case-actions', 'Next Action', next);
}
