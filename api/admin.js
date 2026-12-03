const { safeEqual, sessionUser, bearer, clientIp } = require('../lib/request-auth');
const { rpc } = require('../lib/service-rpc');
const { liveFilter } = require('../lib/attendance-live');
const { resolveShift } = require('../company-config');
// Password login and signed-cookie admin API. Uses the Supabase service_role key to bypass RLS
// and return every employee's test results for the dashboard.
//
// Env vars required in Vercel:
//   SUPABASE_URL              (also used by /api/config)
//   SUPABASE_SERVICE_ROLE_KEY (server-only, keep secret)
//   ADMIN_PASSWORD            (the shared admin password)
//   SMTP_* (see lib/mailer.js) — used by the attendance resend action

const { sendMail, senderFor: mailSenderFor, COMPANY_TO_USER, COMING_SOON_COMPANIES } = require('../lib/mailer');
const bitrix = require('../lib/bitrix');
const { createSession, validSession, sessionCookie, sameOrigin } = require('../lib/admin-session');
const { auditWrap, recordSecurityEvent } = require('../lib/admin-audit');
const { istParts, istToday, buildPunchEmail, evaluateShift, describeWorkingDays,
        weekOffsFor, buildMonth, computePay, computeMonthlyPay, monthDates, DAY_STATUS,
        buildLeaveChatLine, assignDays, effectiveShift, istIsoWeekday, shiftDays,
        classifyDay, shiftForDay, shiftEndAt, addDaysIso,
        AUTO_LOGOUT_GRACE_MS, isRepeatRow } = require('../lib/attendance');

/**
 * ',shift2_id,company2' once the dual-shift migration has run, '' before it —
 * so every profile select below works either way instead of failing on a
 * column that is not there yet.
 */
async function dualCols(sb) {
  try { const r = await sb('profiles?select=shift2_id&limit=1'); return r.ok ? ',shift2_id,company2' : ''; }
  catch { return ''; }
}

/**
 * The origin this request came in on, for calling a sibling function of the
 * same deployment. Vercel routes a Host only to the project it belongs to, so
 * this is the deployment the admin is using; anything that does not look
 * like a plain host name falls back to production.
 */
