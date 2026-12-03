// AI quiz generator and the AI skills assessment (one function: the Hobby
// plan allows 12, see README).
//   POST { topic, difficulty }               -> { questions: [...] }  10 fresh MCQs (/mcqquiz)
//   POST { mode: 'assessment', track, topics, role, level, length, focus }
//        -> a test for the track (and a written task), answers sealed (/aitest)
//   POST { mode: 'grade', token, choices, answer }
//        -> section scores, the marked written answer and an AI report
// The assessment logic lives in lib/ai-assessment.js.
const { readJson, sessionUser } = require('../lib/request-auth');
const A = require('../lib/ai-assessment');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  // Signed-in employees only: the Groq key is ours and has a quota.
  const user = await sessionUser(req);
  if (!user) return res.status(401).json({ error: 'not_signed_in', message: 'Sign in to use AI generation.' });

  const apiKey = process.env.GROQ_API_KEY || process.env.GROQ_API || process.env.GROQ_KEY || '';
  const body = readJson(req);
  if (!body) return res.status(400).json({ error: 'Invalid JSON' });
  // The aptitude and reasoning tracks are made by code and need no AI key;
  // everything else does.
  const keyless = assessmentSecret('') && (body.mode === 'grade' || (body.mode === 'assessment' && A.plan(A.normaliseSetup(body)).every(s => s.kind === 'bank')));
  if (!apiKey && !keyless) {
    return res.status(503).json({
      error: 'AI not configured',
      message: 'GROQ_API_KEY is missing on the server.'
    });
  }
  if (body.mode === 'assessment') return assessment(res, body, user, apiKey);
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

/* ------------------------------------------------------- AI assessment */
// The key that seals the answers. ASSESSMENT_SECRET when set; otherwise a
// server-only secret that is always there, so the feature needs no new setup.
function assessmentSecret(apiKey) {
  return process.env.ASSESSMENT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || apiKey;
}

/**
 * Ask Groq for JSON, trying the live models in order until `accept` returns
 * a value. Returns { value, model } or { value: null, attempts }.
 */
async function askJson(apiKey, models, { system, user, maxTokens, temperature, accept }) {
  const attempts = [];
  for (const model of models) {
    for (const cfg of [{ rf: true, temp: temperature }, { rf: false, temp: Math.max(0.3, temperature - 0.25) }]) {
      try {
        const reqBody = {
          model, temperature: cfg.temp, max_tokens: maxTokens,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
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
          if (r.status === 400 && cfg.rf && /json/i.test(errText)) continue;
          break;
        }
        const data = await r.json();
        let text = String(data?.choices?.[0]?.message?.content || '').trim()
          .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
        const m = text.match(/\{[\s\S]*\}/);
        if (m) text = m[0];
        const value = accept(JSON.parse(text));
        if (value) return { value, model };
        attempts.push({ model, error: 'unusable output' });
        break;
      } catch (e) {
        attempts.push({ model, error: e.message || 'unknown error' });
        break;
      }
    }
  }
  return { value: null, attempts };
}

async function assessment(res, body, user, apiKey) {
  const setup = A.normaliseSetup(body);
  const parts = A.plan(setup);
  const needsAi = parts.some(s => s.kind === 'ai') || A.TRACKS[setup.track].writing;
  const models = needsAi ? await resolveGroqModels(apiKey) : [];
  // Aptitude and reasoning come from the question bank, with computed
  // answers. The AI sections are asked for all at once (a few spare questions
  // each, since inconsistent ones are dropped): one long request would be
  // slower and fail whole.
  const [sections, writing] = await Promise.all([
    Promise.all(parts.map(async s => {
      if (s.kind === 'bank') return { key: s.key, name: s.name, questions: A.bankSection(s, setup) };
      const ask = s.n + Math.max(1, Math.ceil(s.n / 3));
      const got = await askJson(apiKey, models, {
        system: A.SYSTEM_PROMPT, user: A.sectionPrompt(s.ai, setup, ask), maxTokens: 900 + ask * 500, temperature: 0.6,
        accept: p => { const q = A.validQuestions(p, s.key); return q.length >= Math.min(s.n, 2) ? q.slice(0, s.n) : null; }
      });
      return { key: s.key, name: s.name, questions: got.value || [], attempts: got.attempts };
    })),
    A.TRACKS[setup.track].writing
      ? askJson(apiKey, models, { system: A.SYSTEM_PROMPT, user: A.writingPrompt(setup), maxTokens: 1200, temperature: 0.8, accept: A.validWriting })
      : Promise.resolve({ value: null }),
  ]);
  const usable = sections.filter(s => s.questions.length);
  if (usable.length < Math.min(3, parts.length)) {
    return res.status(502).json({
      error: 'AI service failed',
      message: 'The AI could not build your assessment right now. Please try again in a moment.',
      attempts: sections.flatMap(s => s.attempts || [])
    });
  }
  const test = A.packTest(setup, usable.map(({ key, name, questions }) => ({ key, name, questions })), writing.value, user.id, assessmentSecret(apiKey));
  return res.status(200).json({ ...test, source: 'groq' });
}

