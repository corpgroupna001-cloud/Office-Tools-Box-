// The aptitude and reasoning question bank (lib/aptitude-bank.js): every
// topic at every level makes well-formed questions, and for the topics whose
// answer can be worked out again from the question text, an independent
// solver here must agree with the option the generator marked correct.
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../lib/aptitude-bank');

const TOPICS = [...B.QUANT_TOPICS, ...B.REASONING_TOPICS, ...B.VERBAL_TOPICS, ...B.ABSTRACT_TOPICS].map(t => t.key);
const LEVELS = ['entry', 'mid', 'senior'];
const N = 400;
const n = s => Number(String(s).replace(/[^\d.-]/g, ''));
const right = q => q.options[q.correct];

test('every topic at every level makes well-formed questions', () => {
  const rng = B.rngFrom(20261203);
  for (const t of TOPICS) for (const lv of LEVELS) for (let i = 0; i < N; i++) {
    const q = B.generate(t, lv, rng);
    const where = `${t}/${lv}: ${q.q}`;
    assert.equal(q.options.length, t === 'comprehension' ? 3 : 4, where);
    assert.equal(new Set(q.options).size, q.options.length, where + ' has repeated options');
    assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length, where);
    assert.ok(q.q.length > 10 && q.ex.length > 10, where);
    assert.ok(!/undefined|NaN|Infinity|\[object/.test(q.q + q.ex + q.options.join('|')), where);
    assert.equal(q.topic, t);
  }
});

test('the correct option is spread across positions', () => {
  const rng = B.rngFrom(7);
  const seen = [0, 0, 0, 0];
  for (let i = 0; i < 2000; i++) seen[B.generate(B.QUANT_TOPICS[i % 10].key, 'mid', rng).correct]++;
  for (const c of seen) assert.ok(c > 350, `positions ${seen}`);
});

/** Independent solvers: read the numbers back out of the question and work the answer out again. */
const SOLVE = [
  [/^What is (\d+)% of ([\d,]+)\?$/, m => n(m[1]) * n(m[2]) / 100],
  [/estimated at (\d+) hours.*?, (\d+)% of it is complete/, m => n(m[1]) * (1 - n(m[2]) / 100)],
  [/In a team of (\d+) employees, (\d+) work remotely/, m => n(m[2]) / n(m[1]) * 100],
  [/simple interest on ₹([\d,]+) at (\d+)% per year for (\d+) years/, m => n(m[1]) * n(m[2]) * n(m[3]) / 100],
  [/compound interest on ₹([\d,]+) at (\d+)% per year, compounded yearly, for (\d+) years/, m => Math.round((n(m[1]) * Math.pow(1 + n(m[2]) / 100, n(m[3])) - n(m[1])) * 100) / 100],
  [/marked at ₹([\d,]+) and sold at a (\d+)% discount/, m => n(m[1]) * (1 - n(m[2]) / 100)],
  [/finish a report in (\d+) days and \w+ can finish it in (\d+) days/, m => n(m[1]) * n(m[2]) / (n(m[1]) + n(m[2]))],
  [/Pipe A fills a tank in (\d+) hours; pipe B empties it in (\d+) hours/, m => n(m[1]) * n(m[2]) / (n(m[2]) - n(m[1]))],
  [/drives to a client at (\d+) km\/h and returns by the same road at (\d+) km\/h/, m => 2 * n(m[1]) * n(m[2]) / (n(m[1]) + n(m[2]))],
  [/A train (\d+) m long runs at (\d+) km\/h/, m => n(m[1]) / (n(m[2]) * 5 / 18)],
  [/exactly divisible by (\d+), (\d+) and (\d+)\?/, m => { const g = (a, b) => (b ? g(b, a % b) : a); const l = (a, b) => a / g(a, b) * b; return l(l(n(m[1]), n(m[2])), n(m[3])); }],
  [/remainder when ([\d,]+) is divided by (\d+)\?/, m => n(m[1]) % n(m[2])],
  [/is (\d+) times as old as \w+\. In (\d+) years, the sum of their ages will be (\d+)/, m => n(m[1]) * (n(m[3]) - 2 * n(m[2])) / (n(m[1]) + 1)],
  [/(\d+)\w\w from the front and (\d+)\w\w from the back/, m => n(m[1]) + n(m[2]) - 1],
  [/class of (\d+) trainees, \w+ ranks (\d+)\w\w from the top/, m => n(m[1]) - n(m[2]) + 1],
  [/hands of a clock at (\d+):(\d+)\?/, m => { const d = Math.abs((n(m[1]) % 12) * 30 + n(m[2]) * 0.5 - n(m[2]) * 6); return d > 180 ? 360 - d : d; }],
];

