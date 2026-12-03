// The AI skills assessment (lib/ai-assessment.js and /api/quiz's assessment
// and grade modes), with Supabase Auth and Groq stubbed: the answers stay
// sealed until grading, a token cannot be read, altered, reused by someone
// else or used after it expires, and the server - not the browser - scores.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../lib/ai-assessment');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TOKENS = { 'tok-me': ME, 'tok-other': OTHER };

Object.assign(process.env, { SUPABASE_URL: 'https://sb.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service', GROQ_API_KEY: 'groq-test', ASSESSMENT_SECRET: 'secret-test' });

// quiz_results as the server sees it: the unique index on details->>'jti'.
let saved = [];

// Groq: each section prompt gets questions whose correct option is always index 1.
let groqCalls = 0;
let gradeReply = null;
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
  if (u.hostname === 'api.groq.com' && u.pathname.endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'llama-3.3-70b-versatile' }] }));
  if (u.hostname === 'api.groq.com') {
    groqCalls++;
    const prompt = JSON.parse(init.body).messages[1].content;
    let content;
    if (/written-response task/.test(prompt)) content = { title: 'Reply to an upset customer', scenario: 'A customer received a damaged order for the second time and is angry.', ask: 'Write the email you would send them.', rubric: ['Apologises', 'Gives a concrete fix', 'Professional tone'] };
    else if (/<<<ANSWER/.test(prompt)) content = gradeReply;
    else {
      const n = Number(/Write (\d+) multiple-choice/.exec(prompt)[1]);
      const sec = /"(.+?)" section/.exec(prompt)[1];
      content = { questions: Array.from({ length: n }, (_, i) => ({ q: `${sec} question ${i + 1}?`, options: ['w', 'right', 'x', 'y'], correct: 1, ex: 'Because.', skill: 'skill' })) };
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }));
  }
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

test('setup is normalised: unknown levels and lengths fall back, text is trimmed and capped', () => {
  const s = A.normaliseSetup({ role: '  Sales\n\nexecutive  ' + 'x'.repeat(200), level: 'wizard', length: 'forever', focus: 'CRM' });
  assert.equal(s.level, 'mid');
  assert.equal(s.length, 'standard');
  assert.ok(s.role.startsWith('Sales executive'));
  assert.ok(s.role.length <= 80);
  assert.equal(A.normaliseSetup({}).role, 'General office professional');
});

