// The verbal and non-verbal formats (lib/aptitude/verbal.js, figures.js) and
// the hand-checked content behind them (lib/verbal-bank.js). Every format at
// every level makes well-formed questions; the figure answers are worked out
// again here, independently of the generators, from the figures alone.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/aptitude/core');
const V = require('../lib/aptitude/verbal');
const F = require('../lib/aptitude/figures');
const VB = require('../lib/verbal-bank');

const RUNS = 150;
const distinct = xs => new Set(xs).size === xs.length;

test('verbal content: every set has enough items, distinct options, and answers among them', () => {
  assert.ok(VB.PASSAGES.length >= 20);
  for (const p of VB.PASSAGES) {
    assert.ok(p.text.length > 120 && p.s.length >= 4, p.title);
    assert.ok(new Set(p.s.map(x => x[1])).size >= 2, p.title);
    for (const [stmt, verdict, why] of p.s) {
      assert.ok(['True', 'False', 'Cannot say'].includes(verdict), stmt);
      assert.ok(stmt.length > 15 && why.length > 10, stmt);
    }
    if (p.main) { assert.ok(distinct([p.main[0], ...p.main[1]]) && p.main[1].length === 3, p.title); }
    for (const [word, meaning, wrong] of p.wic || []) {
      assert.ok(new RegExp(`\\b${word}\\b`, 'i').test(p.text), `${word} is in ${p.title}`);
      assert.ok(distinct([meaning, ...wrong]) && wrong.length === 3, word);
    }
  }
  assert.ok(VB.PASSAGES.filter(p => p.main).length >= 10 && VB.PASSAGES.filter(p => p.wic).length >= 10);
  assert.ok(VB.PASSAGES.filter(p => p.purpose).length >= 8);
  for (const p of VB.PASSAGES.filter(x => x.purpose)) assert.ok(distinct([p.purpose[0], ...p.purpose[1]]) && p.purpose[1].length === 3 && p.purpose[2].length > 10, p.title);
  assert.ok(distinct(VB.PASSAGES.map(p => p.text)) && distinct(VB.PASSAGES.flatMap(p => p.s.map(x => x[0]))), 'no passage or statement appears twice');
  assert.ok(VB.ARGUMENTS.length >= 8);
  assert.ok(distinct(VB.ARGUMENTS.map(a => a.text)));
  for (const a of VB.ARGUMENTS) {
    assert.ok(a.text.length > 120, a.title);
    for (const part of ['infer', 'assume', 'strengthen', 'weaken']) {
      const [ans, wrong, why] = a[part];
      assert.ok(wrong.length === 3 && distinct([ans, ...wrong]) && why.length > 10, `${a.title}.${part}`);
    }
  }
  assert.ok(VB.WORDS.length >= 40 && VB.ANALOGIES.length >= 28 && VB.ODD_WORDS.length >= 28);
  for (const [w, syn, ant, others] of VB.WORDS) {
    const all = [syn, ant, ...others].map(x => x.toLowerCase());
    assert.ok(distinct(all) && all.length === 5 && !all.includes(w.toLowerCase()), w);
  }
  for (const [a, b, c, ans, wrong] of VB.ANALOGIES) assert.ok(distinct([ans, ...wrong]) && wrong.length === 3, `${a}:${b}::${c}`);
  for (const [words, odd] of VB.ODD_WORDS) assert.ok(distinct(words) && words.length === 4 && words.includes(odd));
  for (const [pairs, odd] of VB.ODD_PAIRS) assert.ok(distinct(pairs) && pairs.length === 4 && pairs.includes(odd));
  for (const [three, ans, wrong] of VB.GROUPS) assert.ok(distinct([...three, ans, ...wrong]) && three.length === 3 && wrong.length === 3, ans);
  assert.ok(VB.SENTENCES.length >= 30 && VB.SENTENCES2.length >= 10);
  for (const [s, ans, wrong] of VB.SENTENCES) assert.ok((s.match(/___/g) || []).length === 1 && distinct([ans, ...wrong]) && wrong.length === 3, s);
  for (const [s, ans, wrong] of VB.SENTENCES2) {
    assert.ok((s.match(/___/g) || []).length === 2 && ans.length === 2 && wrong.length === 3, s);
    assert.ok(distinct([ans, ...wrong].map(p => p.join('|'))), s);
  }
  assert.ok(VB.SPELLING.length >= 30);
  for (const [w, bad] of VB.SPELLING) assert.ok(distinct([w, ...bad]) && bad.length === 3, w);
  assert.ok(distinct(VB.SPELLING.map(x => x[0])));
  assert.ok(VB.ERRORS.filter(e => e[1] < 4).length >= 25 && VB.ERRORS.filter(e => e[1] === 4).length >= 8);
  for (const [parts, at, fix, rule] of VB.ERRORS) {
    assert.ok(parts.length === 4 && distinct(parts) && Number.isInteger(at) && at >= 0 && at <= 4 && rule.length > 10, parts.join(' '));
    if (at < 4) assert.ok(fix && fix !== parts[at], parts.join(' '));
    else assert.equal(fix, '');
  }
  assert.ok(VB.JUMBLES.length >= 15);
  for (const [sents, why] of VB.JUMBLES) assert.ok(sents.length === 4 && distinct(sents) && why.length > 5);
  assert.ok(VB.IDIOMS.length >= 25);
  for (const [idiom, meaning, wrong] of VB.IDIOMS) assert.ok(distinct([meaning, ...wrong]) && wrong.length === 3, idiom);
  assert.ok(distinct(VB.IDIOMS.map(x => x[1])), 'no two idioms share a meaning');
});