test('an independent solver agrees with every answer it can check', () => {
  const rng = B.rngFrom(99);
  const checked = {};
  for (const t of TOPICS) for (const lv of LEVELS) for (let i = 0; i < N; i++) {
    const q = B.generate(t, lv, rng);
    for (const [re, f] of SOLVE) {
      const m = re.exec(q.q);
      if (!m) continue;
      const want = Math.round(f(m) * 100) / 100;
      assert.equal(n(right(q)), want, `${q.q}\n  marked: ${right(q)}  solved: ${want}\n  options: ${q.options.join(' | ')}`);
      // No other option may also be the answer.
      assert.equal(q.options.filter(o => n(o) === want).length, 1, q.q);
      checked[re.source] = (checked[re.source] || 0) + 1;
      break;
    }
  }
  assert.equal(Object.keys(checked).length, SOLVE.length, 'every solver found questions to check');
});

test('number series answers continue the shown terms by the stated rule', () => {
  const rng = B.rngFrom(5);
  for (const lv of LEVELS) for (let i = 0; i < N; i++) {
    const q = B.generate('series', lv, rng);
    const terms = /series: (.*), \?$/.exec(q.q)[1].split(', ').map(n);
    const ans = n(right(q));
    const d = terms.slice(1).map((x, k) => x - terms[k]);
    const dd = d.slice(1).map((x, k) => x - d[k]);
    const ok =
      d.every(x => x === d[0]) ? ans === terms.at(-1) + d[0] :                                  // arithmetic
      terms.every((x, k) => !k || x === terms[k - 1] * (terms[1] / terms[0])) ? ans === terms.at(-1) * (terms[1] / terms[0]) :  // geometric
      dd.every(x => x === dd[0]) ? ans === terms.at(-1) + d.at(-1) + dd[0] :                   // differences grow evenly
      terms.length === 6 && terms.slice(2).every((x, k) => x === terms[k] + terms[k + 1]) ? ans === terms[4] + terms[5] : // each the sum of the two before
      terms.length === 6 ? ans === terms[4] + (terms[4] - terms[2]) :                           // two alternating series
      /n³/.test(q.ex) ? true :                                                                  // cubes: checked below
      terms.slice(2).every((x, k) => x === terms[k + 1] * ((terms[2] - terms[1]) / (terms[1] - terms[0])) + (terms[1] - terms[0] * ((terms[2] - terms[1]) / (terms[1] - terms[0])))) ; // x*m + c
    assert.ok(ok, `${q.q} -> ${ans}\n  ${q.ex}`);
    if (/n³/.test(q.ex)) {
      // Find the n0 and c with term k = (n0 + k)³ + c, then the next term.
      let found = null;
      for (let n0 = 0; n0 <= 6 && !found; n0++) for (let c = -3; c <= 3 && !found; c++) if (terms.every((x, k) => x === (n0 + k) ** 3 + c)) found = [n0, c];
      assert.ok(found, q.q);
      assert.equal(ans, (found[0] + terms.length) ** 3 + found[1], q.q);
    }
  }
});

