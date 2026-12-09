// The aptitude tests (lib/ai-assessment.js and /api/quiz's assessment, check
// and grade modes), with Supabase stubbed: answers stay sealed until grading,
// a token cannot be read, altered, reused by someone else or used after it
// expires, practice answers are revealed one at a time and never saved, and
// the server - not the browser - scores, ranks and saves exams.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/ai-assessment');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TOKENS = { 'tok-me': ME, 'tok-other': OTHER };

Object.assign(process.env, { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', ASSESSMENT_SECRET: 'secret-test' });
delete process.env.GROQ_API_KEY;

// quiz_results as the server sees it: the unique index on details->>'jti'.
let saved = [];
// Earlier attempts by other people, returned by the percentile query.
let others = [];
let lastQuery = '';
global.fetch = async (url, init = {}) => {
  const u = new URL(String(url));
  if (u.pathname === '/auth/v1/user') {
    const id = TOKENS[String(init.headers.Authorization || init.headers.authorization || '').replace('Bearer ', '')];
    return id ? new Response(JSON.stringify({ id, email: 'me@nova.test', user_metadata: { full_name: 'Maya Manager' } })) : new Response('{}', { status: 401 });
  }
  if (u.pathname === '/rest/v1/profiles') return new Response(JSON.stringify([{ status: 'active' }]));
  if (u.pathname === '/rest/v1/quiz_results' && init.method === 'POST') {
    const row = JSON.parse(init.body);
    if (saved.some(r => r.details.jti === row.details.jti)) return new Response('{"code":"23505","message":"duplicate key value violates unique constraint"}', { status: 409 });
    saved.push(row);
    return new Response(null, { status: 201 });
  }
  if (u.pathname === '/rest/v1/quiz_results') { lastQuery = decodeURIComponent(u.search); return new Response(JSON.stringify(others)); }
  if (u.hostname === 'api.groq.com') throw new Error('the aptitude tests must not call the AI');
  throw new Error('unexpected fetch ' + url);
};
const handler = require('../api/quiz.js');

function call(body, token = 'tok-me') {
  return new Promise(resolve => {
    const res = {
      code: 200, headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { resolve({ code: this.code, body: b }); return this; },
      end() { resolve({ code: this.code, body: null }); return this; },
    };
    handler({ method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body }, res);
  });
}
/** The answers inside a token, for choosing right and wrong picks in a test. */
const answersOf = token => A.unseal(token, 'secret-test').answers;

test('setup: unknown tests and modes fall back to the mixed exam', () => {
  assert.deepEqual(A.normaliseSetup({}), { test: 'mixed', mode: 'exam' });
  assert.deepEqual(A.normaliseSetup({ test: 'verbal', run: 'practice' }), { test: 'verbal', mode: 'practice' });
  assert.deepEqual(A.normaliseSetup({ test: '__proto__', run: 'cheat' }), { test: 'mixed', mode: 'exam' });
});

test('the catalogue: the mixed test is 15 questions in 12 minutes, like the standard format', () => {
  const sizes = k => A.plan({ test: k, mode: 'exam' }).map(s => s.n);
  assert.deepEqual(sizes('mixed'), [4, 4, 4, 3]);
  assert.equal(A.TESTS.mixed.minutes, 12);
  for (const k of Object.keys(A.TESTS)) {
    const p = A.plan({ test: k, mode: 'exam' });
    assert.ok(p.every(s => s.topics.length && s.n > 0), k);
  }
  assert.equal(sizes('full').reduce((a, b) => a + b), 30);
});

test('each section gets harder: easy, then medium, then hard', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => A.levelAt(i, 6)), ['entry', 'entry', 'mid', 'mid', 'senior', 'senior']);
  const qs = A.buildSection({ key: 'numerical', n: 9, topics: A.POOLS.numerical });
  assert.equal(qs.length, 9);
  assert.equal(new Set(qs.map(q => q.q)).size, 9, 'no question repeated');
  assert.deepEqual(qs.map(q => q.level), ['entry', 'entry', 'entry', 'mid', 'mid', 'mid', 'senior', 'senior', 'senior']);
});

