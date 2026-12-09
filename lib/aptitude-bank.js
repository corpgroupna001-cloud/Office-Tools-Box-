// @ts-check
// The aptitude question bank: every question is made by code, not by an AI.
//
// Each topic offers several FORMATS - different ways of asking about it, each
// with its own wording and a COMPUTED answer (verbal content is checked by
// hand). They live in lib/aptitude/:
//   numerical.js  percentages ... data interpretation (tables and charts)
//   reasoning.js  series ... seating, inequalities, data sufficiency
//   verbal.js     passages, vocabulary, grammar, sentence order, idioms
//   figures.js    figure series, matrices, analogies, mirror images
//   core.js       the shared tools and the format contract
//
// This file joins them and chooses a format per question:
//   generate(topic, level, rng, { avoid })  one question; prefers a format not in `avoid`
//                                           (an array, most recent first, or a Set)
//   buildSet(topics, count, level, rng)     `count` distinct questions across `topics`
//
// A question comes back as { q, options, correct, ex, skill, topic, format,
// level, data?, fig? }, where format is "topic.id" (e.g. "percent.successive").
'use strict';
const C = require('./aptitude/core');
const NUM = require('./aptitude/numerical');
const REA = require('./aptitude/reasoning');
const VER = require('./aptitude/verbal');
const FIG = require('./aptitude/figures');

/** @typedef {{ key: string, name: string, d: string, tip?: string }} Topic */
/** @typedef {{ id: string, levels: string[], gen: (r: any, level: string) => any, none?: boolean }} Format */

const strip = (/** @type {Topic[]} */ ts) => ts.map(t => ({ key: t.key, name: t.name, d: t.d }));
const QUANT_TOPICS = strip(NUM.TOPICS);
const REASONING_TOPICS = strip(REA.TOPICS);
const VERBAL_TOPICS = strip(VER.TOPICS);
const ABSTRACT_TOPICS = strip(FIG.TOPICS);
/** @type {Topic[]} */
const ALL_TOPICS = [...NUM.TOPICS, ...REA.TOPICS, ...VER.TOPICS, ...FIG.TOPICS];
const TOPIC_NAMES = Object.fromEntries(ALL_TOPICS.map(t => [t.key, t.name]));
/** One practical tip per topic, for the report's practice plan. */
const TIPS = Object.fromEntries(ALL_TOPICS.filter(t => t.tip).map(t => [t.key, t.tip]));
/** @type {Record<string, Format[]>} */
const FORMATS = { ...NUM.FORMATS, ...REA.FORMATS, ...VER.FORMATS, ...FIG.FORMATS };

const LEVEL_KEYS = C.LEVELS;
/**
 * What makes two questions the same: the text alone is not enough, since
 * figure and chart questions share their wording and differ in what is drawn.
 * @param {{ q: string, options: string[], data?: any, fig?: any }} q
 */
const sameKey = q => q.q + '|' + q.options.join('|') + '|' + JSON.stringify(q.data || null) + JSON.stringify(q.fig || null);
/**
 * The passage a question is about (the text between its intro and its
 * "Statement:" or "Question:"), or null; a test shows each passage once.
 * @param {{ q: string }} q
 */
const passageOf = q => { const m = /\n\n([\s\S]+?)\n\n(?:Statement|Question): /.exec(q.q); return m ? m[1] : null; };
/** How often a format that allows it gets a fifth option, "None of these"; and how often that is the answer. */
const NONE_RATE = 0.2, NONE_RIGHT = 0.4;

/**
 * The formats of a topic usable at a level (all of them if none is).
 * @param {string} topic
 * @param {string} [level]
 */
function formatsOf(topic, level) {
  const all = FORMATS[topic] || [];
  const at = level ? all.filter(f => f.levels.includes(level)) : all;
  return at.length ? at : all;
}

/**
 * Pick a format: one not seen recently if possible, otherwise the one seen
 * longest ago. `avoid` is most recent first.
 * @param {ReturnType<typeof C.tools>} t
 * @param {string} topic
 * @param {Format[]} fs
 * @param {string[]} avoid
 */
