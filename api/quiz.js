// The AI quiz generator and the aptitude tests (one function: the Hobby plan
// allows 12, see README).
//   POST { topic, difficulty }                 -> { questions: [...] }  10 fresh MCQs (/mcqquiz), AI
//   POST { mode: 'assessment', test, run, recent } -> an aptitude test (run: exam|practice) (/aitest);
//                                                 recent: question formats seen lately, to avoid
//   POST { mode: 'check', token, index, pick } -> one answer, practice mode only
//   POST { mode: 'grade', token, choices }     -> scores, percentile, report, answers
// The aptitude tests need no AI: lib/ai-assessment.js and lib/aptitude-bank.js.
const { readJson, sessionUser } = require('../lib/request-auth');
const A = require('../lib/ai-assessment');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  // Signed-in employees only: results are saved against the person, and the
  // Groq key behind the quiz generator is ours and has a quota.
  const user = await sessionUser(req);
  if (!user) return res.status(401).json({ error: 'not_signed_in', message: 'Sign in to take a test.' });

  const apiKey = process.env.GROQ_API_KEY || process.env.GROQ_API || process.env.GROQ_KEY || '';
  const body = readJson(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON' });
  // The aptitude tests need only the sealing secret; the AI quiz needs Groq.
  const test = ['assessment', 'check', 'grade'].includes(body.mode);
  if (test ? !assessmentSecret(apiKey) : !apiKey) {
    return res.status(503).json({
      error: 'not_configured',
      message: test ? 'ASSESSMENT_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is missing on the server.' : 'GROQ_API_KEY is missing on the server.'
    });
  }
  if (body.mode === 'assessment') return assessment(res, body, user, apiKey);
  if (body.mode === 'check') return check(res, body, user, apiKey);
  if (body.mode === 'grade') return grade(res, body, user, apiKey);
  return quiz(res, body, apiKey);
};

async function quiz(res, body, apiKey) {
  const topic = String(body.topic || 'general knowledge').slice(0, 200).trim() || 'general knowledge';
  const requested = String(body.difficulty || 'mixed').toLowerCase();
  const difficulty = ['easy', 'medium', 'hard', 'mixed'].includes(requested) ? requested : 'mixed';
  const count = 10;

  const systemPrompt = 'You are a quiz question generator. You always respond with valid JSON only, no markdown fences, no preamble, no commentary. You use only common English words and standard ASCII punctuation.';

  const userPrompt = `Generate ${count} multiple-choice questions about "${topic}" at ${difficulty} difficulty.

Strict requirements:
- Each question has EXACTLY 4 options.
- "correct" is the 0-based index of the right option (0, 1, 2, or 3).
- Each question includes "difficulty" — one of "easy", "medium", "hard".
${difficulty === 'mixed' ? '- Mix easy, medium and hard across the 10 questions.' : `- All questions should be ${difficulty} difficulty.`}
- Each question includes "ex" — a brief single-sentence explanation of the correct answer.
- Options must be plausible distractors, not obviously wrong.
- Do not use markdown, HTML, code fences, or unusual characters.
- Facts must be verifiable; do not make up dates, names, or numbers.

Return EXACTLY this JSON structure and nothing else:
{
  "questions": [
    {"q": "question text?", "options": ["opt1", "opt2", "opt3", "opt4"], "correct": 0, "difficulty": "easy", "ex": "brief explanation"}
  ]
}

Random seed for variety: ${Math.random().toString(36).slice(2, 10)}`;

  // Groq retires models often — discover what's live and order by preference.
  const uniqueModels = await resolveGroqModels(apiKey);

  const attempts = [];

  for (const model of uniqueModels) {
    // Strict JSON mode first; if Groq's JSON validation rejects the output,
    // retry once without response_format (our parser is lenient).
    for (const cfg of [{ rf: true, temp: 0.75 }, { rf: false, temp: 0.5 }]) {
    try {
      const reqBody = {
        model,
        temperature: cfg.temp,
        max_tokens: 6000,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      };
      if (cfg.rf) reqBody.response_format = { type: 'json_object' };
      if (/gpt-oss/.test(model)) reqBody.reasoning_effort = 'low';
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(reqBody)
      });

      if (!r.ok) {
        const errText = (await r.text()).slice(0, 200);
        attempts.push({ model, error: `HTTP ${r.status}: ${errText}` });
        if (r.status === 400 && cfg.rf && /json/i.test(errText)) continue; // retry w/o JSON mode
        break;
      }

      const data = await r.json();
      const content = data?.choices?.[0]?.message?.content || '';
      let jsonStr = content.trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '');
      const match = jsonStr.match(/\{[\s\S]*\}/);
      if (match) jsonStr = match[0];

      let parsed;
      try { parsed = JSON.parse(jsonStr); }
      catch (parseErr) {
        attempts.push({ model, error: `JSON parse: ${parseErr.message}` });
        break;
      }

      const raw = Array.isArray(parsed.questions) ? parsed.questions : (Array.isArray(parsed) ? parsed : []);
      const questions = raw.filter(q =>
        q && typeof q.q === 'string' && q.q.trim().length > 5 &&
        Array.isArray(q.options) && q.options.length === 4 &&
        q.options.every(o => typeof o === 'string' && o.trim().length > 0) &&
        typeof q.correct === 'number' && q.correct >= 0 && q.correct < 4
      ).map(q => ({
        q: q.q.trim().replace(/\s+/g, ' '),
        options: q.options.map(o => o.trim().replace(/\s+/g, ' ')),
        correct: q.correct,
        difficulty: ['easy', 'medium', 'hard'].includes(String(q.difficulty).toLowerCase()) ? String(q.difficulty).toLowerCase() : (difficulty === 'mixed' ? 'medium' : difficulty),
        ex: String(q.ex || 'See relevant reference material.').trim().replace(/\s+/g, ' ')
      }));

      if (questions.length < 5) {
        attempts.push({ model, error: `Only ${questions.length} valid questions returned` });
        break;
      }

      return res.status(200).json({
        questions: questions.slice(0, 10),
        topic,
        difficulty,
        source: 'groq',
        model,
        count: Math.min(10, questions.length)
      });
    } catch (e) {
      attempts.push({ model, error: e.message || 'unknown error' });
      break;
    }
    } // end cfg retry loop
  }

  return res.status(502).json({
    error: 'AI service failed',
    message: 'The AI could not generate a quiz. Please refresh and try again.',
    attempts
  });
}