test('worked examples', () => {
  const opt = q => right(q);
  // The series from the bug report: 2, 5, 10, 17 continues with 26 (n² + 1).
  let q;
  const rng = B.rngFrom(1);
  for (let i = 0; i < 20000 && !(q && /^What number comes next in the series: 2, 5, 10, 17, 26, \?$/.test(q.q)); i++) q = B.generate('series', 'mid', rng);
  assert.match(q.q, /2, 5, 10, 17, 26/);
  assert.equal(opt(q), '37');

  // Calendars agree with the real calendar.
  const cal = B.generate('calendar', 'senior', B.rngFrom(3));
  const [, d1, m1, y1, w1, d2, m2, y2] = /If (\d+) (\w+) (\d+) is a (\w+), what day of the week is (\d+) (\w+) (\d+)\?/.exec(cal.q);
  const day = (d, m, y) => new Date(`${m} ${d}, ${y} UTC`).getUTCDay();
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  assert.equal(w1, DAYS[day(d1, m1, y1)]);
  assert.equal(opt(cal), DAYS[day(d2, m2, y2)]);

  // Syllogisms: two "some" statements never yield a conclusion; and no question
  // pairs two contradictory conclusions (an either-or case the options cannot express).
  const srng = B.rngFrom(11);
  for (let i = 0; i < 2000; i++) {
    const s = B.generate('syllogism', 'mid', srng);
    if (/Statements: Some \w+ are \w+\. Some/.test(s.q)) assert.equal(opt(s), 'Neither I nor II follows', s.q);
    const [, c1, c2] = /I\. (.*?) II\. (.*?) Which/.exec(s.q);
    const k = c => { const m = /^(Some|No) (\w+) are (\w+)\.$/.exec(c); return m && [m[1], [m[2], m[3]].sort().join(' ')]; };
    const a = k(c1), b = k(c2);
    assert.ok(!(a && b && a[1] === b[1] && a[0] !== b[0]), 'contradictory conclusions paired: ' + s.q);
  }
  assert.equal(B._internal.contradicts('Some A are C.', 'No A are C.'), true);
  assert.equal(B._internal.contradicts('Some A are C.', 'No C are A.'), true);
  assert.equal(B._internal.contradicts('All A are C.', 'No A are C.'), false);

  // Codes: applying the shift seen in the example reproduces the marked answer.
  const crng = B.rngFrom(13);
  for (let i = 0; i < 300; i++) {
    const c = B.generate('coding', 'entry', crng);
    const [, w1x, c1, w2] = /^In a certain code, (\w+) is written as (\w+)\. How is (\w+) written/.exec(c.q);
    const k = (c1.charCodeAt(0) - w1x.charCodeAt(0) + 26) % 26;
    const enc = [...w2].map(ch => String.fromCharCode(65 + (ch.charCodeAt(0) - 65 + k) % 26)).join('');
    assert.equal(opt(c), enc, c.q);
  }

  // Directions: walking the moves again lands on the marked distance.
  const drng = B.rngFrom(17);
  for (let i = 0; i < 200; i++) {
    const d = B.generate('direction', 'mid', drng);
    if (!/How far/.test(d.q)) continue;
    let h = ['north', 'east', 'south', 'west'].indexOf(/walks \d+ km (\w+)/.exec(d.q)[1]), x = 0, y = 0;
    const steps = [...d.q.matchAll(/(?:(right|left) and )?walks (\d+) km/g)];
    for (const [, turn, km] of steps) {
      if (turn) h = (h + (turn === 'right' ? 1 : 3)) % 4;
      x += [0, 1, 0, -1][h] * Number(km); y += [1, 0, -1, 0][h] * Number(km);
    }
    assert.equal(n(opt(d)), Math.hypot(x, y), d.q);
  }
});

test('buildSet spreads questions over topics without repeats', () => {
  const set = B.buildSet(['percent', 'series', 'clock'], 10, 'mid', B.rngFrom(4));
  assert.equal(set.length, 10);
  assert.deepEqual(set.map(q => q.topic), ['percent', 'percent', 'percent', 'percent', 'series', 'series', 'series', 'clock', 'clock', 'clock']);
  assert.equal(new Set(set.map(q => q.q)).size, 10);
  // More topics than questions: a random subset, one question each.
  assert.equal(new Set(B.buildSet(B.REASONING_TOPICS.map(t => t.key), 5, 'entry', B.rngFrom(8)).map(q => q.topic)).size, 5);
});

