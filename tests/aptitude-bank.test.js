// The aptitude question bank's registry (lib/aptitude-bank.js): every topic has
// several formats, questions come back well-formed and labelled with their
// format, "None of these" is added fairly, and a test can steer away from
// formats seen recently. Each format's own answers are checked by independent
// solvers in tests/aptitude-numerical.test.js, tests/aptitude-reasoning.test.js
// and tests/aptitude-verbal-figures.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../lib/aptitude-bank');

const GROUPS = { quant: B.QUANT_TOPICS, reasoning: B.REASONING_TOPICS, verbal: B.VERBAL_TOPICS, abstract: B.ABSTRACT_TOPICS };
const TOPICS = Object.values(GROUPS).flat().map(t => t.key);
const LEVELS = ['entry', 'mid', 'senior'];
const NONE = B._internal.NONE;

test('every topic is named, has a tip and offers several formats', () => {
  assert.equal(new Set(TOPICS).size, TOPICS.length, 'topic keys are unique');
  for (const t of TOPICS) {
    assert.ok(B.TOPIC_NAMES[t], t);
    assert.ok(B.TIPS[t] && B.TIPS[t].length > 20, 'tip for ' + t);
    const fs = B.FORMATS[t];
    // At least three ways to ask each topic (two where the content is hand-written sentences:
    // there the sentence itself changes from test to test).
    assert.ok(fs && fs.length >= (['completion', 'spelling', 'errorspot', 'idioms'].includes(t) ? 2 : 3), `${t} has ${fs && fs.length} formats`);
    assert.equal(new Set(fs.map(f => f.id)).size, fs.length, t + ' format ids are unique');
    for (const f of fs) assert.match(`${t}.${f.id}`, /^[a-z]+\.[a-z0-9-]{1,40}$/, 'format id ' + f.id);
    for (const lv of LEVELS) assert.ok(B.formatsOf(t, lv).length >= 1, `${t} at ${lv}`);
  }
  // The topics the older tests and results used are all still here.
  for (const t of ['percent', 'profit', 'ratio', 'average', 'interest', 'timework', 'speed', 'numbers', 'ages', 'data',
    'series', 'letters', 'coding', 'relations', 'direction', 'ranking', 'syllogism', 'analogy', 'oddone', 'clock', 'calendar',
    'comprehension', 'synonyms', 'antonyms', 'wordanalogy', 'oddword', 'figseries', 'figodd']) assert.ok(TOPICS.includes(t), t);
  const total = TOPICS.reduce((a, t) => a + B.FORMATS[t].length, 0);
  assert.ok(total >= 200, `${total} formats in all`);
});

test('every topic at every level makes well-formed questions labelled with their format', () => {
  const rng = B.rngFrom(20261209);
  for (const t of TOPICS) for (const lv of LEVELS) for (let i = 0; i < 60; i++) {
    const q = B.generate(t, lv, rng);
    const where = `${t}/${lv} ${q.format}: ${q.q}`;
    assert.ok(q.options.length >= 3 && q.options.length <= 5, where);
    assert.equal(new Set(q.options).size, q.options.length, where + ' has repeated options');
    assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length, where);
    assert.ok(q.q.length > 10 && q.ex.length > 10, where);
    assert.ok(!/undefined|NaN|Infinity|\[object/.test(q.q + q.ex + q.options.join('|') + JSON.stringify(q.data || {}) + JSON.stringify(q.fig || {})), where);
    assert.equal(q.topic, t);
    assert.equal(q.level, lv);
    assert.ok(q.format.startsWith(t + '.') && B.FORMATS[t].some(f => `${t}.${f.id}` === q.format), where);
    assert.ok(B.FORMATS[t].find(f => `${t}.${f.id}` === q.format).levels.includes(lv) || B.FORMATS[t].every(f => !f.levels.includes(lv)), 'format allowed at ' + lv);
    if (q.options.includes(NONE)) assert.equal(q.options.indexOf(NONE), q.options.length - 1, '"None of these" comes last');
    if (q.fig && q.fig.opts) assert.equal(q.fig.opts.length, q.options.length, where);
    assert.equal(q.spare, undefined, 'the spare distractor never leaves the bank');
  }
});