/** Option counts by format: true/false/cannot say is 3, spotting errors 5, the rest 4. */
const optionCount = (topic, id) => (topic === 'comprehension' && id === 'tfcs' ? 3 : topic === 'errorspot' && id === 'part' ? 5 : 4);

test('every verbal and figure format at every level makes well-formed questions', () => {
  const rng = C.rngFrom(20261209);
  const r = C.tools(rng);
  for (const M of [V, F]) {
    assert.deepEqual(Object.keys(M.FORMATS).sort(), M.TOPICS.map(t => t.key).sort());
    for (const t of M.TOPICS) assert.ok(t.name && t.d && t.tip, t.key);
    for (const [topic, formats] of Object.entries(M.FORMATS)) {
      assert.ok(distinct(formats.map(f => f.id)), `${topic}: format ids are unique`);
      for (const lv of C.LEVELS) assert.ok(formats.some(f => f.levels.includes(lv)), `${topic} has a format at ${lv}`);
      for (const f of formats) for (const lv of f.levels) for (let i = 0; i < RUNS; i++) {
        let q;
        for (let k = 0; k < 8 && !q; k++) { try { q = f.gen(r, lv); } catch (e) { if (k === 7) throw e; } }
        const where = `${topic}.${f.id}/${lv}: ${q.q}`;
        assert.equal(q.options.length, optionCount(topic, f.id), where);
        assert.ok(distinct(q.options), where + ' has repeated options');
        assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length, where);
        assert.ok(q.q.length > 10 && q.ex.length > 10, where);
        assert.ok(!/undefined|NaN|Infinity|\[object/.test(q.q + q.ex + q.options.join('|')), where);
        if (topic === 'comprehension' || topic === 'inference') assert.match(q.q, /\n\n[\s\S]{100,}\n\n(Statement|Question): /, where);
        if (q.fig) {
          assert.equal(q.fig.opts.length, 4, where);
          assert.ok(distinct(q.fig.opts.map(F.fkey)), where + ' has two figures alike');
          for (const g of [...q.fig.opts, ...(q.fig.seq || []), ...(q.fig.grid || []), ...(q.fig.pair || []), ...(q.fig.given ? [q.fig.given] : [])]) assert.ok(F._internal.valid(g), where + ' ' + JSON.stringify(g));
        }
      }
    }
  }
});

