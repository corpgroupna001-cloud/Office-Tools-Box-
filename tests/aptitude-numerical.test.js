// The numerical formats (lib/aptitude/numerical.js): every format at every
// level it allows makes well-formed questions, tables and charts follow the
// DATA contract, and for many formats an independent solver here reads the
// numbers back out of the question and must agree with the marked option.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/aptitude/core');
const { TOPICS, FORMATS } = require('../lib/aptitude/numerical');

const RUNS = 150;
const n = s => Number(String(s).replace(/[^\d.-]/g, ''));
const right = q => q.options[q.correct];
/** Generate as the registry does: a format may throw, and is retried up to 8 times. */
function gen(f, level, rng) {
  let err;
  for (let i = 0; i < 8; i++) { try { return f.gen(C.tools(rng), level); } catch (e) { err = e; } }
  throw err;
}
const every = (fn) => { for (const [topic, fs] of Object.entries(FORMATS)) for (const f of fs) for (const lv of f.levels) fn(topic, f, lv); };

test('the catalogue: 14 topics, each with at least 6 formats and 3 at every level', () => {
  assert.deepEqual(TOPICS.map(t => t.key), ['percent', 'profit', 'ratio', 'average', 'interest', 'timework', 'speed', 'numbers', 'ages', 'data', 'mixture', 'probability', 'mensuration', 'simplify']);
  assert.deepEqual(Object.keys(FORMATS).sort(), TOPICS.map(t => t.key).sort());
  for (const t of TOPICS) {
    assert.ok(t.name && t.d && t.tip && t.tip.length > 30, t.key);
    const fs = FORMATS[t.key];
    assert.ok(fs.length >= 6, `${t.key} has ${fs.length} formats`);
    assert.equal(new Set(fs.map(f => f.id)).size, fs.length, `${t.key}: format ids are unique`);
    for (const f of fs) {
      assert.match(f.id, /^[a-z][a-z0-9-]*$/, f.id);
      assert.ok(f.levels.length && f.levels.every(l => C.LEVELS.includes(l)), `${t.key}.${f.id} levels`);
      assert.equal(typeof f.none, 'boolean');
    }
    for (const lv of C.LEVELS) assert.ok(fs.filter(f => f.levels.includes(lv)).length >= 3, `${t.key} has 3 formats at ${lv}`);
  }
});

test('every format at every level makes well-formed questions', () => {
  const rng = C.rngFrom(20261209);
  every((topic, f, lv) => {
    const texts = new Set();
    for (let i = 0; i < RUNS; i++) {
      const q = gen(f, lv, rng);
      const where = `${topic}.${f.id}/${lv}: ${q.q}`;
      assert.equal(q.options.length, 4, where);
      assert.equal(new Set(q.options).size, 4, where + ' has repeated options: ' + q.options.join(' | '));
      assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < 4, where);
      assert.ok(q.q.length > 10 && q.ex.length > 10, where);
      assert.ok(!/undefined|NaN|Infinity|\[object/.test(q.q + q.ex + q.options.join('|') + JSON.stringify(q.data || {})), where + ' | ' + q.ex + ' | ' + q.options.join(' | '));
      if (q.spare != null) assert.ok(!q.options.includes(q.spare), where + ': spare repeats an option');
      texts.add(q.q + '|' + [...q.options].sort().join('|') + JSON.stringify(q.data || ''));
    }
    // Fresh numbers every time: a format is not one fixed question.
    assert.ok(texts.size >= 8, `${topic}.${f.id}/${lv} repeats itself (${texts.size} distinct)`);
  });
});

test('tables and charts follow the DATA contract', () => {
  const rng = C.rngFrom(77);
  const kinds = new Set();
  for (const f of FORMATS.data) for (const lv of f.levels) for (let i = 0; i < RUNS; i++) {
    const q = gen(f, lv, rng), d = q.data;
    if (f.id === 'caselet') { assert.equal(d, undefined); kinds.add('caselet'); continue; }
    assert.ok(d && d.caption, f.id);
    const kind = d.kind || 'table';
    kinds.add(kind);
    if (kind === 'table') {
      assert.ok(d.cols.length >= 2 && d.rows.length >= 2, f.id);
      for (const row of d.rows) { assert.equal(row.length, d.cols.length, f.id); assert.ok(row.slice(1).every(v => Number.isFinite(Number(v))), f.id); }
    } else if (kind === 'bar' || kind === 'line') {
      assert.ok(d.labels.length >= 3 && d.series.length >= 1 && d.series.length <= 3, f.id);
      for (const s of d.series) { assert.ok(s.name, f.id); assert.equal(s.values.length, d.labels.length, f.id); assert.ok(s.values.every(v => Number.isFinite(v) && v >= 0), f.id); }
    } else {
      assert.equal(kind, 'pie', f.id);
      assert.equal(d.slices.reduce((a, s) => a + s.pct, 0), 100, 'pie shares add up to 100');
      assert.ok(d.slices.every(s => s.label && s.pct > 0), f.id);
    }
  }
  assert.deepEqual([...kinds].sort(), ['bar', 'caselet', 'line', 'pie', 'table']);
});

