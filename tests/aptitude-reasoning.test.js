// The logical-reasoning formats (lib/aptitude/reasoning.js): every format at
// every level makes well-formed questions, and for the formats whose answer
// can be worked out again from the question text, an independent solver here
// must agree with the option the generator marked correct.
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../lib/aptitude/core');
const { TOPICS, FORMATS } = require('../lib/aptitude/reasoning');

const RUNS = 150;
const n = s => Number(String(s).replace(/[^\d.-]/g, ''));
const right = q => q.options[q.correct];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** One question from a format, retried like the registry does. */
function gen(topic, id, level, rng) {
  const f = FORMATS[topic].find(x => x.id === id);
  let err;
  for (let i = 0; i < 8; i++) { try { return f.gen(C.tools(rng), level); } catch (e) { err = e; } }
  throw err;
}
/** Many questions from one format, at each of its levels. */
function* many(topic, id, runs = RUNS, seed = 1) {
  const rng = C.rngFrom(seed);
  const f = FORMATS[topic].find(x => x.id === id);
  for (const lv of f.levels) for (let i = 0; i < runs; i++) yield { q: gen(topic, id, lv, rng), lv };
}
const optionCount = (topic, id) => (topic === 'sufficiency' || (topic === 'inequality' && ['direct', 'combined', 'coded'].includes(id)) ? 5 : 4);

test('every topic has at least five formats, two at each level, with unique ids', () => {
  assert.equal(TOPICS.length, 16);
  for (const t of TOPICS) {
    const fs = FORMATS[t.key];
    assert.ok(fs && fs.length >= 5, `${t.key} has ${fs && fs.length} formats`);
    assert.equal(new Set(fs.map(f => f.id)).size, fs.length, `${t.key} ids are unique`);
    for (const lv of ['entry', 'mid', 'senior']) assert.ok(fs.filter(f => f.levels.includes(lv)).length >= 2, `${t.key} at ${lv}`);
    for (const f of fs) { assert.match(f.id, /^[a-z][a-z-]*$/); assert.ok(f.levels.length && f.levels.every(l => ['entry', 'mid', 'senior'].includes(l))); }
    assert.ok(t.name && t.d && t.tip.length > 20, t.key);
  }
});