test('verbal answers match the content they came from', () => {
  const r = C.tools(C.rngFrom(31));
  const gen = (topic, id) => V.FORMATS[topic].find(f => f.id === id).gen(r, 'mid');
  const right = q => q.options[q.correct];
  for (let i = 0; i < 300; i++) {
    let q = gen('comprehension', 'tfcs');
    const stmt = /Statement: (.*)$/.exec(q.q)[1];
    assert.equal(right(q), VB.PASSAGES.flatMap(p => p.s).find(x => x[0] === stmt)[1], stmt);

    q = gen('comprehension', 'supported');
    const all = VB.PASSAGES.flatMap(p => p.s);
    assert.equal(all.find(x => x[0] === right(q))[1], 'True');
    assert.ok(q.options.filter(o => all.find(x => x[0] === o)[1] === 'True').length === 1, q.q);

    q = gen('comprehension', 'contradicted');
    assert.equal(all.find(x => x[0] === right(q))[1], 'False');
    assert.ok(q.options.filter(o => all.find(x => x[0] === o)[1] === 'False').length === 1, q.q);

    q = gen('comprehension', 'cannot-say');
    assert.equal(all.find(x => x[0] === right(q))[1], 'Cannot say');
    assert.equal(q.options.filter(o => all.find(x => x[0] === o)[1] === 'Cannot say').length, 1, q.q);

    // Statements I to III: which are true, worked out again from the bank.
    q = gen('comprehension', 'which-true');
    const shown = [...q.q.matchAll(/^(I|II|III)\. (.*)$/gm)].map(m => m[2]);
    assert.equal(shown.length, 3, q.q);
    const trueOnes = shown.map((x, k) => (all.find(y => y[0] === x)[1] === 'True' ? ['I', 'II', 'III'][k] : null)).filter(Boolean);
    assert.ok(trueOnes.length >= 1, q.q);
    const label = trueOnes.length === 1 ? `${trueOnes[0]} only` : trueOnes.length === 2 ? `${trueOnes[0]} and ${trueOnes[1]} only` : 'I, II and III';
    assert.equal(right(q), label, q.q);
    assert.ok(distinct(q.options), q.q);

    q = gen('comprehension', 'purpose');
    const pp = VB.PASSAGES.find(x => q.q.includes(x.text));
    assert.equal(right(q), pp.purpose[0]);

    for (const part of ['infer', 'assume', 'strengthen', 'weaken']) {
      q = gen('inference', part);
      const a = VB.ARGUMENTS.find(x => q.q.includes(`\n\n${x.text}\n\n`));
      assert.equal(right(q), a[part][0], q.q);
      assert.deepEqual(q.options.filter(o => o !== a[part][0]).sort(), a[part][1].slice().sort(), q.q);
    }

    q = gen('synonyms', 'closest');
    const w = /"(\w+)"/.exec(q.q)[1].toLowerCase();
    assert.equal(right(q).toLowerCase(), VB.WORDS.find(x => x[0].toLowerCase() === w)[1].toLowerCase());

    q = gen('errorspot', 'part');
    const e = VB.ERRORS.find(x => q.q.endsWith(x[0].map((p, k) => `(${'ABCD'[k]}) ${p}`).join(' ')));
    assert.equal(q.correct, e[1], q.q);

    q = gen('parajumble', 'order');
    const lines = Object.fromEntries(q.q.split('\n').filter(l => /^[PQRS]\. /.test(l)).map(l => [l[0], l.slice(3)]));
    const j = VB.JUMBLES.find(x => x[0].includes(lines.P));
    assert.equal([...right(q)].map(l => lines[l]).join('|'), j[0].join('|'));

    q = gen('spelling', 'misspelt');
    assert.ok(!VB.SPELLING.some(x => x[0] === right(q)) && q.options.filter(o => VB.SPELLING.some(x => x[0] === o)).length === 3, q.q);

    q = gen('idioms', 'which-idiom');
    const meaning = /"(.*)"\?$/.exec(q.q)[1];
    assert.equal(VB.IDIOMS.find(x => x[0] === right(q))[1].toLowerCase(), meaning);
  }
});

/* ------------------------------------------------------------ figures */
// Independent solvers: they look only at the figures the question shows.
const norm = r => ((r % 360) + 360) % 360;
const key = f => [f.k, f.n || 0, norm(f.r || 0), f.f ? 1 : 0, f.d || 0, f.m == null ? -1 : f.m, f.x ? 1 : 0].join('|');
const MODS = { r: 360, m: 4 };
const sub = (feat, a, b) => (MODS[feat] ? norm2(b - a, MODS[feat]) : b - a);
const norm2 = (v, m) => ((v % m) + m) % m;
const add = (feat, a, s) => (MODS[feat] ? (a < 0 && feat === 'm' ? a : norm2(a + s, MODS[feat])) : a + s);