/** Independent solvers, keyed by format: [pattern, solve(match, question) -> number or fraction string]. */
const g = (a, b) => (b ? g(b, a % b) : a);
const fr = (a, b) => { const k = g(a, b); return b / k === 1 ? String(a / k) : `${a / k}/${b / k}`; };
const SOLVE = {
  'percent.of': [/^What is (\d+)% of ([\d,]+)\?$/, m => n(m[1]) * n(m[2]) / 100],
  'percent.reverse': [/After a (\d+)% (rise|cut), .*? is now ₹([\d,]+)\. What was it/, m => n(m[3]) * 100 / (100 + (m[2] === 'rise' ? 1 : -1) * n(m[1]))],
  'percent.passmark': [/needs (\d+)% of the maximum marks\. \w+ scored (\d+) marks and failed by (\d+) marks/, m => (n(m[2]) + n(m[3])) * 100 / n(m[1])],
  'profit.cost-back': [/was sold for ₹([\d,]+) at a (loss|profit) of (\d+)%/, m => n(m[1]) * 100 / (100 + (m[2] === 'loss' ? -1 : 1) * n(m[3]))],
  'profit.two-discounts': [/offers (\d+)% off the marked price, followed by a further (\d+)% off/, m => n(m[1]) + n(m[2]) - n(m[1]) * n(m[2]) / 100],
  'ratio.fourth': [/fourth proportional to (\d+), (\d+) and (\d+)\?/, m => n(m[2]) * n(m[3]) / n(m[1])],
  'average.target': [/average of (\d+) runs over (\d+) innings\..*?raise the average to (\d+)\?/, m => (n(m[2]) + 1) * n(m[3]) - n(m[2]) * n(m[1])],
  'interest.rate': [/will ₹([\d,]+) amount to ₹([\d,]+) in (\d+) years/, m => (n(m[2]) - n(m[1])) * 100 / (n(m[1]) * n(m[3]))],
  'interest.ci-si-gap': [/simple interest on ₹([\d,]+) at (\d+)% a year for 2 years\?/, m => n(m[1]) * n(m[2]) ** 2 / 10000],
  'timework.man-days': [/^(\d+) \w+ can .*? in (\d+) (?:days|hours)\. How many (?:days|hours) would (\d+) /, m => n(m[1]) * n(m[2]) / n(m[3])],
  'speed.platform': [/A train (\d+) m long, running at (\d+) km\/h, crosses a platform (\d+) m long/, m => (n(m[1]) + n(m[3])) / (n(m[2]) * 5 / 18)],
  'numbers.largest': [/(largest|smallest) (\d)-digit number that is exactly divisible by (\d+)\?/, m => {
    const d = n(m[3]), lo = 10 ** (n(m[2]) - 1), hi = 10 ** n(m[2]) - 1;
    if (m[1] === 'largest') { for (let x = hi; ; x--) if (x % d === 0) return x; }
    for (let x = lo; ; x++) if (x % d === 0) return x;
  }],
  'ages.intervals': [/ages of (\d+) children born at intervals of (\d+) years each is (\d+) years/, m => (n(m[3]) - n(m[2]) * n(m[1]) * (n(m[1]) - 1) / 2) / n(m[1])],
  'mixture.mean-price': [/mixes (\d+) kg of .*? costing ₹(\d+) per kg with (\d+) kg costing ₹(\d+) per kg/, m => (n(m[1]) * n(m[2]) + n(m[3]) * n(m[4])) / (n(m[1]) + n(m[3]))],
  'mensuration.path': [/(?:garden|lawn) (\d+) m long and (\d+) m wide has a path (\d+) m wide (all round it on the outside|running all round it on the inside)/, m => {
    const L = n(m[1]), W = n(m[2]), w = n(m[3]);
    return /outside/.test(m[4]) ? (L + 2 * w) * (W + 2 * w) - L * W : L * W - (L - 2 * w) * (W - 2 * w);
  }],
  'simplify.missing': [/\? × (\d+) = (\d+)% of ([\d,]+)/, m => n(m[2]) * n(m[3]) / 100 / n(m[1])],
  'simplify.bodmas': [/^What is (\d+) \+ (\d+) × (\d+) − (\d+) ÷ (\d+)\?$/, m => n(m[1]) + n(m[2]) * n(m[3]) - n(m[4]) / n(m[5])],
  'probability.dice': [/the sum of the two numbers is (\d+)\?$/, m => { let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b === n(m[1])) c++; return fr(c, 36); }],
  'probability.bag': [/(\d+) red, (\d+) blue and (\d+) green balls\. One ball is drawn at random\. What is the probability that it is red\?/, m => fr(n(m[1]), n(m[1]) + n(m[2]) + n(m[3]))],
  'data.pie': [/^The pie chart shows how a total of .*? is split\. How (much|many) (?!more)/, (m, q) => {
    const s = q.data.slices.find(x => q.q.includes(' ' + x.label + '?') || q.q.includes(' ' + x.label + ' each'));
    return q.data.total * s.pct / 100;
  }],
  'data.table-total': [/what was the total for (.+?) over /, (m, q) => q.data.rows.find(r => r[0] === m[1]).slice(1).reduce((a, b) => a + b, 0)],
};