test('a topic asks in different formats, not the same template every time', () => {
  const rng = B.rngFrom(3);
  for (const t of TOPICS) {
    const seen = new Set();
    for (let i = 0; i < 40; i++) seen.add(B.generate(t, 'mid', rng).format);
    assert.ok(seen.size >= Math.min(3, B.formatsOf(t, 'mid').length), `${t}: only ${[...seen].join(', ')}`);
  }
});

test('avoid: a recently seen format is skipped while another is left, then the oldest comes back', () => {
  const rng = B.rngFrom(5);
  for (const t of TOPICS) {
    const ids = B.formatsOf(t, 'mid').map(f => `${t}.${f.id}`);
    if (ids.length < 2) continue;
    const keep = ids[ids.length - 1];
    for (let i = 0; i < 10; i++) assert.equal(B.generate(t, 'mid', rng, { avoid: ids.slice(0, -1) }).format, keep, t);
    // Everything seen: the one seen longest ago (last in the list) is chosen.
    for (let i = 0; i < 5; i++) assert.equal(B.generate(t, 'mid', rng, { avoid: ids }).format, ids[ids.length - 1], t);
  }
});

test('"None of these" is added sometimes, at mid and senior only, and is sometimes the answer', () => {
  const noneTopics = TOPICS.filter(t => B.FORMATS[t].some(f => f.none));
  assert.ok(noneTopics.length >= 10, 'numerical and reasoning formats allow it');
  const rng = B.rngFrom(9);
  let added = 0, right = 0, n = 0;
  for (const t of noneTopics) for (let i = 0; i < 80; i++) {
    const f = B.FORMATS[t].find(x => x.none && x.levels.includes('senior'));
    if (!f) break;
    const q = B.generate(t, 'senior', rng, { format: f.id });
    n++;
    if (!q.options.includes(NONE)) continue;
    added++;
    assert.equal(q.options.length, 5, q.q);
    if (q.correct === 4) { right++; assert.match(q.ex, /is not among options A to D/, q.ex); }
  }
  assert.ok(added > n * 0.1 && added < n * 0.35, `added ${added} of ${n}`);
  assert.ok(right > added * 0.2 && right < added * 0.65, `right ${right} of ${added}`);
  const erng = B.rngFrom(10);
  for (const t of noneTopics) for (let i = 0; i < 30; i++) assert.ok(!B.generate(t, 'entry', erng).options.includes(NONE), 'never at entry level');
  for (const t of noneTopics) for (let i = 0; i < 30; i++) assert.ok(!B.generate(t, 'senior', erng, { none: false }).options.includes(NONE), 'none: false turns it off');
});

test('the correct option is spread across positions', () => {
  const rng = B.rngFrom(7);
  const seen = [0, 0, 0, 0, 0];
  const quant = B.QUANT_TOPICS.map(t => t.key);
  for (let i = 0; i < 3000; i++) seen[B.generate(quant[i % quant.length], 'mid', rng, { none: false }).correct]++;
  for (const c of seen.slice(0, 4)) assert.ok(c > 550, `positions ${seen}`);
});

test('buildSet spreads questions over topics without repeats, varying formats', () => {
  const set = B.buildSet(['percent', 'series', 'clock'], 10, 'mid', B.rngFrom(4));
  assert.equal(set.length, 10);
  assert.deepEqual(set.map(q => q.topic), ['percent', 'percent', 'percent', 'percent', 'series', 'series', 'series', 'clock', 'clock', 'clock']);
  assert.equal(new Set(set.map(B.sameKey)).size, 10);
  assert.equal(new Set(set.filter(q => q.topic === 'percent').map(q => q.format)).size, 4, 'four percentage questions, four formats');
  // More topics than questions: a random subset, one question each.
  assert.equal(new Set(B.buildSet(B.REASONING_TOPICS.map(t => t.key), 5, 'entry', B.rngFrom(8)).map(q => q.topic)).size, 5);
});

test('generate refuses unknown topics and formats', () => {
  assert.throws(() => B.generate('nope', 'mid'), /unknown topic/);
  assert.throws(() => B.generate('percent', 'mid', B.rngFrom(1), { format: 'nope' }), /unknown format/);
  const f = B.FORMATS.percent[0].id;
  assert.equal(B.generate('percent', 'mid', B.rngFrom(1), { format: f }).format, 'percent.' + f);
  assert.equal(B.generate('percent', 'mid', B.rngFrom(1), { format: 'percent.' + f }).format, 'percent.' + f);
});