/** Next of four values: all the same, two alternating, or one steady step. */
function next4(feat, v) {
  if (v.every(x => x === v[0])) return v[0];
  if (v[0] === v[2] && v[1] === v[3]) return v[2];
  const d = sub(feat, v[0], v[1]);
  assert.ok(typeof v[0] === 'number' && v.every((x, i) => !i || sub(feat, v[i - 1], x) === d), `${feat}: ${v}`);
  return add(feat, v[3], d);
}

/** The bottom-right value of a 3 x 3 grid; every rule that fits the shown cells must agree. */
function grid9(feat, g) {
  const at = (i, j) => g[i * 3 + j], found = [];
  if ([0, 1, 2].every(j => at(0, j) === at(1, j)) && at(2, 0) === at(0, 0) && at(2, 1) === at(0, 1)) found.push(at(0, 2));
  if ([0, 1].every(i => at(i, 0) === at(i, 1) && at(i, 1) === at(i, 2)) && at(2, 0) === at(2, 1)) found.push(at(2, 0));
  const row = i => [at(i, 0), at(i, 1), at(i, 2)];
  if (new Set(row(0)).size === 3 && row(1).every(v => row(0).includes(v)) && new Set(row(1)).size === 3 && at(2, 0) !== at(2, 1) && row(0).includes(at(2, 0)) && row(0).includes(at(2, 1)))
    found.push(row(0).find(v => v !== at(2, 0) && v !== at(2, 1)));
  if (typeof g[0] === 'number' && !(feat === 'm' && g.includes(-1))) {
    const s = sub(feat, at(0, 0), at(0, 1));
    if ([0, 1].every(i => sub(feat, at(i, 0), at(i, 1)) === s && sub(feat, at(i, 1), at(i, 2)) === s) && sub(feat, at(2, 0), at(2, 1)) === s) found.push(add(feat, at(2, 1), s));
    const t = sub(feat, at(0, 0), at(1, 0));
    if ([0, 1].every(j => sub(feat, at(0, j), at(1, j)) === t && sub(feat, at(1, j), at(2, j)) === t) && sub(feat, at(0, 2), at(1, 2)) === t) found.push(add(feat, at(1, 2), t));
  }
  return found.length && found.every(x => x === found[0]) ? found[0] : undefined;
}

function solveFig(topic, q) {
  const fig = q.fig;
  if (topic === 'figseries') {
    const out = {};
    for (const f of ['k', 'n', 'r', 'f', 'd', 'm', 'x']) out[f] = next4(f, fig.seq.map(s => s[f]));
    return [key(out)];
  }
  if (topic === 'figmatrix') {
    const out = {};
    const whole = grid9('shape', fig.grid.map(c => [c.k, c.n, norm(c.r), c.x].join('|')));
    if (whole) { const c = fig.grid.find(x => [x.k, x.n, norm(x.r), x.x].join('|') === whole); Object.assign(out, { k: c.k, n: c.n, r: c.r, x: c.x }); }
    else for (const f of ['k', 'n', 'r', 'x']) out[f] = grid9(f, fig.grid.map(c => c[f]));
    for (const f of ['f', 'd', 'm']) out[f] = grid9(f, fig.grid.map(c => c[f]));
    assert.ok(Object.values(out).every(v => v !== undefined), q.ex + ' ' + JSON.stringify(fig.grid));
    return [key(out)];
  }
  if (topic === 'figanalogy') {
    const [A, B, Cf] = fig.pair;
    assert.equal(A.k, B.k);
    const flip = A.x !== B.x;
    const turn = norm(B.r - (flip ? -A.r : A.r));
    return [key({ k: Cf.k, n: Cf.n + B.n - A.n, r: (flip ? -Cf.r : Cf.r) + turn, f: A.f !== B.f ? 1 - Cf.f : Cf.f, d: Cf.d + B.d - A.d,
      m: Cf.m < 0 ? -1 : norm2(Cf.m + B.m - A.m, 4), x: flip ? 1 - Cf.x : Cf.x })];
  }
  if (topic === 'mirror') {
    const g = fig.given, chiral = g.k === 'flag' || g.k === 'L';
    const v = fig.line === 'vertical';
    assert.ok(['vertical', 'horizontal'].includes(fig.line));
    // Reflect the corner square and the shape: vertical mirror x -> -x; water y -> -y (= mirror then half turn).
    const m = g.m < 0 ? -1 : (v ? [1, 0, 3, 2] : [3, 2, 1, 0])[g.m];
    return [key({ ...g, r: v ? -g.r : 180 - g.r, x: chiral ? 1 - g.x : 0, m })];
  }
  return null;
}