test('every format at every level makes well-formed questions', () => {
  for (const t of TOPICS) for (const f of FORMATS[t.key]) for (const { q, lv } of many(t.key, f.id, RUNS, 20261209)) {
    const where = `${t.key}.${f.id}/${lv}: ${q.q}`;
    assert.equal(q.options.length, optionCount(t.key, f.id), where);
    assert.equal(new Set(q.options).size, q.options.length, where + ' has repeated options ' + q.options.join(' | '));
    assert.ok(Number.isInteger(q.correct) && q.correct >= 0 && q.correct < q.options.length, where);
    assert.ok(q.q.length > 10 && q.ex.length > 10, where);
    assert.ok(!/undefined|NaN|Infinity|\[object|null/.test(q.q + q.ex + q.options.join('|')), where + '\n' + q.ex + '\n' + q.options.join(' | '));
    if (f.none) assert.ok(q.spare === undefined || (typeof q.spare === 'string' && !q.options.includes(q.spare)), where + ' spare');
    if (q.data) { assert.equal(q.data.kind, 'table'); assert.equal(q.data.rows.length, 3); }
  }
});

test('the correct option is spread across positions', () => {
  const seen = [0, 0, 0, 0];
  for (const t of TOPICS) for (const f of FORMATS[t.key]) {
    if (optionCount(t.key, f.id) !== 4) continue;
    for (const { q } of many(t.key, f.id, 20, 3)) seen[q.correct]++;
  }
  const total = seen.reduce((a, b) => a + b);
  for (const c of seen) assert.ok(c > total * 0.15, `positions ${seen}`);
});

/* ------------------------------------------------- independent solvers */
test('number series: the next term continues the shown terms', () => {
  for (const { q } of many('series', 'next')) {
    const terms = /series: (.*), \?$/.exec(q.q)[1].split(', ').map(n);
    const ans = n(right(q));
    const d = terms.slice(1).map((x, k) => x - terms[k]);
    const dd = d.slice(1).map((x, k) => x - d[k]);
    const ok =
      d.every(x => x === d[0]) ? ans === terms.at(-1) + d[0] :
      terms.every((x, k) => !k || x === terms[k - 1] * (terms[1] / terms[0])) ? ans === terms.at(-1) * (terms[1] / terms[0]) :
      dd.every(x => x === dd[0]) ? ans === terms.at(-1) + d.at(-1) + dd[0] :
      terms.length === 6 && terms.slice(2).every((x, k) => x === terms[k] + terms[k + 1]) ? ans === terms[4] + terms[5] :
      terms.length === 6 ? ans === terms[4] + (terms[4] - terms[2]) :
      /n³/.test(q.ex) ? [0, 1, 2, 3, 4].some(n0 => [-3, -2, -1, 0, 1, 2, 3].some(c => terms.every((x, k) => x === (n0 + k) ** 3 + c) && ans === (n0 + 5) ** 3 + c)) :
      (() => { const m = (terms[2] - terms[1]) / (terms[1] - terms[0]), c = terms[1] - m * terms[0]; return terms.slice(1).every((x, k) => x === terms[k] * m + c) && ans === terms.at(-1) * m + c; })();
    assert.ok(ok, `${q.q} -> ${ans}\n  ${q.ex}`);
  }
});

test('number series: a missing or wrong term is the only one that breaks a simple rule', () => {
  // A polynomial of low degree, a constant ratio or x -> mx + c through the
  // other terms. Rebuilt here without the generator's code.
  const fits = (t, skip) => {
    const idx = t.map((_, i) => i).filter(i => i !== skip);
    const out = [];
    for (const p of [1, 2, 3]) {
      const base = idx.slice(0, p + 1);
      const at = x => base.reduce((s, i) => s + t[i] * base.reduce((w, j) => (j === i ? w : w * (x - j) / (i - j)), 1), 0);
      if (idx.every(i => Math.abs(at(i) - t[i]) < 1e-6)) out.push(at(skip));
    }
    const pairs = idx.filter(i => idx.includes(i + 1));
    if (pairs.length >= 2) {
      const [i, j] = pairs, m = (t[j + 1] - t[i + 1]) / (t[j] - t[i]), c = t[i + 1] - m * t[i];
      if (m) { const s = [skip === 0 ? (t[1] - c) / m : t[0]]; for (let k = 1; k < t.length; k++) s.push(s[k - 1] * m + c); if (idx.every(k => Math.abs(s[k] - t[k]) < 1e-6)) out.push(s[skip]); }
    }
    return out;
  };
  for (const { q } of many('series', 'missing')) {
    const t = /series: (.*)$/.exec(q.q)[1].split(', ').map(x => (x === '?' ? NaN : Number(x)));
    const hole = t.findIndex(Number.isNaN);
    const p = fits(t, hole);
    assert.ok(p.length, q.q);
    for (const v of p) assert.equal(Math.round(v), n(right(q)), q.q);
  }
  for (const { q } of many('series', 'wrong')) {
    const t = /\? (.*)$/.exec(q.q)[1].split(', ').map(Number);
    const bad = t.map((_, i) => i).filter(i => fits(t, i).length);
    assert.equal(bad.length, 1, q.q);
    assert.equal(String(t[bad[0]]), right(q), q.q);
  }
});

test('letters: arranging a word alphabetically', () => {
  for (const { q } of many('letters', 'arrange')) {
    const w = /word (\w+) are/.exec(q.q)[1], s = [...w].sort();
    assert.equal(n(right(q)), [...w].filter((c, i) => s[i] === c).length, q.q);
  }
});

test('codes: shifts, letter sums and symbol swaps', () => {
  for (const { q, lv } of many('coding', 'shift')) {
    const [, w1, c1, w2] = /^In a certain code, (\w+) is written as (\w+)\. How is (\w+) written/.exec(q.q);
    const k = (c1.charCodeAt(0) - w1.charCodeAt(0) + 26) % 26;
    assert.equal([...w1].map(ch => ABC[(ABC.indexOf(ch) + k) % 26]).join(''), c1, 'the shift explains the example');
    assert.equal(right(q), [...w2].map(ch => ABC[(ABC.indexOf(ch) + k) % 26]).join(''), q.q + ' ' + lv);
  }
  const sum = w => [...w].reduce((s, ch) => s + ABC.indexOf(ch) + 1, 0);
  const rules = [w => sum(w), w => sum(w) + w.length, w => sum(w) - w.length, w => 2 * sum(w), w => sum(w) + 2 * w.length];
  for (const { q } of many('coding', 'numsum')) {
    const [, a, ca, b, cb, c] = /code, (\w+) = (\d+) and (\w+) = (\d+)\. What is the code for (\w+)\?/.exec(q.q);
    const fit = rules.filter(f => f(a) === Number(ca) && f(b) === Number(cb));
    assert.equal(new Set(fit.map(f => f(c))).size, 1, q.q);
    assert.equal(n(right(q)), fit[0](c), q.q);
  }
  for (const { q } of many('coding', 'symbols')) {
    const [, defs, expr] = /^If (.*), what is the value of (.*)\?$/.exec(q.q);
    const name = { plus: '+', minus: '-', times: '*', 'divided by': '/' };
    const map = { '+': '+', '−': '-', '×': '*', '÷': '/' };
    for (const m of defs.matchAll(/"(.)" means (plus|minus|times|divided by)/g)) map[m[1]] = name[m[2]];
    const js = expr.split(' ').map(tok => map[tok] || tok).join(' ');
    assert.equal(n(right(q)), Function(`return (${js})`)(), q.q);
  }
});

test('directions: re-walking the moves gives the marked distance and bearing', () => {
  const rewalk = text => {
    let h = ['north', 'east', 'south', 'west'].indexOf(/walks \d+ km (\w+)/.exec(text)[1]), x = 0, y = 0;
    for (const [, turn, km] of text.matchAll(/(?:(right|left) and )?walks (\d+) km/g)) {
      if (turn) h = (h + (turn === 'right' ? 1 : 3)) % 4;
      x += [0, 1, 0, -1][h] * Number(km); y += [1, 0, -1, 0][h] * Number(km);
    }
    return { x, y, h };
  };
  for (const { q } of many('direction', 'distance')) { const w = rewalk(q.q); assert.equal(n(right(q)), Math.hypot(w.x, w.y), q.q); }
  for (const { q } of many('direction', 'bearing')) { const w = rewalk(q.q); assert.equal(right(q), (w.y > 0 ? 'North' : 'South') + '-' + (w.x > 0 ? 'East' : 'West'), q.q); }
  for (const { q } of many('direction', 'facing')) { const w = rewalk(q.q); assert.equal(right(q).toLowerCase(), ['north', 'east', 'south', 'west'][w.h], q.q); }
  const C8 = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
  for (const { q } of many('direction', 'degrees')) {
    let h = C8.indexOf(/is facing ([\w-]+)\./.exec(q.q)[1]);
    for (const [, d, way] of q.q.matchAll(/(\d+)° (clockwise|anticlockwise)/g)) h = (h + (way === 'clockwise' ? 1 : -1) * Number(d) / 45 + 64) % 8;
    assert.equal(right(q), C8[h], q.q);
  }
});

test('clocks: angles and mirror times', () => {
  for (const { q } of many('clock', 'angle')) {
    const [, H, M] = /at (\d+):(\d+)\?/.exec(q.q).map(Number);
    let d = Math.abs((H % 12) * 30 + M * 0.5 - M * 6); if (d > 180) d = 360 - d;
    assert.equal(n(right(q)), d, q.q);
  }
  for (const { q } of many('clock', 'mirror')) {
    const [, H, M] = /shows (\d+):(\d+)\./.exec(q.q).map(Number);
    const [h2, m2] = right(q).split(':').map(Number);
    assert.equal(((H % 12) * 60 + M + (h2 % 12) * 60 + m2) % 720, 0, q.q);
  }
  for (const { q } of many('clock', 'coincide')) {
    const [, H] = /between (\d+) and/.exec(q.q).map(Number);
    const [, w, a, b] = /^(\d+)(?: (\d+)\/(\d+))? minutes past/.exec(right(q));
    const M = Number(w) + (a ? Number(a) / Number(b) : 0);
    const angle = Math.abs(30 * H - 5.5 * M);
    const want = /together/.test(q.q) ? 0 : /right angles/.test(q.q) ? 90 : 180;
    assert.ok(Math.abs(angle - want) < 1e-9, q.q + ' ' + right(q));
  }
});

test('calendars agree with the real calendar', () => {
  const day = (d, m, y) => new Date(`${m} ${d}, ${y} UTC`).getUTCDay();
  for (const { q } of many('calendar', 'weekday')) {
    const [, d1, m1, y1, w1, d2, m2, y2] = /If (\d+) (\w+) (\d+) is a (\w+), what day of the week is (\d+) (\w+) (\d+)\?/.exec(q.q);
    assert.equal(w1, DAYS[day(d1, m1, y1)]);
    assert.equal(right(q), DAYS[day(d2, m2, y2)], q.q);
  }
  for (const { q } of many('calendar', 'after')) {
    const [, d0, k, way] = /Today is (\w+)\. What day of the week (?:will it be|was it) (\d+) days (from today|ago)/.exec(q.q);
    assert.equal(right(q), DAYS[(((DAYS.indexOf(d0) + (way === 'ago' ? -1 : 1) * Number(k)) % 7) + 7) % 7], q.q);
  }
  const leap = y => new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1;
  for (const { q } of many('calendar', 'samecal')) {
    const Y = Number(/as (\d+)\?/.exec(q.q)[1]), A = Number(right(q));
    for (let y = Y + 1; y <= A; y++) {
      const same = new Date(Date.UTC(y, 0, 1)).getUTCDay() === new Date(Date.UTC(Y, 0, 1)).getUTCDay() && leap(y) === leap(Y);
      assert.equal(same, y === A, `${q.q} ${y}`);
    }
  }
  for (const { q } of many('calendar', 'leap')) assert.deepEqual(q.options.filter(y => leap(Number(y))), [right(q)], q.q);
});

test('ranking: positions in a row', () => {
  for (const { q } of many('ranking', 'row')) { const [, a, b] = /(\d+)\w\w from the front and (\d+)\w\w from the back/.exec(q.q); assert.equal(n(right(q)), Number(a) + Number(b) - 1); }
  for (const { q } of many('ranking', 'rank')) { const [, N, k] = /class of (\d+) trainees, \w+ ranks (\d+)/.exec(q.q); assert.equal(n(right(q)), N - k + 1); }
  for (const { q } of many('ranking', 'between')) {
    const [, N, a, b] = /row of (\d+) people, \w+ is (\d+)\w\w from the left and \w+ is (\d+)\w\w from the right/.exec(q.q).map(Number);
    assert.equal(n(right(q)), Math.abs((N - b + 1) - a) - 1, q.q);
  }
});

/* Seating: read the clues back out of the text and solve by brute force. */
const WORD = { one: 1, two: 2, three: 3, four: 4, five: 5 };
function permutations(k) { if (k === 1) return [[0]]; const out = []; for (const p of permutations(k - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), k - 1, ...p.slice(i)]); return out; }
function seatingRule(line, names, circle) {
  const N = names.length, id = x => { const i = names.indexOf(x); assert.ok(i >= 0, x); return i; };
  const pos = (w, x) => w.indexOf(id(x));
  const cw = (w, x, y) => ((pos(w, y) - pos(w, x)) % N + N) % N;
  let m;
  if ((m = /^(\w+) sits immediately to the (left|right) of (\w+)\.$/.exec(line))) return circle ? w => (m[2] === 'left' ? cw(w, m[3], m[1]) : cw(w, m[1], m[3])) === 1 : w => pos(w, m[1]) === pos(w, m[3]) + (m[2] === 'left' ? -1 : 1);
  if ((m = /^(\w+) sits second to the (left|right) of (\w+)\.$/.exec(line))) return w => (m[2] === 'left' ? cw(w, m[3], m[1]) : cw(w, m[1], m[3])) === 2;
  if ((m = /^(\w+) (sits|does not sit) next to (\w+)\.$/.exec(line))) return w => (circle ? cw(w, m[1], m[3]) === 1 || cw(w, m[3], m[1]) === 1 : Math.abs(pos(w, m[1]) - pos(w, m[3])) === 1) === (m[2] === 'sits');
  if ((m = /^(\w+) sits opposite (\w+)\.$/.exec(line))) return w => cw(w, m[1], m[2]) === N / 2;
  if ((m = /^(\w+) sits at one of the ends\.$/.exec(line))) return w => pos(w, m[1]) === 0 || pos(w, m[1]) === N - 1;
  if ((m = /^(\w+) does not sit at either end\.$/.exec(line))) return w => pos(w, m[1]) !== 0 && pos(w, m[1]) !== N - 1;
  if ((m = /^Exactly (\w+) (?:person sits|people sit) between (\w+) and (\w+)\.$/.exec(line))) return w => Math.abs(pos(w, m[2]) - pos(w, m[3])) === WORD[m[1]] + 1;
  if ((m = /^(\w+) sits somewhere to the left of (\w+)\.$/.exec(line))) return w => pos(w, m[1]) < pos(w, m[2]);
  if ((m = /^(\w+) sits (\d)\w\w from the (left|right) end\.$/.exec(line))) return w => (m[3] === 'left' ? pos(w, m[1]) : N - 1 - pos(w, m[1])) === Number(m[2]) - 1;
  if ((m = /^Exactly two people sit between (\w+) and (\w+)\.$/.exec(line))) return w => Math.abs(pos(w, m[1]) - pos(w, m[2])) === 3;
  throw new Error('unread clue: ' + line);
}
test('seating: the printed clues allow exactly one arrangement, and it gives the marked answer', () => {
  for (const f of FORMATS.seating) for (const { q } of many('seating', f.id, 60, 77)) {
    const [intro, clueBlock, ask] = q.q.split('\n\n');
    const names = /— (.*) —/.exec(intro)[1].replace(' and ', ', ').split(', ');
    const circle = /round table/.test(intro), N = names.length;
    const rules = clueBlock.split('\n').map(l => seatingRule(l.replace(/^• /, ''), names, circle));
    const sols = permutations(N).filter(w => (!circle || w[0] === 0) && rules.every(t => t(w)));
    assert.equal(sols.length, 1, q.q);
    const w = sols[0], at = i => names[w[((i % N) + N) % N]], pos = x => w.indexOf(names.indexOf(x));
    let m, want;
    if ((m = /^Who sits at the (left|right) end\?$/.exec(ask))) want = at(m[1] === 'left' ? 0 : N - 1);
    else if ((m = /^Who sits (\d)\w\w from the (left|right) end\?$/.exec(ask))) want = at(m[2] === 'left' ? m[1] - 1 : N - Number(m[1]));
    else if ((m = /^Who sits between (\w+) and (\w+)\?$/.exec(ask))) want = at((pos(m[1]) + pos(m[2])) / 2);
    else if ((m = /^Who sits immediately to the (left|right) of (\w+)\?$/.exec(ask))) want = circle ? at(pos(m[2]) + (m[1] === 'left' ? 1 : -1)) : at(pos(m[2]) + (m[1] === 'left' ? -1 : 1));
    else if ((m = /^Who sits second to the (left|right) of (\w+)\?$/.exec(ask))) want = at(pos(m[2]) + (m[1] === 'left' ? 2 : -2));
    else if ((m = /^Who sits opposite (\w+)\?$/.exec(ask))) want = at(pos(m[1]) + N / 2);
    else if ((m = /^How many people sit between (\w+) and (\w+)\?$/.exec(ask))) want = String(Math.abs(pos(m[1]) - pos(m[2])) - 1);
    else if (/^Which of the following is true\?$/.test(ask)) {
      const truths = q.options.filter(o => seatingRule(o, names, circle)(w));
      assert.deepEqual(truths, [right(q)], q.q);
      continue;
    } else throw new Error('unread question: ' + ask);
    assert.equal(right(q), want, q.q);
  }
});

