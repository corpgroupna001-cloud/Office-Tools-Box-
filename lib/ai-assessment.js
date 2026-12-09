// @ts-check
// Aptitude tests — the logic behind /api/quiz's "assessment", "check" and
// "grade" modes (the page is /aitest/). Kept apart from the handler so the
// catalogue, the scoring, the percentile and the answer token are unit-tested
// without a network (tests/ai-assessment.test.js).
//
// The tests work like the aptitude tests recruiters use: pick a test, press
// Begin, answer a fixed number of questions against one clock, skipping and
// returning freely. Every question comes from lib/aptitude-bank.js, where each
// topic has several question formats, each made with fresh numbers and a
// computed answer (or, for verbal content, one checked by hand), so no answer
// key can disagree with its explanation. Each section starts easy and gets
// harder; topics are drawn in shuffled rounds; a test uses each format once
// while others are left, and steers away from the formats the browser says
// this person saw recently, so a retake asks differently.
//
// Modes
//   exam      timed; scored on the server at the end, saved, and ranked
//             against everyone who took the same test (a live percentile)
//   practice  untimed; each answer can be checked as you go ("check" mode);
//             nothing is saved
//
// How a test travels
//   1. assessment: the server builds the questions and returns them WITHOUT
//      their answers, which travel to the browser sealed in an AES-256-GCM
//      token bound to the person.
//   2. check (practice only): the server opens the token and reveals one answer.
//   3. grade: the server opens the token, scores every section and topic,
//      writes the report, and only then reveals the answers and explanations.
'use strict';
const crypto = require('node:crypto');
const BANK = require('./aptitude-bank');

/** The topics each kind of section draws from (repeats weight a topic). */
const POOLS = {
  numerical: ['percent', 'data', 'data', 'ratio', 'profit', 'average', 'speed', 'timework', 'interest', 'numbers', 'ages', 'mixture', 'probability', 'mensuration', 'simplify'],
  verbal: ['comprehension', 'comprehension', 'inference', 'synonyms', 'antonyms', 'wordanalogy', 'oddword', 'completion', 'spelling', 'errorspot', 'parajumble', 'idioms'],
  logical: ['series', 'syllogism', 'coding', 'direction', 'ranking', 'relations', 'letters', 'analogy', 'oddone', 'clock', 'calendar', 'seating', 'inequality', 'sufficiency', 'matrix', 'puzzle'],
  abstract: ['figseries', 'figseries', 'figmatrix', 'figanalogy', 'figodd', 'mirror'],
};

/**
 * The test catalogue. A section is [key, name, questions, topics?]; without
 * topics it draws from the pool of the same key. Topics are drawn in shuffled
 * rounds, so two attempts at the same test rarely cover the same topics, and
 * each topic has several question formats (lib/aptitude-bank.js).
 * @type {Record<string, { key: string, name: string, d: string, minutes: number, sections: Array<[string, string, number, string[]?]> }>}
 */