test('figures: the marked option is the one an independent solver finds, and no other option is', () => {
  const r = C.tools(C.rngFrom(41));
  const counts = {};
  for (const [topic, formats] of Object.entries(F.FORMATS)) for (const f of formats) for (const lv of f.levels) for (let i = 0; i < 300; i++) {
    const q = f.gen(r, lv);
    const keys = q.fig.opts.map(key);
    if (topic === 'figodd') {
      // Odd one out: the marked figure alone breaks the rule its explanation names.
      const opts = q.fig.opts;
      const breaks = f.id === 'mirror' ? opts.map(o => o.x !== opts.find((_, k) => k !== q.correct).x)
        : f.id === 'count' ? opts.map(o => o.d !== o.n)
        : opts.map(o => o.m !== { 45: 1, 135: 2, 225: 3, 315: 0 }[norm(o.r)]);
      assert.deepEqual(breaks.map((b, k) => (b ? k : -1)).filter(k => k >= 0), [q.correct], q.ex);
      if (f.id === 'mirror') assert.equal(new Set(opts.map(o => norm(o.r))).size, 4, 'four different angles');
    } else {
      const want = solveFig(topic, q);
      assert.equal(keys[q.correct], want[0], `${topic}.${f.id}/${lv}: ${q.ex}\n${JSON.stringify(q.fig)}`);
      assert.equal(keys.filter(k => k === want[0]).length, 1, `${topic}.${f.id}: exactly one option fits`);
    }
    counts[`${topic}.${f.id}`] = (counts[`${topic}.${f.id}`] || 0) + 1;
  }
  assert.ok(Object.keys(counts).length >= 15);
});

test('figures: the correct option is spread across positions and the explanation names it', () => {
  const r = C.tools(C.rngFrom(43));
  const seen = [0, 0, 0, 0];
  for (const formats of Object.values(F.FORMATS)) for (const f of formats) for (let i = 0; i < 200; i++) {
    const q = f.gen(r, f.levels[f.levels.length - 1]);
    seen[q.correct]++;
    assert.match(q.ex, new RegExp(`[Ff]igure ${'ABCD'[q.correct]}\\b`), q.ex);
  }
  const total = seen.reduce((a, b) => a + b, 0);
  for (const c of seen) assert.ok(c > total * 0.18, `positions ${seen}`);
});

test('the browser renderer draws every shape and layout', () => {
  global.window = {};
  require('../aitest/figures.js');
  const A = global.window.AptFigures;
  for (const k of ['arrow', 'poly', 'star', 'flag', 'L', 'clock', 'half']) {
    const svg = A.svg({ k, n: 5, r: 90, f: 1, d: 3, m: 2, x: 1 });
    assert.match(svg, /^<svg class="fig" viewBox="0 0 80 80"/);
    assert.ok(!/NaN|undefined/.test(svg), k);
    assert.equal((svg.match(/<circle cx="\d+(\.\d+)?" cy="72"/g) || []).length, 3, k + ' dots');
  }
  const r = C.tools(C.rngFrom(3));
  for (const [topic, cls] of [['figseries', 'apt-seq'], ['figmatrix', 'apt-fg-grid'], ['figanalogy', 'apt-fg-pair'], ['mirror', 'apt-fg-given']]) {
    const html = A.promptHtml(F.FORMATS[topic][0].gen(r, 'mid').fig);
    assert.ok(html.includes(cls) && html.includes('role="img"'), topic);
  }
  assert.equal(A.promptHtml({ opts: [] }), '');
  assert.match(A.css, /\.apt-fg-grid/);
  delete global.window;
});