/* Inequalities: try every assignment of small numbers to the letters. */
test('inequalities: conclusions checked against every ordering the statements allow', () => {
  const cmp = { '>': (a, b) => a > b, '≥': (a, b) => a >= b, '=': (a, b) => a === b, '≤': (a, b) => a <= b, '<': (a, b) => a < b };
  const OPTS = ['Only conclusion I follows', 'Only conclusion II follows', 'Either I or II follows', 'Neither I nor II follows', 'Both I and II follow'];
  for (const id of ['direct', 'combined']) for (const { q } of many('inequality', id, 60, 5)) {
    const [, st, c1, c2] = /^Statements?: (.*)\nConclusions: I\. (.*?)\s+II\. (.*)\n/.exec(q.q);
    const facts = [];
    for (const part of st.split(';')) { const tok = part.trim().split(' '); for (let i = 0; i + 2 < tok.length; i += 2) facts.push([tok[i], tok[i + 1], tok[i + 2]]); }
    const L = [...new Set(facts.flatMap(f => [f[0], f[2]]))];
    const worlds = [];
    const vals = Array(L.length).fill(0);
    const rec = k => { if (k === L.length) { const v = Object.fromEntries(L.map((x, i) => [x, vals[i]])); if (facts.every(([a, s, b]) => cmp[s](v[a], v[b]))) worlds.push(v); return; } for (let x = 0; x < L.length; x++) { vals[k] = x; rec(k + 1); } };
    rec(0);
    const parse = c => { const [a, s, b] = c.trim().split(' '); return v => cmp[s](v[a], v[b]); };
    const [p1, p2] = [parse(c1), parse(c2)];
    const f1 = worlds.every(p1), f2 = worlds.every(p2);
    const pairOf = c => c.trim().split(' ').filter((_, i) => i !== 1).sort().join();
    const either = !f1 && !f2 && pairOf(c1) === pairOf(c2) && worlds.every(v => p1(v) || p2(v));
    const want = f1 && f2 ? 4 : f1 ? 0 : f2 ? 1 : either ? 2 : 3;
    assert.equal(right(q), OPTS[want], q.q);
  }
});