test('variety: no format twice in a test while others are left, and retakes steer away from recent formats', () => {
  const B = require('../lib/aptitude-bank');
  for (const k of Object.keys(A.TESTS)) {
    const qs = A.buildTest({ test: k, mode: 'exam' }, [], B.rngFrom(k.length * 7919)).flatMap(s => s.questions);
    const formats = qs.map(q => q.format);
    // A format repeats only once every format of its topic at that level has been used.
    formats.forEach((f, i) => {
      if (formats.indexOf(f) === i) return;
      const q = qs[i];
      const avail = B.formatsOf(q.topic, q.level).map(x => q.topic + '.' + x.id);
      assert.ok(avail.every(x => formats.slice(0, i).includes(x)), `${k}: ${f} repeated while others were left`);
    });
  }
  // A retake reuses a format only when its topic has no format left that neither test has asked yet.
  for (const k of Object.keys(A.TESTS)) {
    const first = A.buildTest({ test: k, mode: 'exam' }, [], B.rngFrom(11)).flatMap(s => s.questions.map(q => q.format));
    const second = A.buildTest({ test: k, mode: 'exam' }, first, B.rngFrom(12)).flatMap(s => s.questions);
    second.forEach((q, i) => {
      if (!first.includes(q.format)) return;
      const asked = first.concat(second.slice(0, i).map(x => x.format));
      const unseen = B.formatsOf(q.topic, q.level).map(x => q.topic + '.' + x.id).filter(x => !asked.includes(x));
      assert.deepEqual(unseen, [], `${k}: the retake asked ${q.format} again while ${unseen.join(', ')} was unseen`);
    });
    const fresh = second.filter(q => !first.includes(q.format)).length;
    if (k === 'numerical' || k === 'logical') assert.ok(fresh >= second.length - 2, `${k}: only ${fresh} of ${second.length} formats were new`);
  }
  assert.deepEqual(A.normaliseRecent({ recent: ['percent.successive', 'x', 42, '__proto__', 'percent.successive', 'series.wrong-term', 'a.' + 'b'.repeat(60)] }), ['percent.successive', 'series.wrong-term']);
  assert.deepEqual(A.normaliseRecent({ recent: 'percent.of' }), []);
  assert.equal(A.normaliseRecent({ recent: Array.from({ length: 900 }, (_, i) => 'series.f' + i) }).length, 300);
});

test('the data interpretation test is all tables and charts, then quick calculation', () => {
  const B = require('../lib/aptitude-bank');
  const [charts, calc] = A.buildTest({ test: 'data', mode: 'exam' }, [], B.rngFrom(21));
  assert.equal(charts.questions.length, 7);
  assert.ok(charts.questions.every(q => q.topic === 'data'));
  assert.ok(new Set(charts.questions.map(q => q.format)).size >= 6, 'seven chart questions in at least six formats');
  assert.equal(calc.questions.length, 3);
});

test('the reading comprehension test: passages, then arguments, and no passage shown twice', () => {
  const B = require('../lib/aptitude-bank');
  for (let seed = 1; seed <= 40; seed++) {
    const [read, argue] = A.buildTest({ test: 'comprehension', mode: 'exam' }, [], B.rngFrom(seed));
    assert.equal(read.questions.length, 7);
    assert.equal(argue.questions.length, 5);
    assert.ok(read.questions.every(q => q.topic === 'comprehension') && argue.questions.every(q => q.topic === 'inference'));
    assert.ok(new Set(read.questions.map(q => q.format)).size === 7, 'seven passage questions in seven formats');
    assert.ok(new Set(argue.questions.map(q => q.format)).size === 4, 'the arguments section asks all four kinds');
    const passages = [...read.questions, ...argue.questions].map(B.passageOf);
    assert.ok(passages.every(Boolean));
    assert.equal(new Set(passages).size, passages.length, `seed ${seed}: a passage was shown twice`);
  }
  assert.equal(A.TESTS.comprehension.minutes, 15);
  assert.ok(A.POOLS.verbal.includes('inference'));
});

test('the sealed token hides the answers and rejects tampering and the wrong key', () => {
  const t = A.seal({ answers: [1, 2, 3] }, 'k1');
  assert.ok(!/answers|\[1,2,3\]/.test(Buffer.from(t.split('.')[2], 'base64url').toString('latin1')));
  assert.deepEqual(A.unseal(t, 'k1'), { answers: [1, 2, 3] });
  assert.equal(A.unseal(t, 'k2'), null);
  const parts = t.split('.');
  const body = Buffer.from(parts[2], 'base64url'); body[0] ^= 1;
  assert.equal(A.unseal([parts[0], parts[1], body.toString('base64url')].join('.'), 'k1'), null);
  assert.equal(A.unseal('nope', 'k1'), null);
});