test('only well-formed, distinct questions survive validation', () => {
  const ok = { q: 'What is 10% of 50?', options: ['5', '10', '15', '20'], correct: 0, ex: '50 x 0.1', skill: 'percent' };
  const got = A.validQuestions({ questions: [
    ok, { ...ok }, // duplicate
    { ...ok, q: 'Three options?', options: ['a', 'b', 'c'] },
    { ...ok, q: 'Correct out of range?', correct: 4 },
    { ...ok, q: 'Repeated options?', options: ['a', 'a', 'b', 'c'] },
    { ...ok, q: 'Blank option?', options: ['a', ' ', 'b', 'c'] },
    { ...ok, q: 'A fine second question?', correct: '2' },
  ] }, 'aptitude');
  assert.deepEqual(got.map(q => q.q), ['What is 10% of 50?', 'A fine second question?']);
  assert.equal(got[1].correct, 2);
  assert.equal(got[0].section, 'aptitude');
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

test('scoring is per section, ignores invalid picks, and weights writing at 20%', () => {
  const sealed = { answers: [0, 1, 2, 3, 0], ex: ['a', 'b', 'c', 'd', 'e'], sections: [{ key: 's1', name: 'One', n: 2 }, { key: 's2', name: 'Two', n: 3 }] };
  const s = A.scoreChoices(sealed, [0, 1, 7, null, 0]);
  assert.deepEqual(s.sections.map(x => [x.right, x.total]), [[2, 2], [1, 3]]);
  assert.equal(s.right, 3);
  assert.equal(s.pct, 60);
  assert.equal(s.review[2].pick, null);
  assert.equal(A.overall(60, 10, true), 68);
  assert.equal(A.overall(60, 0, false), 60);
  assert.equal(A.band(86).key, 'expert');
  assert.equal(A.band(39).key, 'foundation');
});

test('a grade with no written answer scores the writing 0 whatever the model says', () => {
  const g = A.validGrade({ writing: { score: 9, feedback: 'x' }, report: { summary: 'ok' } }, true, '   ');
  assert.equal(g.writing.score, 0);
  assert.equal(A.validGrade({ report: {} }, false, ''), null);
});

test('assessment: signed-in only; questions arrive without their answers', async () => {
  assert.equal((await call({ mode: 'assessment' }, null)).code, 401);
  groqCalls = 0;
  const r = await call({ mode: 'assessment', role: 'Sales executive', level: 'entry', length: 'quick' });
  assert.equal(r.code, 200);
  assert.equal(groqCalls, 6, 'five sections and the written task, in parallel');
  assert.equal(r.body.sections.length, 5);
  assert.equal(r.body.questions.length, 15);
  assert.equal(r.body.setup.minutes, 15);
  assert.ok(r.body.writing && r.body.writing.ask);
  for (const q of r.body.questions) { assert.equal(q.correct, undefined); assert.equal(q.ex, undefined); }
  assert.ok(!('rubric' in r.body.writing));
  assert.ok(!JSON.stringify(r.body).includes('Because.'));
});

test('grade: the server scores, marks the writing and reveals the answers', async () => {
  const t = (await call({ mode: 'assessment', role: 'Support', length: 'quick' })).body;
  gradeReply = { writing: { score: 8, feedback: 'Clear and specific.', strengths: ['Apology'], improvements: ['Shorter'] },
    report: { headline: 'Solid all-rounder', summary: 'Good aptitude.', strengths: ['Numbers'], focus: ['Reasoning'], plan: ['Practice'] } };
  const choices = t.questions.map((q, i) => (i < 10 ? 1 : 0)); // 10 of 15 right
  saved = [];
  const r = await call({ mode: 'grade', token: t.token, choices, answer: 'Dear customer, I am sorry...', time_sec: 999999, away: 2, auto: false });
  assert.equal(r.code, 200);
  assert.equal(r.body.right, 10);
  assert.equal(r.body.mcqPct, 67);
  assert.equal(r.body.writing.score, 8);
  assert.equal(r.body.overall, Math.round(67 * 0.8 + 80 * 0.2));
  assert.equal(r.body.review[0].correct, 1);
  assert.equal(r.body.review[0].ex, 'Because.');
  assert.deepEqual(r.body.task.rubric, ['Apologises', 'Gives a concrete fix', 'Professional tone']);

  // Saved by the server, with the scores it worked out.
  assert.equal(r.body.saved, true);
  assert.equal(saved.length, 1);
  const row = saved[0];
  assert.equal(row.user_id, ME);
  assert.equal(row.category, 'ai-assessment');
  assert.equal(row.full_name, 'Maya Manager');
  assert.deepEqual([row.score, row.total, row.accuracy], [10, 15, r.body.overall]);
  assert.equal(row.violations, 2);
  assert.ok(row.time_sec < 60, 'time taken is capped at the time since the test was issued');
  assert.equal(row.details.sections.length, 5);
  assert.equal(row.details.writing.score, 8);
  assert.equal(row.details.band, r.body.band.key);
  assert.ok(row.details.jti);

  // The answers are out now: the same test cannot be graded again.
  const again = await call({ mode: 'grade', token: t.token, choices: t.questions.map(() => 1), answer: 'x' });
  assert.equal(again.code, 409);
  assert.equal(saved.length, 1);
});

test('grade: someone else\'s token, an altered one and a failed report are handled', async () => {
  const t = (await call({ mode: 'assessment', role: 'Support', length: 'quick' })).body;
  assert.equal((await call({ mode: 'grade', token: t.token, choices: [] }, 'tok-other')).code, 403);
  assert.equal((await call({ mode: 'grade', token: t.token.slice(0, -3) + 'AAA', choices: [] })).code, 400);
  gradeReply = { nonsense: true };
  const r = await call({ mode: 'grade', token: t.token, choices: t.questions.map(() => 1), answer: 'x' });
  assert.equal(r.code, 200, 'the scores stand without the AI report');
  assert.equal(r.body.report, null);
  assert.equal(r.body.writing, null);
  assert.equal(r.body.overall, 100, 'without a marked answer, the multiple choice is the whole score');
});

test('grade: an expired token is refused', async () => {
  const sealed = A.seal({ v: 1, uid: ME, exp: Date.now() - 1, answers: [], ex: [], sections: [], setup: {} }, 'secret-test');
  assert.equal((await call({ mode: 'grade', token: sealed, choices: [] })).code, 410);
});