const TESTS = {
  mixed: { key: 'mixed', name: 'Mixed aptitude test', minutes: 12, d: 'Numerical, verbal, logical and non-verbal reasoning in one short test.',
    sections: [['numerical', 'Numerical reasoning', 4], ['verbal', 'Verbal reasoning', 4], ['logical', 'Logical reasoning', 4], ['abstract', 'Non-verbal reasoning', 3]] },
  numerical: { key: 'numerical', name: 'Numerical reasoning', minutes: 15, d: 'Arithmetic, ratios, rates, probability and reading tables and charts.',
    sections: [['num-arith', 'Arithmetic', 3, ['percent', 'profit', 'interest', 'simplify']], ['num-ratio', 'Ratios, averages and mixtures', 3, ['ratio', 'average', 'ages', 'mixture']],
      ['num-data', 'Data interpretation', 3, ['data']], ['num-rate', 'Rates, measures and chance', 3, ['speed', 'timework', 'mensuration', 'probability', 'numbers']]] },
  verbal: { key: 'verbal', name: 'Verbal reasoning', minutes: 12, d: 'Passages, vocabulary, grammar, idioms and sentence order.',
    sections: [['verb-read', 'Reading comprehension', 4, ['comprehension', 'comprehension', 'inference']], ['verb-vocab', 'Vocabulary', 3, ['synonyms', 'antonyms', 'idioms', 'spelling']],
      ['verb-usage', 'Grammar and usage', 3, ['completion', 'errorspot']], ['verb-rel', 'Word relationships and order', 2, ['wordanalogy', 'oddword', 'parajumble']]] },
  logical: { key: 'logical', name: 'Logical reasoning', minutes: 15, d: 'Series, codes, deduction, arrangements and puzzles.',
    sections: [['log-series', 'Series and codes', 3, ['series', 'letters', 'coding', 'matrix']], ['log-deduce', 'Deduction', 3, ['syllogism', 'inequality', 'sufficiency']],
      ['log-arrange', 'Arrangements and puzzles', 3, ['seating', 'puzzle', 'ranking', 'relations']], ['log-spatial', 'Directions, time and patterns', 3, ['direction', 'clock', 'calendar', 'analogy', 'oddone']]] },
  abstract: { key: 'abstract', name: 'Non-verbal reasoning', minutes: 12, d: 'Figure series, matrices, analogies and mirror images: no words or numbers.',
    sections: [['abs-series', 'Figure series', 4, ['figseries']], ['abs-matrix', 'Figure matrices', 3, ['figmatrix']],
      ['abs-analogy', 'Figure analogies', 3, ['figanalogy']], ['abs-odd', 'Odd one out and mirror images', 2, ['figodd', 'mirror']]] },
  data: { key: 'data', name: 'Data interpretation', minutes: 15, d: 'Tables, bar, line and pie charts, and the arithmetic to read them fast.',
    sections: [['di-charts', 'Tables and charts', 7, ['data']], ['di-calc', 'Quick calculation', 3, ['simplify', 'percent', 'ratio', 'average']]] },
  comprehension: { key: 'comprehension', name: 'Reading comprehension', minutes: 15, d: 'Short passages to read closely: facts, main ideas, purpose, words in context, inferences and arguments.',
    sections: [['rc-read', 'Reading the passage', 7, ['comprehension']], ['rc-argue', 'Arguments and inferences', 5, ['inference']]] },
  full: { key: 'full', name: 'Full aptitude battery', minutes: 30, d: 'A longer test across all four areas, like a full recruitment assessment.',
    sections: [['numerical', 'Numerical reasoning', 8], ['verbal', 'Verbal reasoning', 8], ['logical', 'Logical reasoning', 8], ['abstract', 'Non-verbal reasoning', 6]] },
};
const MODES = ['exam', 'practice'];
const TOKEN_TTL_MS = 3 * 60 * 60 * 1000;