test('scoring is per section and per topic and ignores invalid picks', () => {
  const sealed = { answers: [0, 1, 2, 3, 0], ex: ['a', 'b', 'c', 'd', 'e'], topics: ['percent', 'percent', 'series', 'series', 'data'],
    sections: [{ key: 's1', name: 'One', n: 2 }, { key: 's2', name: 'Two', n: 3 }] };
  const s = A.scoreChoices(sealed, [0, 1, 7, null, 0]);
  assert.deepEqual(s.sections.map(x => [x.right, x.total]), [[2, 2], [1, 3]]);
  assert.deepEqual(s.topics.map(x => [x.key, x.right, x.total, x.pct]), [['percent', 2, 2, 100], ['series', 0, 2, 0], ['data', 1, 1, 100]]);
  assert.deepEqual([s.right, s.answered, s.pct], [3, 3, 60]);
  assert.equal(s.review[2].pick, null);
  assert.equal(A.band(86).key, 'expert');
  assert.equal(A.band(39).key, 'foundation');
});

test('scoring accepts a fifth option ("None of these") and nothing beyond it', () => {
  const sealed = { sections: [{ key: 'numerical', name: 'Numerical', n: 3 }], answers: [4, 4, 0], ex: ['', '', ''], topics: ['percent', 'percent', 'ratio'] };
  const s = A.scoreChoices(sealed, [4, 5, 0]);
  assert.deepEqual(s.review.map(r => [r.pick, r.right]), [[4, true], [null, false], [0, true]]);
});

test('the percentile counts the share who scored lower, ties as half', () => {
  assert.equal(A.percentile([], 80), null);
  assert.deepEqual(A.percentile([40, 60, 80, 100], 80), { percentile: 63, takers: 4 });
  assert.deepEqual(A.percentile([10, 20], 90), { percentile: 100, takers: 2 });
  assert.deepEqual(A.percentile([90, 95], 10), { percentile: 0, takers: 2 });
});

test('the report names strengths and weak topics, with a tip for each weak topic', () => {
  const r = A.writeReport({ right: 6, total: 10, answered: 9, pct: 60, review: [],
    sections: [{ key: 'a', name: 'Numerical reasoning', right: 4, total: 4, pct: 100 }, { key: 'b', name: 'Logical reasoning', right: 2, total: 6, pct: 33 }],
    topics: [{ key: 'percent', name: 'Percentages', right: 4, total: 4, pct: 100 }, { key: 'syllogism', name: 'Syllogisms', right: 0, total: 3, pct: 0 }, { key: 'series', name: 'Number series', right: 2, total: 3, pct: 67 }] },
  { percentile: 70, takers: 12 });
  assert.match(r.summary, /6 of 10/);
  assert.match(r.summary, /left 1 unanswered/);
  assert.match(r.summary, /better than 70% of the 12 other attempts/);
  assert.match(r.strengths[0], /Numerical reasoning/);
  assert.deepEqual(r.focus, ['Syllogisms: 0 of 3']);
  assert.match(r.plan[0], /^Syllogisms/);
  assert.match(r.plan[1], /^Pace/);
});

test('assessment: signed in only; built instantly with no AI; answers stay sealed', async () => {
  assert.equal((await call({ mode: 'assessment' }, null)).code, 401);
  const r = await call({ mode: 'assessment', test: 'mixed' });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body.sections.map(s => [s.key, s.count]), [['numerical', 4], ['verbal', 4], ['logical', 4], ['abstract', 3]]);
  assert.equal(r.body.questions.length, 15);
  assert.deepEqual([r.body.setup.minutes, r.body.setup.name, r.body.setup.mode], [12, 'Mixed aptitude test', 'exam']);
  for (const q of r.body.questions) { assert.equal(q.correct, undefined); assert.equal(q.ex, undefined); assert.ok(q.options.length >= 3); }
  assert.ok(r.body.questions.filter(q => q.section === 'abstract').every(q => q.fig && q.fig.opts.length === 4), 'non-verbal questions carry their figures');
  assert.ok(r.body.questions.every(q => /^[a-z]+\.[a-z0-9-]+$/.test(q.format)), 'each question names its format');
  const again = await call({ mode: 'assessment', test: 'numerical', recent: r.body.questions.map(q => q.format) });
  assert.equal(again.code, 200);
});