const PRODUCTION_ORIGIN = 'https://work-suite-mauve.vercel.app';
function requestOrigin(req) {
  const h = (req && req.headers) || {};
  const host = String(h.host || '').trim();
  const proto = String(h['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) return PRODUCTION_ORIGIN;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  return `${proto === 'http' && local ? 'http' : 'https'}://${host}`;
}

// How long "Run now" (att_scheduler_run) waits for the attendance job before
// answering 202 "still running". vercel.json gives api/admin.js 60 s.
const RUN_NOW_WAIT_MS = 50000;

/**
 * Every row a PostgREST read matches, page by page. Supabase answers at most
 * 1,000 rows a request whatever `limit` asks for, so a single read of a busy
 * range silently loses its tail. `path` must already carry its filters and a
 * stable order with a unique tie-breaker (…&order=log_datetime.asc,id.asc);
 * pages of `pageSize` are read until a short one comes back. Rows are
 * de-duplicated by id, because a punch synced late into the middle of the
 * order shifts every later offset by one.
 *
 * Returns { rows, complete } - complete is false when maxRows stopped the
 * read with more still to come - or { error, status, detail } when any page
 * failed: part of the picture is no picture.
 */
const PAGE_ROWS = 1000;
async function readPages(get, path, { pageSize = PAGE_ROWS, maxRows = 20000 } = {}) {
  const rows = [], seen = new Set();
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const size = Math.min(pageSize, maxRows - offset);
    let page;
    try {
      const r = await get(`${path}&limit=${size}&offset=${offset}`);
      if (!r.ok) return { error: true, status: r.status, detail: (await r.text().catch(() => '')).slice(0, 200) };
      page = await r.json();
    } catch (e) {
      return { error: true, status: 0, detail: String((e && e.message) || e).slice(0, 200) };
    }
    if (!Array.isArray(page)) return { error: true, status: 0, detail: 'not a list' };
    for (const row of page) {
      const id = row && row.id != null ? String(row.id) : null;
      if (id != null) { if (seen.has(id)) continue; seen.add(id); }
      rows.push(row);
    }
    if (page.length < size) return { rows, complete: true };
  }
  return { rows, complete: false };
}

/**
 * A profiles read with employee_id added to its select - or, before
 * supabase-employee-id-migration.sql has run and PostgREST refuses the
 * unknown column, the same read without it. `get` is the caller's own
 * path -> Response fetch helper. The admin lists show the Employee ID
 * first when a person has one.
 */
async function withEmployeeId(get, path) {
  const r = await get(path.replace('select=', 'select=employee_id,'));
  return r.ok ? r : get(path);
}

/** Profile id -> Employee ID, for rows that only carry a user_id. Empty before the migration. */
async function employeeIdsById(get) {
  try {
    const r = await get('profiles?select=id,employee_id&employee_id=not.is.null&limit=5000');
    return new Map(r.ok ? (await r.json()).map(p => [p.id, p.employee_id]) : []);
  } catch { return new Map(); }
}

/* ---------------------------------------------------------------------------
 * Built-in public-holiday lists, for the "Pre-fill" button in Admin -> Holidays.
 *
 * All five companies sit in Hyderabad, so this is the Telangana General
 * Holidays list (G.O. for 2026), which is what an HR team here would start
 * from before trimming it to what the company actually closes for. A few
 * widely-given days the state marks Optional are included as optional.
 * Dates of the Islamic festivals depend on the moon and can move by a day;
 * Bonalu's date is fixed by the government nearer the time, so it is left
 * out rather than guessed. Every entry can be deleted or edited afterwards.
 * ------------------------------------------------------------------------- */
const HOLIDAY_LISTS = {
  '2026': [
    { date: '2026-01-01', name: "New Year's Day", optional: true },
    { date: '2026-01-14', name: 'Bhogi' },
    { date: '2026-01-15', name: 'Sankranti / Pongal' },
    { date: '2026-01-26', name: 'Republic Day' },
    { date: '2026-02-15', name: 'Maha Shivaratri' },
    { date: '2026-03-03', name: 'Holi' },
    { date: '2026-03-19', name: 'Ugadi' },
    { date: '2026-03-21', name: 'Eid ul-Fitr (Ramzan)' },
    { date: '2026-03-27', name: 'Sri Rama Navami' },
    { date: '2026-04-03', name: 'Good Friday' },
    { date: '2026-04-14', name: "Dr. B.R. Ambedkar's Birthday" },
    { date: '2026-05-01', name: 'May Day', optional: true },
    { date: '2026-05-27', name: 'Eid ul-Azha (Bakrid)' },
    { date: '2026-06-26', name: 'Muharram' },
    { date: '2026-08-15', name: 'Independence Day' },
    { date: '2026-08-26', name: 'Eid Milad-un-Nabi' },
    { date: '2026-09-04', name: 'Sri Krishna Ashtami' },
    { date: '2026-09-14', name: 'Vinayaka Chavithi' },
    { date: '2026-10-02', name: 'Gandhi Jayanti' },
    { date: '2026-10-20', name: 'Vijaya Dasami (Dussehra)' },
    { date: '2026-10-21', name: 'Day after Vijaya Dasami' },
    { date: '2026-11-08', name: 'Deepavali' },
    { date: '2026-11-24', name: 'Kartika Purnima / Guru Nanak Jayanti' },
    { date: '2026-12-25', name: 'Christmas' },
  ],
};

// The companies that always get a holiday card, even before anyone in them
// has punched or been given a holiday. Mirrors the list in admin/holidays.js.
const HOLIDAY_COMPANIES = [
  'Nova Sportsmart Private Limited',
  'Protathlitis Sportsmart LLP',
  'Jobways Point LLP',
  'Genie Lamp Private Limited',
  'Navyug Raise A Player Foundation',
];

/* ---------------------------------------------------------------------------
 * Re-derive attendance days, directions and events for stored punches.
 *
 * The rules live in lib/attendance assignDays and are applied as punches
 * arrive; this re-applies them to what is already stored - after the rules
 * change (the 6pm-3am shift used to be split at midnight), or after a shift
 * assignment does (everyone was on the default day shift for their first
 * evening), or when a code is bound to a person and their shift becomes
 * known. Reads a window of punches, re-derives each person's days, and
 * patches only the rows that come out different. Dry run unless `apply`.
 *
 * A punch's labels depend on the punches around it, so the read reaches
 * RECOMPUTE_CONTEXT_MS either side of the range asked for: a night shift that
 * began the evening before `from` arrives with its login, and a day still
 * running past `to` with what follows. Only rows inside [from 00:00, to
 * 23:59:59] IST are reported or patched; the rest is context. (Without it, a
 * 03:00 logout on the first date read as that date's Login, and roster_bind,
 * which applies, wrote it.)
 *
 * The read is paged (readPages): Supabase answers 1,000 rows a request, and a
 * single capped read used to judge only the oldest part of the range - the
 * most recent days were never checked, and the pass still said everything
 * followed the rules.
 * ------------------------------------------------------------------------- */
// Longer than any attendance day can run (lib/attendance MAX_DAY_SPAN_MS is
// 30 hours), so every day that touches the range is read whole.
const RECOMPUTE_CONTEXT_MS = 36 * 3600 * 1000;
// Rows one pass reads, over all its pages (context included). Past it the
// pass is `truncated` and says how far it judged.
const RECOMPUTE_ROW_LIMIT = 20000;

async function recomputePunches({ sb, from, to, apply, employeeCode, deadlineAt }) {
  const fromAt = new Date(`${from}T00:00:00+05:30`).getTime();
  const toAt = new Date(`${to}T23:59:59+05:30`).getTime();
  if (isNaN(fromAt) || isNaN(toAt)) return { error: 'bad range', detail: 'from and to must be YYYY-MM-DD.' };
  const dual = await dualCols(sb);
  const [pRes, shiftsRes, logsRead, autoRead] = await Promise.all([
    withEmployeeId(sb, `profiles?select=id,full_name,company,employee_code,shift_id${dual}&limit=2000`),
    sb('shifts?select=*'),
    readPages(sb, `attendance_logs?select=id,user_id,employee_code,log_datetime,log_date,direction,direction_derived,event_type,source` +
       (await liveFilter({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, request: fetch })) +
       (employeeCode ? `&employee_code=eq.${encodeURIComponent(employeeCode)}` : '') +
       `&log_datetime=gte.${encodeURIComponent(new Date(fromAt - RECOMPUTE_CONTEXT_MS).toISOString())}` +
       `&log_datetime=lte.${encodeURIComponent(new Date(toAt + RECOMPUTE_CONTEXT_MS).toISOString())}` +
       `&order=log_datetime.asc,id.asc`, { maxRows: RECOMPUTE_ROW_LIMIT }),
    // The days the scheduled job closed at a break nobody came back from.
    // Fail-soft: the table comes with supabase-attendance-scheduler-migration.sql.
    readPages(sb, `attendance_auto_logouts?select=user_id,log_date,kind,logout_at&kind=eq.break_not_returned` +
       `&log_date=gte.${addDaysIso(from, -1)}&log_date=lte.${addDaysIso(to, 1)}&order=user_id.asc,log_date.asc`),
  ]);
  if (logsRead.error) return { error: 'logs fetch failed', detail: logsRead.detail };
  const logs = logsRead.rows;
  const profiles = pRes.ok ? await pRes.json() : [];
  const shifts = shiftsRes.ok ? await shiftsRes.json() : [];
  const shiftById = new Map(shifts.map(s => [s.id, s]));
  const defaultShift = shifts.find(s => s.is_default) || null;
  const profById = new Map(profiles.map(p => [p.id, p]));
  // A code nobody holds has no shift - not the default one - so its days are
  // cut by the gap between punches until it is bound (roster_bind reruns this).
  const shiftOf = (row, when) => {
    const p = row.user_id ? profById.get(row.user_id) : null;
    if (!p) return null;
    const s1 = resolveShift(p, shiftById, defaultShift);
    const s2 = (p.shift2_id && shiftById.get(p.shift2_id)) || null;
    return s2 ? effectiveShift(s1, s2, istIsoWeekday(new Date(when || row.log_datetime))) : s1;
  };

  // The read is oldest first and capped at RECOMPUTE_ROW_LIMIT rows in all.
  // When the cap cuts it short, the newest rows it did get are missing
  // whatever follows them, so only rows a full context window before the last
  // one read are judged; the admin runs the rest as a later range.
  const truncated = !logsRead.complete;
  const lastReadAt = logs.reduce((m, l) => Math.max(m, new Date(l.log_datetime).getTime()), -Infinity);
  const judgedTo = truncated && logs.length ? Math.min(toAt, lastReadAt - RECOMPUTE_CONTEXT_MS) : toAt;
  const inRange = l => { const t = new Date(l.log_datetime).getTime(); return t >= fromAt && t <= judgedTo; };

  // The scheduled job closes a day at a break nobody came back from by
  // relabelling that break-out LOGOUT (api/attendance-webhook, auto logout
  // 'break_not_returned'). Until the next day starts the rules alone still
  // read it as a break, so without this the check would offer to undo the job.
  const leftAtBreak = new Set(((autoRead && !autoRead.error && autoRead.rows) || [])
    .filter(a => a && a.kind === 'break_not_returned' && a.user_id && a.log_date && a.logout_at)
    .map(a => `${a.user_id}|${a.log_date}|${new Date(a.logout_at).getTime()}`));

  // One person = one employee code (or, for selfie-only people, one user).
  const byPerson = new Map();
  logs.forEach(l => {
    const key = l.employee_code ? `c:${l.employee_code}` : `u:${l.user_id}`;
    if (!byPerson.has(key)) byPerson.set(key, []);
    byPerson.get(key).push(l);
  });

  const changes = [];
  let scanned = 0;
  const people = new Set();
  for (const [key, list] of byPerson) {
    // The shift of whoever the punches belong to now - a row bound after the
    // fact carries the user_id, so this picks up their real shift.
    const owner = list.find(x => x.user_id) || list[0];
    const byId = new Map(list.map(x => [x.id, x]));
    const labelled = assignDays(list, { shiftFor: punch => shiftOf(owner, punch && punch.log_datetime) });
    // Each date's last counted punch: only that one can be the job's Logout
    // (a later punch the same day means they did come back).
    const counted = labelled.filter(x => !x.duplicate);
    const lastOfDate = new Set(counted.filter((x, i) => !counted[i + 1] || counted[i + 1].log_date !== x.log_date).map(x => x.id));
    for (let m of labelled) {
      const s = byId.get(m.id);
      if (!inRange(s)) continue;
      scanned++;
      people.add(key);
      if (m.event_type === 'BREAK_OUT' && s.event_type === 'LOGOUT' && s.user_id && m.log_date === s.log_date
          && lastOfDate.has(m.id)
          && leftAtBreak.has(`${s.user_id}|${s.log_date}|${new Date(s.log_datetime).getTime()}`)) {
        m = { ...m, event_type: 'LOGOUT' };
      }
      if (s.log_date !== m.log_date || s.direction !== m.direction || s.event_type !== m.event_type) {
        const who = s.user_id ? profById.get(s.user_id) : null;
        changes.push({ id: s.id, employee_code: s.employee_code, log_datetime: s.log_datetime,
                       employee_id: (who && who.employee_id) || null, full_name: (who && who.full_name) || null,
                       before: { log_date: s.log_date, direction: s.direction, event_type: s.event_type },
                       after:  { log_date: m.log_date, direction: m.direction, event_type: m.event_type,
                                 direction_derived: m.direction_derived } });
      }
    }
  }

  let patched = 0, failed = 0;
  if (apply) {
    const CAP = 300;
    for (let i = 0; i < Math.min(changes.length, CAP); i += 10) {
      if (deadlineAt && Date.now() > deadlineAt) break;
      await Promise.all(changes.slice(i, i + 10).map(async c => {
        const r = await sb(`attendance_logs?id=eq.${c.id}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(c.after),
        });
        if (r.ok) patched++; else failed++;
      }));
    }
  }
  return {
    from, to, apply: !!apply,
    scanned, people: people.size,
    // Rows read either side of the range only to label the ones inside it.
    context: logs.length - scanned,
    // The read hit its cap: rows after judged_to were left for another run.
    truncated, judged_to: truncated ? new Date(Math.max(judgedTo, fromAt)).toISOString() : null,
    changes: changes.length, patched, failed,
    remaining: apply ? Math.max(0, changes.length - patched - failed) : changes.length,
    sample: changes.slice(0, 40),
  };
}

/* ---------------------------------------------------------------------------
 * Admin password attempts (SEC-09). Every request that carries a password
 * counts one attempt BEFORE the password is looked at — per address and
 * across all addresses — in the database (ws_rate_hit), so parallel requests
 * and separate function instances share one count. Over the limit, the
 * password is not even checked. A right password clears its address's count.
 * If the database limiter cannot be reached, a per-instance counter stands in.
 * ------------------------------------------------------------------------- */
const PW_WINDOW_SECONDS = 15 * 60;
const PW_PER_ADDRESS = 10;
const PW_ALL_ADDRESSES = 100;
const pwFallback = new Map();

function fallbackHit(key, max) {
  const now = Date.now();
  const e = pwFallback.get(key);
  const live = e && now - e.start < PW_WINDOW_SECONDS * 1000 ? e : { start: now, hits: 0 };
  live.hits++;
  pwFallback.set(key, live);
  if (pwFallback.size > 5000) pwFallback.clear();
  return { allowed: live.hits <= max, hits: live.hits, retry_after: Math.ceil((live.start + PW_WINDOW_SECONDS * 1000 - now) / 1000) };
}

async function passwordAttempt(req, db) {
  const ip = clientIp(req);
  const count = async (key, max) => {
    const r = await rpc('ws_rate_hit', { p_key: key, p_window_seconds: PW_WINDOW_SECONDS, p_max: max }, db);
    return r.ok && r.data && typeof r.data.allowed === 'boolean' ? r.data : fallbackHit(key, max);
  };
  const [one, all] = await Promise.all([count('admin-pw:ip:' + ip, PW_PER_ADDRESS), count('admin-pw:all', PW_ALL_ADDRESSES)]);
  return { ip, allowed: one.allowed && all.allowed, hits: one.hits, retry_after: Math.max(one.allowed ? 0 : one.retry_after, all.allowed ? 0 : all.retry_after) };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin admin requests are not allowed.' });
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); }
  catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  if (!body || typeof body !== 'object') return res.status(400).json({ error: 'Invalid request body' });
  const password = String(body.password || '');
  const action   = String(body.action || 'results');

  const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (action === 'logout') {
    res.setHeader('Set-Cookie', sessionCookie(''));
    return res.status(200).json({ success: true });
  }

  if (!ADMIN_PASSWORD) {
    return res.status(500).json({ error: 'ADMIN_PASSWORD not configured on server.' });
  }
  let passwordOK = false;
  if (password) {
    const attempt = await passwordAttempt(req, { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch });
    if (!attempt.allowed) {
      console.warn(JSON.stringify({ event: 'admin_password_blocked', ip: attempt.ip, action, hits: attempt.hits }));
      // One audit row when an address is first shut out, not one per try.
      if (attempt.hits === PW_PER_ADDRESS + 1) await recordSecurityEvent('admin_password_locked', req, { detail: 'Too many admin password attempts from this address' });
      res.setHeader('Retry-After', String(attempt.retry_after || PW_WINDOW_SECONDS));
      return res.status(429).json({ error: 'Too many password attempts. Try again in a few minutes.' });
    }
    passwordOK = safeEqual(password, ADMIN_PASSWORD);
    if (passwordOK) await rpc('ws_rate_clear', { p_key: 'admin-pw:ip:' + attempt.ip }, { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch });
    else console.warn(JSON.stringify({ event: 'admin_password_rejected', ip: attempt.ip, action, hits: attempt.hits }));
  }
  const sessionOK = validSession(req.headers.cookie, process.env);
  // A person signed in to WorkSuite whose workspace role is admin needs no password.
  const adminUser = !passwordOK && !sessionOK && action !== 'login' ? await workspaceAdmin(req, SUPABASE_URL, SERVICE_KEY) : null;
  if (action === 'login' ? !passwordOK : !passwordOK && !sessionOK && !adminUser) {
    // A small delay on top of the attempt limit above.
    await new Promise(r => setTimeout(r, 500));
    return res.status(401).json({ error: action === 'login' ? 'Invalid password' : 'Admin session expired. Please sign in again.' });
  }
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return res.status(500).json({ error: 'Supabase server config missing (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).' });
  }

  if (action === 'login') {
    res.setHeader('Set-Cookie', sessionCookie(createSession(process.env)));
    return res.status(200).json({ success: true });
  }
  if (action === 'session') return res.status(200).json({ authenticated: true, via: adminUser ? 'account' : 'password', name: adminUser ? adminUser.name : null });

  // From here on every action that is not a read records what it did.
  res = auditWrap(res, req, action, body);

  try {
    const restGet = path => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });

    if (action === 'results') {
      // Fetch every result, most recent first. Cap at 1000 for now.
      const r = await fetch(`${SUPABASE_URL}/rest/v1/test_results?select=*&order=created_at.desc&limit=1000`, {
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`
        }
      });
      if (!r.ok) {
        const msg = (await r.text()).slice(0, 300);
        return res.status(502).json({ error: 'Supabase fetch failed', detail: msg });
      }
      const ids = await employeeIdsById(restGet);
      const results = (await r.json()).map(x => ({ ...x, employee_id: ids.get(x.user_id) || null }));
      return res.status(200).json({ results });
    }

    if (action === 'ai_assessments') {
      // AI skills assessment results (/aitest). The server saved each one when
      // it graded it (api/quiz.js), so the scores are its own, not the browser's.
      const [r, pr] = await Promise.all([
        restGet(`quiz_results?category=eq.ai-assessment&select=*&order=created_at.desc&limit=2000`),
        restGet(`profiles?select=id,employee_id,full_name,email,company,department,job_title&limit=10000`),
      ]);
      if (!r.ok) {
        const detail = (await r.text()).slice(0, 300);
        if (/quiz_results/.test(detail) && /does not exist|PGRST205|42P01/.test(detail)) return res.status(200).json({ results: [], missing: 'quiz_results' });
        return res.status(502).json({ error: 'AI assessment results fetch failed', detail });
      }
      const people = new Map((pr.ok ? await pr.json() : []).map(p => [p.id, p]));
      const results = (await r.json()).map(x => {
        const p = people.get(x.user_id) || {};
        return { ...x, employee_id: p.employee_id || null, full_name: p.full_name || x.full_name, email: p.email || x.email,
                 company: p.company || null, department: p.department || null, job_title: p.job_title || null };
      });
      return res.status(200).json({ results });
    }

    if (action === 'quiz_results') {
      // Fetch quiz_results. If the table doesn't exist yet, fall back to test_results marked as MCQ Quiz.
      // AI skills assessments share the table but have their own tab (ai_assessments).
      let r = await fetch(`${SUPABASE_URL}/rest/v1/quiz_results?select=*&category=neq.ai-assessment&order=created_at.desc&limit=2000`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
      });
      const ids = await employeeIdsById(restGet);
      if (r.ok) {
        const results = (await r.json()).map(x => ({ ...x, employee_id: ids.get(x.user_id) || null }));
        return res.status(200).json({ results, source: 'quiz_results' });
      }
      // Fallback: pull MCQ rows from test_results
      const alt = await fetch(`${SUPABASE_URL}/rest/v1/test_results?select=*&category=eq.MCQ%20Quiz&order=created_at.desc&limit=2000`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
      });
      if (!alt.ok) {
        const msg = (await alt.text()).slice(0, 200);
        return res.status(502).json({ error: 'Fetch failed', detail: msg });
      }
      const raw = await alt.json();
      // Map test_results shape to quiz_results shape for a uniform client
      const results = raw.map(r => {
        const parts = (r.theme || '').split('_');
        return {
          id: r.id,
          user_id: r.user_id,
          employee_id: ids.get(r.user_id) || null,
          full_name: r.full_name,
          email: r.email,
          category: parts[1] || null,
          category_label: r.theme_label || null,
          score: r.wpm,
          total: r.cpm || 10,
          accuracy: r.accuracy,
          time_sec: r.duration,
          difficulty: parts[2] || null,
          violations: 0,
          auto_submitted: false,
          ai_generated: false,
          ai_topic: null,
          created_at: r.created_at
        };
      });
      return res.status(200).json({ results, source: 'test_results_fallback' });
    }

    if (action === 'employees') {
      // Fetch profiles + typing results + quiz results in parallel; aggregate per-user stats.
      const [pRes, tRes, qRes] = await Promise.all([
        fetch(`${SUPABASE_URL}/rest/v1/profiles?select=*&order=created_at.desc&limit=2000`, {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
        }),
        fetch(`${SUPABASE_URL}/rest/v1/test_results?select=user_id,wpm,accuracy,category,created_at&limit=10000`, {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
        }),
        // quiz_results may not exist yet — best-effort fetch, ignore errors
        fetch(`${SUPABASE_URL}/rest/v1/quiz_results?select=user_id,category,score,total,accuracy,violations,created_at&limit=10000`, {
          headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
        })
      ]);
      if (!pRes.ok) return res.status(502).json({ error: 'Profiles fetch failed' });
      if (!tRes.ok) return res.status(502).json({ error: 'Results fetch failed' });
      const profiles = await pRes.json();
      const results = await tRes.json();
      // Separate typing results from MCQ-in-test_results (fallback)
      const typing = results.filter(r => r.category !== 'MCQ Quiz');
      const stats = {};
      typing.forEach(r => {
        const s = stats[r.user_id] || { tests: 0, best_wpm: 0, best_accuracy: 0, last_test_at: null };
        s.tests++;
        if ((r.wpm || 0) > s.best_wpm) s.best_wpm = r.wpm || 0;
        if ((r.accuracy || 0) > s.best_accuracy) s.best_accuracy = r.accuracy || 0;
        if (!s.last_test_at || new Date(r.created_at) > new Date(s.last_test_at)) s.last_test_at = r.created_at;
        stats[r.user_id] = s;
      });
      // Quiz stats (from quiz_results if available, else from test_results MCQ entries)
      let quizRows = [];
      if (qRes.ok) {
        quizRows = await qRes.json();
      } else {
        // Fallback: use test_results MCQ entries — wpm=score, cpm=total
        quizRows = results.filter(r => r.category === 'MCQ Quiz').map(r => ({
          user_id: r.user_id, score: r.wpm, total: r.cpm || 10,
          accuracy: r.accuracy, violations: 0, created_at: r.created_at
        }));
      }
      const quizStats = {}, aiStats = {};
      quizRows.filter(r => r.category === 'ai-assessment').forEach(r => {
        const s = aiStats[r.user_id] || { ai_attempts: 0, best_ai_pct: 0 };
        s.ai_attempts++;
        if ((r.accuracy || 0) > s.best_ai_pct) s.best_ai_pct = r.accuracy || 0;
        aiStats[r.user_id] = s;
      });
      quizRows = quizRows.filter(r => r.category !== 'ai-assessment');
      quizRows.forEach(r => {
        const s = quizStats[r.user_id] || { quiz_attempts: 0, best_quiz_score: 0, quiz_violations: 0 };
        s.quiz_attempts++;
        if ((r.score || 0) > s.best_quiz_score) s.best_quiz_score = r.score || 0;
        s.quiz_violations += r.violations || 0;
        quizStats[r.user_id] = s;
      });
      const employees = profiles.map(p => ({
        ...p,
        tests: stats[p.id]?.tests || 0,
        best_wpm: stats[p.id]?.best_wpm || 0,
        best_accuracy: stats[p.id]?.best_accuracy || 0,
        last_test_at: stats[p.id]?.last_test_at || null,
        quiz_attempts: quizStats[p.id]?.quiz_attempts || 0,
        best_quiz_score: quizStats[p.id]?.best_quiz_score || 0,
        quiz_violations: quizStats[p.id]?.quiz_violations || 0,
        ai_attempts: aiStats[p.id]?.ai_attempts || 0,
        best_ai_pct: aiStats[p.id]?.best_ai_pct || 0
      }));
      return res.status(200).json({ employees });
    }

    if (action === 'update_employee') {
      try {
        const result = await require('../lib/employee-admin').updateEmployee(body, { url: SUPABASE_URL, key: SERVICE_KEY });
        return res.status(200).json(result);
      } catch (e) { return res.status(e.status || 502).json({ error: e.message || 'Employee update failed' }); }
    }

    if (action === 'create_employee' || action === 'set_employee_status' || action === 'bulk_employees' || action === 'reset_employee_mfa') {
      const people = require('../lib/employee-admin');
      const run = { create_employee: people.createEmployee, set_employee_status: people.setEmployeeStatus,
                    bulk_employees: people.bulkEmployees, reset_employee_mfa: people.resetMfa }[action];
      try {
        return res.status(200).json(await run(body, { url: SUPABASE_URL, key: SERVICE_KEY }));
      } catch (e) { return res.status(e.status || 502).json({ error: e.message || 'Request failed' }); }
    }

    // Setup health (F-01): settings present or not (never their values) and which migrations ran.
    if (action === 'setup_health') {
      return res.status(200).json(await require('../lib/setup-health').setupHealth(process.env, { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch }));
    }

    // Files left in the retired public "published" bucket (supabase-document-links-migration.sql):
    // no longer reachable, removed here through the Storage API. { apply: true } deletes.
    if (action === 'published_cleanup') {
      const db = { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch };
      const list = await rpc('ws_published_leftovers', { p_limit: 500 }, db);
      if (!list.ok) return res.status(list.missing ? 409 : 502).json({ error: list.missing ? 'Run supabase-document-links-migration.sql first' : 'Could not list the leftover copies' });
      const names = Array.isArray(list.data) ? list.data.filter(n => typeof n === 'string') : [];
      if (body.apply !== true) return res.status(200).json({ leftovers: names.length, more: names.length === 500 });
      let removed = 0;
      for (let i = 0; i < names.length; i += 100) {
        const r = await fetch(`${SUPABASE_URL}/storage/v1/object/published`, {
          method: 'DELETE', headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: names.slice(i, i + 100) }),
        });
        if (!r.ok) return res.status(502).json({ error: 'Storage refused the delete', removed });
        const gone = await r.json().catch(() => []);
        removed += Array.isArray(gone) ? gone.length : 0;
      }
      return res.status(200).json({ removed, more: names.length === 500 });
    }

    if (action === 'set_wfh') {
      const id = String(body.id || '');
      const is_wfh = body.is_wfh === true;
      if (!id) return res.status(400).json({ error: 'id required' });
      const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${id}`, {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({ is_wfh })
      });
      if (!r.ok) return res.status(502).json({ error: 'WFH flag update failed', detail: (await r.text()).slice(0, 200) });
      return res.status(200).json({ success: true, is_wfh });
    }

    if (action === 'set_device') {
      // Toggle which devices a WFH employee must record (mobile/laptop/tab).
      const id = String(body.id || '');
      const device = String(body.device || '');
      const on = body.on === true;
      if (!id) return res.status(400).json({ error: 'id required' });
      if (!['mobile', 'laptop', 'tab'].includes(device)) {
        return res.status(400).json({ error: 'device must be mobile|laptop|tab' });
      }
      const patch = {}; patch[`req_${device}`] = on;
      const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(patch)
      });
      if (!r.ok) return res.status(502).json({ error: 'Device flag update failed', detail: (await r.text()).slice(0, 200) });
      return res.status(200).json({ success: true, device, on });
    }

    if (action === 'wfh_recordings') {
      // Admin view — list all recordings, joined with a signed URL PER device clip.
      const week = body.week ? `&week_of=eq.${encodeURIComponent(String(body.week))}` : '';
      const r = await fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?select=*${week}&order=created_at.desc&limit=1000`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
      });
      if (!r.ok) return res.status(502).json({ error: 'Recordings fetch failed' });
      const rows = await r.json();

      async function signOne(path) {
        if (!path) return null;
        try {
          const sr = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/wfh-recordings/${path}`, {
            method: 'POST',
            headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: 3600 })
          });
          if (sr.ok) {
            const j = await sr.json();
            return `${SUPABASE_URL}/storage/v1${j.signedURL || j.signedUrl || ''}`;
          }
        } catch {}
        return null;
      }

      // Which devices does each employee actually need? (admin toggles)
      const userIds = [...new Set(rows.map(x => x.user_id).filter(Boolean))];
      const reqMap = {};
      if (userIds.length) {
        try {
          const pr = await withEmployeeId(restGet, `profiles?id=in.(${userIds.join(',')})&select=id,req_mobile,req_laptop,req_tab`);
          if (pr.ok) (await pr.json()).forEach(p => { reqMap[p.id] = p; });
        } catch {}
      }

      const signed = await Promise.all(rows.map(async row => {
        const [mobile_url, laptop_url, tab_url, video_url] = await Promise.all([
          signOne(row.mobile_path),
          signOne(row.laptop_path),
          signOne(row.tab_path),
          signOne(row.video_path), // v2 back-compat
        ]);
        const p = reqMap[row.user_id];
        const required = p
          ? ['mobile', 'laptop', 'tab'].filter(d => p[`req_${d}`] !== false)
          : ['mobile', 'laptop', 'tab'];
        return { ...row, mobile_url, laptop_url, tab_url, video_url, required, employee_id: (p && p.employee_id) || null };
      }));
      return res.status(200).json({ recordings: signed });
    }

    if (action === 'wfh_delete') {
      // Delete one device clip (device: mobile|laptop|tab) or the whole
      // submission (device: 'all') — removes Storage files + row/columns.
      const id = String(body.id || '');
      const device = String(body.device || 'all');
      if (!id) return res.status(400).json({ error: 'id required' });
      if (!['mobile', 'laptop', 'tab', 'all'].includes(device)) {
        return res.status(400).json({ error: 'device must be mobile|laptop|tab|all' });
      }
      const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };
      const rowRes = await fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?id=eq.${encodeURIComponent(id)}&select=*&limit=1`, { headers: H });
      if (!rowRes.ok) return res.status(502).json({ error: 'row fetch failed' });
      const row = (await rowRes.json())[0];
      if (!row) return res.status(404).json({ error: 'not_found' });

      const devices = device === 'all' ? ['mobile', 'laptop', 'tab'] : [device];
      const paths = devices.map(d => row[`${d}_path`]).filter(Boolean);
      if (device === 'all' && row.video_path) paths.push(row.video_path); // v2 legacy single-clip

      // Remove the files from Storage (bulk delete endpoint).
      if (paths.length) {
        const del = await fetch(`${SUPABASE_URL}/storage/v1/object/wfh-recordings`, {
          method: 'DELETE',
          headers: { ...H, 'Content-Type': 'application/json' },
          body: JSON.stringify({ prefixes: paths })
        });
        if (!del.ok) {
          const msg = (await del.text()).slice(0, 200);
          return res.status(502).json({ error: 'storage_delete_failed', detail: msg });
        }
      }

      if (device === 'all') {
        const dr = await fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: H });
        if (!dr.ok) return res.status(502).json({ error: 'row_delete_failed' });
      } else {
        const patch = {};
        patch[`${device}_path`] = null;
        patch[`${device}_bytes`] = null;
        patch[`${device}_secs`] = null;
        patch[`${device}_device`] = null;
        const pr = await fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?id=eq.${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { ...H, 'Content-Type': 'application/json' },
          body: JSON.stringify(patch)
        });
        if (!pr.ok) return res.status(502).json({ error: 'row_update_failed' });
      }
      return res.status(200).json({ success: true, deleted_files: paths.length, device });
    }

    if (action === 'wfh_review') {
      // QC verdict on a submission: approved (all good) or rejected
      // (QC failed — employee must re-record and re-upload live videos).
      const id = String(body.id || '');
      const status = String(body.status || '');
      const note = String(body.note || '').slice(0, 500);
      if (!id) return res.status(400).json({ error: 'id required' });
      if (!['approved', 'rejected', 'pending'].includes(status)) {
        return res.status(400).json({ error: 'status must be approved|rejected|pending' });
      }
      const pr = await fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          status,
          review_note: status === 'rejected' ? (note || 'Quality check failed — please re-record all three videos.') : null,
          reviewed_at: new Date().toISOString()
        })
      });
      if (!pr.ok) return res.status(502).json({ error: 'review_update_failed', detail: (await pr.text()).slice(0, 200) });
      const updated = (await pr.json())[0] || null;
      return res.status(200).json({ success: true, status, row: updated });
    }

    if (action === 'friday_report') {
      // Per-Friday compliance report for every WFH employee:
      //  - Typing test: submitted in the Friday window 5:00 PM – 8:00 PM IST or not
      //  - WFH device videos: uploaded per required device + QC status
      //  - Violations: anything missing/QC-failed => 1-day salary cut policy
      let week = String(body.week || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) {
        const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
        ist.setUTCDate(ist.getUTCDate() - ((ist.getUTCDay() - 5 + 7) % 7)); // most recent Friday
        week = ist.toISOString().slice(0, 10);
      }
      // Friday typing test window: 5:00 PM – 8:00 PM IST, expressed in UTC
      const dayStart = new Date(`${week}T17:00:00+05:30`).toISOString();
      const dayEnd = new Date(`${week}T20:00:00+05:30`).toISOString();
      const H = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

      const [pRes2, rRes2, tRes2] = await Promise.all([
        withEmployeeId(restGet, 'profiles?is_wfh=eq.true&select=id,full_name,email,company,req_mobile,req_laptop,req_tab'),
        fetch(`${SUPABASE_URL}/rest/v1/wfh_recordings?week_of=eq.${week}&select=user_id,mobile_path,laptop_path,tab_path,status,review_note`, { headers: H }),
        fetch(`${SUPABASE_URL}/rest/v1/test_results?created_at=gte.${encodeURIComponent(dayStart)}&created_at=lte.${encodeURIComponent(dayEnd)}&select=user_id,wpm,accuracy,category,duration,created_at&limit=5000`, { headers: H }),
      ]);
      if (!pRes2.ok) return res.status(502).json({ error: 'profiles fetch failed' });
      const employees = await pRes2.json();
      const recRows = rRes2.ok ? await rRes2.json() : [];
      const testRows = (tRes2.ok ? await tRes2.json() : []).filter(t => t.category !== 'MCQ Quiz');

      const recByUser = new Map(recRows.map(r => [r.user_id, r]));
      const testsByUser = new Map();
      testRows.forEach(t => {
        if (!testsByUser.has(t.user_id)) testsByUser.set(t.user_id, []);
        testsByUser.get(t.user_id).push(t);
      });

      const rows = employees.map(emp => {
        const required = ['mobile', 'laptop', 'tab'].filter(d => emp[`req_${d}`] !== false);
        const rec = recByUser.get(emp.id);
        const uploaded = required.filter(d => rec && rec[`${d}_path`]);
        const missing = required.filter(d => !uploaded.includes(d));
        const qcStatus = rec ? (rec.status || 'pending') : null;
        const videosOk = required.length > 0 && missing.length === 0 && qcStatus !== 'rejected';

        const tests = testsByUser.get(emp.id) || [];
        const typingOk = tests.length > 0;
        const bestWpm = typingOk ? Math.max(...tests.map(t => Number(t.wpm) || 0)) : null;
        const bestAcc = typingOk ? Math.max(...tests.map(t => Number(t.accuracy) || 0)) : null;

        const violations = [];
        if (!typingOk) violations.push('Typing test not submitted');
        if (required.length && missing.length) violations.push(`Videos missing: ${missing.join(', ')}`);
        if (qcStatus === 'rejected') violations.push('Videos QC failed');

        return {
          id: emp.id,
          employee_id: emp.employee_id || null,
          name: emp.full_name || '',
          email: emp.email || '',
          company: emp.company || '',
          typing: { submitted: typingOk, tests: tests.length, best_wpm: bestWpm, best_acc: bestAcc },
          videos: { required, uploaded, missing, qc: qcStatus, note: rec?.review_note || null, ok: videosOk },
          violations,
          penalty: violations.length ? '1 day salary cut' : null
        };
      });

      const summary = {
        wfh_total: rows.length,
        typing_submitted: rows.filter(r => r.typing.submitted).length,
        typing_missing: rows.filter(r => !r.typing.submitted).length,
        videos_ok: rows.filter(r => r.videos.ok).length,
        videos_missing: rows.filter(r => !r.videos.ok).length,
        violations: rows.filter(r => r.violations.length).length
      };
      return res.status(200).json({ week, rows, summary });
    }

    if (action === 'delete_employee') {
      const id = String(body.id || '');
      if (!id) return res.status(400).json({ error: 'id required' });
      // Delete the auth user; cascades to profiles + test_results via FK ON DELETE CASCADE
      const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
        method: 'DELETE',
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
      });
      if (!r.ok) {
        const err = (await r.text()).slice(0, 200);
        return res.status(502).json({ error: 'Delete failed', detail: err });
      }
      return res.status(200).json({ success: true });
    }

    if (action === 'reset_password') {
      const id = String(body.id || '');
      const email = String(body.email || '').trim();
      if (!email) return res.status(400).json({ error: 'email required' });
      // Trigger a password recovery email via GoTrue admin API
      const r = await fetch(`${SUPABASE_URL}/auth/v1/recover`, {
        method: 'POST',
        headers: {
          apikey: SERVICE_KEY,
          Authorization: `Bearer ${SERVICE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email })
      });
      if (!r.ok) {
        const err = (await r.text()).slice(0, 200);
        return res.status(502).json({ error: 'Reset failed', detail: err });
      }
      return res.status(200).json({ success: true });
    }

    // ================= BIOMETRIC ROSTER =================
    // The list of everyone the fingerprint reader knows, and which WorkSuite
    // account each maps to. Reads device_enrolments (kept fresh by the punch
    // webhook) rather than deriving from raw punches, so it survives a wipe.
    // ================= CRM IMPORT =================
    // Deals and leads from a spreadsheet. The browser parses the CSV and
    // sends rows; everything that reaches the database is built here, so a
    // stray column cannot write a field it should not.
    if (action === 'import_crm') {
      const RH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const rest = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...RH, ...(opts.headers || {}) } });
      // Supabase hands back at most 1,000 rows a request, so a whole table is read page by page.
      const readAll = async path => {
        const all = [];
        for (let from = 0; ; from += 1000) {
          const r = await rest(path, { headers: { Range: `${from}-${from + 999}` } });
          if (!r.ok) return all;
          const page = await r.json();
          all.push(...page);
          if (page.length < 1000) return all;
        }
      };

      const kind = body.kind === 'leads' ? 'leads' : body.kind === 'deals' ? 'deals' : null;
      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (!kind) return res.status(400).json({ error: 'kind must be "deals" or "leads"' });
      if (!rows.length) return res.status(400).json({ error: 'There is nothing to import' });
      if (rows.length > 500) return res.status(400).json({ error: 'Import up to 500 rows at a time' });

      const CI = require('../lib/crm-import');
      const createMissing = body.create_missing !== false;
      // The company for records whose responsible person is not (yet) an employee here.
      const { companies: COMPANIES } = require('../company-config');
      const fallbackCompany = COMPANIES.includes(body.company) ? body.company : null;
      const linkContacts = body.link_contacts !== false;
      const offset = Number(body.row_offset) || 0;        // so a skipped row names its line in the whole file

      // Who the file points at: an employee code, an email address or a name.
      // Employee ID first; a database without supabase-employee-id-migration.sql still matches on the rest.
      let profiles = await readAll('profiles?select=id,email,full_name,employee_id,employee_code,company&order=id');
      if (!profiles.length) profiles = await readAll('profiles?select=id,email,full_name,employee_code,company&order=id');

      const report = { inserted: 0, matched: 0, skipped: [], warnings: [], contacts_created: 0, pipelines_created: 0, stages_created: 0, statuses_created: 0 };
      const table = kind === 'leads' ? 'crm_leads' : 'crm_deals';
      let mapped;

      if (kind === 'leads') {
        const st = await rest('crm_lead_statuses?select=key,label,sort_order&limit=200');
        const statuses = st.ok ? await st.json() : [];
        // The lead stages the file names, like the funnels for deals. A stage we
        // already know by name or synonym ("Junk" → Unqualified) is not made twice.
        if (createMissing) {
          let order = statuses.reduce((m, s) => Math.max(m, s.sort_order || 0), 0);
          const add = [];
          CI.scanLeads(rows).forEach(name => {
            const key = CI.statusKey(name);
            if (!key || CI.leadStatusFor(name, statuses.concat(add))) return;
            add.push({ key, label: name, sort_order: ++order, is_closed: CI.wonLost(name).is_lost, is_converted: false, color: 'pending' });
          });
          if (add.length) {
            const r = await rest('crm_lead_statuses?on_conflict=key', {
              method: 'POST', headers: { Prefer: 'return=representation,resolution=ignore-duplicates' }, body: JSON.stringify(add),
            });
            if (!r.ok) return res.status(502).json({ error: 'Could not create the lead stages', detail: (await r.text()).slice(0, 200) });
            report.statuses_created += (await r.json()).length;
            statuses.push(...add);
          }
        }
        mapped = CI.mapLeads(rows, { statuses, profiles, source: 'bitrix', company: fallbackCompany });
      } else {
        const pl = await rest('crm_pipelines?select=*&limit=200');
        const sg = await rest('crm_pipeline_stages?select=*&limit=1000');
        const pipelines = pl.ok ? await pl.json() : [];
        const stages = sg.ok ? await sg.json() : [];

        // The funnels and stages the file names, so imported deals keep their shape.
        if (createMissing) {
          for (const want of CI.scanDeals(rows)) {
            if (!want.name) continue;
            let pipe = pipelines.find(p => CI.norm(p.name) === CI.norm(want.name));
            if (!pipe) {
              const r = await rest('crm_pipelines', {
                method: 'POST', headers: { Prefer: 'return=representation' },
                body: JSON.stringify({ name: want.name, is_default: pipelines.length === 0 }),
              });
              if (!r.ok) return res.status(502).json({ error: `Could not create the pipeline "${want.name}"`, detail: (await r.text()).slice(0, 200) });
              pipe = (await r.json())[0];
              pipelines.push(pipe);
              report.pipelines_created++;
            }
            const have = stages.filter(s => s.pipeline_id === pipe.id);
            let pos = have.reduce((m, s) => Math.max(m, s.position || 0), 0);
            const add = want.stages
              .filter(name => !have.some(s => CI.norm(s.name) === CI.norm(name)))
              .map(name => {
                const o = CI.wonLost(name);
                return { pipeline_id: pipe.id, name, position: ++pos, probability: o.is_won ? 100 : 0, is_won: o.is_won, is_lost: o.is_lost };
              });
            if (add.length) {
              const r = await rest('crm_pipeline_stages', {
                method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(add),
              });
              if (!r.ok) return res.status(502).json({ error: `Could not create stages in "${pipe.name}"`, detail: (await r.text()).slice(0, 200) });
              (await r.json()).forEach(s => stages.push(s));
              report.stages_created += add.length;
            }
          }
        }
        if (!pipelines.length) return res.status(400).json({ error: 'No CRM pipeline exists yet — create one in CRM settings first' });
        mapped = CI.mapDeals(rows, { pipelines, stages, profiles, source: 'bitrix', company: fallbackCompany });
      }

      mapped.skipped.forEach(s => report.skipped.push({ row: s.row + offset, why: s.why }));
      mapped.warnings.forEach(w => report.warnings.push(w));

      // The file's columns, in its order, so the console can show and export
      // these records in the format they came in.
      const headers = Array.isArray(body.headers) ? body.headers.slice(0, 2000).map(String) : [];
      if (headers.length) {
        const entity = kind === 'leads' ? 'lead' : 'deal';
        const lr = await rest(`crm_import_layouts?entity=eq.${entity}&select=headers`);
        if (lr.ok) {
          const known = ((await lr.json())[0] || {}).headers || [];
          const merged = CI.mergeHeaders(known, headers);
          if (merged.length !== known.length) {
            await rest('crm_import_layouts?on_conflict=entity', {
              method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
              body: JSON.stringify({ entity, headers: merged, updated_at: new Date().toISOString() }),
            });
          }
        } else {
          report.warnings.push('The file\'s own columns were not kept — run supabase-crm-import-migration.sql, then import the file again.');
        }
      }
      if (!mapped.rows.length) return res.status(200).json(report);

      // The contact named on a deal row: match one we already hold, else make it.
      if (kind === 'deals' && linkContacts && mapped.contacts.length) {
        const existing = await readAll('crm_contacts?select=id,email,phone,full_name&order=id');
        const digits = v => String(v == null ? '' : v).replace(/[^0-9]/g, '').slice(-10);
        const byEmail = new Map(), byPhone = new Map(), byName = new Map();
        const remember = c => {
          if (c.email) byEmail.set(CI.norm(c.email), c.id);
          if (digits(c.phone)) byPhone.set(digits(c.phone), c.id);
          if (c.full_name) byName.set(CI.norm(c.full_name), c.id);
        };
        existing.forEach(remember);
        const whole = c => [c.first_name, c.last_name].filter(Boolean).join(' ');
        const found = c => (c.email && byEmail.get(CI.norm(c.email))) || (digits(c.phone) && byPhone.get(digits(c.phone))) || byName.get(CI.norm(whole(c))) || null;
        const keyOf = c => (c.email && 'e:' + CI.norm(c.email)) || (digits(c.phone) && 'p:' + digits(c.phone)) || 'n:' + CI.norm(whole(c));

        const make = new Map();
        mapped.rows.forEach(d => { if (d._contact && !found(d._contact)) { const k = keyOf(d._contact); if (!make.has(k)) make.set(k, d._contact); } });
        const list = [...make.values()].map(c => ({
          first_name: c.first_name, last_name: c.last_name, email: c.email, phone: c.phone,
          job_title: c.job_title, organization: c.organization, source: c.source,
          owner_id: c.owner_id, company: c.company,
        }));
        for (let i = 0; i < list.length; i += 100) {
          const r = await rest('crm_contacts', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(list.slice(i, i + 100)) });
          if (!r.ok) { report.warnings.push('Some contacts could not be created; their deals came in without one.'); break; }
          (await r.json()).forEach(c => { report.contacts_created++; remember(c); });
        }
        // Every deal carries contact_id, null when the row names nobody: PostgREST
        // refuses a batch whose rows do not all have the same keys (PGRST102).
        mapped.rows.forEach(d => { d.contact_id = d._contact ? found(d._contact) || null : null; });
      }

      // A row that carries its source id is matched on it, so importing the
      // same file again updates that record instead of making a second copy.
      const payload = mapped.rows.map(d => { const o = { ...d }; delete o._contact; delete o._row; return o; });
      // And whatever else a row lacks is sent as null, so no batch is refused for its shape.
      const allKeys = [...new Set(payload.flatMap(o => Object.keys(o)))];
      payload.forEach(o => allKeys.forEach(k => { if (!(k in o)) o[k] = null; }));
      // Columns the import migration adds: when this database lacks one, the
      // records still come in without it and the report says what to run.
      const MIGRATION = 'run supabase-crm-import-migration.sql in the Supabase SQL Editor, then import the file again';
      for (const col of ['external_ref', 'source_row']) {
        const probe = await rest(`${table}?select=${col}&limit=0`);
        if (probe.ok) continue;
        payload.forEach(p => { delete p[col]; });
        report.warnings.push(col === 'external_ref'
          ? `Source ids were ignored, so importing this file again will duplicate it — ${MIGRATION}.`
          : `The file's other columns were not kept — ${MIGRATION}.`);
      }
      const withRef = payload.filter(p => p.external_ref);
      const plain = payload.filter(p => !p.external_ref);
      let failure = null;

      const write = async (list, byRef) => {
        for (let i = 0; i < list.length && !failure; i += 100) {
          const chunk = list.slice(i, i + 100);
          const r = await rest(byRef ? `${table}?on_conflict=external_ref` : table, {
            method: 'POST',
            headers: { Prefer: byRef ? 'return=representation,resolution=merge-duplicates' : 'return=representation' },
            body: JSON.stringify(chunk),
          });
          if (!r.ok) {
            const detail = (await r.text()).slice(0, 300);
            // The first version of the migration made external_ref's index partial,
            // which ON CONFLICT cannot use, so every batch failed with this.
            failure = /42P10|ON CONFLICT specification/i.test(detail)
              ? { error: `Records cannot be matched on their source id yet — ${MIGRATION}.`, detail }
              : { error: 'The import stopped part way', detail };
            return;
          }
          const back = await r.json();
          if (byRef) report.matched += back.length; else report.inserted += back.length;
        }
      };

      if (withRef.length) await write(withRef, true);
      if (!failure && plain.length) await write(plain, false);
      if (failure) return res.status(502).json({ ...failure, ...report });
      return res.status(200).json(report);
    }

    // ================= CRM ACCESS PERMISSIONS =================
    // The roles matrix from CRM settings, for the console. The console is not a
    // signed-in user, so it works through the service role here, with the same
    // rules the tables enforce (entity / action / level lists, built-in roles).
    if (action === 'crm_perm_load' || action === 'crm_perm_save') {
      const RH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const rest = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...RH, ...(opts.headers || {}) } });
      const json = async (r, what) => {
        if (r.ok) { const text = await r.text(); return text ? JSON.parse(text) : null; }   // return=minimal writes send no body
        const detail = (await r.text()).slice(0, 300);
        const e = new Error(/42P01|PGRST205/.test(detail) ? 'CRM roles need supabase-b24-migration.sql' : `Could not ${what}`);
        e.detail = detail; throw e;
      };
      const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const ENTITIES = ['contact', 'company', 'lead', 'deal', 'invoice', 'settings'];
      const ACTIONS = ['read', 'add', 'edit', 'delete', 'export', 'import', 'move_stage', 'view_amounts', 'custom_form', 'automation'];
      const LEVELS = ['none', 'own', 'department', 'subdepartments', 'all', 'companies'];
      const id = v => (UUID.test(String(v || '')) ? String(v) : null);
      try {
        if (action === 'crm_perm_load') {
          const get = (path, what) => rest(path).then(r => json(r, what));
          const soft = path => rest(path).then(r => (r.ok ? r.json() : []));
          let people = await soft('profiles?select=id,full_name,email,employee_id,status&order=full_name.asc&limit=2000');
          if (!people.length) people = await soft('profiles?select=id,full_name,email,status&order=full_name.asc&limit=2000');
          const [roles, permissions, assignments, pipelines, stages, statuses, departments] = await Promise.all([
            get('crm_roles?select=*&order=is_system.desc,name.asc', 'read the roles'),
            get('crm_role_permissions?select=*&limit=10000', 'read the permissions'),
            get('crm_role_assignments?select=*&order=created_at.asc', 'read who has each role'),
            soft('crm_pipelines?select=id,name&order=created_at.asc'),
            soft('crm_pipeline_stages?select=id,pipeline_id,name,position&order=position.asc&limit=2000'),
            soft('crm_lead_statuses?select=key,label,sort_order&order=sort_order.asc'),
            soft('departments?select=id,name,company,parent_id&order=name.asc&limit=2000'),
          ]);
          return res.status(200).json({ roles, permissions, assignments, pipelines, stages, statuses, departments, people });
        }

        const op = String(body.op || '');
        if (op === 'role_create') {
          const name = String(body.name || '').trim().slice(0, 100);
          if (!name) return res.status(400).json({ error: 'Give the role a name' });
          const [role] = await json(await rest('crm_roles', { method: 'POST', headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ name, description: String(body.description || '').trim().slice(0, 500) || null }) }), 'create the role');
          const from = id(body.copy_from);
          if (from) {
            const src = await json(await rest(`crm_role_permissions?role_id=eq.${from}&select=entity,pipeline_id,action,level,extra`), 'read the role to copy');
            if (src.length) await json(await rest('crm_role_permissions', { method: 'POST', body: JSON.stringify(src.map(p => ({ ...p, role_id: role.id }))) }), 'copy the permissions');
          }
          return res.status(200).json({ role });
        }
        if (op === 'role_update') {
          const rid = id(body.id), name = String(body.name || '').trim().slice(0, 100);
          if (!rid || !name) return res.status(400).json({ error: 'Give the role a name' });
          await json(await rest(`crm_roles?id=eq.${rid}`, { method: 'PATCH', body: JSON.stringify({ name, description: String(body.description || '').trim().slice(0, 500) || null }) }), 'rename the role');
          return res.status(200).json({ success: true });
        }
        if (op === 'role_delete') {
          const rid = id(body.id);
          if (!rid) return res.status(400).json({ error: 'Invalid role' });
          const [role] = await json(await rest(`crm_roles?id=eq.${rid}&select=is_system`), 'read the role');
          if (!role) return res.status(404).json({ error: 'Role not found' });
          if (role.is_system) return res.status(400).json({ error: 'Built-in roles cannot be deleted' });
          await json(await rest(`crm_roles?id=eq.${rid}`, { method: 'DELETE' }), 'delete the role');
          return res.status(200).json({ success: true });
        }
        if (op === 'perm_set') {
          // One cell, or a whole row with actions: [...]. level '' removes a pipeline's own entry.
          const rid = id(body.role_id), entity = String(body.entity || ''), pipeline = body.pipeline_id ? id(body.pipeline_id) : null;
          // actions, not action: body.action is the console's own action name.
          const actions = (Array.isArray(body.actions) ? body.actions : [body.perm_action]).map(String);
          const level = body.level == null ? '' : String(body.level);
          if (!rid || !ENTITIES.includes(entity) || (body.pipeline_id && !pipeline) || !actions.length || actions.some(a => !ACTIONS.includes(a))
              || (level && !LEVELS.includes(level)) || (!level && !pipeline)) {
            return res.status(400).json({ error: 'Invalid permission' });
          }
          const base = `crm_role_permissions?role_id=eq.${rid}&entity=eq.${entity}&pipeline_id=${pipeline ? `eq.${pipeline}` : 'is.null'}`;
          for (const act of actions) {
            const [have] = await json(await rest(`${base}&action=eq.${act}&select=id`), 'read the permission');
            if (!level) { if (have) await json(await rest(`crm_role_permissions?id=eq.${have.id}`, { method: 'DELETE' }), 'remove the permission'); continue; }
            if (have) await json(await rest(`crm_role_permissions?id=eq.${have.id}`, { method: 'PATCH', body: JSON.stringify({ level }) }), 'save the permission');
            else await json(await rest('crm_role_permissions', { method: 'POST', body: JSON.stringify({ role_id: rid, entity, pipeline_id: pipeline, action: act, level }) }), 'save the permission');
          }
          const permissions = await json(await rest(`crm_role_permissions?role_id=eq.${rid}&select=*`), 'read the permissions');
          return res.status(200).json({ permissions });
        }
        if (op === 'perm_stages') {
          const pid = id(body.id);
          const stages = (Array.isArray(body.stages) ? body.stages : []).map(String).filter(x => x.length <= 64).slice(0, 200);
          if (!pid) return res.status(400).json({ error: 'Invalid permission' });
          const [p] = await json(await rest(`crm_role_permissions?id=eq.${pid}&select=extra`), 'read the permission');
          if (!p) return res.status(404).json({ error: 'Permission not found' });
          await json(await rest(`crm_role_permissions?id=eq.${pid}`, { method: 'PATCH', body: JSON.stringify({ extra: { ...(p.extra || {}), stages } }) }), 'save the stages');
          return res.status(200).json({ success: true });
        }
        if (op === 'assign_add') {
          const rid = id(body.role_id), type = String(body.principal_type || '');
          const row = { role_id: rid, principal_type: type };
          if (!rid) return res.status(400).json({ error: 'Invalid role' });
          if (type === 'user' || type === 'department') { row.principal_id = id(body.principal_id); if (!row.principal_id) return res.status(400).json({ error: type === 'user' ? 'Choose a person' : 'Choose a department' }); }
          else if (type === 'app_role') { if (!['employee', 'manager'].includes(body.principal_key)) return res.status(400).json({ error: 'Invalid workspace role' }); row.principal_key = body.principal_key; }
          else if (type !== 'all') return res.status(400).json({ error: 'Invalid assignment' });
          const r = await rest('crm_role_assignments', { method: 'POST', body: JSON.stringify(row) });
          if (!r.ok && /23505/.test(await r.clone().text())) return res.status(409).json({ error: 'They already have this role' });
          await json(r, 'give the role');
          return res.status(200).json({ success: true });
        }
        if (op === 'batch') {
          // Everything the matrix collected before Save, in dependency order:
          // new roles first (their temporary ids are swapped for real ones), then
          // names, deletions, levels, stage limits and who holds each role.
          const tmpIds = new Map();
          const roleOf = v => tmpIds.get(String(v)) || id(v);
          const setPerm = async (rid, entity, pipeline, act, level) => {
            const base = `crm_role_permissions?role_id=eq.${rid}&entity=eq.${entity}&pipeline_id=${pipeline ? `eq.${pipeline}` : 'is.null'}&action=eq.${act}`;
            const [have] = await json(await rest(`${base}&select=id`), 'read the permission');
            if (!level) { if (have) await json(await rest(`crm_role_permissions?id=eq.${have.id}`, { method: 'DELETE' }), 'remove the permission'); return; }
            if (have) await json(await rest(`crm_role_permissions?id=eq.${have.id}`, { method: 'PATCH', body: JSON.stringify({ level }) }), 'save the permission');
            else await json(await rest('crm_role_permissions', { method: 'POST', body: JSON.stringify({ role_id: rid, entity, pipeline_id: pipeline, action: act, level }) }), 'save the permission');
          };
          const list = k => (Array.isArray(body[k]) ? body[k] : []).slice(0, 2000);
          const bad = msg => res.status(400).json({ error: msg });

          // Check every entry before writing anything, so a bad one cannot leave half a save behind.
          const tmps = new Set(list('new_roles').map(r => String(r.tmp)));
          const roleOk = v => tmps.has(String(v)) || !!id(v);
          for (const r of list('new_roles')) { const n = String(r.name || '').trim(); if (!n || n === 'Role name') return bad('Give each new role a name'); }
          for (const r of list('renames')) if (!id(r.id) || !String(r.name || '').trim()) return bad('Give the role a name');
          for (const c of list('levels')) {
            const level = c.level == null ? '' : String(c.level);
            if (!roleOk(c.role_id) || !ENTITIES.includes(String(c.entity || '')) || (c.pipeline_id && !id(c.pipeline_id)) || !ACTIONS.includes(String(c.action || ''))
                || (level && !LEVELS.includes(level)) || (!level && !c.pipeline_id)) return bad('Invalid permission');
          }
          for (const c of list('stages')) if (!roleOk(c.role_id) || !ENTITIES.includes(String(c.entity || '')) || (c.pipeline_id && !id(c.pipeline_id))) return bad('Invalid stage limit');
          for (const a of list('assign_add')) {
            const t = String(a.principal_type || '');
            if (!roleOk(a.role_id)) return bad('Invalid assignment');
            if ((t === 'user' || t === 'department') ? !id(a.principal_id) : t === 'app_role' ? !['employee', 'manager'].includes(a.principal_key) : t !== 'all') return bad('Invalid assignment');
          }
          for (const v of list('deletes')) {
            const rid = id(v); if (!rid) return bad('Invalid role');
            const [role] = await json(await rest(`crm_roles?id=eq.${rid}&select=is_system`), 'read the role');
            if (role && role.is_system) return bad('Built-in roles cannot be deleted');
          }

          for (const r of list('new_roles')) {
            const name = String(r.name || '').trim().slice(0, 100);
            if (!name || name === 'Role name') return bad('Give each new role a name');
            const [role] = await json(await rest('crm_roles', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ name }) }), 'create the role');
            tmpIds.set(String(r.tmp), role.id);
          }
          for (const r of list('renames')) {
            const rid = id(r.id), name = String(r.name || '').trim().slice(0, 100);
            if (!rid || !name) return bad('Give the role a name');
            await json(await rest(`crm_roles?id=eq.${rid}`, { method: 'PATCH', body: JSON.stringify({ name }) }), 'rename the role');
          }
          for (const v of list('deletes')) {
            const rid = id(v); if (!rid) continue;
            const [role] = await json(await rest(`crm_roles?id=eq.${rid}&select=is_system`), 'read the role');
            if (role && role.is_system) return bad('Built-in roles cannot be deleted');
            if (role) await json(await rest(`crm_roles?id=eq.${rid}`, { method: 'DELETE' }), 'delete the role');
          }
          const deleted = new Set(list('deletes').map(String));
          for (const c of list('levels')) {
            const rid = roleOf(c.role_id), entity = String(c.entity || ''), pipeline = c.pipeline_id ? id(c.pipeline_id) : null;
            const act = String(c.action || ''), level = c.level == null ? '' : String(c.level);
            if (deleted.has(String(c.role_id))) continue;
            if (!rid || !ENTITIES.includes(entity) || (c.pipeline_id && !pipeline) || !ACTIONS.includes(act) || (level && !LEVELS.includes(level)) || (!level && !pipeline)) {
              return bad('Invalid permission');
            }
            await setPerm(rid, entity, pipeline, act, level);
          }
          for (const c of list('stages')) {
            const rid = roleOf(c.role_id), entity = String(c.entity || ''), pipeline = c.pipeline_id ? id(c.pipeline_id) : null;
            if (deleted.has(String(c.role_id))) continue;
            if (!rid || !ENTITIES.includes(entity)) return bad('Invalid stage limit');
            const stages = (Array.isArray(c.stages) ? c.stages : []).map(String).filter(x => x.length <= 64).slice(0, 200);
            const base = `crm_role_permissions?role_id=eq.${rid}&entity=eq.${entity}&pipeline_id=${pipeline ? `eq.${pipeline}` : 'is.null'}&action=eq.move_stage`;
            let [p] = await json(await rest(`${base}&select=id,extra,level`), 'read the permission');
            if (!p && stages.length) { await setPerm(rid, entity, pipeline, 'move_stage', 'all'); [p] = await json(await rest(`${base}&select=id,extra,level`), 'read the permission'); }
            if (p) await json(await rest(`crm_role_permissions?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ extra: { ...(p.extra || {}), stages } }) }), 'save the stages');
          }
          for (const v of list('assign_remove')) {
            const aid = id(v); if (aid) await json(await rest(`crm_role_assignments?id=eq.${aid}`, { method: 'DELETE' }), 'remove the role');
          }
          for (const a of list('assign_add')) {
            const rid = roleOf(a.role_id), type = String(a.principal_type || '');
            if (!rid || deleted.has(String(a.role_id))) continue;
            const row = { role_id: rid, principal_type: type };
            if (type === 'user' || type === 'department') { row.principal_id = id(a.principal_id); if (!row.principal_id) return bad('Invalid assignment'); }
            else if (type === 'app_role') { if (!['employee', 'manager'].includes(a.principal_key)) return bad('Invalid workspace role'); row.principal_key = a.principal_key; }
            else if (type !== 'all') return bad('Invalid assignment');
            const r = await rest('crm_role_assignments', { method: 'POST', body: JSON.stringify(row) });
            if (!r.ok && /23505/.test(await r.clone().text())) continue;          // already had it
            await json(r, 'give the role');
          }
          return res.status(200).json({ success: true, created: Object.fromEntries(tmpIds) });
        }
        if (op === 'assign_remove') {
          const aid = id(body.id);
          if (!aid) return res.status(400).json({ error: 'Invalid assignment' });
          await json(await rest(`crm_role_assignments?id=eq.${aid}`, { method: 'DELETE' }), 'remove the role');
          return res.status(200).json({ success: true });
        }
        return res.status(400).json({ error: 'Unknown permissions operation' });
      } catch (e) {
        return res.status(502).json({ error: e.message, detail: e.detail });
      }
    }

    // ================= CRM: RECORDS WITHOUT A COMPANY =================
    // CRM rows are seen only inside their company (ws_crm_row_ok), so a deal,
    // lead or contact with no company is invisible to everyone but workspace
    // admins. Imports made before the company choice left rows like that; this
    // counts them and, when asked, gives them to one company.
    if (action === 'crm_unowned' || action === 'crm_fill_company') {
      const RH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const rest = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...RH, ...(opts.headers || {}) } });
      const TABLES = { deals: 'crm_deals', leads: 'crm_leads', contacts: 'crm_contacts' };
      const count = async table => {
        const r = await rest(`${table}?select=id&company=is.null`, { headers: { Prefer: 'count=exact', Range: '0-0' } });
        if (!r.ok && r.status !== 416) return null;
        return Number(String(r.headers.get('content-range') || '').split('/')[1]) || 0;
      };
      if (action === 'crm_unowned') {
        const out = {};
        for (const [k, t] of Object.entries(TABLES)) out[k] = await count(t);
        return res.status(200).json(out);
      }
      const { companies: COMPANIES } = require('../company-config');
      if (!COMPANIES.includes(body.company)) return res.status(400).json({ error: 'Choose one of the companies' });
      const out = {};
      for (const [k, t] of Object.entries(TABLES)) {
        const r = await rest(`${t}?company=is.null`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal,count=exact' }, body: JSON.stringify({ company: body.company }),
        });
        if (!r.ok) return res.status(502).json({ error: `Could not update ${k}`, detail: (await r.text()).slice(0, 300), ...out });
        out[k] = Number(String(r.headers.get('content-range') || '').split('/')[1]) || 0;
      }
      return res.status(200).json({ company: body.company, updated: out });
    }

    // ================= CRM RECORDS =================
    // Deals and leads for the console, a page at a time, each row already in
    // the columns of the file they were imported from (crm_import_layouts), so
    // the table and its CSV read exactly like that export.
    if (action === 'crm_records') {
      const RH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const rest = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...RH, ...(opts.headers || {}) } });
      const readAll = async path => {
        const all = [];
        for (let from = 0; ; from += 1000) {
          const r = await rest(path, { headers: { Range: `${from}-${from + 999}` } });
          if (!r.ok) return all;
          const page = await r.json();
          all.push(...page);
          if (page.length < 1000) return all;
        }
      };
      const CI = require('../lib/crm-import');
      const kind = body.kind === 'leads' ? 'leads' : 'deals';
      const per = Math.min(Math.max(Number(body.per) || 50, 1), 1000);
      const page = Math.max(Number(body.page) || 0, 0);
      const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      const [pl, sg, st, lay] = await Promise.all([
        rest('crm_pipelines?select=id,name,is_default&order=created_at.asc&limit=200'),
        rest('crm_pipeline_stages?select=id,pipeline_id,name,position,is_won,is_lost&order=position.asc&limit=2000'),
        rest('crm_lead_statuses?select=key,label,sort_order,is_closed&order=sort_order.asc&limit=200'),
        rest(`crm_import_layouts?entity=eq.${kind === 'leads' ? 'lead' : 'deal'}&select=headers`),
      ]);
      const pipelines = pl.ok ? await pl.json() : [];
      const stages = sg.ok ? await sg.json() : [];
      const statuses = st.ok ? await st.json() : [];
      const layout = lay.ok ? ((await lay.json())[0] || {}).headers || [] : [];
      let people = await readAll('profiles?select=id,full_name,email,employee_id,employee_code&order=full_name.asc');
      if (!people.length) people = await readAll('profiles?select=id,full_name,email,employee_code&order=full_name.asc');
      const headers = layout.length ? layout : CI.DEFAULT_HEADERS[kind];

      const q = String(body.q || '').replace(/[,()*"\\]/g, ' ').trim().slice(0, 100);
      const filters = ['archived_at=is.null'];
      if (kind === 'deals') {
        if (UUID.test(body.pipeline_id || '')) filters.push(`pipeline_id=eq.${body.pipeline_id}`);
        if (UUID.test(body.stage_id || '')) filters.push(`stage_id=eq.${body.stage_id}`);
        if (['open', 'won', 'lost'].includes(body.status)) filters.push(`status=eq.${body.status}`);
        if (q) filters.push(`or=(${encodeURIComponent(`title.ilike.*${q}*,organization.ilike.*${q}*,external_ref.eq.bitrix:deal:${q}`)})`);
      } else {
        if (/^[a-z0-9_]{1,40}$/.test(body.status || '')) filters.push(`status=eq.${body.status}`);
        if (q) filters.push(`or=(${encodeURIComponent(`name.ilike.*${q}*,email.ilike.*${q}*,phone.ilike.*${q}*,organization.ilike.*${q}*,external_ref.eq.bitrix:lead:${q}`)})`);
      }
      if (body.owner_id === 'none') filters.push('owner_id=is.null');
      else if (UUID.test(body.owner_id || '')) filters.push(`owner_id=eq.${body.owner_id}`);

      const base = kind === 'deals'
        ? 'id,title,value,currency,status,pipeline_id,stage_id,owner_id,expected_close_date,probability,source,description,organization,created_at,contact:crm_contacts(full_name)'
        : 'id,name,status,estimated_value,currency,owner_id,source,source_detail,email,phone,organization,notes,created_at';
      const table = kind === 'deals' ? 'crm_deals' : 'crm_leads';
      const fetchPage = select => rest(`${table}?select=${select}&${filters.join('&')}&order=created_at.desc,id.desc`, {
        headers: { Prefer: 'count=exact', Range: `${page * per}-${page * per + per - 1}` },
      });
      let r = await fetchPage(base + ',external_ref,source_row');
      let migrated = true;
      if (!r.ok) { migrated = false; r = await fetchPage(base); }     // the import migration has not run yet
      if (!r.ok && r.status !== 416) return res.status(502).json({ error: `Could not read ${kind}`, detail: (await r.text()).slice(0, 300) });
      const records = r.ok ? await r.json() : [];
      const total = Number(String(r.headers.get('content-range') || '').split('/')[1]) || (r.ok ? records.length : 0);

      const cells = CI.exportCells(kind, records, headers, {
        pipelines: new Map(pipelines.map(p => [p.id, p])),
        stages: new Map(stages.map(s => [s.id, s])),
        statuses: new Map(statuses.map(s => [s.key, s])),
        people: new Map(people.map(p => [p.id, p])),
      });
      const out = {
        kind, headers, total, page, per, migrated,
        rows: records.map((rec, i) => ({ id: rec.id, cells: cells[i] })),
      };
      if (body.lookups) {
        out.lookups = {
          pipelines: pipelines.map(p => ({ id: p.id, name: p.name })),
          stages: stages.map(s => ({ id: s.id, pipeline_id: s.pipeline_id, name: s.name })),
          statuses: statuses.map(s => ({ key: s.key, label: s.label })),
          people: people.map(p => ({ id: p.id, name: p.full_name || p.email || p.employee_id || p.employee_code, code: p.employee_id || '', biometric: p.employee_code || '' })),
        };
      }
      return res.status(200).json(out);
    }

    if (String(action).startsWith('roster_')) {
      const RH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...RH, ...(opts.headers || {}) } });

      if (action === 'roster_list') {
        const r = await sb('device_enrolments?select=*&order=last_seen.desc.nullslast');
        if (!r.ok) {
          // The table only exists after its migration; say so plainly instead
          // of an empty screen that reads as "nobody has ever punched".
          return res.status(200).json({ rows: [], unavailable: true,
            detail: 'device_enrolments is missing - run supabase-device-enrolments-migration.sql.' });
        }
        const enrol = await r.json();
        // Who is available to bind: every profile, with a note of any code it
        // already holds. The browser never sees more than name/email/company.
        const pr = await withEmployeeId(sb, 'profiles?select=id,full_name,email,company,employee_code&order=full_name.asc&limit=2000');
        const profiles = pr.ok ? await pr.json() : [];
        const byId = new Map(profiles.map(p => [p.id, p]));
        const rows = enrol.map(e => {
          const p = e.user_id ? byId.get(e.user_id) : null;
          return { ...e,
            bound_name:  p ? (p.full_name || p.email) : null,
            bound_employee_id: p ? (p.employee_id || null) : null,
            bound_email: p ? p.email : null,
            bound_company: p ? p.company : null };
        });
        return res.status(200).json({
          rows,
          profiles: profiles.map(p => ({ id: p.id, full_name: p.full_name, email: p.email, employee_id: p.employee_id || null,
                                         company: p.company, employee_code: p.employee_code || null })),
          summary: {
            total: rows.length,
            bound: rows.filter(x => x.user_id).length,
            unbound: rows.filter(x => !x.user_id).length,
          },
        });
      }

      if (action === 'roster_bind') {
        const enroll = String(body.enroll_no || '').trim();
        const userId = String(body.user_id || '').trim();
        if (!enroll || !userId) return res.status(400).json({ error: 'enroll_no and user_id required' });

        // One code, one person: if this account already holds a DIFFERENT
        // enrolment, that stale mapping has to be cleared or the reader would
        // match the person by their old number. Do it first.
        await sb(`device_enrolments?user_id=eq.${encodeURIComponent(userId)}&enroll_no=neq.${encodeURIComponent(enroll)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ user_id: null, bound_at: null, bound_by: null }),
        });
        await sb(`profiles?employee_code=eq.${encodeURIComponent(enroll)}&id=neq.${encodeURIComponent(userId)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ employee_code: null }),
        });

        // Bind: the roster row points at the account, and the profile carries
        // the code so the punch webhook's match-by-code keeps working.
        const r1 = await sb(`device_enrolments?enroll_no=eq.${encodeURIComponent(enroll)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ user_id: userId, bound_at: new Date().toISOString(), bound_by: 'admin' }),
        });
        if (!r1.ok) return res.status(502).json({ error: 'bind failed', detail: (await r1.text()).slice(0, 200) });
        const patched = (await r1.json())[0] || null;
        await sb(`profiles?id=eq.${encodeURIComponent(userId)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ employee_code: enroll }),
        });

        // Adopt every past punch parked under this code. Without this the
        // person stays Absent with zero punches (their history is still
        // user_id null) and the Attendance tab keeps listing the code as
        // unmapped - which is exactly what "I bound it but it still shows"
        // looks like. The webhook already attaches FUTURE punches via the
        // profile code; this line fixes the ones that arrived before binding.
        let adopted = 0;
        const back = await sb(`attendance_logs?employee_code=eq.${encodeURIComponent(enroll)}&user_id=is.null`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ user_id: userId, email_status: 'skipped',
            email_error: 'Bound after the fact - historical punch, not emailed.' }),
        });
        if (back.ok) adopted = (await back.json()).length;

        // Those punches were labelled with the DEFAULT shift, because nobody
        // knew whose they were. Now that they belong to someone with a real
        // shift, relabel them - a night worker's evening breaks stop reading
        // as Logouts. Best effort, last 14 days.
        let relabelled = 0;
        try {
          const to = istToday();
          const d = new Date(`${to}T12:00:00+05:30`); d.setUTCDate(d.getUTCDate() - 14);
          const out = await recomputePunches({ sb, from: istParts(d).isoDate, to, apply: true,
                                               employeeCode: enroll, deadlineAt: Date.now() + 4000 });
          relabelled = out.patched || 0;
        } catch { /* the admin's Recompute button can redo it */ }

        return res.status(200).json({ success: true, row: patched, backfilled_logs: adopted, relabelled });
      }

      if (action === 'roster_unbind') {
        const enroll = String(body.enroll_no || '').trim();
        if (!enroll) return res.status(400).json({ error: 'enroll_no required' });
        // Read who holds it, so the matching profile code can be cleared too.
        const cur = await sb(`device_enrolments?enroll_no=eq.${encodeURIComponent(enroll)}&select=user_id`).then(x => x.ok ? x.json() : []);
        const uid = (cur[0] || {}).user_id || null;
        const r1 = await sb(`device_enrolments?enroll_no=eq.${encodeURIComponent(enroll)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ user_id: null, bound_at: null, bound_by: null }),
        });
        if (!r1.ok) return res.status(502).json({ error: 'unbind failed', detail: (await r1.text()).slice(0, 200) });
        if (uid) await sb(`profiles?id=eq.${encodeURIComponent(uid)}&employee_code=eq.${encodeURIComponent(enroll)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ employee_code: null }),
        });
        // Release this code's punches back to unmapped, so the roster, the
        // profile and the punch history all agree that nobody holds it.
        if (uid) await sb(`attendance_logs?employee_code=eq.${encodeURIComponent(enroll)}&user_id=eq.${encodeURIComponent(uid)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ user_id: null }),
        });
        return res.status(200).json({ success: true });
      }

      return res.status(400).json({ error: 'unknown roster action' });
    }

    // ================= EMAIL =================
    // Is the mail side actually able to send, and for whom? The attendance
    // webhook records the outcome of every notification on its row; this is
    // the view of the configuration itself plus a way to fire a test mail,
    // so "emails are not going out" can be split into "SMTP is down",
    // "this company has no mailbox" and "the address on the profile is wrong"
    // without reading Vercel logs.
    // audit_log rides along: it wants the same service-key fetch helper.
    if (String(action).startsWith('mail_') || action === 'audit_log') {
      const MH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...MH, ...(opts.headers || {}) } });

      if (action === 'audit_log') {
        const date = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : null;
        const from = date(body.from), to = date(body.to);
        if (!from || !to || from > to) return res.status(400).json({ error: 'Choose a valid date range' });
        const page = Math.max(0, Math.min(10000, Math.floor(Number(body.page) || 0)));
        // IST day boundaries, so "today" in the picker means today in the office.
        const after = new Date(Date.parse(to) + 86400000).toISOString().slice(0, 10);
        let query = `admin_audit?select=*&created_at=gte.${from}T00:00:00%2B05:30&created_at=lt.${after}T00:00:00%2B05:30&order=created_at.desc,id.desc`;
        if (body.status === 'ok' || body.status === 'failed') query += '&status=eq.' + body.status;
        if (body.action_filter) query += '&action=eq.' + encodeURIComponent(String(body.action_filter).slice(0, 100));
        if (body.search) {
          const term = String(body.search).trim().slice(0, 100).replace(/[,()*]/g, ' ');
          if (term) query += `&or=(target_label.ilike.*${encodeURIComponent(term)}*,summary.ilike.*${encodeURIComponent(term)}*)`;
        }
        const r = await sb(query + `&limit=51&offset=${page * 50}`);
        if (!r.ok) return res.status(502).json({ error: 'Audit log unavailable. Apply supabase-admin-console-migration.sql first.' });
        const rows = await r.json();
        return res.status(200).json({ rows: rows.slice(0, 50), more: rows.length > 50, page });
      }

      if (action === 'mail_logs') {
        const source = body.source === 'system' ? 'system' : 'attendance';
        const date = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? value : null;
        const from = date(body.from), to = date(body.to);
        if (!from || !to || from > to) return res.status(400).json({ error: 'Choose a valid date range' });
        const page = Math.max(0, Math.min(10000, Number(body.page) || 0));
        let query;
        if (source === 'system') {
          query = `mail_events?select=*&created_at=gte.${from}T00:00:00%2B05:30&created_at=lt.${new Date(Date.parse(to) + 86400000).toISOString().slice(0,10)}T00:00:00%2B05:30&order=created_at.desc,id.desc`;
          if (['accepted','failed'].includes(body.status)) query += '&status=eq.' + body.status;
        } else {
          query = `attendance_logs?select=id,employee_name,employee_code,log_date,log_datetime,event_type,direction,email_to,email_status,email_error,emailed_at&log_date=gte.${from}&log_date=lte.${to}&order=log_datetime.desc,id.desc`;
          if (['sent','failed','pending','skipped'].includes(body.status)) query += '&email_status=eq.' + body.status;
        }
        const r = await sb(query + `&limit=51&offset=${Math.floor(page)*50}`);
        if (!r.ok) return res.status(502).json({ error: source === 'system' ? 'System email audit unavailable. Apply supabase-admin-management-migration.sql first.' : 'Unable to load attendance email history' });
        const rows = await r.json();
        return res.status(200).json({ rows: rows.slice(0,50), more: rows.length > 50, page: Math.floor(page), source });
      }

      if (action === 'mail_status') {
        const profiles = await sb('profiles?select=company,email&limit=2000').then(r => r.ok ? r.json() : []);
        const companies = [...new Set([...Object.keys(COMPANY_TO_USER), ...COMING_SOON_COMPANIES,
                                       ...profiles.map(p => p.company).filter(Boolean)])].sort();
        const rows = companies.map(c => {
          const s = mailSenderFor(c);
          return { company: c, people: profiles.filter(p => p.company === c).length,
                   env: COMPANY_TO_USER[c] || null,
                   ok: s.ok, reason: s.ok ? null : s.reason, detail: s.ok ? null : s.detail,
                   from: s.ok ? s.user : null };
        });
        // What the last week's notifications actually did.
        const since = istParts(new Date(Date.now() - 7 * 86400000)).isoDate;
        const logs = await sb(`attendance_logs?select=email_status,email_error&log_date=gte.${since}&limit=5000`).then(r => r.ok ? r.json() : []);
        const tally = {};
        logs.forEach(l => { const k = l.email_status || 'null'; tally[k] = (tally[k] || 0) + 1; });
        const reasons = {};
        logs.filter(l => l.email_status === 'failed').forEach(l => {
          const k = String(l.email_error || '').split(':')[0].slice(0, 60) || 'unknown';
          reasons[k] = (reasons[k] || 0) + 1;
        });
        return res.status(200).json({
          smtp: { host: !!process.env.SMTP_HOST, pass: !!process.env.SMTP_PASS,
                  from_name: process.env.SMTP_FROM_NAME || 'WorkSuite' },
          companies: rows,
          last7: { since, tally, failure_reasons: reasons },
        });
      }

      if (action === 'mail_test') {
        const to = String(body.to || '').trim();
        const company = String(body.company || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ error: 'bad_address', detail: 'Enter a valid email address.' });
        if (!company) return res.status(400).json({ error: 'company required' });
        const t = istParts(new Date());
        const out = await sendMail({
          company, to,
          subject: `WorkSuite test email — ${t.prettyTime}, ${t.prettyDate}`,
          text: `This is a test from the WorkSuite admin panel, sent through the ${company} mailbox at ${t.prettyTime} IST on ${t.prettyDate}.\n\nIf you can read this, attendance notifications for ${company} can be delivered.`,
          html: `<p>This is a test from the <b>WorkSuite</b> admin panel, sent through the <b>${company}</b> mailbox at ${t.prettyTime} IST on ${t.prettyDate}.</p><p>If you can read this, attendance notifications for ${company} can be delivered.</p>`,
        });
        await require('../lib/mail-audit').recordMail({ company, to, category: 'test' }, out);
        if (!out.ok) return res.status(502).json({ error: out.reason, detail: out.detail });
        return res.status(200).json({ success: true, from: out.from, message_id: out.messageId });
      }

      return res.status(400).json({ error: 'unknown mail action', action });
    }

    // ================= BITRIX24 =================
    // Folded in here with the rest: the Hobby plan allows 12 serverless
    // functions and the repo is at 12. Everything runs on the service key
    // behind the admin password, which is also the only place the webhook
    // URL is ever read - it is a credential and must not reach a browser.
    if (String(action).startsWith('bitrix_')) {
      const BH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...BH, ...(opts.headers || {}) } });

      if (action === 'bitrix_status') {
        const [targets, profiles] = await Promise.all([
          sb('bitrix_targets?select=*&order=company.asc').then(r => r.ok ? r.json() : []),
          sb('profiles?select=id,full_name,company,employee_code&limit=2000').then(r => r.ok ? r.json() : []),
        ]);
        const headcount = {};
        profiles.forEach(p => { const c = p.company || '(none)'; headcount[c] = (headcount[c] || 0) + 1; });

        // Every company that has people OR a saved mapping gets a row, so the
        // screen never depends on the seed rows in bitrix_targets existing.
        const companies = [...new Set([
          ...targets.map(t => t.company),
          ...profiles.map(p => p.company).filter(Boolean),
        ])].sort();
        const targetByCompany = new Map(targets.map(t => [t.company, t]));

        // Who can post for each company: the people in it who have their own
        // BITRIX_HOOK_<enroll>. The first of them is the company's
        // representative - the one used to list that company's chats and to
        // send a test, and the one who carries the line of a colleague with
        // no hook yet. Names only; the URLs stay in the environment.
        const senders = new Map();     // company -> [{ enroll, name }]
        profiles.forEach(p => {
          if (!p.company || !p.employee_code) return;
          if (!bitrix.hookBaseFor(p.employee_code)) return;
          if (!senders.has(p.company)) senders.set(p.company, []);
          senders.get(p.company).push({ enroll: String(p.employee_code), name: p.full_name || '' });
        });
        senders.forEach(list => list.sort((a, b) => a.enroll.localeCompare(b.enroll)));

        const rows = companies.map(c => {
          const t = targetByCompany.get(c) || { company: c, dialog_id: null, label: null, enabled: true, updated_at: null };
          const withCode = profiles.filter(p => p.company === c && p.employee_code).length;
          const list = senders.get(c) || [];
          return { ...t, company: c,
                   sender: list[0] || null,
                   hooks: { have: list.length, of: withCode, people: headcount[c] || 0 } };
        });

        const hooks = bitrix.allHooks();
        const global = bitrix.webhookBase();
        if (!bitrix.isConfigured()) {
          return res.status(200).json({
            configured: false, mode: 'none',
            detail: 'No Bitrix webhook is set in Vercel. Add each person\'s inbound webhook as BITRIX_HOOK_<enroll> ' +
                    '(see the per-employee list below), or a company-wide one as BITRIX_WEBHOOK_URL, and redeploy.',
            targets: rows, headcount, groups: [], hooks: { count: 0 },
          });
        }

        // Prove the connection through whatever anyBase() picks, then list
        // the chats each company's representative is in - those are exactly
        // the ones that person's webhook can post to. Sequential, because all
        // the hooks share one portal and its rate limit.
        const who = await bitrix.whoAmI();
        const groups = new Map();           // dialog_id -> group
        const byCompany = {};               // company -> [dialog_id]
        const errors = {};
        const listings = new Map();         // enroll -> listConversations result (one call per hook)
        const addGroups = (company, list) => {
          byCompany[company] = list.map(g => g.dialog_id);
          list.forEach(g => {
            const cur = groups.get(g.dialog_id) || { ...g, seen_by: [] };
            if (!cur.seen_by.includes(company)) cur.seen_by.push(company);
            groups.set(g.dialog_id, cur);
          });
        };
        if (global) {
          const r = await bitrix.listConversations(global, { pages: 2 });
          if (r.ok) addGroups('*', r.result); else errors['*'] = `${r.reason}: ${bitrix.redact(r.detail || '')}`;
        }
        for (const row of rows) {
          if (!row.sender) continue;
          const enroll = row.sender.enroll;
          if (!listings.has(enroll)) {
            listings.set(enroll, await bitrix.listConversations(bitrix.hookBaseFor(enroll), { pages: 1 }));
          }
          const r = listings.get(enroll);
          if (r.ok) addGroups(row.company, r.result);
          else errors[row.company] = `${r.reason}: ${bitrix.redact(r.detail || '')}`;
        }

        return res.status(200).json({
          configured: true,
          mode: global ? 'company' : 'per_employee',
          connection: who.ok ? { ok: true, ...who.result } : { ok: false, reason: who.reason, detail: bitrix.redact(who.detail || '') },
          groups: [...groups.values()],
          groups_by_company: byCompany,
          groups_error: Object.keys(errors).length ? errors : null,
          hooks: { count: hooks.length,
                   employees: profiles.filter(p => p.employee_code).length,
                   with_hook: profiles.filter(p => p.employee_code && bitrix.hookBaseFor(p.employee_code)).length },
          targets: rows, headcount,
        });
      }

      // Per-employee webhooks: one Vercel env var BITRIX_HOOK_<enroll> holds
      // each person's personal Bitrix webhook URL. This lists every enrolled
      // person against their env var and says whether it is set - it NEVER
      // returns the URL itself, which is a credential. It reads the env at
      // request time, so it reflects whatever is in Vercel right now.
      if (action === 'bitrix_hooks') {
        const PREFIX = 'BITRIX_HOOK_';
        // Which BITRIX_HOOK_* keys exist in the environment, and (privately)
        // whether each value looks like a real https webhook. Values never
        // leave this function.
        const envKeys = Object.keys(process.env).filter(k => k.startsWith(PREFIX));
        const setEnroll = new Map();   // enroll -> { set, valid }
        envKeys.forEach(k => {
          const enroll = k.slice(PREFIX.length);
          const v = String(process.env[k] || '').trim();
          setEnroll.set(enroll, { set: v.length > 0, valid: /^https:\/\/\S+$/.test(v) });
        });

        const [enrolments, profiles] = await Promise.all([
          sb('device_enrolments?select=enroll_no,device_name,staff_code,user_id,punches&limit=2000').then(r => r.ok ? r.json() : []),
          withEmployeeId(sb, 'profiles?select=id,full_name,company&limit=2000').then(r => r.ok ? r.json() : []),
        ]);
        const profById = new Map(profiles.map(p => [p.id, p]));

        const employees = (enrolments || []).map(e => {
          const enroll = String(e.enroll_no || '');
          const prof = e.user_id ? profById.get(e.user_id) : null;
          // Real name first (linked profile), then the device's own name, and
          // only fall back to nothing when the device just echoes the number.
          const deviceName = (e.device_name && e.device_name !== enroll) ? e.device_name : '';
          const name = (prof && prof.full_name) || deviceName || '';
          const env = setEnroll.get(enroll) || { set: false, valid: false };
          return {
            enroll_no: enroll,
            env_key: PREFIX + enroll,
            name,
            employee_id: (prof && prof.employee_id) || null,
            company: (prof && prof.company) || null,
            bound: !!e.user_id,
            punches: e.punches || 0,
            configured: env.set,
            valid: env.valid,
          };
        }).sort((a, b) => a.enroll_no.length - b.enroll_no.length || a.enroll_no.localeCompare(b.enroll_no));

        // Env keys that match no enrolled person - usually a typo in the enroll
        // number, or someone who has not punched yet. Flag them so a webhook
        // does not sit dead against a number the device never sends.
        const enrolledSet = new Set(employees.map(e => e.enroll_no));
        const orphans = envKeys
          .map(k => k.slice(PREFIX.length))
          .filter(en => !enrolledSet.has(en))
          .sort();

        return res.status(200).json({
          employees,
          orphans,
          summary: {
            total: employees.length,
            configured: employees.filter(e => e.configured).length,
            invalid: employees.filter(e => e.configured && !e.valid).length,
            env_keys: envKeys.length,
          },
        });
      }

      // Test one person's webhook. This is READ-ONLY: it calls Bitrix's
      // `profile` method through BITRIX_HOOK_<enroll>, which returns the user
      // the webhook acts as and changes nothing - no message is sent to
      // anyone. So the admin learns two things at once: the webhook works,
      // and whose it is (a hook pasted against the wrong enroll number shows
      // up as a name that does not match). The URL never leaves this
      // function; even Bitrix's error text is redacted before it goes back.
      if (action === 'bitrix_hook_test') {
        const enroll = String(body.enroll || '').trim();
        if (!/^\d{1,12}$/.test(enroll)) {
          return res.status(400).json({ error: 'bad_enroll', detail: 'Enroll number must be digits only.' });
        }
        const key = 'BITRIX_HOOK_' + enroll;
        const raw = String(process.env[key] || '').trim();
        if (!raw) {
          return res.status(400).json({ error: 'not_set', detail: `${key} is not set in Vercel.` });
        }
        const base = bitrix.hookBaseFor(enroll);
        if (!base) {
          return res.status(400).json({ error: 'not_a_webhook_url',
            detail: `${key} is set, but it is not a https://<portal>/rest/<id>/<secret>/ URL.` });
        }
        const who = await bitrix.whoAmI(base);
        if (!who.ok) {
          return res.status(502).json({ error: who.reason, detail: bitrix.redact(who.detail || '') });
        }
        return res.status(200).json({
          success: true,
          enroll,
          bitrix_user: {
            id: who.result.id,
            name: who.result.name,
            admin: !!who.result.admin,
            portal: String(who.result.portal || '').replace(/^https:\/\//, ''),
          },
        });
      }

      if (action === 'bitrix_save') {
        const company = String(body.company || '').trim();
        if (!company) return res.status(400).json({ error: 'company required' });
        const automation = {};
        for (const field of ['punch_enabled', 'auto_login', 'auto_logout']) {
          if (!(field in body)) continue;
          if (typeof body[field] !== 'boolean') return res.status(400).json({ error: `${field} must be true or false` });
          automation[field] = body[field];
        }
        if (Object.keys(automation).length) {
          const probe = await sb('bitrix_targets?select=punch_enabled,auto_login,auto_logout&limit=0');
          if (!probe.ok) return res.status(409).json({ error: 'Automation settings unavailable', detail: 'Check Setup health and apply supabase-bitrix-automation-migration.sql.' });
        }
        if ((automation.auto_login || automation.auto_logout) && body.enabled !== false && body.dialog_id) {
          const queue = await sb('delivery_jobs?select=id&limit=0');
          if (!queue.ok) return res.status(409).json({ error: 'Delivery queue unavailable', detail: 'Apply supabase-delivery-queue-migration.sql before enabling scheduled messages.' });
        }
        const raw = String(body.dialog_id || '').trim();
        // Blank clears the mapping, which is how a company is switched off.
        if (raw && !/^(sg|chat)?\d+$/i.test(raw)) {
          return res.status(400).json({ error: 'bad_dialog',
            detail: `"${raw}" is not a group id. Expected sg14, chat14 or 14.` });
        }
        const dialog = raw ? (/^\d+$/.test(raw) ? 'sg' + raw : raw.toLowerCase()) : null;
        const r = await sb('bitrix_targets?on_conflict=company', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({
            company, dialog_id: dialog,
            label: body.label ? String(body.label).slice(0, 120) : null,
            enabled: body.enabled !== false,
            ...automation,
            updated_at: new Date().toISOString(), updated_by: 'admin',
          }),
        });
        if (!r.ok) return res.status(502).json({ error: 'save failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true, target: (await r.json())[0] || null });
      }

      if (action === 'bitrix_test') {
        if (!bitrix.isConfigured()) {
          return res.status(400).json({ error: 'not_configured',
            detail: 'No Bitrix webhook is set in Vercel. Add BITRIX_HOOK_<enroll> for at least one person first.' });
        }
        const company = body.company ? String(body.company) : null;
        // Post as one of this company's own people, the way a real punch
        // would - so a refusal here means a refusal then, and not the other
        // way round.
        let companyEnrolls = [];
        if (company) {
          const pr = await sb(`profiles?select=employee_code&company=eq.${encodeURIComponent(company)}&employee_code=not.is.null&limit=500`);
          companyEnrolls = pr.ok ? (await pr.json()).map(p => String(p.employee_code)).sort() : [];
        }
        const sender = bitrix.senderFor({ enroll: null, companyEnrolls });
        const out = await bitrix.sendAndLog({
          SUPABASE_URL, H: BH, kind: 'test', company,
          dialogId: String(body.dialog_id || ''),
          base: sender.base,
          message: `\u2705 [B]WorkSuite[/B] is connected to this group.\n` +
                   `Attendance punches and leave updates will appear here, each posted by the person they are about.\n` +
                   `Test sent ${istParts(new Date()).prettyTime} on ${istParts(new Date()).prettyDate}.`,
        });
        if (!out.ok) return res.status(502).json({ error: out.reason, detail: bitrix.redact(out.detail || '') });
        return res.status(200).json({ success: true, message_id: out.result,
                                      sent_as: sender.enroll ? `BITRIX_HOOK_${sender.enroll}` : sender.via });
      }

      if (action === 'bitrix_logs') {
        const onlyFails = body.only_failures === true;
        const limit = Math.min(Math.max(Number(body.limit) || 60, 1), 200);
        const r = await sb(
          'bitrix_log?select=*' + (onlyFails ? '&ok=is.false' : '') +
          `&order=created_at.desc&limit=${limit}`
        );
        if (!r.ok) {
          // The table only exists after its migration; say so plainly rather
          // than showing an empty list that looks like "nothing was sent".
          return res.status(200).json({ rows: [], unavailable: true,
            detail: 'bitrix_log is missing — run supabase-bitrix-log-migration.sql.' });
        }
        const rows = await r.json();
        const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();

        // The 24h figures must NOT be counted out of `rows`. That page is
        // capped at `limit`, so a busy day would report "60 sent", and a
        // "failures only" page contains no successes at all and would claim
        // nothing had ever been delivered - wrong, and wrong in the
        // reassuring direction. Ask the database instead; both filters ride
        // the (ok, created_at) index, and count=exact over an empty range
        // returns the total in Content-Range without shipping any rows.
        const countOf = async q => {
          const c = await sb(`bitrix_log?select=id&${q}`, {
            headers: { Prefer: 'count=exact', Range: '0-0' },
          });
          const m = /\/(\d+)$/.exec(c.headers.get('content-range') || '');
          return m ? Number(m[1]) : null;
        };
        const [last24, fail24, lastOk] = await Promise.all([
          countOf(`created_at=gte.${since}`),
          countOf(`created_at=gte.${since}&ok=is.false`),
          sb('bitrix_log?select=created_at&ok=is.true&order=created_at.desc&limit=1')
            .then(x => x.ok ? x.json() : []).then(a => (a[0] || {}).created_at || null),
        ]);

        return res.status(200).json({
          rows,
          summary: {
            shown: rows.length,
            failures_shown: rows.filter(x => !x.ok).length,
            last_24h: last24,
            failures_24h: fail24,
            last_sent_at: lastOk,
          },
        });
      }

      return res.status(400).json({ error: 'unknown bitrix action', action });
    }

    // ================= PAYROLL & CALENDAR =================
    // pay_ and cal_ live here for the same reason att_, shift_ and leave_ do:
    // the Hobby plan allows 12 serverless functions and the repo is at 12.
    //
    // Everything below runs on the SERVICE KEY behind the admin password.
    // public.salaries has RLS on with no policies, so this is the only route
    // to it in the entire system — an employee token reads zero rows.
    if (String(action).startsWith('pay_') || String(action).startsWith('cal_')) {
      const PH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...PH, ...(opts.headers || {}) } });

      // PostgREST caps a single response; page until a short one comes back so
      // a busy month never silently loses its tail.
      const fetchAll = async (path, pageSize = 1000, maxPages = 12) => {
        const out = [];
        for (let page = 0; page < maxPages; page++) {
          const sep = path.includes('?') ? '&' : '?';
          const r = await sb(`${path}${sep}limit=${pageSize}&offset=${page * pageSize}`);
          if (!r.ok) break;
          const chunk = await r.json();
          out.push(...chunk);
          if (chunk.length < pageSize) break;
        }
        return out;
      };

      // ---------- writes ----------
      if (action === 'pay_set_rate') {
        const userId = String(body.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(userId)) return res.status(400).json({ error: 'user_id required' });
        // A monthly salary now, not a per-day rate: payroll divides it by the
        // month's working days to get per-day, then multiplies by days present.
        // Same blank-guard as computeMonthlyPay: Number('') is 0, and a salary
        // of zero saved by accident looks exactly like a real wage of zero.
        const blank = v => v === null || v === undefined || v === '';
        // Accept monthly_salary; fall back to per_day_rate for any old caller.
        const raw = blank(body.monthly_salary) ? body.per_day_rate : body.monthly_salary;
        const salary = blank(raw) ? NaN : Number(raw);
        if (!Number.isFinite(salary) || salary < 0 || salary >= 100000000) {
          return res.status(400).json({ error: 'bad_salary', detail: 'Enter a monthly salary between 0 and 99,999,999.' });
        }
        const r = await sb('salaries?on_conflict=user_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({
            user_id: userId,
            monthly_salary: salary,
            note: body.note ? String(body.note).slice(0, 300) : null,
            updated_at: new Date().toISOString(),
            updated_by: 'admin',
          }),
        });
        if (!r.ok) {
          const detail = (await r.text()).slice(0, 200);
          if (/monthly_salary|does not exist|42703|42P01|PGRST204/i.test(detail)) {
            return res.status(200).json({ unavailable: true,
              detail: 'The salaries table has no monthly_salary column yet — run supabase-monthly-salary-migration.sql.' });
          }
          return res.status(502).json({ error: 'save failed', detail });
        }
        return res.status(200).json({ success: true, salary: (await r.json())[0] || null });
      }

      if (action === 'pay_clear_rate') {
        const userId = String(body.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(userId)) return res.status(400).json({ error: 'user_id required' });
        const r = await sb(`salaries?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
        if (!r.ok) return res.status(502).json({ error: 'delete failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true });
      }

      // ---- The second role (secondary_roles) ----
      if (action === 'pay_role2_set') {
        const userId = String(body.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(userId)) return res.status(400).json({ error: 'user_id required' });
        const label = String(body.label || '').trim();
        if (!label) return res.status(400).json({ error: 'label required', detail: 'Give the second role a name, e.g. Jobways.' });
        const blank = v => v === null || v === undefined || v === '';
        const rate = blank(body.per_day_rate) ? NaN : Number(body.per_day_rate);
        if (!Number.isFinite(rate) || rate < 0 || rate >= 1000000) {
          return res.status(400).json({ error: 'bad_rate', detail: 'Enter a per-day rate between 0 and 999999.' });
        }
        const shiftId = blank(body.shift_id) ? null : Number(body.shift_id);
        if (shiftId != null && !Number.isInteger(shiftId)) return res.status(400).json({ error: 'bad_shift' });
        const r = await sb('secondary_roles?on_conflict=user_id', {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
          body: JSON.stringify({
            user_id: userId, label, shift_id: shiftId, per_day_rate: rate,
            note: body.note ? String(body.note).slice(0, 300) : null,
            updated_at: new Date().toISOString(), updated_by: 'admin',
          }),
        });
        if (!r.ok) {
          // 42P01 = the table is missing (migration not run). Say so.
          const detail = (await r.text()).slice(0, 200);
          if (/does not exist|42P01/i.test(detail)) {
            return res.status(200).json({ unavailable: true,
              detail: 'secondary_roles is missing - run supabase-secondary-roles-migration.sql.' });
          }
          return res.status(502).json({ error: 'save failed', detail });
        }
        return res.status(200).json({ success: true, role: (await r.json())[0] || null });
      }

      if (action === 'pay_role2_clear') {
        const userId = String(body.user_id || '');
        if (!/^[0-9a-f-]{36}$/i.test(userId)) return res.status(400).json({ error: 'user_id required' });
        const r = await sb(`secondary_roles?user_id=eq.${encodeURIComponent(userId)}`, { method: 'DELETE' });
        if (!r.ok) return res.status(502).json({ error: 'delete failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true });
      }

      // ---------- reads ----------
      const month = /^\d{4}-\d{2}$/.test(String(body.month || '')) ? String(body.month) : istToday().slice(0, 7);
      const dates = monthDates(month);
      if (!dates.length) return res.status(400).json({ error: 'bad_month', detail: 'Month must be YYYY-MM.' });
      const from = dates[0], to = dates[dates.length - 1];
      const today = istToday();

      const dual = await dualCols(sb);
      const [profiles, shifts, policies, holidays, leaveRows, leaveTypes, logs, salaries, secondaries] = await Promise.all([
        fetchAll(`profiles?select=employee_id,id,full_name,email,company,employee_code,shift_id,is_wfh${dual}&order=full_name.asc`)
          // Before supabase-employee-id-migration.sql the column is refused and nothing comes back: read again without it.
          .then(list => list.length ? list : fetchAll(`profiles?select=id,full_name,email,company,employee_code,shift_id,is_wfh${dual}&order=full_name.asc`)),
        sb('shifts?select=*').then(r => r.ok ? r.json() : []),
        sb('company_policies?select=company,week_offs').then(r => r.ok ? r.json() : []),
        sb(`holidays?select=holiday_date,name,company&holiday_date=gte.${from}&holiday_date=lte.${to}`).then(r => r.ok ? r.json() : []),
        fetchAll(`leave_requests?select=user_id,leave_type_id,day_part,start_date,end_date&status=eq.approved&start_date=lte.${to}&end_date=gte.${from}`),
        sb('leave_types?select=id,name').then(r => r.ok ? r.json() : []),
        // email_status / email_error mark a repeat tap (lib isRepeatRow), which
        // the month's days must not count; id orders ties so pages never overlap.
        // Superseded punches (an approved correction replaced them) do not count.
        fetchAll(`attendance_logs?select=user_id,log_date,log_datetime,direction,event_type,source,email_status,email_error&log_date=gte.${from}&log_date=lte.${to}&order=log_datetime.asc,id.asc`
          + await liveFilter({ url: SUPABASE_URL, key: SERVICE_KEY, request: fetch })),
        sb('salaries?select=*').then(r => r.ok ? r.json() : []),
        sb('secondary_roles?select=user_id,label,shift_id,per_day_rate,currency,note').then(r => r.ok ? r.json() : []),
      ]);

      const shiftById   = new Map(shifts.map(s => [s.id, s]));
      const defaultShift = shifts.find(s => s.is_default) || null;
      const typeName    = new Map(leaveTypes.map(t => [t.id, t.name]));
      const rateByUser  = new Map(salaries.map(s => [s.user_id, s]));
      // Second role, when a person has one. secondaries is [] when the
      // migration has not run, so single-role payroll is untouched.
      const role2ByUser = new Map((secondaries || []).map(s => [s.user_id, s]));

      const logsByUser  = new Map();
      logs.forEach(r => {
        if (!r.user_id) return;                     // unmapped device codes
        if (!logsByUser.has(r.user_id)) logsByUser.set(r.user_id, []);
        logsByUser.get(r.user_id).push(r);
      });
      const leavesByUser = new Map();
      leaveRows.forEach(l => {
        if (!leavesByUser.has(l.user_id)) leavesByUser.set(l.user_id, []);
        leavesByUser.get(l.user_id).push({ ...l, type_name: typeName.get(l.leave_type_id) || 'Leave' });
      });

      // One character per day keeps a 23-person month grid small on the wire.
      const CODE = { present: 'P', late: 'L', absent: 'A', leave: 'V',
                     holiday: 'H', weekoff: 'W', pending: 'T', future: 'F' };
      const hhmm = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : null;

      const only = body.user_id ? String(body.user_id) : null;
      const people = only ? profiles.filter(p => p.id === only) : profiles;

      const rows = people.map(p => {
        const shift = resolveShift(p, shiftById, defaultShift);
        const shift2 = (p.shift2_id && shiftById.get(p.shift2_id)) || null;
        const weekOffs = weekOffsFor(p.company, policies);
        // Named `mon` on purpose: `month` is the validated YYYY-MM string from
        // above, and shadowing it here would let a junk ?month= build a grid
        // whose days did not line up with the `dates` header the UI renders.
        const mon = buildMonth({
          ym: month,
          company: p.company, shift, shift2, weekOffs,
          holidays, leaves: leavesByUser.get(p.id) || [],
          punches: logsByUser.get(p.id) || [], today,
        });

        const sal = rateByUser.get(p.id) || null;
        // Monthly salary ÷ this month's working days × days present. When the
        // migration has not run, sal.monthly_salary is undefined and this
        // reports "no rate" — the row shows "—", never a bogus ₹0.
        const pay = computeMonthlyPay({
          monthlySalary: sal ? sal.monthly_salary : null,
          workingDays: mon.totals.workingDays,
          daysPresent: mon.totals.daysPresent,
          currency: sal ? sal.currency : 'INR',
        });

        // The second role, if any. Its days are the person's WORKED days that
        // fall on the secondary shift's working days - not a re-derivation of
        // presence, just the same worked days filtered to that shift's week.
        const r2 = role2ByUser.get(p.id) || null;
        let secondRole = null;
        if (r2) {
          const r2Shift = (r2.shift_id && shiftById.get(r2.shift_id)) || null;
          const r2Days = (r2Shift && Array.isArray(r2Shift.working_days))
            ? r2Shift.working_days.map(Number) : [1,2,3,4,5,6,7];
          const daysPresent2 = mon.days.filter(d => d.worked && r2Days.includes(d.weekday)).length;
          const pay2 = computePay({ perDayRate: r2.per_day_rate, daysPresent: daysPresent2, currency: r2.currency });
          secondRole = {
            label: r2.label || 'Second role',
            shift_id: r2.shift_id || null,
            shift_name: r2Shift ? r2Shift.name : null,
            rate: Number(r2.per_day_rate),
            days_present: daysPresent2,
            gross: pay2.gross,
            has_rate: pay2.hasRate,
            currency: pay2.currency,
            note: r2.note || null,
          };
        }

        // [in, out, late minutes, 1 = the Out is the automatic shift-end
        // logout (nobody punched out), 1 = the login was never punched]. The
        // flags ride at the end so an older page reading [0..2] is unaffected.
        const times = {}, notes = {};
        mon.days.forEach(d => {
          if (d.worked) times[d.date] = [hhmm(d.firstIn), hhmm(d.lastOut), d.lateMinutes || 0,
                                         d.autoLogout ? 1 : 0, d.missingLogin ? 1 : 0];
          if (d.status === 'holiday' && d.holidayName) notes[d.date] = d.holidayName;
          if (d.status === 'leave' && d.leaveType) notes[d.date] = d.leaveType + (d.dayPart && d.dayPart !== 'full' ? ' (half)' : '');
        });

        return {
          id: p.id,
          name: p.full_name || p.email,
          employee_id: p.employee_id || null,
          email: p.email,
          company: p.company || null,
          employee_code: p.employee_code || null,
          is_wfh: p.is_wfh === true,
          shift_name: shift ? shift.name : null,
          shift2_name: shift2 ? shift2.name : null,
          company2: p.company2 || null,
          shift_assigned: !!(p.shift_id && shiftById.get(p.shift_id)),
          week_offs: weekOffs,
          week_offs_label: describeWorkingDays(weekOffs),
          codes: mon.days.map(d => CODE[d.status] || '?').join(''),
          times, notes,
          totals: mon.totals,
          working_days: mon.totals.workingDays,
          monthly_salary: pay.monthlySalary,
          per_day: pay.perDay,
          rate_note: sal ? sal.note : null,
          currency: pay.currency,
          gross: pay.gross,
          has_rate: pay.hasRate,
          second_role: secondRole,
        };
      });

      const withRate = rows.filter(r => r.has_rate);
      const sumSecond = rows.reduce((a, r) => a + (r.second_role && r.second_role.gross || 0), 0);
      return res.status(200).json({
        month, dates, today,
        legend: DAY_STATUS,
        employees: rows,
        // The shift list drives the secondary-role picker in the Salary UI.
        shifts: shifts.map(sh => ({ id: sh.id, name: sh.name, working_days: sh.working_days })),
        summary: {
          people: rows.length,
          with_rate: withRate.length,
          without_rate: rows.length - withRate.length,
          days_present: rows.reduce((a, r) => a + r.totals.daysPresent, 0),
          // Only rows that actually have a rate contribute, so the total never
          // silently treats "no rate entered" as zero rupees. Second roles add
          // their own gross on top.
          gross: Math.round((withRate.reduce((a, r) => a + (r.gross || 0), 0) + sumSecond) * 100) / 100,
        },
      });
    }

    // ================= LEAVE & HOLIDAYS =================
    // Prefixed leave_ / holiday_, folded in here like the att_ and shift_
    // actions — the Hobby plan is at its 12-function cap.
    if (String(action).startsWith('leave_') || String(action).startsWith('holiday_')) {
      const LH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...LH, ...(opts.headers || {}) } });

      // ---- Leave ----
      if (action === 'leave_list') {
        const status = ['pending', 'approved', 'rejected', 'cancelled'].includes(body.status) ? body.status : null;
        const [profiles, tRes, rRes] = await Promise.all([
          withEmployeeId(sb, 'profiles?select=id,full_name,email,company&limit=2000').then(r => r.ok ? r.json() : []),
          sb('leave_types?select=*&order=sort_order.asc'),
          sb(`leave_requests?select=*&order=created_at.desc&limit=500` + (status ? `&status=eq.${status}` : '')),
        ]);
        if (!rRes.ok) return res.status(502).json({ error: 'leave fetch failed', detail: (await rRes.text()).slice(0, 200) });
        const types = tRes.ok ? await tRes.json() : [];
        const rows  = await rRes.json();
        const byId  = new Map(profiles.map(p => [p.id, p]));
        const typeById = new Map(types.map(t => [t.id, t]));

        const DAY_PART = { full: 'Full day', first_half: 'First half', second_half: 'Second half' };
        return res.status(200).json({
          types,
          requests: rows.map(r => {
            const p = byId.get(r.user_id);
            const t = r.leave_type_id ? typeById.get(r.leave_type_id) : null;
            // Inclusive day count; a half day counts as 0.5.
            const days = r.day_part === 'full'
              ? Math.round((new Date(r.end_date) - new Date(r.start_date)) / 86400000) + 1
              : 0.5;
            return {
              ...r,
              full_name: p ? p.full_name : null,
              employee_id: p ? (p.employee_id || null) : null,
              email: p ? p.email : null,
              company: p ? p.company : null,
              type_name: t ? t.name : '—',
              type_code: t ? t.code : null,
              is_paid: t ? t.is_paid : null,
              day_part_label: DAY_PART[r.day_part] || r.day_part,
              days,
            };
          }),
          counts: {
            pending:  rows.filter(r => r.status === 'pending').length,
            approved: rows.filter(r => r.status === 'approved').length,
            rejected: rows.filter(r => r.status === 'rejected').length,
          },
        });
      }

      if (action === 'leave_decide') {
        const id = String(body.id || '');
        const decision = body.status;
        if (!id) return res.status(400).json({ error: 'id required' });
        if (!['approved', 'rejected'].includes(decision)) {
          return res.status(400).json({ error: 'status must be approved or rejected' });
        }
        // Only a pending request can be decided — stops a double-click
        // flipping an already-rejected request to approved.
        const r = await sb(`leave_requests?id=eq.${encodeURIComponent(id)}&status=eq.pending`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            status: decision,
            decided_by: 'admin',
            decided_at: new Date().toISOString(),
            decision_note: body.note ? String(body.note).slice(0, 300) : null,
          }),
        });
        if (!r.ok) return res.status(502).json({ error: 'decision failed', detail: (await r.text()).slice(0, 200) });
        const updated = await r.json();
        if (!updated.length) return res.status(409).json({ error: 'not_pending', detail: 'That request has already been decided.' });

        // Tell the group. After the decision is committed, never before, and
        // never allowed to undo it: an approval that saved but failed to post
        // is still an approval.
        let posted = false;
        try {
          const lv = updated[0];
          const [prof, types, targets] = await Promise.all([
            sb(`profiles?id=eq.${encodeURIComponent(lv.user_id)}&select=full_name,company&limit=1`).then(x => x.ok ? x.json() : []),
            sb('leave_types?select=id,name').then(x => x.ok ? x.json() : []),
            sb('bitrix_targets?select=company,dialog_id,enabled').then(x => x.ok ? x.json() : []),
          ]);
          const p = prof[0] || {};
          const t = targets.find(x => x.company === p.company);
          if (bitrix.isConfigured() && t && t.enabled && t.dialog_id) {
            const out = await bitrix.sendAndLog({
              SUPABASE_URL, H: LH, kind: 'leave', company: p.company,
              dialogId: t.dialog_id,
              message: buildLeaveChatLine({
                kind: decision,
                fullName: p.full_name || 'Employee',
                typeName: (types.find(x => x.id === lv.leave_type_id) || {}).name || 'Leave',
                startDate: lv.start_date, endDate: lv.end_date,
                dayPart: lv.day_part, note: lv.decision_note, decidedBy: 'Admin',
              }),
            });
            posted = !!out.ok;
            if (!out.ok) console.error('[admin] bitrix leave post failed:', out.reason, out.detail);
          }
        } catch (e) {
          console.error('[admin] bitrix leave step threw', String(e && e.message || e));
        }

        return res.status(200).json({ success: true, request: updated[0], bitrix_posted: posted });
      }

      // ---- Holidays ----
      if (action === 'holiday_list') {
        const year = String(body.year || new Date().getFullYear()).slice(0, 4);
        const r = await sb(`holidays?select=*&holiday_date=gte.${year}-01-01&holiday_date=lte.${year}-12-31&order=holiday_date.asc`);
        if (!r.ok) return res.status(502).json({ error: 'holidays fetch failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ year, holidays: await r.json() });
      }

      if (action === 'holiday_save') {
        const h = body.holiday || {};
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(h.holiday_date || ''))) {
          return res.status(400).json({ error: 'holiday_date must be YYYY-MM-DD' });
        }
        if (!String(h.name || '').trim()) return res.status(400).json({ error: 'Holiday name is required' });
        const payload = {
          holiday_date: h.holiday_date,
          name: String(h.name).trim(),
          company: h.company ? String(h.company) : null,
          is_optional: !!h.is_optional,
        };
        const r = h.id
          ? await sb(`holidays?id=eq.${encodeURIComponent(h.id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload) })
          : await sb('holidays', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload) });
        if (!r.ok) {
          const detail = (await r.text()).slice(0, 250);
          const dup = /duplicate key|unique/i.test(detail);
          return res.status(dup ? 409 : 502).json({
            error: dup ? 'A holiday is already set for that date.' : 'save failed', detail,
          });
        }
        return res.status(200).json({ success: true, holiday: (await r.json())[0] || null });
      }

      if (action === 'holiday_delete') {
        const id = String(body.id || '');
        if (!id) return res.status(400).json({ error: 'id required' });
        const r = await sb(`holidays?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!r.ok) return res.status(502).json({ error: 'delete failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true, deleted: (await r.json()).length });
      }

      // Pre-fill a year's public holidays for one company, several, or all.
      // Only dates the company does not already have are added, so running it
      // twice - or after an admin has trimmed the list - changes nothing that
      // was set by hand. Every company gets its OWN rows (not the shared "all
      // companies" list), so each list can then be edited on its own.
      if (action === 'holiday_prefill') {
        const year = String(body.year || new Date().getFullYear()).slice(0, 4);
        const list = HOLIDAY_LISTS[year];
        if (!list) {
          return res.status(400).json({ error: 'no_list',
            detail: `No built-in holiday list for ${year}. Add the dates by hand, or ask for the ${year} list to be added.` });
        }
        // Which companies: the ones asked for, else everyone with people plus
        // the fixed set the rest of the panel knows.
        let companies = Array.isArray(body.companies) ? body.companies.map(String).filter(Boolean) : [];
        if (!companies.length) {
          const pr = await sb('profiles?select=company&limit=2000').then(r => r.ok ? r.json() : []);
          companies = [...new Set([...HOLIDAY_COMPANIES, ...pr.map(p => p.company).filter(Boolean)])];
        }
        const existing = await sb(`holidays?select=holiday_date,company&holiday_date=gte.${year}-01-01&holiday_date=lte.${year}-12-31&limit=5000`)
          .then(r => r.ok ? r.json() : []);
        const have = new Set(existing.map(h => `${h.holiday_date}|${h.company || '*'}`));
        const rows = [];
        for (const company of companies) {
          for (const h of list) {
            if (have.has(`${h.date}|${company}`)) continue;
            rows.push({ holiday_date: h.date, name: h.name, company, is_optional: !!h.optional });
          }
        }
        let inserted = 0;
        if (rows.length) {
          const r = await sb('holidays', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(rows) });
          if (!r.ok) return res.status(502).json({ error: 'insert failed', detail: (await r.text()).slice(0, 250) });
          inserted = (await r.json()).length;
        }
        return res.status(200).json({ success: true, year, companies, inserted,
                                      skipped: companies.length * list.length - rows.length });
      }

      return res.status(400).json({ error: 'Unknown leave action' });
    }

    // ================= SHIFTS =================
    // Named shift templates + assignment. Lives here (prefixed shift_) for the
    // same reason the attendance actions do: Vercel Hobby caps a deployment at
    // 12 serverless functions and we are on the line.
    if (String(action).startsWith('shift_')) {
      const SH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...SH, ...(opts.headers || {}) } });

      if (action === 'shift_list') {
        const dual = await dualCols(sb);
        const [sRes, pRes] = await Promise.all([
          sb('shifts?select=*&order=start_time.asc'),
          withEmployeeId(sb, `profiles?select=id,full_name,email,company,shift_id${dual}&order=full_name.asc&limit=2000`),
        ]);
        if (!sRes.ok) return res.status(502).json({ error: 'shifts fetch failed', detail: (await sRes.text()).slice(0, 200) });
        const shifts = await sRes.json();
        const profiles = pRes.ok ? await pRes.json() : [];

        const counts = new Map();
        profiles.forEach(p => { if (p.shift_id) counts.set(p.shift_id, (counts.get(p.shift_id) || 0) + 1); });

        return res.status(200).json({
          shifts: shifts.map(sh => ({
            ...sh,
            assigned_count: counts.get(sh.id) || 0,
            working_days_label: describeWorkingDays(sh.working_days),
          })),
          employees: profiles,
          unassigned: profiles.filter(p => !p.shift_id).length,
          dual_ready: !!dual,
          companies: HOLIDAY_COMPANIES,
        });
      }

      if (action === 'shift_save') {
        const b = body.shift || {};
        const name = String(b.name || '').trim();
        if (!name) return res.status(400).json({ error: 'Shift name is required' });
        if (!/^\d{1,2}:\d{2}/.test(String(b.start_time || '')) || !/^\d{1,2}:\d{2}/.test(String(b.end_time || ''))) {
          return res.status(400).json({ error: 'start_time and end_time must look like HH:MM' });
        }
        const days = [...new Set((b.working_days || []).map(Number))].filter(d => d >= 1 && d <= 7).sort();
        if (!days.length) return res.status(400).json({ error: 'Pick at least one working day' });

        const payload = {
          name,
          start_time: b.start_time,
          end_time: b.end_time,
          grace_minutes: Math.max(0, Math.min(240, Number(b.grace_minutes) || 0)),
          early_out_grace_minutes: Math.max(0, Math.min(240, Number(b.early_out_grace_minutes) || 0)),
          working_days: days,
          is_default: !!b.is_default,
        };

        // Only one default at a time — clear the flag elsewhere first, or the
        // partial unique index rejects the write.
        if (payload.is_default) {
          const q = b.id ? `shifts?is_default=eq.true&id=neq.${encodeURIComponent(b.id)}` : 'shifts?is_default=eq.true';
          await sb(q, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ is_default: false }) }).catch(() => {});
        }

        const r = b.id
          ? await sb(`shifts?id=eq.${encodeURIComponent(b.id)}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload) })
          : await sb('shifts', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(payload) });

        if (!r.ok) {
          const detail = (await r.text()).slice(0, 250);
          const dup = /duplicate key|unique/i.test(detail);
          return res.status(dup ? 409 : 502).json({ error: dup ? `A shift named "${name}" already exists.` : 'save failed', detail });
        }
        return res.status(200).json({ success: true, shift: (await r.json())[0] || null });
      }

      if (action === 'shift_delete') {
        const id = String(body.id || '');
        if (!id) return res.status(400).json({ error: 'id required' });
        // profiles.shift_id is ON DELETE SET NULL, so anyone on this shift
        // simply becomes unassigned rather than blocking the delete.
        const r = await sb(`shifts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!r.ok) return res.status(502).json({ error: 'delete failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true, deleted: (await r.json()).length });
      }

      if (action === 'shift_assign') {
        const ids = Array.isArray(body.user_ids) ? body.user_ids.filter(Boolean) : [];
        if (!ids.length) return res.status(400).json({ error: 'user_ids required' });
        const nul = v => v === null || v === undefined || v === '' ? null : v;
        // Only the keys sent are changed: the first-shift picker sends
        // shift_id, the second-shift picker sends shift2_id (+ company2).
        const patch = {};
        if ('shift_id' in body) patch.shift_id = nul(body.shift_id);
        if ('shift2_id' in body) patch.shift2_id = nul(body.shift2_id);
        if ('company2' in body) patch.company2 = nul(body.company2);
        if (patch.shift2_id === null && !('company2' in body)) patch.company2 = null;
        if (patch.company2 && !HOLIDAY_COMPANIES.includes(patch.company2)) return res.status(400).json({ error: 'unknown company' });
        if (!Object.keys(patch).length) return res.status(400).json({ error: 'nothing to change' });
        const inList = ids.map(encodeURIComponent).join(',');
        const r = await sb(`profiles?id=in.(${inList})`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify(patch),
        });
        if (!r.ok) {
          const detail = (await r.text()).slice(0, 200);
          if (/shift2_id|company2/.test(detail)) return res.status(409).json({ error: 'migration_needed', detail: 'Run supabase-dual-shift-migration.sql first — profiles has no shift2_id / company2 columns yet.' });
          return res.status(502).json({ error: 'assign failed', detail });
        }
        return res.status(200).json({ success: true, updated: (await r.json()).length, ...patch });
      }

      return res.status(400).json({ error: 'Unknown shift action' });
    }

    // ================= BIOMETRIC ATTENDANCE =================
    // Folded in here rather than living in its own api/attendance.js: Vercel's
    // Hobby plan caps a deployment at 12 serverless functions and we were
    // already at the cap. This file is the password-gated admin action router,
    // so the attendance admin actions belong here anyway. Actions are prefixed
    // att_ so they can't collide with the ones above.
    if (String(action).startsWith('att_')) {
      const attStartedAt = Date.now();
      const RESEND_DEADLINE_MS = 7500;
      const AH = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' };
      const sb = (path, opts = {}) => fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers: { ...AH, ...(opts.headers || {}) } });
      const loadProfiles = async () => {
        const dual = await dualCols(sb);
        const r = await withEmployeeId(sb, `profiles?select=id,email,full_name,company,employee_code,shift_id${dual}&limit=2000`);
        if (!r.ok) throw new Error('profiles fetch failed: ' + (await r.text()).slice(0, 160));
        return r.json();
      };

    // ------------------------------------------------------------------
    // Recompute days, directions and events for stored punches.
    //
    // The rules live in lib/attendance assignDays and are applied at ingest;
    // this re-applies them to what is already stored, for when the rules
    // change (the 6pm-3am shift used to be split at midnight), or a shift
    // assignment does (everyone was on the default day shift for their first
    // evening). Reads a window of punches, re-derives every person's days,
    // and patches only the rows that come out different. Dry run by default.
    // ------------------------------------------------------------------
    if (action === 'att_recompute') {
      const to   = String(body.to   || istToday()).slice(0, 10);
      const from = String(body.from || '').slice(0, 10) || (() => {
        const d = new Date(`${to}T12:00:00+05:30`); d.setUTCDate(d.getUTCDate() - 14); return istParts(d).isoDate;
      })();
      const out = await recomputePunches({
        sb, from, to, apply: body.apply === true,
        employeeCode: body.employee_code ? String(body.employee_code) : null,
        deadlineAt: attStartedAt + 8000,
      });
      if (out.error) return res.status(502).json(out);
      return res.status(200).json(out);
    }

    // ------------------------------------------------------------------
    // Daily report — the sheet an admin actually wants each morning.
    // ------------------------------------------------------------------
    if (action === 'att_daily_report') {
      const date = String(body.date || istToday()).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'bad date', detail: 'date must be YYYY-MM-DD.' });

      const [profiles, logsRead, shiftsRes, holRes, leaveRes, postedAutos] = await Promise.all([
        loadProfiles(),
        // Paged: Supabase answers 1,000 rows a request. select=* carries
        // email_status / email_error, which mark a repeat tap (lib isRepeatRow).
        readPages(sb, `attendance_logs?log_date=eq.${date}&select=*&order=log_datetime.asc,id.asc` + await liveFilter({ url: SUPABASE_URL, key: SERVICE_KEY, request: fetch })),
        sb('shifts?select=*'),
        sb(`holidays?holiday_date=eq.${date}&select=*`),
        // Approved leave whose range covers this date.
        sb(`leave_requests?status=eq.approved&start_date=lte.${date}&end_date=gte.${date}` +
           `&select=user_id,leave_type_id,day_part`),
        // What the scheduled job did about each day that nobody closed.
        // Fail-soft: before supabase-attendance-scheduler-migration.sql there
        // is no table, and the rules alone decide.
        sb(`attendance_auto_logouts?log_date=eq.${date}&select=user_id,log_date,kind,logout_at`)
          .then(r => (r.ok ? r.json() : [])).catch(() => []),
      ]);
      // Shifts are optional — if the migration hasn't been run the report
      // still works, just without late/early flags.
      const shiftList  = shiftsRes.ok ? await shiftsRes.json() : [];
      const shiftById  = new Map(shiftList.map(x => [x.id, x]));
      const defaultShift = shiftList.find(x => x.is_default) || null;
      // The date is a plain IST calendar day; anchor it at midday so the
      // weekday lookup can't slip either side of the timezone boundary.
      const dayAnchor = new Date(`${date}T12:00:00+05:30`);

      // Leave and holidays are optional too — if those migrations haven't run
      // the report still works, it just can't tell leave from absence.
      const holidays = holRes.ok ? await holRes.json() : [];
      const leaveRows = leaveRes.ok ? await leaveRes.json() : [];
      const leaveByUser = new Map(leaveRows.map(l => [l.user_id, l]));
      let leaveTypeName = new Map();
      if (leaveRows.length) {
        try {
          const lt = await sb('leave_types?select=id,name,code');
          if (lt.ok) leaveTypeName = new Map((await lt.json()).map(x => [x.id, x]));
        } catch { /* fall back to a bare "On leave" */ }
      }
      // A company-specific holiday beats the all-companies one for that entity.
      const holidayFor = (company) =>
        holidays.find(h => h.company && h.company === company) ||
        holidays.find(h => !h.company) || null;
      if (logsRead.error) return res.status(502).json({ error: 'logs fetch failed', detail: logsRead.detail });
      const logs = logsRead.rows;
      const postedByUser = new Map((Array.isArray(postedAutos) ? postedAutos : [])
        .filter(a => a && a.user_id && a.logout_at).map(a => [a.user_id, a]));

      const byUser = new Map();     // user_id -> punches
      const orphans = new Map();    // employee_code -> punches (no profile)

      for (const l of logs) {
        const bucket = l.user_id ? byUser : orphans;
        const key = l.user_id || l.employee_code;
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key).push(l);
      }

      // One person's day, by the rules the employee calendar, the team grid,
      // the pay sheet and the Bitrix job use (lib/attendance classifyDay), so
      // none of them can tell an admin a different story about the same day:
      //   In   the first IN. A day whose first punch was the logout (the login
      //        was never punched) has no In - missing_login - rather than an
      //        In at the logout and hours of "late".
      //   Out  the last punch, and only when it is an OUT: a break-out that a
      //        return followed is not the Out. While the last punch is an IN
      //        and the shift is still on there is no Out (on_clock). Once the
      //        shift has ended with nobody punched out, the Out is the shift
      //        end, flagged auto_logout - the Logout the scheduled job posts.
      //        Both wait AUTO_LOGOUT_GRACE_MS (30 min) past the shift end, as
      //        the calendar and the job do: until then the person is still
      //        on the clock (or on their break).
      // Early-out is measured only against a real Out, never against a break
      // the person is on right now. Repeat taps count for nothing.
      const now = new Date();
      const hm = iso => (iso ? istParts(new Date(iso)).prettyTime : null);
      const summarize = (unordered, shift1 = null, shift2 = null, posted = null) => {
        // Sort here rather than trusting the caller's query order — first-IN /
        // last-OUT are only meaningful on a chronological list, and that is
        // too important to leave depending on what the REST layer returns.
        const punches = unordered.slice()
          .sort((a, b) => new Date(a.log_datetime) - new Date(b.log_datetime));
        const counted = punches.filter(p => !isRepeatRow(p));
        const first = counted[0] || null, last = counted[counted.length - 1] || null;
        const day = classifyDay({ date, shift: shift1, shift2, punches, now });
        // The shift classifyDay judged the day by (a dual-shift day that began
        // in the second shift is that shift's day).
        const shift = shiftForDay(shift1, shift2, date, first ? first.log_datetime : null);
        const endAt = shiftEndAt(date, shift);
        const shiftOn = !!(endAt && now.getTime() < endAt.getTime() + AUTO_LOGOUT_GRACE_MS);

        // What the scheduled job did (attendance_auto_logouts), when it did
        // something and nothing was punched after it. Its break_not_returned
        // relabels that break-out LOGOUT, which the rules can no longer tell
        // from a real Logout; a no_punch_out it posted stands even when the
        // rules would now read the day differently (a shift changed since).
        let lastOut = day.lastOut, autoLogout = !!day.autoLogout, autoKind = day.autoLogoutKind || null;
        if (posted && last) {
          const at = new Date(posted.logout_at).getTime(), lastAt = new Date(last.log_datetime).getTime();
          if (posted.kind === 'no_punch_out' && last.direction === 'IN' && lastAt <= at) {
            autoKind = 'no_punch_out';
            if (!autoLogout) { autoLogout = true; lastOut = new Date(at).toISOString(); }
          } else if (posted.kind === 'break_not_returned' && last.direction === 'OUT' && lastAt === at) {
            autoKind = 'break_not_returned';          // the Out is that break-out, as the rules read it
          }
        }
        let worked = day.workedMinutes;
        if (lastOut !== day.lastOut) {
          worked = day.firstIn && lastOut ? Math.max(0, Math.round((new Date(lastOut) - new Date(day.firstIn)) / 60000)) : null;
        }

        const onBreak = !!(last && last.direction === 'OUT' && last.event_type === 'BREAK_OUT' && shiftOn);
        const sh = evaluateShift({ shift, firstIn: day.firstIn, lastOut: onBreak ? null : lastOut, date: dayAnchor });
        const minutes = worked > 0 ? worked : null;
        return {
          shift, sh,
          fields: {
            first_in:      day.firstIn,
            first_in_time: hm(day.firstIn),
            last_out:      lastOut,
            last_out_time: hm(lastOut),
            // The Out is the shift end, put there because nobody punched out.
            auto_logout:   autoLogout,
            // 'no_punch_out' | 'break_not_returned' (left at that break) | null
            auto_logout_kind: autoKind,
            // The day's first punch was at the shift end: a Logout with no login.
            missing_login: !!day.missingLogin,
            // Punched in, shift still on (or in its grace), no Out yet.
            on_clock:      !!(counted.length && !lastOut && shiftOn),
            // The Out shown is a break they have not come back from yet.
            on_break:      onBreak,
            punches:       punches.length,
            minutes,
            duration:      minutes == null ? null : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`,
            mail_sent:     punches.filter(p => p.email_status === 'sent').length,
            mail_problem:  punches.filter(p => ['failed', 'pending', 'unmapped'].includes(p.email_status)).length,
            devices:       [...new Set(punches.map(p => p.device_name || p.device_sn).filter(Boolean))],
          },
        };
      };

      const rows = profiles
        .map(p => {
          const punches = byUser.get(p.id) || [];
          const shift1 = resolveShift(p, shiftById, defaultShift);
          const shift2 = (p.shift2_id && shiftById.get(p.shift2_id)) || null;
          const { shift, sh, fields: s } = summarize(punches, shift1, shift2, postedByUser.get(p.id) || null);

          const holiday = holidayFor(p.company);
          const leave   = leaveByUser.get(p.id) || null;
          const leaveType = leave && leave.leave_type_id ? leaveTypeName.get(leave.leave_type_id) : null;

          // Order matters. Someone who actually punched is Present even on a
          // holiday. Otherwise: holiday, then approved leave, then week-off,
          // and only what is left over is a real absence. A day with punches
          // and no Out is 'No check-out' (still on the clock, or overtime
          // nobody closed); a day the shift end closed is Present, flagged
          // auto_logout.
          let status = 'Absent';
          if (punches.length)                    status = s.last_out ? 'Present' : 'No check-out';
          else if (holiday && !holiday.is_optional) status = 'Holiday';
          else if (leave)                        status = leave.day_part === 'full' ? 'On leave' : 'Half day leave';
          else if (holiday)                      status = 'Holiday';
          else if (sh.isWorkingDay === false)    status = 'Week-off';

          return {
            user_id: p.id, full_name: p.full_name, email: p.email, employee_id: p.employee_id || null,
            company: p.company, employee_code: p.employee_code || null,
            holiday_name: holiday ? holiday.name : null,
            leave_type:   leaveType ? leaveType.name : (leave ? 'Leave' : null),
            leave_part:   leave ? leave.day_part : null,
            shift_name:   shift ? shift.name : null,
            shift_window: sh.window,
            shift_assigned: !!(p.shift_id && shiftById.get(p.shift_id)),
            is_working_day: sh.isWorkingDay,
            late_minutes:      punches.length ? sh.lateMinutes : null,
            early_out_minutes: punches.length ? sh.earlyOutMinutes : null,
            is_late:      punches.length ? sh.isLate : false,
            is_early_out: punches.length ? sh.isEarlyOut : false,
            status, ...s,
          };
        })
        .sort((a, b) => {
          const rank = v => v === 'Present' ? 0 : v === 'No check-out' ? 1 : v === 'Absent' ? 2
                         : v === 'On leave' || v === 'Half day leave' ? 3 : 4;
          return rank(a.status) - rank(b.status)
            || String(a.full_name || '').localeCompare(String(b.full_name || ''));
        });

      // A code nobody holds has no shift: its day is only what was punched.
      const unknown = [...orphans.entries()].map(([code, punches]) => ({
        employee_code: code,
        employee_name: punches[0]?.employee_name || null,
        status: 'Unmapped',
        ...summarize(punches).fields,
      }));

      return res.status(200).json({
        date,
        rows,
        unknown,
        holiday: holidays.length ? holidays[0].name : null,
        totals: {
          employees:  rows.length,
          present:    rows.filter(r => r.status === 'Present').length,
          no_checkout: rows.filter(r => r.status === 'No check-out').length,
          absent:     rows.filter(r => r.status === 'Absent').length,
          week_off:   rows.filter(r => r.status === 'Week-off').length,
          on_leave:   rows.filter(r => r.status === 'On leave' || r.status === 'Half day leave').length,
          holiday:    rows.filter(r => r.status === 'Holiday').length,
          late:       rows.filter(r => r.is_late).length,
          early_out:  rows.filter(r => r.is_early_out).length,
          // Days the shift end closed because nobody punched out. They are
          // Present (and counted there), never 'No check-out'.
          auto_logout: rows.filter(r => r.auto_logout).length,
          // The part of no_checkout whose shift is still on.
          on_clock:   rows.filter(r => r.on_clock).length,
          missing_login: rows.filter(r => r.missing_login).length,
          no_shift:   rows.filter(r => !r.shift_assigned).length,
          punches:    logs.length,
          mail_sent:  logs.filter(l => l.email_status === 'sent').length,
          mail_problem: logs.filter(l => ['failed', 'pending', 'unmapped'].includes(l.email_status)).length,
          unmapped_codes: unknown.length,
        },
      });
    }

    // ------------------------------------------------------------------
    // Raw punch feed
    // ------------------------------------------------------------------
    if (action === 'att_logs') {
      const limit = Math.min(Number(body.limit) || 300, 2000);
      const date  = body.date ? String(body.date).slice(0, 10) : null;
      const q = `attendance_logs?select=*&order=log_datetime.desc&limit=${limit}` + (date ? `&log_date=eq.${date}` : '');

      const [profiles, r] = await Promise.all([loadProfiles(), sb(q)]);
      if (!r.ok) return res.status(502).json({ error: 'logs fetch failed', detail: (await r.text()).slice(0, 200) });
      const logs = await r.json();
      const nameById = new Map(profiles.map(p => [p.id, p]));

      return res.status(200).json({
        logs: logs.map(l => {
          const p = l.user_id ? nameById.get(l.user_id) : null;
          const d = new Date(l.log_datetime);
          const t = istParts(d);
          return {
            ...l,
            full_name: p ? p.full_name : (l.employee_name || null),
            employee_id: p ? (p.employee_id || null) : null,
            company:   p ? p.company : null,
            pretty_time: t.prettyTime,
            pretty_date: t.prettyDate,
          };
        }),
      });
    }

    // ------------------------------------------------------------------
    // Mapping queue
    // ------------------------------------------------------------------
    if (action === 'att_unmapped') {
      const [profiles, r] = await Promise.all([
        loadProfiles(),
        sb('attendance_logs?user_id=is.null&select=employee_code,employee_name,log_datetime&order=log_datetime.desc&limit=2000'),
      ]);
      const orphanLogs = r.ok ? await r.json() : [];

      const codes = new Map();
      for (const l of orphanLogs) {
        if (!codes.has(l.employee_code)) {
          codes.set(l.employee_code, { employee_code: l.employee_code, employee_name: l.employee_name, punches: 0, last_seen: l.log_datetime });
        }
        codes.get(l.employee_code).punches++;
      }

      return res.status(200).json({
        unmapped_codes: [...codes.values()],
        // Every profile, not just unbound ones — auto-linking matches on the
        // name the device sends, so an admin must be able to re-point a code
        // that landed on the wrong person.
        free_profiles: profiles
          .map(p => ({ id: p.id, full_name: p.full_name, email: p.email, employee_id: p.employee_id || null, company: p.company, employee_code: p.employee_code || null }))
          .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''))),
        mapped: profiles
          .filter(p => p.employee_code)
          .map(p => ({ id: p.id, full_name: p.full_name, email: p.email, employee_id: p.employee_id || null, employee_code: p.employee_code }))
          .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''))),
      });
    }

    if (action === 'att_map_code' || action === 'att_unmap_code') {
      const userId = String(body.user_id || '');
      if (!userId) return res.status(400).json({ error: 'user_id required' });
      const code = action === 'att_map_code' ? String(body.employee_code || '').trim() : null;
      if (action === 'att_map_code' && !code) return res.status(400).json({ error: 'employee_code required' });

      // The code is unique across profiles. If somebody else holds it (a bad
      // auto-link, or a re-issued device code), release it first so the bind
      // below can't fail on the unique index.
      if (code) {
        await sb(`profiles?employee_code=eq.${encodeURIComponent(code)}&id=neq.${encodeURIComponent(userId)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ employee_code: null }),
        }).catch(() => {});
      }

      const up = await sb(`profiles?id=eq.${encodeURIComponent(userId)}`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ employee_code: code }),
      });
      if (!up.ok) {
        const detail = (await up.text()).slice(0, 250);
        // 23505 = another profile already owns this code.
        return res.status(409).json({ error: 'map failed', detail });
      }

      // Adopt every past punch that was parked as unmapped under this code.
      let adopted = 0;
      if (code) {
        const back = await sb(`attendance_logs?employee_code=eq.${encodeURIComponent(code)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ user_id: userId, email_status: 'skipped', email_error: 'Mapped after the fact — historical punch, not emailed.' }),
        });
        if (back.ok) adopted = (await back.json()).length;
      }

      return res.status(200).json({ success: true, employee_code: code, backfilled_logs: adopted });
    }

    // ------------------------------------------------------------------
    // Resend notifications that never made it out
    // ------------------------------------------------------------------
    if (action === 'att_resend') {
      // The shifts, fail-soft like the daily report's: without them the mail
      // still goes, just without the late / early note.
      const [profiles, shiftList] = await Promise.all([
        loadProfiles(),
        sb('shifts?select=*').then(x => (x.ok ? x.json() : [])).catch(() => []),
      ]);
      const byId = new Map(profiles.map(p => [p.id, p]));
      const shiftById = new Map(shiftList.map(x => [x.id, x]));
      const defaultShift = shiftList.find(x => x.is_default) || null;

      let q;
      if (body.id) {
        q = `attendance_logs?id=eq.${encodeURIComponent(String(body.id))}&select=*`;
      } else {
        // 'skipped' rows (backfills, and repeat taps within two minutes of the
        // punch they repeat) are not pending, so they are never picked up here.
        const date = String(body.date || istToday()).slice(0, 10);
        q = `attendance_logs?log_date=eq.${date}&email_status=in.(failed,pending)&user_id=not.is.null&select=*&order=log_datetime.asc&limit=200`;
      }
      const r = await sb(q);
      if (!r.ok) return res.status(502).json({ error: 'logs fetch failed', detail: (await r.text()).slice(0, 200) });
      const logs = await r.json();

      let sent = 0, failed = 0, skipped = 0;
      const deadlineAt = attStartedAt + RESEND_DEADLINE_MS;

      for (const l of logs) {
        if (Date.now() > deadlineAt) { skipped++; continue; }
        const p = l.user_id ? byId.get(l.user_id) : null;
        if (!p || !p.email) { skipped++; continue; }
        // A repeat tap asked for by id is still the punch it repeats: that one
        // carries the mail.
        if (l.email_status === 'skipped' && /^repeat tap/i.test(String(l.email_error || ''))) { skipped++; continue; }

        // The same mail the punch would have sent at the time: its event
        // (Login / Break out / ...) and the shift note - late only on a Login,
        // early only on a Logout - against the person's shift for that
        // attendance day. The punch stands in for the day's first punch when
        // narrowing a dual shift: for a Login it is the first punch, and for a
        // Logout either reading ends at the same time.
        const when = new Date(l.log_datetime);
        const shift1 = resolveShift(p, shiftById, defaultShift);
        const shift2 = (p.shift2_id && shiftById.get(p.shift2_id)) || null;
        const dayShift = shiftForDay(shift1, shift2, l.log_date || istParts(when).isoDate, when);
        const shiftNote = dayShift ? evaluateShift({
          shift: dayShift,
          firstIn: l.event_type === 'LOGIN' ? when : null,
          lastOut: l.event_type === 'LOGOUT' ? when : null,
          date: when,
        }) : null;
        const { subject, html, text } = buildPunchEmail({
          fullName: p.full_name, direction: l.direction, when,
          // Rows from before events were stored have none; the mail then
          // falls back to the bare direction, as it always did.
          eventType: l.event_type || undefined,
          deviceName: l.device_name, employeeCode: l.employee_code,
          shift: shiftNote,
        });
        const result = await sendMail({ company: p.company, to: p.email, subject, html, text });
        if (result.ok) sent++; else failed++;

        await sb(`attendance_logs?id=eq.${l.id}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            email_status: result.ok ? 'sent' : 'failed',
            email_to: p.email,
            emailed_at: result.ok ? new Date().toISOString() : null,
            email_error: result.ok ? null : `${result.reason}: ${result.detail}`.slice(0, 400),
          }),
        }).catch(() => {});
      }

      return res.status(200).json({ success: true, candidates: logs.length, sent, failed, skipped });
    }

    // ------------------------------------------------------------------
    // The scheduled attendance job: is it running?
    //
    // pg_cron calls /api/attendance-webhook?job=shift_switch every 5 minutes
    // (supabase-attendance-scheduler-migration.sql). That call closes shifts
    // nobody logged out of, posts the dual-shift Logout / Login, and sends
    // again the Bitrix lines that failed. It used to be scheduled with a key
    // pasted into the SQL by hand; left as the placeholder, every call was
    // refused while cron.job_run_details still said 'succeeded'. So this reads
    // what actually happened: the webhook's own note of its last run, pg_net's
    // HTTP responses, and the logouts and switches it posted.
    //
    // Every part is optional - a missing table or function (a migration not
    // run yet) comes back as null, never as a 500 for the whole tab.
    // ------------------------------------------------------------------
    if (action === 'att_scheduler_status') {
      const today = istToday();
      const yesterday = addDaysIso(today, -1);
      const soft = promise => promise.catch(() => null);
      const [schedRes, statusRes, autoRes, switchRes, profiles] = await Promise.all([
        // Never the secret column.
        soft(sb('worksuite_scheduler?id=eq.1&select=last_run_at,last_job,last_ok,last_result')),
        soft(sb('rpc/worksuite_scheduler_status', { method: 'POST', body: '{}' })),
        // select=* so the list still reads before the attempts column exists.
        soft(sb(`attendance_auto_logouts?log_date=in.(${yesterday},${today})&select=*&order=logout_at.desc&limit=200`)),
        soft(sb(`shift_switch_posts?post_date=eq.${today}&select=*&limit=200`)),
        loadProfiles().catch(() => []),
      ]);
      const who = new Map(profiles.map(p => [p.id, p]));
      const person = id => { const p = who.get(id); return { full_name: p ? (p.full_name || p.email) : null, employee_id: p ? (p.employee_id || null) : null }; };
      const rowsOf = async r => (r && r.ok ? r.json().catch(() => null) : null);

      let scheduler = null, migrationNeeded = false;
      if (schedRes && schedRes.ok) {
        const got = await rowsOf(schedRes);
        scheduler = (got && got[0]) || null;
      } else if (schedRes) {
        // 404 / PGRST205 (not in the schema cache) or 42P01: the table is not there.
        const detail = await schedRes.text().catch(() => '');
        migrationNeeded = schedRes.status === 404 || /42P01|PGRST205|does not exist|schema cache/i.test(detail);
      }
      const status = await rowsOf(statusRes);
      const autos = await rowsOf(autoRes);
      const switches = await rowsOf(switchRes);

      return res.status(200).json({
        scheduler: scheduler ? {
          last_run_at: scheduler.last_run_at || null,
          last_job: scheduler.last_job || null,
          last_ok: scheduler.last_ok == null ? null : !!scheduler.last_ok,
          last_result: scheduler.last_result || null,
        } : null,
        status: status && typeof status === 'object' && !Array.isArray(status) ? status : null,
        migration_needed: migrationNeeded,
        auto_logouts: Array.isArray(autos) ? autos.map(a => ({
          user_id: a.user_id, ...person(a.user_id),
          log_date: a.log_date, kind: a.kind, logout_at: a.logout_at, company: a.company || null,
          bitrix_ok: a.bitrix_ok == null ? null : !!a.bitrix_ok,
          attempts: a.attempts == null ? null : Number(a.attempts),
          detail: a.detail || null,
        })) : null,
        switch_posts: Array.isArray(switches) ? switches.map(x => ({
          user_id: x.user_id, ...person(x.user_id),
          post_date: x.post_date, posted_at: x.posted_at || null,
          first_ok: x.first_ok == null ? null : !!x.first_ok,
          second_ok: x.second_ok == null ? null : !!x.second_ok,
          attempts: x.attempts == null ? null : Number(x.attempts),
          detail: x.detail || null,
        })) : null,
        now: new Date().toISOString(),
      });
    }

    // Run the scheduled job now, the way pg_cron would: the deployed webhook,
    // server to server, with the device key, which it has always accepted.
    // Same origin as this request - the deployment the admin is looking at.
    // Marked manual, so it does not count as a heartbeat: a button press must
    // not make a broken scheduler look alive.
    //
    // The job can take a while when there is a backlog - which is when an
    // admin presses this: about 20 s of budget, one more person's 4 s and the
    // shift switch before it. vercel.json gives this function 60 s, so it
    // waits RUN_NOW_WAIT_MS. A run still going after that is not a failure:
    // the webhook's own invocation carries on and posts, so the answer is 202
    // "still running" and the list on the page shows what it did.
    if (action === 'att_scheduler_run') {
      const key = process.env.BIOMETRIC_API_KEY;
      if (!key) return res.status(500).json({ error: 'BIOMETRIC_API_KEY not configured on server.' });
      const origin = requestOrigin(req);
      const stillRunning = () => res.status(202).json({ running: true, message: 'Still running - check the list below in a minute' });
      const timedOut = e => !!e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      const signal = AbortSignal.timeout(RUN_NOW_WAIT_MS);
      let r;
      try {
        r = await fetch(`${origin}/api/attendance-webhook?job=shift_switch&manual=1`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: '{}',
          signal,
        });
      } catch (e) {
        if (timedOut(e)) return stillRunning();
        return res.status(502).json({ error: 'The attendance job could not be reached', detail: String(e && e.message || e).slice(0, 200) });
      }
      let text = '';
      try { text = await r.text(); }
      catch (e) { if (timedOut(e) || signal.aborted) return stillRunning(); }
      let result;
      try { result = JSON.parse(text); } catch { result = { raw: text.slice(0, 300) }; }
      if (!r.ok) {
        return res.status(502).json({ error: `The attendance job answered ${r.status}`,
          detail: (result && (result.error || result.detail)) || text.slice(0, 200), status: r.status });
      }
      return res.status(200).json({ success: true, status: r.status, ...result });
    }

      // ---- Correction requests (supabase-attendance-corrections-migration.sql) ----
      // Employees ask from the attendance page; managers decide there, the
      // console decides here. A decision goes through
      // ws_review_attendance_correction: once only, the device's punch is
      // never edited, and an administrator signed in with their own account
      // cannot decide their own request.
      if (action === 'att_corrections') {
        const status = ['pending', 'approved', 'rejected'].includes(body.status) ? body.status : null;
        const r = await sb('attendance_corrections?select=*&order=created_at.desc&limit=300' + (status ? `&status=eq.${status}` : ''));
        if (!r.ok) {
          const missing = r.status === 404 || /PGRST205|42P01/.test(await r.text());
          return res.status(missing ? 409 : 502).json({ error: missing ? 'Run supabase-attendance-corrections-migration.sql first' : 'Could not load correction requests' });
        }
        const rows = await r.json();
        const logIds = [...new Set(rows.map(c => c.log_id).filter(Boolean))];
        const [profiles, logs] = await Promise.all([
          loadProfiles(),
          logIds.length ? sb(`attendance_logs?id=in.(${logIds.join(',')})&select=id,log_datetime,direction,source,device_name`).then(x => x.ok ? x.json() : []) : [],
        ]);
        const byId = new Map(profiles.map(p => [p.id, p]));
        const logById = new Map(logs.map(l => [l.id, l]));
        return res.status(200).json({
          requests: rows.map(c => {
            const p = byId.get(c.user_id) || {};
            const rv = c.reviewed_by ? byId.get(c.reviewed_by) : null;
            return { ...c, full_name: p.full_name || null, email: p.email || null, employee_id: p.employee_id || null,
                     wrong_punch: c.log_id ? logById.get(c.log_id) || null : null,
                     reviewer: rv ? rv.full_name : c.reviewer_label || null };
          }),
          counts: { pending: rows.filter(c => c.status === 'pending').length },
        });
      }

      if (action === 'att_correction_decide') {
        const id = String(body.id || '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'id required' });
        if (!['approved', 'rejected'].includes(body.status)) return res.status(400).json({ error: 'status must be approved or rejected' });
        if (adminUser) {
          const own = await sb(`attendance_corrections?id=eq.${id}&select=user_id&limit=1`).then(x => x.ok ? x.json() : []);
          if (own[0] && own[0].user_id === adminUser.id) return res.status(403).json({ error: 'Nobody approves their own correction. Ask another administrator.' });
        }
        const out = await rpc('ws_review_attendance_correction', {
          p_id: id, p_approve: body.status === 'approved',
          p_note: body.note ? String(body.note).slice(0, 500) : null,
          p_reviewer_label: adminUser ? `Admin console (${adminUser.name})` : 'Admin console (password)',
        }, { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch });
        if (!out.ok) {
          if (out.missing) return res.status(409).json({ error: 'Run supabase-attendance-corrections-migration.sql first' });
          const msg = out.error || 'The decision failed';
          return res.status(/already|no longer|No such/.test(msg) ? 409 : 502).json({ error: msg });
        }
        return res.status(200).json({ success: true, request: out.data });
      }

      // ---- Delivery retries (supabase-delivery-queue-migration.sql) ----
      // The queue of emails and group lines that did not go out the first
      // time. Send again goes through ws_delivery_retry: only a failed or
      // given-up job, never one that was delivered.
      if (action === 'att_deliveries') {
        const status = body.status === 'problems' || !body.status ? 'in.(failed,dead)'
          : ['pending', 'sending', 'sent', 'failed', 'dead'].includes(body.status) ? `eq.${body.status}` : null;
        if (!status) return res.status(400).json({ error: 'bad status' });
        const db = { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch };
        const [r, counts] = await Promise.all([
          sb(`delivery_jobs?select=id,idempotency_key,channel,kind,company,source_table,source_id,status,attempts,max_attempts,next_attempt_at,expires_at,last_error,last_attempt_at,sent_at,created_at,payload->>to,payload->>message&status=${status}&order=updated_at.desc&limit=200`),
          rpc('ws_delivery_counts', {}, db),
        ]);
        if (!r.ok) {
          const missing = r.status === 404 || /PGRST205|42P01/.test(await r.text());
          return res.status(missing ? 409 : 502).json({ error: missing ? 'Run supabase-delivery-queue-migration.sql first' : 'Could not load the delivery queue' });
        }
        const jobs = await r.json();
        // Who a punch's message was about, from the punch.
        const logIds = [...new Set(jobs.filter(j => j.source_table === 'attendance_logs' && /^\d+$/.test(String(j.source_id))).map(j => j.source_id))];
        const logs = logIds.length ? await sb(`attendance_logs?id=in.(${logIds.join(',')})&select=id,user_id,log_datetime,direction,event_type`).then(x => x.ok ? x.json() : []) : [];
        const profiles = logs.length || jobs.some(j => j.source_table === 'profiles') ? await loadProfiles() : [];
        const byId = new Map(profiles.map(p => [p.id, p])), logById = new Map(logs.map(l => [String(l.id), l]));
        return res.status(200).json({
          counts: counts.ok ? counts.data : {},
          jobs: jobs.map(j => {
            const l = j.source_table === 'attendance_logs' ? logById.get(String(j.source_id)) : null;
            const p = l ? byId.get(l.user_id) : j.source_table === 'profiles' ? byId.get(j.source_id) : null;
            return { ...j, full_name: p ? p.full_name : null, employee_id: p ? p.employee_id || null : null,
                     punch_at: l ? l.log_datetime : null, punch: l ? (l.event_type || l.direction) : null };
          }),
        });
      }

      if (action === 'att_delivery_retry') {
        const id = String(body.id || '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'id required' });
        const out = await rpc('ws_delivery_retry', { p_id: id }, { url: SUPABASE_URL, key: SERVICE_KEY, request: fetch });
        if (!out.ok) {
          if (out.missing) return res.status(409).json({ error: 'Run supabase-delivery-queue-migration.sql first' });
          const msg = out.error || 'Could not queue it again';
          return res.status(/Already|No such/.test(msg) ? 409 : 502).json({ error: msg });
        }
        return res.status(200).json({ success: true, job: out.data });
      }

      if (action === 'att_selfies') {
        const date   = body.date ? String(body.date).slice(0, 10) : null;
        const status = ['pending', 'approved', 'flagged'].includes(body.status) ? body.status : null;
        const q = `attendance_logs?source=eq.selfie&select=*&order=log_datetime.desc&limit=300`
                + (date ? `&log_date=eq.${date}` : '')
                + (status ? `&review_status=eq.${status}` : '');

        const [profiles, r] = await Promise.all([loadProfiles(), sb(q)]);
        if (!r.ok) return res.status(502).json({ error: 'selfies fetch failed', detail: (await r.text()).slice(0, 200) });
        const logs = await r.json();
        const byId = new Map(profiles.map(p => [p.id, p]));

        // The bucket is private, so hand the admin UI short-lived signed URLs
        // rather than making the photos publicly readable.
        const paths = [...new Set(logs.map(l => l.selfie_path).filter(Boolean))];
        const signed = new Map();
        if (paths.length) {
          try {
            const sg = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/selfies`, {
              method: 'POST', headers: AH,
              body: JSON.stringify({ expiresIn: 3600, paths }),
            });
            if (sg.ok) {
              for (const row of await sg.json()) {
                if (row.path && row.signedURL) signed.set(row.path, `${SUPABASE_URL}/storage/v1${row.signedURL}`);
              }
            } else {
              console.error('[selfies] sign failed', (await sg.text()).slice(0, 200));
            }
            // Log rather than swallow: a silent catch here previously hid a
            // ReferenceError and every photo just quietly failed to appear.
          } catch (e) { console.error('[selfies] sign threw', e && e.message); }
        }

        return res.status(200).json({
          selfies: logs.map(l => {
            const p = l.user_id ? byId.get(l.user_id) : null;
            const d = new Date(l.log_datetime);
            const t = istParts(d);
            return {
              id: l.id,
              full_name: p ? p.full_name : (l.employee_name || null),
              employee_id: p ? (p.employee_id || null) : null,
              email: p ? p.email : null,
              company: p ? p.company : null,
              event_type: l.event_type,
              direction: l.direction,
              log_date: l.log_date,
              pretty_time: t.prettyTime,
              pretty_date: t.prettyDate,
              latitude: l.latitude,
              longitude: l.longitude,
              accuracy_m: l.accuracy_m,
              location_address: l.location_address || null,
              map_url: (l.latitude != null && l.longitude != null)
                ? `https://www.google.com/maps?q=${l.latitude},${l.longitude}` : null,
              review_status: l.review_status || 'pending',
              review_note: l.review_note || null,
              email_status: l.email_status,
              brightness: l.raw && l.raw.brightness != null ? l.raw.brightness : null,
              face_detected: l.raw && l.raw.face_detected != null ? l.raw.face_detected : null,
              photo_url: signed.get(l.selfie_path) || null,
            };
          }),
          counts: {
            total:    logs.length,
            pending:  logs.filter(l => (l.review_status || 'pending') === 'pending').length,
            approved: logs.filter(l => l.review_status === 'approved').length,
            flagged:  logs.filter(l => l.review_status === 'flagged').length,
          },
        });
      }

      if (action === 'att_review') {
        const id = String(body.id || '');
        const status = body.review_status;
        if (!id) return res.status(400).json({ error: 'id required' });
        if (!['pending', 'approved', 'flagged'].includes(status)) {
          return res.status(400).json({ error: 'review_status must be pending, approved or flagged' });
        }
        const r = await sb(`attendance_logs?id=eq.${encodeURIComponent(id)}&source=eq.selfie`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            review_status: status,
            review_note: body.review_note ? String(body.review_note).slice(0, 300) : null,
            reviewed_at: new Date().toISOString(),
          }),
        });
        if (!r.ok) return res.status(502).json({ error: 'review failed', detail: (await r.text()).slice(0, 200) });
        return res.status(200).json({ success: true, updated: (await r.json()).length });
      }

      return res.status(400).json({ error: 'Unknown attendance action' });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Unknown error' });
  }
};

/**
 * The WorkSuite account behind `Authorization: Bearer <access token>`, when its
 * workspace role is admin and it is active: { id, name }, else null. Cached
 * per warm function for a minute, so a page of admin calls asks Supabase once.
 */
const ADMIN_CACHE = new Map();
async function workspaceAdmin(req, SUPABASE_URL, SERVICE_KEY) {
  const token = bearer(req);
  if (!token || !SUPABASE_URL || !SERVICE_KEY) return null;
  const hit = ADMIN_CACHE.get(token);
  if (hit && hit.until > Date.now()) return hit.admin;
  let admin = null;
  try {
    // Held to the session gate's rules: live session, second step done, active account.
    const user = await sessionUser(req, process.env, fetch);
    if (user) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=full_name,app_role,status&limit=1`,
        { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
      const [p] = r.ok ? await r.json() : [];
      if (p && p.app_role === 'admin' && (p.status || 'active') === 'active') admin = { id: user.id, name: p.full_name || user.email };
    }
  } catch { admin = null; }
  if (ADMIN_CACHE.size > 200) ADMIN_CACHE.clear();
  ADMIN_CACHE.set(token, { admin, until: Date.now() + 60_000 });
  return admin;
}