const clean = (v, max) => String(v == null ? '' : v).replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const has = (/** @type {object} */ o, /** @type {any} */ k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

/**
 * What the person chose. The request carries the test mode as "run" ("mode"
 * names the API action); the sealed setup calls it mode.
 * @param {any} body
 */
function normaliseSetup(body) {
  const b = body && typeof body === 'object' ? body : {};
  return { test: has(TESTS, b.test) ? b.test : 'mixed', mode: MODES.includes(b.run) ? b.run : 'exam' };
}

/**
 * The sections of a test, with their questions' topics.
 * @param {ReturnType<typeof normaliseSetup>} setup
 */
function plan(setup) {
  return TESTS[setup.test].sections.map(([key, name, n, topics]) => ({ key, name, n, topics: topics || POOLS[key] }));
}

/** Questions get harder through a section: the first third easy, the last third hard. */
const levelAt = (/** @type {number} */ i, /** @type {number} */ n) => (i < n / 3 ? 'entry' : i < (2 * n) / 3 ? 'mid' : 'senior');

/** A format id as the bank writes it: "topic.format". */
const FORMAT_ID = /^[a-z]+\.[a-z0-9-]{1,40}$/;
/**
 * The question formats the browser says this person saw recently, most
 * recent first (kept in the browser, so practice runs count too). Only used
 * to steer the next test away from them; never trusted for anything else.
 * @param {any} body
 */
function normaliseRecent(body) {
  const list = body && Array.isArray(body.recent) ? body.recent : [];
  return [...new Set(list.filter((/** @type {any} */ x) => typeof x === 'string' && FORMAT_ID.test(x)))].slice(0, 300);
}

/**
 * The questions for one section: topics taken in shuffled rounds, no
 * question text repeated, difficulty rising, no question format used twice
 * in the test while another is left (then the least recently seen), and no
 * reading passage shown twice in the test while the bank has others.
 * @param {{ key: string, n: number, topics: string[] }} section
 * @param {() => number} [rng]
 * @param {{ used?: string[], recent?: string[], passages?: Set<string> }} [ctx]  used: this test's formats so far
 *   (shared across its sections, most recent first); recent: formats from earlier tests; passages: this test's
 *   passages so far
 */
function buildSection(section, rng = BANK.newRng(), ctx = {}) {
  const used = ctx.used || [], recent = ctx.recent || [], passages = ctx.passages || new Set();
  const order = [];
  while (order.length < section.n) {
    const round = [...new Set(section.topics)];
    for (let i = round.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [round[i], round[j]] = [round[j], round[i]]; }
    // Weighted pools list a topic twice: one extra draw of it per round, placed at random.
    for (const t of section.topics.filter((x, k) => section.topics.indexOf(x) !== k)) round.splice(Math.floor(rng() * (round.length + 1)), 0, t);
    order.push(...round);
  }
  const seen = new Set(), out = [];
  for (let i = 0; i < section.n; i++) {
    let q = null, fallback = null;
    for (let tries = 0; tries < 30 && !q; tries++) {
      const c = BANK.generate(order[i], levelAt(i, section.n), rng, { avoid: [...used, ...recent] });
      if (seen.has(BANK.sameKey(c))) continue;
      fallback = fallback || c;
      const p = BANK.passageOf(c);
      if (!p || !passages.has(p)) q = c;
    }
    if (!q) q = fallback || BANK.generate(order[i], levelAt(i, section.n), rng);
    seen.add(BANK.sameKey(q)); used.unshift(q.format);
    const p = BANK.passageOf(q);
    if (p) passages.add(p);
    out.push({ ...q, section: section.key });
  }
  return out;
}

/**
 * Build every section of a test.
 * @param {ReturnType<typeof normaliseSetup>} setup
 * @param {string[]} [recent]
 * @param {() => number} [rng]
 */
function buildTest(setup, recent = [], rng = BANK.newRng()) {
  const ctx = { used: [], recent, passages: new Set() };
  return plan(setup).map(s => ({ key: s.key, name: s.name, questions: buildSection(s, rng, ctx) }));
}

/* ------------------------------------------------------------ the token */
/** @param {string} secret */
function tokenKey(secret) {
  return crypto.createHash('sha256').update('worksuite-ai-assessment-v1|' + secret).digest();
}
/**
 * Seal what the browser must not read yet.
 * @param {any} payload
 * @param {string} secret
 */
function seal(payload, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', tokenKey(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(b => b.toString('base64url')).join('.');
}
/**
 * Open a sealed token, or null if it was altered, is not ours or is malformed.
 * @param {string} token
 * @param {string} secret
 */
function unseal(token, secret) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [iv, tag, body] = parts.map(p => Buffer.from(p, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', tokenKey(secret), iv);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8'));
  } catch { return null; }
}

/**
 * Split a built test into what the browser sees now and what is sealed.
 * @param {ReturnType<typeof normaliseSetup>} setup
 * @param {Array<{ key: string, name: string, questions: any[] }>} sections
 * @param {string} userId
 * @param {string} secret
 * @param {number} [now]
 */