/* Data sufficiency: read the statements back and test every pair of whole numbers. */
test('data sufficiency: ages and prices re-solved from the statements', () => {
  const OPTS = ['Statement I alone is sufficient', 'Statement II alone is sufficient', 'Either statement alone is sufficient', 'Both statements together are needed', 'Both statements together are not sufficient'];
  const judge = (worlds, f, t1, t2) => {
    const vals = ws => new Set(ws.map(f)).size;
    const a = vals(worlds.filter(t1)) === 1, b = vals(worlds.filter(t2)) === 1, ab = vals(worlds.filter(w => t1(w) && t2(w))) === 1;
    return a && b ? 2 : a ? 0 : b ? 1 : ab ? 3 : 4;
  };
  const grid = hi => { const o = []; for (let a = 1; a <= hi; a++) for (let b = 1; b <= hi; b++) o.push([a, b]); return o; };
  const AGES = grid(150), PRICES = grid(100);
  for (const { q } of many('sufficiency', 'ages', 60, 9)) {
    const [, who] = /^What is (\w+)'s age\?/.exec(q.q);
    const [, s1, s2] = /\nI\. (.*)\nII\. (.*)\n/.exec(q.q);
    // Each person mentioned is one coordinate of the world.
    const people = C.PEOPLE.filter(p => new RegExp(`\\b${p}\\b`).test(q.q));
    while (people.length < 2) people.push('-');
    const v = (w, p) => w[people.indexOf(p)];
    const rule = s => {
      let m;
      if ((m = /^(\w+) is (\d+) years old\.$/.exec(s))) return w => v(w, m[1]) === Number(m[2]);
      if ((m = /^(\w+) is (\d+) years older than (\w+)\.$/.exec(s))) return w => v(w, m[1]) - v(w, m[3]) === Number(m[2]);
      if ((m = /^The sum of their ages is (\d+)\.$/.exec(s))) return w => w[0] + w[1] === Number(m[1]);
      if ((m = /^In (\d+) years, (\w+) will be (\d+)\.$/.exec(s))) return w => v(w, m[2]) + Number(m[1]) === Number(m[3]);
      if ((m = /^(\d+) years ago, (\w+) was (\d+)\.$/.exec(s))) return w => v(w, m[2]) - Number(m[1]) === Number(m[3]);
      if ((m = /^(\w+) is older than (\w+)\.$/.exec(s))) return w => v(w, m[1]) > v(w, m[2]);
      if ((m = /^The ratio of (\w+)'s age to (\w+)'s age is (\d+) : (\d+)\.$/.exec(s))) return w => v(w, m[1]) * Number(m[4]) === v(w, m[2]) * Number(m[3]);
      if ((m = /^(\w+) is (\d+) times as old as (\w+)\.$/.exec(s))) return w => v(w, m[1]) === Number(m[2]) * v(w, m[3]);
      throw new Error('unread statement: ' + s);
    };
    assert.equal(right(q), OPTS[judge(AGES, w => v(w, who), rule(s1), rule(s2))], q.q);
  }
  for (const { q } of many('sufficiency', 'money', 60, 10)) {
    const [, s1, s2] = /\nI\. (.*)\nII\. (.*)\n/.exec(q.q);
    const rule = s => {
      let m;
      if ((m = /^(\d+) pens and (\d+) pencils cost ₹(\d+) in all\.$/.exec(s))) return w => m[1] * w[0] + m[2] * w[1] === Number(m[3]);
      if ((m = /^A pen costs ₹(\d+) more than a pencil\.$/.exec(s))) return w => w[0] - w[1] === Number(m[1]);
      if ((m = /^A pencil costs ₹(\d+)\.$/.exec(s))) return w => w[1] === Number(m[1]);
      if ((m = /^(\d+) pencils cost ₹(\d+)\.$/.exec(s))) return w => m[1] * w[1] === Number(m[2]);
      if (/^A pen costs more than a pencil\.$/.test(s)) return w => w[0] > w[1];
      if ((m = /^One pen and one pencil together cost ₹(\d+)\.$/.exec(s))) return w => w[0] + w[1] === Number(m[1]);
      if ((m = /^A pen costs (\d+) times as much as a pencil\.$/.exec(s))) return w => w[0] === m[1] * w[1];
      throw new Error('unread statement: ' + s);
    };
    assert.equal(right(q), OPTS[judge(PRICES, w => w[0], rule(s1), rule(s2))], q.q);
  }
});

