import { randomBytes } from 'node:crypto';

const questions = ['ease', 'extraction', 'verification', 'explanation', 'timeSaved', 'useAgain'];
const reportCategories = ['extraction', 'matching', 'calculation', 'discrepancy', 'upload', 'technical'];
const featureEvents = ['account_registered', 'refund_created', 'document_uploaded', 'extraction_completed',
  'verification_completed', 'complaint_generated', 'refund_closed'];

export function createPilot({ db, all, get, run, body, send, fail, throttle, digest, audit, summary, owned }) {
  const enabled = process.env.REFUNDOS_PILOT === '1';
  const adminAccounts = new Set((process.env.REFUNDOS_PILOT_ADMINS || '').split(',').map(value => value.trim()).filter(Boolean));
  const configuredAdmin = user => user && adminAccounts.has(user.id + '@' + user.created);
  db.exec(`
    CREATE TABLE IF NOT EXISTS pilot_invites(token TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_participants(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
      joined TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN (0,1)));
    CREATE TABLE IF NOT EXISTS pilot_feedback(refund_id INTEGER PRIMARY KEY REFERENCES refunds ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      answers TEXT NOT NULL, problems TEXT NOT NULL, requests TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS pilot_reports(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      refund_id INTEGER REFERENCES refunds ON DELETE CASCADE, category TEXT NOT NULL, note TEXT NOT NULL, created TEXT NOT NULL);
  `);
  const participant = id => get('SELECT * FROM pilot_participants WHERE user_id=?', id);
  const admin = user => Boolean(enabled && user && !user.demo && configuredAdmin(user) && !participant(user.id)?.disabled);
  const unavailable = id => Boolean(participant(id)?.disabled);
  const isParticipant = id => Boolean(enabled && participant(id) && !unavailable(id));

  function register(input, email, create) {
    if (!enabled) return create();
    const token = typeof input.invite === 'string' && /^[a-f0-9]{48}$/.test(input.invite) ? digest(input.invite) : '';
    if (input.pilotConsent !== 'yes' || !get('SELECT 1 FROM pilot_invites WHERE token=? AND email=? AND expires>?', token, email, Date.now())) {
      fail(403, 'Use a valid invitation for this email and accept the pilot notice.');
    }
    const id = create();
    run('DELETE FROM pilot_invites WHERE token=?', token);
    run('INSERT INTO pilot_participants(user_id,joined) VALUES (?,?)', id, new Date().toISOString());
    return id;
  }

  function note(value) {
    if (value === undefined || value === '') return '';
    if (typeof value !== 'string' || value.length > 1000) fail(400, 'Keep each comment within 1,000 characters.');
    if (/(?:\d[ -]?){7,}|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:otp|cvv|pin|password)\s*[:=]\s*\S+/i.test(value)) {
      fail(400, 'Remove financial identifiers and email addresses from your comments.');
    }
    return value.trim();
  }

  function metrics() {
    const counts = get(`SELECT COUNT(*) AS cases,
      COUNT(*) FILTER (WHERE json_extract(v.result,'$.status')='Refund Verified') AS verified,
      COUNT(*) FILTER (WHERE json_extract(v.result,'$.status')='Partially Refunded') AS partial,
      COUNT(*) FILTER (WHERE COALESCE(json_extract(v.result,'$.status'),'') NOT IN ('Refund Verified','Closed')) AS unresolved,
      COUNT(*) FILTER (WHERE json_extract(v.result,'$.status')='Discrepancy Detected') AS discrepancies
      FROM refunds r JOIN pilot_participants p ON p.user_id=r.user_id LEFT JOIN verification_results v ON v.refund_id=r.id`);
    const events = all(`SELECT event, COUNT(*) AS count FROM security_audit a JOIN pilot_participants p ON p.user_id=a.user_id
      WHERE event IN (${featureEvents.map(() => '?').join(',')}) GROUP BY event ORDER BY count DESC,event`, ...featureEvents);
    return {
      users: get('SELECT COUNT(*) AS total FROM pilot_participants').total,
      activeUsers: get(`SELECT COUNT(DISTINCT a.user_id) AS total FROM security_audit a JOIN pilot_participants p ON p.user_id=a.user_id
        WHERE p.disabled=0 AND a.created>=? AND a.event IN ('login_succeeded',${featureEvents.map(() => '?').join(',')})`,
        new Date(Date.now() - 30 * 86400000).toISOString(), ...featureEvents).total,
      ...counts,
      casesCreated: events.find(event => event.event === 'refund_created')?.count ?? 0,
      documentsProcessed: events.find(event => event.event === 'extraction_completed')?.count ?? 0,
      reportedErrors: get('SELECT COUNT(*) AS total FROM pilot_reports').total,
      averageRating: get('SELECT ROUND(AVG(rating),2) AS average FROM pilot_feedback').average,
      events
    };
  }

  async function handle(req, res, url, user) {
    if (!enabled) fail(404, 'The pilot is unavailable.');
    const path = url.pathname.slice('/api/pilot/'.length);
    if (path.startsWith('admin/')) {
      if (!admin(user)) fail(403, 'Pilot administrator access is required.');
      if (req.method === 'GET' && path === 'admin/dashboard') {
        return send(res, { metrics: metrics(),
          participants: all('SELECT user_id AS id,joined,disabled FROM pilot_participants ORDER BY joined DESC LIMIT 100'),
          feedback: all('SELECT rating,answers,problems,requests,note,created FROM pilot_feedback ORDER BY created DESC LIMIT 100'),
          reports: all('SELECT id,refund_id AS caseId,category,note,created FROM pilot_reports ORDER BY created DESC LIMIT 100') });
      }
      if (req.method === 'GET' && path === 'admin/export') {
        res.setHeader('Content-Disposition', 'attachment; filename="refundos-pilot-metrics.json"');
        return send(res, { generated: new Date().toISOString(), metrics: metrics() });
      }
      throttle(req, 'pilot-admin:' + user.id);
      if (req.method === 'POST' && path === 'admin/invites') {
        const input = await body(req, 2048);
        const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
        if (get('SELECT 1 FROM users WHERE email=?', email)) fail(409, 'This email already has an account.');
        const token = randomBytes(24).toString('hex');
        const expires = Date.now() + 7 * 86400000;
        run('DELETE FROM pilot_invites WHERE expires<=? OR email=?', Date.now(), email);
        run('INSERT INTO pilot_invites VALUES (?,?,?)', digest(token), email, expires);
        audit('pilot_invite_created', user.id);
        return send(res, { token, expires }, 201);
      }
      const match = /^admin\/participants\/([1-9]\d*)$/.exec(path);
      if (req.method === 'PATCH' && match) {
        const id = Number(match[1]);
        const input = await body(req, 1024);
        if (!participant(id)) fail(404, 'Participant not found.');
        if (configuredAdmin(get('SELECT id,created FROM users WHERE id=?', id)) || typeof input.disabled !== 'boolean') fail(400, 'Invalid participant change.');
        db.exec('BEGIN IMMEDIATE');
        try {
          run('UPDATE pilot_participants SET disabled=? WHERE user_id=?', Number(input.disabled), id);
          if (input.disabled) run('DELETE FROM sessions WHERE user_id=?', id);
          audit(input.disabled ? 'pilot_account_disabled' : 'pilot_account_enabled', user.id);
          db.exec('COMMIT');
        } catch (error) { db.exec('ROLLBACK'); throw error; }
        return send(res, {});
      }
      fail(404, 'Pilot route not found.');
    }

    if (!isParticipant(user.id)) fail(403, 'Pilot participant access is required.');
    if (req.method !== 'POST' || !['feedback','reports'].includes(path)) fail(404, 'Pilot route not found.');
    throttle(req, 'pilot-feedback:' + user.id);
    const input = await body(req, 10_000);
    const acceptedKeys = path === 'feedback'
      ? ['caseId', 'rating', ...questions, 'problems', 'requests', 'note']
      : ['caseId', 'category', 'note'];
    if (Object.keys(input).some(key => !acceptedKeys.includes(key))) fail(400, 'Unexpected fields. Attachments are not accepted.');
    const caseId = input.caseId;
    if (caseId != null && (!Number.isSafeInteger(caseId) || caseId < 1)) fail(400, 'Invalid case reference.');
    const row = caseId == null ? null : owned(caseId, user);
    const created = new Date().toISOString();
    if (path === 'reports') {
      if (!reportCategories.includes(input.category)) fail(400, 'Choose a problem category.');
      run('INSERT INTO pilot_reports(user_id,refund_id,category,note,created) VALUES (?,?,?,?,?)', user.id, row?.id ?? null,
        input.category, note(input.note), created);
    } else {
      if (!row) fail(400, 'Open a refund case before leaving feedback.');
      const result = summary(row, user);
      if (!['Refund Verified','Partially Refunded','Discrepancy Detected','Closed','Follow-up Required'].includes(result.status)) {
        fail(409, 'Complete a verification review before leaving feedback.');
      }
      if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) fail(400, 'Rate the experience from 1 to 5.');
      if (questions.some(key => !['yes','no','unsure'].includes(input[key]))) fail(400, 'Answer all feedback questions.');
      const answers = Object.fromEntries(questions.map(key => [key, input[key]]));
      run(`INSERT INTO pilot_feedback VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(refund_id) DO UPDATE SET
        rating=excluded.rating,answers=excluded.answers,problems=excluded.problems,requests=excluded.requests,note=excluded.note,created=excluded.created`,
        row.id, user.id, input.rating, JSON.stringify(answers), note(input.problems), note(input.requests), note(input.note), created);
    }
    return send(res, {}, 201);
  }
  return { enabled, admin, unavailable, isParticipant, register, handle };
}