function packTest(setup, sections, userId, secret, now = Date.now()) {
  const flat = sections.flatMap(s => s.questions);
  const T = TESTS[setup.test];
  const token = seal({
    // jti: this test's id - the server saves each one at most once.
    v: 2, uid: userId, jti: crypto.randomUUID(), iat: now, exp: now + TOKEN_TTL_MS, setup,
    sections: sections.map(s => ({ key: s.key, name: s.name, n: s.questions.length })),
    answers: flat.map(q => q.correct), ex: flat.map(q => q.ex), topics: flat.map(q => q.topic),
  }, secret);
  return {
    token,
    setup: { ...setup, name: T.name, minutes: setup.mode === 'practice' ? 0 : T.minutes },
    sections: sections.map(s => ({ key: s.key, name: s.name, count: s.questions.length })),
    questions: flat.map((q, i) => ({ id: i, section: q.section, q: q.q, options: q.options, skill: q.skill, format: q.format, ...(q.data ? { data: q.data } : {}), ...(q.fig ? { fig: q.fig } : {}) })),
  };
}

/**
 * Practice mode: the answer to one question.
 * @param {any} sealed
 * @param {any} index
 * @param {any} pick
 */
function checkAnswer(sealed, index, pick) {
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= sealed.answers.length) return null;
  const p = Number.isInteger(pick) ? pick : null;
  return { index: i, correct: sealed.answers[i], right: p === sealed.answers[i], ex: sealed.ex[i] || '' };
}

/**
 * Score the test from the sealed answers: overall, per section and per topic.
 * @param {any} sealed
 * @param {any} choices  one entry per question: 0-4 (an option index), or null when unanswered
 */
function scoreChoices(sealed, choices) {
  const picks = Array.isArray(choices) ? choices : [];
  const review = sealed.answers.map((/** @type {number} */ correct, /** @type {number} */ i) => {
    const pick = Number.isInteger(picks[i]) && picks[i] >= 0 && picks[i] <= 4 ? picks[i] : null;
    return { correct, pick, right: pick === correct, ex: sealed.ex[i] || '' };
  });
  let at = 0;
  const sections = sealed.sections.map((/** @type {any} */ s) => {
    const slice = review.slice(at, at + s.n);
    at += s.n;
    const right = slice.filter(r => r.right).length;
    return { key: s.key, name: s.name, right, total: s.n, pct: s.n ? Math.round(100 * right / s.n) : 0 };
  });
  /** @type {Record<string, { key: string, name: string, right: number, total: number, pct: number }>} */
  const byTopic = {};
  (sealed.topics || []).forEach((/** @type {string} */ t, /** @type {number} */ i) => {
    const x = byTopic[t] || (byTopic[t] = { key: t, name: BANK.TOPIC_NAMES[t] || t, right: 0, total: 0, pct: 0 });
    x.total++; if (review[i] && review[i].right) x.right++;
  });
  const topics = Object.values(byTopic).map(x => ({ ...x, pct: Math.round(100 * x.right / x.total) }));
  const right = review.filter(r => r.right).length;
  const answered = review.filter(r => r.pick !== null).length;
  return { review, sections, topics, right, answered, total: review.length, pct: review.length ? Math.round(100 * right / review.length) : 0 };
}

/** @param {number} pct */
function band(pct) {
  if (pct >= 85) return { key: 'expert', label: 'Outstanding' };
  if (pct >= 70) return { key: 'strong', label: 'Strong' };
  if (pct >= 55) return { key: 'proficient', label: 'Proficient' };
  if (pct >= 40) return { key: 'developing', label: 'Developing' };
  return { key: 'foundation', label: 'Needs development' };
}

/**
 * Where a score sits among everyone else's on the same test: the share who
 * scored lower, with ties counted half. null until someone else has taken it.
 * @param {number[]} others  other people's percentages
 * @param {number} mine
 */
function percentile(others, mine) {
  const xs = others.filter(x => Number.isFinite(x));
  if (!xs.length) return null;
  const below = xs.filter(x => x < mine).length, same = xs.filter(x => x === mine).length;
  return { percentile: Math.round(100 * (below + same / 2) / xs.length), takers: xs.length };
}

/**
 * The report, written from the scores: headline, summary, strengths, focus
 * areas, and a plan with a practice tip for each weak topic.
 * @param {ReturnType<typeof scoreChoices>} scored
 * @param {{ percentile: number, takers: number } | null} [rank]
 */