/* Number grids: the marked answer, and only it, makes the grid follow a simple rule. */
test('number grids: exactly one option completes a rule in every row or column', () => {
  const rowRules = [
    l => l[2] === l[0] + l[1], l => 2 * l[1] === l[0] + l[2], l => l[2] === l[0] * l[0] + l[1] * l[1], l => l[2] === l[0] * l[0] - l[1], l => l[2] === l[0] * l[1],
  ];
  const constRules = [l => l[2] - l[0] * l[1], l => l[0] + l[1] + l[2]];
  const holds = g => {
    const rows = g, cols = [0, 1, 2].map(j => g.map(r => r[j]));
    return [rows, cols].some(lines => rowRules.some(f => lines.every(f)) || constRules.some(k => new Set(lines.map(k)).size === 1));
  };
  for (const f of FORMATS.matrix) for (const { q } of many('matrix', f.id, 60, 12)) {
    const g = q.data.rows.map(row => row.slice(1).map(String));
    const fill = v => g.map(r => r.map(x => (x === '?' ? Number(v) : Number(x))));
    assert.ok(holds(fill(right(q))), q.q + ' ' + right(q));
    assert.deepEqual(q.options.filter(o => holds(fill(o))), [right(q)], q.q);
  }
});

test('puzzles: the clues settle one arrangement, re-checked from the worked answer', () => {
  // The explanation lists the arrangement; every printed clue must hold in it.
  for (const id of ['days', 'floors', 'neighbours']) for (const { q } of many('puzzle', id, 40, 15)) {
    const order = /fits every clue: (.*?)\./.exec(q.ex)[1].split(', ').map(s => s.split(' ').at(-1));
    const kind = /appraisal/.test(q.q) ? 'day' : 'floor';
    const at = x => order.indexOf(x);
    for (const line of q.q.split('\n').filter(l => l.startsWith('• ')).map(l => l.slice(2))) {
      let m, ok;
      if ((m = /^(\w+)'s appraisal is (not )?on (\w+)day\.$/.exec(line))) ok = (at(m[1]) === ['Mon', 'Tues', 'Wednes', 'Thurs', 'Fri'].indexOf(m[3])) !== !!m[2];
      else if ((m = /^(\w+)'s appraisal is the day after (\w+)'s\.$/.exec(line)) || (m = /^(\w+) lives immediately above (\w+)\.$/.exec(line))) ok = at(m[1]) === at(m[2]) + 1;
      else if ((m = /^(\w+)'s appraisal is some time before (\w+)'s\.$/.exec(line)) || (m = /^(\w+) lives on a floor somewhere below (\w+)\.$/.exec(line))) ok = at(m[1]) < at(m[2]);
      else if ((m = /^(\w+)'s appraisal is later in the week than (\w+)'s\.$/.exec(line))) ok = at(m[1]) > at(m[2]);
      else if ((m = /^There (?:is one|are (\d+)) (?:day|days|floor|floors) between (\w+)'s (?:and|floor and) (\w+)'s/.exec(line))) ok = Math.abs(at(m[2]) - at(m[3])) === Number(m[1] || 1) + 1;
      else if ((m = /^(\w+)'s and (\w+)'s appraisals are not on consecutive days\.$/.exec(line)) || (m = /^(\w+) does not live next to (\w+)/.exec(line))) ok = Math.abs(at(m[1]) - at(m[2])) !== 1;
      else if ((m = /^(\w+)'s appraisal is on the (first|last) day\.$/.exec(line))) ok = at(m[1]) === (m[2] === 'first' ? 0 : order.length - 1);
      else if ((m = /^(\w+) (does not live|lives) on floor (\d)\.$/.exec(line))) ok = (at(m[1]) === m[3] - 1) === (m[2] === 'lives');
      else if ((m = /^(\w+) lives on an (even|odd)-numbered floor\.$/.exec(line))) ok = (at(m[1]) + 1) % 2 === (m[2] === 'even' ? 0 : 1);
      else if ((m = /^(\w+) lives on the (top|bottom) floor\.$/.exec(line))) ok = at(m[1]) === (m[2] === 'bottom' ? 0 : order.length - 1);
      else throw new Error('unread clue: ' + line);
      assert.ok(ok, `${kind}: ${line}\n${q.q}\n${q.ex}`);
    }
  }
});