test('an independent solver agrees with every answer it can check', () => {
  const rng = C.rngFrom(99);
  const checked = {};
  for (const [key, [re, solve]] of Object.entries(SOLVE)) {
    const [topic, id] = key.split('.');
    const f = FORMATS[topic].find(x => x.id === id);
    assert.ok(f, key);
    for (const lv of f.levels) for (let i = 0; i < RUNS * 2; i++) {
      const q = gen(f, lv, rng);
      const m = re.exec(q.q);
      if (!m) continue;
      const want = solve(m, q);
      if (typeof want === 'string') {
        assert.equal(right(q), want, `${q.q}\n  marked: ${right(q)}  solved: ${want}`);
        assert.equal(q.options.filter(o => o === want).length, 1, q.q);
      } else {
        const w = Math.round(want * 100) / 100;
        assert.equal(n(right(q)), w, `${q.q}\n  marked: ${right(q)}  solved: ${w}\n  options: ${q.options.join(' | ')}`);
        assert.equal(q.options.filter(o => n(o) === w).length, 1, `only one option is the answer: ${q.q} | ${q.options.join(' | ')}`);
      }
      checked[key] = (checked[key] || 0) + 1;
    }
  }
  assert.deepEqual(Object.keys(SOLVE).filter(k => !checked[k]), [], 'every solver found questions to check');
  assert.ok(Object.keys(checked).length >= 12);
});

test('the correct option is spread across positions', () => {
  const rng = C.rngFrom(7);
  const seen = [0, 0, 0, 0];
  let total = 0;
  every((topic, f, lv) => { for (let i = 0; i < 20; i++) { seen[gen(f, lv, rng).correct]++; total++; } });
  for (const c of seen) assert.ok(c > total * 0.18, `positions ${seen}`);
});

test('worked examples', () => {
  const pick = (topic, id, level, re, seed = 1) => {
    const f = FORMATS[topic].find(x => x.id === id), rng = C.rngFrom(seed);
    for (let i = 0; i < 20000; i++) { const q = gen(f, level, rng); if (re.test(q.q)) return q; }
    throw new Error('not found: ' + re);
  };
  // Successive changes: +50% then −50% is a 25% fall, not "no change".
  let q = pick('percent', 'successive', 'mid', /increased by 50% and then the new price is reduced by 50%/);
  assert.equal(right(q), '25% decrease');
  // A probability is shown in lowest terms: a sum of 7 on two dice is 6/36 = 1/6.
  q = pick('probability', 'dice', 'entry', /sum of the two numbers is 7\?/);
  assert.equal(right(q), '1/6');
  // Pie angles: each 1% is 3.6°.
  q = pick('data', 'pie', 'senior', /angle at the centre/);
  const s = q.data.slices.find(x => q.q.includes(`the ${x.label} slice`));
  assert.equal(n(right(q)), Math.round(s.pct * 3.6 * 100) / 100);
  // Data sets vary: more than the old sports-products table.
  const caps = new Set();
  const rng = C.rngFrom(3);
  for (const f of FORMATS.data) for (let i = 0; i < 40; i++) { const x = gen(f, f.levels[0], rng); if (x.data) caps.add(x.data.caption.split(/,| \(/)[0]); }
  assert.ok(caps.size >= 8, [...caps].join(' / '));
});