function writeReport(scored, rank = null) {
  const secs = scored.sections.filter(x => x.total > 0);
  const sorted = [...secs].sort((a, b) => b.pct - a.pct);
  const weakTopics = [...scored.topics].filter(x => x.pct < 60).sort((a, b) => a.pct - b.pct || b.total - a.total).slice(0, 3);
  const strong = sorted.filter(x => x.pct >= 70);
  const b = band(scored.pct);
  const fmt = (/** @type {any} */ x) => `${x.name}: ${x.right} of ${x.total}`;
  return {
    headline: `${b.label}: ${scored.right} of ${scored.total} correct`,
    summary: `You answered ${scored.right} of ${scored.total} questions correctly (${scored.pct}%)` +
      (scored.answered < scored.total ? ` and left ${scored.total - scored.answered} unanswered` : '') + '.' +
      (rank ? ` That is better than ${rank.percentile}% of the ${rank.takers} ${rank.takers === 1 ? 'other attempt' : 'other attempts'} at this test.` : '') +
      (sorted.length > 1 && sorted[0].pct > sorted[sorted.length - 1].pct ? ` Your strongest area was ${sorted[0].name} (${sorted[0].pct}%) and the weakest ${sorted[sorted.length - 1].name} (${sorted[sorted.length - 1].pct}%).` : '') +
      ' The answer review shows the working for every question.',
    strengths: (strong.length ? strong : sorted.slice(0, 1)).slice(0, 3).map(fmt),
    focus: weakTopics.map(fmt),
    plan: weakTopics.map(x => BANK.TIPS[x.key]).filter(Boolean)
      .concat(scored.answered < scored.total ? ['Pace: give every question a first answer, flag the hard ones, and come back to them with the time left.'] : [])
      .concat('Retake this test in a week and compare your topic scores.').slice(0, 4),
  };
}

/**
 * The quiz_results row the server saves for a graded exam. Scores come from
 * the sealed answers, never from the browser; only the time taken (capped at
 * the time since the test was issued), the tab switches and whether time ran
 * out are reported by the page. (The category keeps its first name,
 * "ai-assessment", so earlier results and the admin console carry on.)
 * @param {any} sealed
 * @param {any} user  the Supabase user who took it
 * @param {{ scored: ReturnType<typeof scoreChoices>, report: any, band: { key: string, label: string }, rank: any }} r
 * @param {any} body
 * @param {number} [now]
 */
function resultRow(sealed, user, r, body, now = Date.now()) {
  const meta = (user && user.user_metadata) || {};
  const s = sealed.setup || {};
  const T = TESTS[s.test] || TESTS.mixed;
  const elapsed = Math.max(0, Math.round((now - (sealed.iat || now)) / 1000));
  const said = Math.round(Number(body && body.time_sec));
  const away = Math.round(Number(body && body.away));
  return {
    user_id: user.id,
    full_name: clean(meta.full_name, 120) || String(user.email || '').split('@')[0] || null,
    email: user.email || null,
    category: 'ai-assessment',
    category_label: clean('Aptitude test: ' + T.name, 120),
    score: r.scored.right, total: r.scored.total, accuracy: r.scored.pct,
    time_sec: Number.isFinite(said) && said >= 0 ? Math.min(said, elapsed) : elapsed,
    difficulty: T.key,
    violations: Number.isFinite(away) ? Math.max(0, Math.min(999, away)) : 0,
    auto_submitted: !!(body && body.auto),
    ai_generated: false,
    ai_topic: T.name,
    details: {
      v: 2, jti: sealed.jti, test: T.key, name: T.name, mode: 'exam',
      band: r.band.key, band_label: r.band.label, overall: r.scored.pct, mcq_pct: r.scored.pct,
      percentile: r.rank ? r.rank.percentile : null, takers: r.rank ? r.rank.takers : 0,
      sections: r.scored.sections, topics: r.scored.topics,
      headline: r.report.headline, strengths: r.report.strengths, focus_areas: r.report.focus,
    },
  };
}

module.exports = {
  TESTS, POOLS, MODES, TOKEN_TTL_MS,
  normaliseSetup, normaliseRecent, plan, levelAt, buildSection, buildTest, seal, unseal, packTest, checkAnswer, scoreChoices, band, percentile, writeReport, resultRow,
};