test('check: practice reveals one answer at a time; an exam never does', async () => {
  const p = (await call({ mode: 'assessment', test: 'logical', run: 'practice' })).body;
  assert.equal(p.setup.minutes, 0, 'practice is untimed');
  const ans = answersOf(p.token);
  const c = await call({ mode: 'check', token: p.token, index: 2, pick: ans[2] });
  assert.equal(c.code, 200);
  assert.deepEqual([c.body.correct, c.body.right], [ans[2], true]);
  assert.ok(c.body.ex.length > 5);
  assert.equal((await call({ mode: 'check', token: p.token, index: 99, pick: 0 })).code, 400);
  const e = (await call({ mode: 'assessment', test: 'logical' })).body;
  assert.equal((await call({ mode: 'check', token: e.token, index: 0, pick: 0 })).code, 403);
});

test('grade: the server scores, ranks against others on the same test, saves, and reveals', async () => {
  const t = (await call({ mode: 'assessment', test: 'numerical' })).body;
  const ans = answersOf(t.token);
  const choices = ans.map((a, i) => (i < 9 ? a : null)); // 9 of 12 right, 3 left blank
  saved = [];
  others = [{ accuracy: 50, user_id: OTHER }, { accuracy: 90, user_id: OTHER }, { accuracy: 75, user_id: OTHER }, { accuracy: 100, user_id: ME }];
  const r = await call({ mode: 'grade', token: t.token, choices, time_sec: 999999, away: 2, auto: false });
  assert.equal(r.code, 200);
  assert.deepEqual([r.body.right, r.body.answered, r.body.total, r.body.pct], [9, 9, 12, 75]);
  assert.match(lastQuery, /details->>test=eq\.numerical/);
  assert.deepEqual(r.body.rank, { percentile: 50, takers: 3 }, 'my own earlier attempts are not in the comparison');
  assert.match(r.body.report.summary, /better than 50% of the 3 other attempts/);
  assert.equal(r.body.review[0].correct, ans[0]);
  assert.ok(r.body.review[0].ex);

  assert.equal(r.body.saved, true);
  assert.equal(saved.length, 1);
  const row = saved[0];
  assert.deepEqual([row.user_id, row.category, row.ai_topic, row.ai_generated], [ME, 'ai-assessment', 'Numerical reasoning', false]);
  assert.deepEqual([row.score, row.total, row.accuracy], [9, 12, 75]);
  assert.equal(row.violations, 2);
  assert.ok(row.time_sec < 60, 'time taken is capped at the time since the test was issued');
  assert.deepEqual([row.details.test, row.details.percentile, row.details.sections.length], ['numerical', 50, 4]);
  assert.ok(row.details.topics.length >= 4);

  // The answers are out now: the same test cannot be graded again.
  assert.equal((await call({ mode: 'grade', token: t.token, choices })).code, 409);
  assert.equal(saved.length, 1);
});

test('grade: practice is scored but never saved or ranked', async () => {
  const p = (await call({ mode: 'assessment', test: 'abstract', run: 'practice' })).body;
  saved = []; others = [{ accuracy: 10, user_id: OTHER }];
  const r = await call({ mode: 'grade', token: p.token, choices: answersOf(p.token) });
  assert.equal(r.code, 200);
  assert.deepEqual([r.body.pct, r.body.practice, r.body.saved, r.body.rank], [100, true, false, null]);
  assert.equal(saved.length, 0);
});

test('grade: someone else\'s token, an altered one, an old-format one and an expired one are refused', async () => {
  const t = (await call({ mode: 'assessment' })).body;
  assert.equal((await call({ mode: 'grade', token: t.token, choices: [] }, 'tok-other')).code, 403);
  assert.equal((await call({ mode: 'grade', token: t.token.slice(0, -3) + 'AAA', choices: [] })).code, 400);
  const old = A.seal({ v: 1, uid: ME, exp: Date.now() + 1e6, answers: [], ex: [], sections: [], setup: {} }, 'secret-test');
  assert.equal((await call({ mode: 'grade', token: old, choices: [] })).code, 400);
  const expired = A.seal({ v: 2, uid: ME, exp: Date.now() - 1, answers: [], ex: [], sections: [], setup: {} }, 'secret-test');
  assert.equal((await call({ mode: 'grade', token: expired, choices: [] })).code, 410);
});