function chooseFormat(t, topic, fs, avoid) {
  const fresh = fs.filter(f => !avoid.includes(topic + '.' + f.id));
  if (fresh.length) return t.pick(fresh);
  return fs.reduce((best, f) => (avoid.indexOf(topic + '.' + f.id) > avoid.indexOf(topic + '.' + best.id) ? f : best), fs[0]);
}

/**
 * Sometimes add "None of these" as a fifth option, and sometimes make it the
 * answer by swapping the right option for the spare distractor.
 * @param {ReturnType<typeof C.tools>} t
 * @param {any} q
 */
function addNone(t, q) {
  if (q.options.length !== 4 || q.options.includes(C.NONE) || !t.chance(NONE_RATE)) return q;
  const options = q.options.slice();
  if (q.spare && !options.includes(q.spare) && t.chance(NONE_RIGHT)) {
    const right = options[q.correct];
    options[q.correct] = q.spare;
    options.push(C.NONE);
    return { ...q, options, correct: 4, ex: `${q.ex} The answer, ${right}, is not among options A to D, so the answer is "${C.NONE}".` };
  }
  options.push(C.NONE);
  return { ...q, options };
}

/**
 * One question for a topic.
 * @param {string} topic
 * @param {string} level  entry | mid | senior
 * @param {() => number} [rng]
 * @param {{ avoid?: string[] | Set<string>, format?: string, none?: boolean }} [opts]
 *   avoid: format ids ("topic.id") to stay away from, most recent first
 *   format: force one format id (tests)
 *   none: false to never add "None of these"
 */
function generate(topic, level, rng = C.newRng(), opts = {}) {
  const fs = FORMATS[topic];
  if (!fs) throw new Error('unknown topic ' + topic);
  const lv = LEVEL_KEYS.includes(level) ? level : 'mid';
  const t = C.tools(rng);
  const avoid = opts.avoid ? Array.from(opts.avoid) : [];
  const forced = opts.format ? fs.find(f => f.id === opts.format || topic + '.' + f.id === opts.format) : null;
  if (opts.format && !forced) throw new Error('unknown format ' + opts.format);
  let f = forced || chooseFormat(t, topic, formatsOf(topic, lv), avoid);
  let q = null, err = null;
  for (let i = 0; i < 12 && !q; i++) {
    // After three failures of one format, try another (unless one was asked for).
    if (i && i % 3 === 0 && !forced) f = t.pick(formatsOf(topic, lv));
    try { q = f.gen(t, lv); } catch (e) { err = e; }
  }
  if (!q) throw err || new Error('no question for ' + topic);
  if (f.none && lv !== 'entry' && opts.none !== false) q = addNone(t, q);
  return {
    q: q.q, options: q.options, correct: q.correct, ex: q.ex, skill: TOPIC_NAMES[topic], topic, format: topic + '.' + f.id, level: lv,
    ...(q.data ? { data: q.data } : {}), ...(q.fig ? { fig: q.fig } : {}),
  };
}

/**
 * `count` questions spread as evenly as possible across `topics`, in topic
 * order, with no question text repeated and formats varied.
 * @param {string[]} topics
 * @param {number} count
 * @param {string} level
 * @param {() => number} [rng]
 */
function buildSet(topics, count, level, rng = C.newRng()) {
  const t = C.tools(rng);
  const order = topics.length > count ? t.shuffle(topics).slice(0, count) : topics;
  const per = order.map((_, i) => Math.floor(count / order.length) + (i < count % order.length ? 1 : 0));
  const seen = new Set(), used = [];
  const out = [];
  order.forEach((topic, i) => {
    for (let n = 0, tries = 0; n < per[i] && tries < per[i] * 25; tries++) {
      const q = generate(topic, level, rng, { avoid: used });
      if (seen.has(sameKey(q))) continue;
      seen.add(sameKey(q)); used.unshift(q.format); out.push(q); n++;
    }
  });
  return out;
}

module.exports = {
  QUANT_TOPICS, REASONING_TOPICS, VERBAL_TOPICS, ABSTRACT_TOPICS, TOPIC_NAMES, TIPS, FORMATS,
  formatsOf, generate, buildSet, sameKey, passageOf, rngFrom: C.rngFrom, newRng: C.newRng,
  _internal: { addNone, chooseFormat, NONE: C.NONE },
};
