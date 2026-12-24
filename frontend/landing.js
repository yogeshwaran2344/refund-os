export function landingView({ brand, link, button, icon }) {
  const steps = [
    ['receipt','Purchase evidence','Save the receipt and return confirmation.'],
    ['report','Merchant update','Record the promised amount and timeline.'],
    ['shield','Bank verification','Compare the promise with actual credits.']
  ];
  const preview = steps.map(([glyph,title,copy],index) =>
    '<div class="landing-preview-row"><span class="landing-step-icon step-' + index + '">' + icon(glyph,20) +
    '</span><div><strong>' + title + '</strong><small>' + copy + '</small></div></div>').join('');
  return '<div class="landing-v3"><div class="landing-dark"><header class="landing-nav">' + brand('welcome') +
    '<nav aria-label="Public navigation">' + button('How it works','welcome-scroll','landing-nav-link') +
    link('login','Sign in','landing-signin') + link('register','Create account','button primary') + '</nav></header>' +
    '<section class="landing-hero"><div class="landing-copy"><div class="landing-kicker"><i></i> REFUND RECOVERY WORKSPACE</div>' +
    '<h1>Know where your <span>refund stands.</span></h1>' +
    '<p>Bring your return evidence, merchant updates and bank credits together. See what has arrived and what still needs follow-up.</p>' +
    '<div class="landing-actions">' + link('register','Start your workspace','button primary','arrow') +
    button('Explore fictional demo','demo','landing-demo') + '</div>' +
    '<div class="landing-trust">' + icon('lock',16) + ' Your evidence stays in your account</div></div>' +
    '<div class="landing-preview"><div class="landing-preview-head"><div><span>WORKFLOW PREVIEW</span><h2>Refund case</h2></div>' +
    '<div class="landing-preview-mark">' + icon('logo',22) + '</div></div>' + preview +
    '<div class="landing-preview-foot">' + icon('check',16) + ' Review evidence before confirming receipt</div></div></section></div>' +
    '<main class="landing-main" id="landing-how"><div class="landing-section-head"><div class="dash-kicker"><i></i> HOW IT WORKS</div>' +
    '<h2>From return to resolution</h2><p>One place to track the evidence and decide your next step.</p></div>' +
    '<div class="landing-features">' + steps.map(([glyph,title,copy],index) =>
      '<article class="landing-feature"><div class="landing-feature-top"><span class="landing-step-icon step-' + index + '">' +
      icon(glyph,21) + '</span><span>0' + (index + 1) + '</span></div><h3>' + title + '</h3><p>' + copy +
      '</p></article>').join('') + '</div>' +
    '<footer class="landing-footer"><span>RefundOS · Personal refund workspace</span><div><a href="/privacy">Privacy and security</a><a href="/terms">Terms</a></div></footer>' +
    '</main></div>';
}