/* ------------------------------------------------------- aptitude tests */
// The key that seals the answers. ASSESSMENT_SECRET when set; otherwise a
// server-only secret that is always there, so the feature needs no new setup.
function assessmentSecret(apiKey) {
  return process.env.ASSESSMENT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || apiKey;
}

/** Open a token the browser sent back, or answer with why it cannot be used. */
function openToken(res, token, user, apiKey) {
  const sealed = A.unseal(token, assessmentSecret(apiKey));
  if (!sealed || sealed.v !== 2) { res.status(400).json({ error: 'bad_token', message: 'This test could not be verified. Please start a new one.' }); return null; }
  if (sealed.uid !== user.id) { res.status(403).json({ error: 'not_yours', message: 'This test belongs to another account.' }); return null; }
  if (Date.now() > sealed.exp) { res.status(410).json({ error: 'expired', message: 'This test has expired. Please start a new one.' }); return null; }
  return sealed;
}

/** A new test: built from the question bank in a few milliseconds, answers sealed. */
function assessment(res, body, user, apiKey) {
  const setup = A.normaliseSetup(body);
  // recent: the question formats this browser saw lately, so the new test asks differently.
  const sections = A.buildTest(setup, A.normaliseRecent(body));
  return res.status(200).json({ ...A.packTest(setup, sections, user.id, assessmentSecret(apiKey)), source: 'bank' });
}

/** Practice mode: reveal one answer. Exams never reveal an answer before grading. */
function check(res, body, user, apiKey) {
  const sealed = openToken(res, body.token, user, apiKey);
  if (!sealed) return;
  if (!sealed.setup || sealed.setup.mode !== 'practice') return res.status(403).json({ error: 'exam', message: 'Answers are shown after an exam is submitted.' });
  const r = A.checkAnswer(sealed, body.index, body.pick);
  if (!r) return res.status(400).json({ error: 'bad_index', message: 'No such question.' });
  return res.status(200).json(r);
}

const restHeaders = key => ({ apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });

/** Everyone else's scores on the same test, for the percentile. [] when unavailable. */
async function othersScores(test, userId) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return [];
  try {
    const q = `category=eq.ai-assessment&details->>test=eq.${encodeURIComponent(test)}&select=accuracy,user_id&order=created_at.desc&limit=5000`;
    const r = await fetch(`${url}/rest/v1/quiz_results?${q}`, { headers: restHeaders(key) });
    if (!r.ok) return [];
    const rows = await r.json();
    return Array.isArray(rows) ? rows.filter(x => x && x.user_id !== userId).map(x => Number(x.accuracy)) : [];
  } catch { return []; }
}

/**
 * Insert the graded result with the service key. 'saved', 'duplicate' (this
 * test was graded before), or 'unsaved' (not configured, or the table refused
 * it). Before supabase-ai-assessment-migration.sql there is no details
 * column: the row is saved without it.
 */
async function saveResult(row) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return 'unsaved';
  const post = body => fetch(`${url}/rest/v1/quiz_results`, { method: 'POST', headers: { ...restHeaders(key), Prefer: 'return=minimal' }, body: JSON.stringify(body) });
  try {
    let r = await post(row);
    if (r.ok) return 'saved';
    let text = await r.text();
    if (r.status === 409 || /23505|duplicate key/.test(text)) return 'duplicate';
    if (/details|PGRST204|42703/.test(text)) {
      const { details, ...plain } = row; // eslint-disable-line no-unused-vars
      r = await post(plain);
      if (r.ok) return 'saved';
      text = await r.text();
    }
    console.error('[aitest] result not saved', r.status, text.slice(0, 200));
  } catch (e) { console.error('[aitest] result not saved', e && e.message); }
  return 'unsaved';
}

async function grade(res, body, user, apiKey) {
  const sealed = openToken(res, body.token, user, apiKey);
  if (!sealed) return;
  const scored = A.scoreChoices(sealed, body.choices);
  const band = A.band(scored.pct);
  const practice = sealed.setup && sealed.setup.mode === 'practice';
  // Exams are ranked against everyone else's attempts at the same test, then
  // saved by the server before the answers are revealed; an exam already
  // graded is refused (its id is unique in the table). Practice is not saved.
  const rank = practice ? null : A.percentile(await othersScores(sealed.setup.test, user.id), scored.pct);
  const report = A.writeReport(scored, rank);
  let saved = 'unsaved';
  if (!practice) {
    saved = await saveResult(A.resultRow(sealed, user, { scored, report, band, rank }, body));
    if (saved === 'duplicate') return res.status(409).json({ error: 'already_graded', message: 'This test was already submitted. Your result is in your past tests.' });
  }
  return res.status(200).json({
    saved: saved === 'saved', practice: !!practice,
    setup: { ...sealed.setup, name: (A.TESTS[sealed.setup.test] || A.TESTS.mixed).name },
    sections: scored.sections, topics: scored.topics,
    right: scored.right, answered: scored.answered, total: scored.total, pct: scored.pct, overall: scored.pct, band, rank,
    report, review: scored.review,
  });
}

// ---------- Live model discovery (same as api/groq.js) ----------
const GROQ_PREFERRED = [
  'openai/gpt-oss-120b',
  'llama-3.3-70b-versatile',
  'moonshotai/kimi-k2-instruct',
  'openai/gpt-oss-20b',
  'llama-3.1-8b-instant'
];
const GROQ_EXCLUDE = /whisper|tts|guard|embed|moderation|playai|vision|allam|compound|safety|orpheus|speech|audio|realtime/i;
let groqModelCache = { at: 0, models: null };

async function resolveGroqModels(apiKey) {
  const prefs = [...new Set([process.env.GROQ_MODEL, ...GROQ_PREFERRED].filter(Boolean))];
  if (groqModelCache.models && Date.now() - groqModelCache.at < 10 * 60_000) {
    return groqModelCache.models;
  }
  try {
    const r = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (r.ok) {
      const ids = (((await r.json()).data) || [])
        .map(m => m && m.id)
        .filter(id => typeof id === 'string' && !GROQ_EXCLUDE.test(id));
      if (ids.length) {
        const live = prefs.filter(m => ids.includes(m));
        const extras = ids.filter(id => !live.includes(id));
        const models = [...live, ...extras].slice(0, 6);
        groqModelCache = { at: Date.now(), models };
        return models;
      }
    }
  } catch {}
  return prefs;
}