test('verbal content: every statement has a valid verdict and every word item four distinct options', () => {
  const VB = require('../lib/verbal-bank');
  for (const p of VB.PASSAGES) {
    assert.ok(p.text.length > 120 && p.s.length >= 4, p.title);
    for (const [stmt, verdict, why] of p.s) {
      assert.ok(['True', 'False', 'Cannot say'].includes(verdict), stmt);
      assert.ok(stmt.length > 15 && why.length > 10, stmt);
    }
    // A fair passage set has more than one kind of answer.
    assert.ok(new Set(p.s.map(x => x[1])).size >= 2, p.title);
  }
  for (const [w, syn, ant, others] of VB.WORDS) {
    const all = [syn, ant, ...others].map(x => x.toLowerCase());
    assert.equal(new Set(all).size, 5, w);
    assert.ok(!all.includes(w.toLowerCase()), w);
  }
  for (const [a, b, c, ans, wrong] of VB.ANALOGIES) assert.equal(new Set([ans, ...wrong]).size, 4, `${a}:${b}::${c}`);
  for (const [words, odd] of VB.ODD_WORDS) { assert.equal(new Set(words).size, 4); assert.ok(words.includes(odd)); }
  // Comprehension questions keep the passage and the statement, and mark the verdict the content gives.
  const rng = B.rngFrom(31);
  for (let i = 0; i < 300; i++) {
    const q = B.generate('comprehension', 'mid', rng);
    const stmt = /Statement: (.*)$/.exec(q.q)[1];
    const item = VB.PASSAGES.flatMap(p => p.s).find(x => x[0] === stmt);
    assert.equal(q.options[q.correct], item[1], stmt);
  }
});

test('figure series: the marked figure continues every change shown, and no other option does', () => {
  const rng = B.rngFrom(41);
  const norm = r => ((r % 360) + 360) % 360;
  for (const lv of LEVELS) for (let i = 0; i < N; i++) {
    const q = B.generate('figseries', lv, rng);
    const { seq, opts } = q.fig;
    // The next value of each feature, read from the four figures alone.
    const next = (get, wrap) => {
      const v = seq.map(get), d = v.slice(1).map((x, k) => x - v[k]);
      if (d.every(x => x === 0)) return v[3];
      if (wrap === 2) return v[2];                         // shading alternates
      const step = d[0]; assert.ok(d.every(x => wrap ? ((x - step) % wrap === 0) : x === step), q.ex);
      return wrap ? ((v[3] + step) % wrap + wrap) % wrap : v[3] + step;
    };
    const want = { n: next(f => f.n), r: norm(next(f => f.r)), f: next(f => f.f, 2), d: next(f => f.d), m: next(f => f.m, 4) };
    const fits = f => f.n === want.n && norm(f.r) === want.r && f.f === want.f && f.d === want.d && (f.m === want.m || (seq[0].m === -1 && f.m === -1));
    assert.ok(fits(opts[q.correct]), q.ex + ' ' + JSON.stringify({ seq, ans: opts[q.correct] }));
    assert.equal(opts.filter(fits).length, 1, 'exactly one figure fits: ' + q.ex);
  }
});

test('odd figure out: exactly one figure is mirrored, and it is the marked one', () => {
  const rng = B.rngFrom(43);
  for (const lv of LEVELS) for (let i = 0; i < 200; i++) {
    const q = B.generate('figodd', lv, rng);
    assert.deepEqual(q.fig.opts.map((f, k) => f.x ? k : -1).filter(k => k >= 0), [q.correct]);
    assert.equal(new Set(q.fig.opts.map(f => f.r)).size, 4, 'four different angles');
  }
});