/**
 * Insert the graded result with the service key. 'saved', 'duplicate' (this
 * assessment was graded before), or 'unsaved' (not configured, or the table
 * refused it). Before supabase-ai-assessment-migration.sql there is no
 * details column: the row is saved without it.
 */
async function saveResult(row) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return 'unsaved';
  const post = body => fetch(`${url}/rest/v1/quiz_results`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(body)
  });
  try {
    let r = await post(row);
    if (r.ok) return 'saved';
    let text = await r.text();
    if (r.status === 409 || /23505|duplicate key/.test(text)) return 'duplicate';
    if (/details|PGRST204|42703/.test(text)) {
      const { details, ...plain } = row;
      r = await post(plain);
      if (r.ok) return 'saved';
      text = await r.text();
    }
    console.error('[aitest] result not saved', r.status, text.slice(0, 200));
  } catch (e) { console.error('[aitest] result not saved', e && e.message); }
  return 'unsaved';
}

async function grade(res, body, user, apiKey) {
  const sealed = A.unseal(body.token, assessmentSecret(apiKey));
  if (!sealed || sealed.v !== 1) return res.status(400).json({ error: 'bad_token', message: 'This assessment could not be verified. Please start a new one.' });
  if (sealed.uid !== user.id) return res.status(403).json({ error: 'not_yours', message: 'This assessment belongs to another account.' });
  if (Date.now() > sealed.exp) return res.status(410).json({ error: 'expired', message: 'This assessment has expired. Please start a new one.' });

  const scored = A.scoreChoices(sealed, body.choices);
  const answer = String(body.answer || '').replace(/\r\n/g, '\n').slice(0, 6000).trim();
  const hasWriting = !!sealed.writing;
  const got = apiKey
    ? await askJson(apiKey, await resolveGroqModels(apiKey), {
      system: A.GRADE_SYSTEM, user: A.gradePrompt(sealed, scored, answer), maxTokens: 1800, temperature: 0.3,
      accept: p => A.validGrade(p, hasWriting, answer)
    })
    : { value: null };
  // The scores stand without the AI: an unmarked written answer is left out,
  // not invented, and the report is written from the scores instead.
  const writing = got.value ? got.value.writing : null;
  const report = got.value ? got.value.report : A.fallbackReport(scored);
  const pct = A.overall(scored.pct, writing ? writing.score : 0, hasWriting && !!writing);
  const band = A.band(pct);

  // Saved here, by the server, before the answers are revealed: the admin
  // console's results are scores the server worked out, and an assessment
  // that was already graded is refused (its id is unique in the table).
  const row = A.resultRow(sealed, user, { scored, writing, report, overall: pct, band }, body);
  const saved = await saveResult(row);
  if (saved === 'duplicate') {
    return res.status(409).json({ error: 'already_graded', message: 'This assessment was already submitted. Your result is in your past assessments.' });
  }
  return res.status(200).json({
    saved: saved === 'saved',
    setup: sealed.setup,
    sections: scored.sections,
    right: scored.right, total: scored.total, mcqPct: scored.pct,
    writing, overall: pct, band,
    report, reportSource: got.value ? 'ai' : 'scores',
    review: scored.review,
    task: sealed.writing ? { title: sealed.writing.title, rubric: sealed.writing.rubric } : null,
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
