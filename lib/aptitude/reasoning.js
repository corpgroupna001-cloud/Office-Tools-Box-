// @ts-check
// Logical reasoning question formats for the aptitude tests (see
// lib/aptitude/core.js for the contract and lib/aptitude-bank.js for the
// registry). Every topic offers several formats - different shapes of
// question, not the same sentence with other numbers - and every answer is
// computed here or confirmed by a solver (the arrangement puzzles are solved
// by brute force over every possible arrangement before they are asked).
//
// Tested in tests/aptitude-reasoning.test.js.
'use strict';
const C = require('./core');
const { ALL, MID_UP, options, fixed, num, ordinal, gcd, isSquare, isPrime, frac, list, MALE, FEMALE, PEOPLE } = C;

const ENTRY_MID = ['entry', 'mid'];
const SENIOR = ['senior'];
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const letter = (/** @type {number} */ i) => ABC[((i % 26) + 26) % 26];
const posOf = (/** @type {string} */ ch) => ABC.indexOf(ch) + 1;
/** Options for a one-letter answer: the listed mistakes, then neighbouring letters. */
function letterOptions(/** @type {any} */ r, /** @type {string} */ ans, /** @type {Array<string | undefined>} */ mistakes) {
  const p = posOf(ans) - 1;
  const near = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map(o => ABC[p + o]);
  return options(r, ans, [...mistakes, ...near].filter(x => typeof x === 'string' && /^[A-Z]$/.test(x)), String);
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
const HEAD = ['north', 'east', 'south', 'west'];
const plural = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) => `${n} ${n === 1 ? one : many}`;
const sign = (/** @type {number} */ c) => (c >= 0 ? '+ ' : '− ') + Math.abs(c);

/**
 * Run f until it returns a value; throw after n tries.
 * @template T
 * @param {number} n
 * @param {(i: number) => (T | undefined)} f
 * @returns {T}
 */
function bounded(n, f) {
  for (let i = 0; i < n; i++) { const v = f(i); if (v !== undefined) return v; }
  throw new Error('no question after ' + n + ' tries');
}

/** Every ordering of 0..n-1 (cached). @type {Record<number, number[][]>} */
const PERMS = {};
function perms(/** @type {number} */ n) {
  if (PERMS[n]) return PERMS[n];
  /** @type {number[][]} */ const out = [];
  const a = Array.from({ length: n }, (_, i) => i);
  const rec = (/** @type {number} */ k) => {
    if (k === n) { out.push(a.slice()); return; }
    for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; rec(k + 1); [a[k], a[i]] = [a[i], a[k]]; }
  };
  rec(0);
  return (PERMS[n] = out);
}

/**
 * Clues for an arrangement puzzle: true clues are added until exactly one
 * candidate world fits them all, then any clue the others make unnecessary
 * is dropped. Throws when the clues cannot settle it.
 * @template W
 * @param {ReturnType<typeof C.tools>} r
 * @param {W[]} worlds  every possible arrangement
 * @param {W} truth     the one the clues must describe
 * @param {() => ({ text: string, test: (w: W) => boolean } | null)} make  a random clue (may be false; false ones are skipped)
 * @param {number} [max]
 */
function settle(r, worlds, truth, make, max = 14) {
  let cands = worlds;
  /** @type {Array<{ text: string, test: (w: W) => boolean }>} */ const clues = [];
  for (let k = 0; k < 200 && cands.length > 1 && clues.length < max; k++) {
    const c = make();
    if (!c || !c.test(truth) || clues.some(x => x.text === c.text)) continue;
    const next = cands.filter(c.test);
    if (next.length === cands.length) continue;
    clues.push(c); cands = next;
  }
  if (cands.length !== 1) throw new Error('clues do not settle the puzzle');
  for (let i = clues.length - 1; i >= 0; i--) {
    const rest = clues.filter((_, j) => j !== i);
    if (worlds.filter(w => rest.every(c => c.test(w))).length === 1) clues.splice(i, 1);
  }
  return r.shuffle(clues);
}

/* ================================================================ topics */
const TOPICS = [
  { key: 'series', name: 'Number series', d: 'Next term, missing term, the wrong term, mixed patterns', tip: 'Number series: write the differences under the terms; if they are not constant, look at the differences of the differences, at ratios, or at squares, cubes and primes.' },
  { key: 'letters', name: 'Letter series', d: 'Alphabet patterns, letter positions and groups', tip: 'Letter series: number the alphabet (A=1 ... Z=26) and work with the positions; for the reverse alphabet, position from Z = 27 − position from A.' },
  { key: 'coding', name: 'Coding and decoding', d: 'Letter shifts, number codes, word codes and symbols', tip: 'Coding: compare the first letter of the word and its code to find the rule, then check it on a second letter before applying it.' },
  { key: 'relations', name: 'Blood relations', d: 'Family statements, pointing puzzles and coded relations', tip: 'Blood relations: draw a small family tree with genders marked before answering.' },
  { key: 'direction', name: 'Direction sense', d: 'Turns, distances, bearings and shadows', tip: 'Directions: sketch every move on a grid; right from north is east, left from north is west. In the morning shadows fall to the west, in the evening to the east.' },
  { key: 'ranking', name: 'Ranking and order', d: 'Positions in a row, ranks and ordering clues', tip: 'Ranking: total = position from left + position from right − 1; for ordering clues, build the chain one clue at a time.' },
  { key: 'syllogism', name: 'Syllogisms', d: 'Which conclusions follow, including possibilities', tip: 'Syllogisms: draw Venn diagrams and accept a conclusion only if it holds in every possible drawing; a possibility follows if at least one drawing allows it.' },
  { key: 'analogy', name: 'Analogies', d: 'Number, letter and triplet analogies', tip: 'Analogies: test squares, cubes and n(n+1) against both example pairs before choosing; for letters, compare positions.' },
  { key: 'oddone', name: 'Odd one out', d: 'The number, pair or letter group that does not fit', tip: 'Odd one out: check primes, squares, cubes, divisibility and letter gaps in turn.' },
  { key: 'clock', name: 'Clocks', d: 'Angles, hands meeting, mirror times and fast clocks', tip: 'Clocks: the hour hand moves 0.5 degrees a minute and the minute hand 6; the angle is |30H − 5.5M|. The hands meet every 65 5/11 minutes.' },
  { key: 'calendar', name: 'Calendars', d: 'Weekdays across dates, leap years and repeating calendars', tip: 'Calendars: count the days between the dates and use the remainder after dividing by 7; a normal year moves the weekday on by 1, a leap year by 2.' },
  { key: 'seating', name: 'Seating arrangement', d: 'People in a row or around a table, placed from clues', tip: 'Seating: fix the definite clues first (ends, exact positions), then place the neighbours; around a table facing the centre, a person\'s left is the next seat clockwise.' },
  { key: 'inequality', name: 'Inequalities', d: 'Which comparisons follow from a chain of signs', tip: 'Inequalities: two letters compare only when every sign between them points the same way; one strict sign (> or <) on the path makes the result strict.' },
  { key: 'sufficiency', name: 'Data sufficiency', d: 'Decide which statements are enough to answer', tip: 'Data sufficiency: test each statement alone first, then together; you need a single answer, not to work it out in full.' },
  { key: 'matrix', name: 'Number grids', d: 'The missing number in a grid that follows a rule', tip: 'Number grids: check the complete rows first (sum, product, average, squares), then the columns, and confirm the rule on two lines before using it.' },
  { key: 'puzzle', name: 'Scheduling puzzles', d: 'Days, floors and pairings worked out from clues', tip: 'Puzzles: draw a grid of slots, place the fixed clues, and try the remaining cases one at a time until only one arrangement fits.' },
];

/* ================================================================ series */
/** Lagrange interpolation through the points (x, t[x]) for x in base, at x0. */
function lagrange(/** @type {number[]} */ base, /** @type {number[]} */ t, /** @type {number} */ x0) {
  let s = 0;
  for (const i of base) {
    let w = 1;
    for (const j of base) if (j !== i) w *= (x0 - j) / (i - j);
    s += w * t[i];
  }
  return s;
}
const SERIES_KINDS = ['poly1', 'poly2', 'poly3', 'geo', 'lin'];
/**
 * The value a family of series predicts at `skip` from the other terms, or
 * null when those terms do not follow the family.
 * @param {string} kind
 * @param {number[]} t
 * @param {number} skip
 */
function predict(kind, t, skip) {
  const idx = t.map((_, i) => i).filter(i => i !== skip);
  const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
  if (kind.startsWith('poly')) {
    const p = Number(kind[4]);
    const base = idx.slice(0, p + 1);
    if (!idx.every(i => near(lagrange(base, t, i), t[i]))) return null;
    return lagrange(base, t, skip);
  }
  const pairs = idx.filter(i => idx.includes(i + 1));
  if (kind === 'geo') {
    const i = pairs[0];
    if (i == null || t[i] === 0) return null;
    const m = t[i + 1] / t[i];
    const at = (/** @type {number} */ k) => t[i] * Math.pow(m, k - i);
    return idx.every(k => near(at(k), t[k])) ? at(skip) : null;
  }
  // lin: each term = previous × m + c
  const [i, j] = pairs;
  if (i == null || j == null || t[j] === t[i]) return null;
  const m = (t[j + 1] - t[i + 1]) / (t[j] - t[i]), c = t[i + 1] - m * t[i];
  if (m === 0) return null;
  const s = [skip === 0 ? (t[1] - c) / m : t[0]];
  for (let k = 1; k < t.length; k++) s.push(s[k - 1] * m + c);
  return idx.every(k => near(s[k], t[k])) ? s[skip] : null;
}

/** A series family for the missing-term and wrong-term formats: 7 terms. */
function family(/** @type {any} */ r, /** @type {string} */ level) {
  const f = r.pick(level === 'entry' ? ['arith', 'geo', 'squares'] : level === 'mid' ? ['arith', 'incdiff', 'sqplus', 'muladd'] : ['incdiff', 'cubes', 'muladd', 'geo', 'sqplus']);
  /** @type {number[]} */ let t = []; let kind = 'poly2', rule;
  if (f === 'arith') {
    const d = r.int(3, 15) * (level !== 'entry' && r.chance(0.35) ? -1 : 1), a = d > 0 ? r.int(2, 40) : r.int(100, 160);
    t = Array.from({ length: 7 }, (_, i) => a + i * d); kind = 'poly1';
    rule = `each term ${d > 0 ? 'adds' : 'takes away'} ${Math.abs(d)}`;
  } else if (f === 'geo') {
    const a = r.int(2, 5), m = r.pick([2, 3]);
    t = Array.from({ length: 7 }, (_, i) => a * Math.pow(m, i)); kind = 'geo';
    rule = `each term is the one before × ${m}`;
  } else if (f === 'squares') {
    const n0 = r.int(2, 9);
    t = Array.from({ length: 7 }, (_, i) => (n0 + i) ** 2);
    rule = `the terms are the squares ${n0}², ${n0 + 1}², ${n0 + 2}², …`;
  } else if (f === 'sqplus' || f === 'cubes') {
    const p = f === 'cubes' ? 3 : 2, n0 = r.int(1, p === 3 ? 3 : 7), c = r.pick(p === 3 ? [1, -1, 2] : [1, 2, 3, -1, -2]);
    t = Array.from({ length: 7 }, (_, i) => (n0 + i) ** p + c); kind = 'poly' + p;
    rule = `each term is n${p === 3 ? '³' : '²'} ${sign(c)} for n = ${n0}, ${n0 + 1}, ${n0 + 2}, …`;
  } else if (f === 'incdiff') {
    const a = r.int(2, 20), d0 = r.int(1, 5), k = r.int(1, 3);
    t = Array.from({ length: 7 }, (_, i) => a + i * d0 + k * i * (i - 1) / 2);
    rule = `the differences are ${t.slice(1, 6).map((x, i) => '+' + (x - t[i])).join(', ')}, …, growing by ${k} each time`;
  } else {
    const a = r.int(1, 5), m = r.pick([2, 3]), c = r.pick([1, 2, -1]);
    t = [a]; for (let i = 1; i < 7; i++) t.push(t[i - 1] * m + c); kind = 'lin';
    rule = `each term is the one before × ${m} ${sign(c)}`;
  }
  return { t, kind, rule };
}

/** @type {Record<string, any[]>} */
const FORMATS = {};

FORMATS.series = [
  { id: 'next', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const fams = level === 'entry' ? ['arith', 'geo', 'squares'] : level === 'mid' ? ['sqplus', 'incdiff', 'muladd', 'arith'] : ['alt', 'cubes', 'incdiff', 'fib', 'sqplus'];
    const f = r.pick(fams);
    /** @type {number[]} */ let terms; /** @type {number} */ let ans; /** @type {string} */ let ex;
    if (f === 'arith') {
      const a = r.int(2, 40), d = r.int(3, 15);
      terms = Array.from({ length: 5 }, (_, i) => a + i * d); ans = a + 5 * d;
      ex = `Each term adds ${d}: ${terms[4]} + ${d} = ${ans}.`;
    } else if (f === 'geo') {
      const a = r.int(2, 6), m = r.pick([2, 3]);
      terms = Array.from({ length: 5 }, (_, i) => a * Math.pow(m, i)); ans = a * Math.pow(m, 5);
      ex = `Each term is multiplied by ${m}: ${terms[4]} × ${m} = ${ans}.`;
    } else if (f === 'squares') {
      const n0 = r.int(2, 8);
      terms = Array.from({ length: 5 }, (_, i) => (n0 + i) ** 2); ans = (n0 + 5) ** 2;
      ex = `The terms are the squares ${n0}², ${n0 + 1}², …, ${n0 + 4}², so the next is ${n0 + 5}² = ${ans}.`;
    } else if (f === 'sqplus' || f === 'cubes') {
      const p = f === 'cubes' ? 3 : 2, n0 = r.int(1, f === 'cubes' ? 3 : 6), c = r.pick(f === 'cubes' ? [1, -1, 2] : [1, 2, 3, -1, -2]);
      const term = (/** @type {number} */ n) => n ** p + c;
      terms = Array.from({ length: 5 }, (_, i) => term(n0 + i)); ans = term(n0 + 5);
      const sup = p === 3 ? '³' : '²';
      ex = `Each term is n${sup} ${sign(c)} for n = ${n0}, ${n0 + 1}, ${n0 + 2}, …, so the next is ${n0 + 5}${sup} ${sign(c)} = ${ans}.`;
    } else if (f === 'incdiff') {
      const a = r.int(2, 20), d0 = r.int(1, 5), k = r.int(1, 3);
      terms = [a]; const diffs = [];
      for (let i = 0; i < 4; i++) { diffs.push(d0 + i * k); terms.push(terms[i] + diffs[i]); }
      const nd = d0 + 4 * k; ans = terms[4] + nd;
      ex = `The differences are ${diffs.map(x => '+' + x).join(', ')}, growing by ${k} each time. The next difference is +${nd}, so ${terms[4]} + ${nd} = ${ans}.`;
    } else if (f === 'muladd') {
      const a = r.int(1, 5), m = r.pick([2, 3]), c = r.pick([1, 2, -1]);
      terms = [a]; for (let i = 0; i < 4; i++) terms.push(terms[i] * m + c);
      ans = terms[4] * m + c;
      ex = `Each term is the previous one × ${m} ${sign(c)}: ${terms[4]} × ${m} ${sign(c)} = ${ans}.`;
    } else if (f === 'alt') {
      const a = r.int(1, 20), d1 = r.int(2, 9), b = r.int(30, 60), d2 = r.int(2, 8);
      terms = [a, b, a + d1, b - d2, a + 2 * d1, b - 2 * d2]; ans = a + 3 * d1;
      ex = `Two series alternate: ${a}, ${a + d1}, ${a + 2 * d1} (adding ${d1}) and ${b}, ${b - d2}, ${b - 2 * d2} (taking away ${d2}). The next term belongs to the first: ${a + 2 * d1} + ${d1} = ${ans}.`;
    } else {
      const a = r.int(1, 5), b = r.int(2, 8);
      terms = [a, b]; for (let i = 2; i < 6; i++) terms.push(terms[i - 1] + terms[i - 2]);
      ans = terms[5] + terms[4];
      ex = `Each term is the sum of the two before it: ${terms[4]} + ${terms[5]} = ${ans}.`;
    }
    const last = terms[terms.length - 1], prev = terms[terms.length - 2];
    return { q: `What number comes next in the series: ${terms.join(', ')}, ?`, ...options(r, ans, [2 * last - prev, ans + 1, ans - 2], num), ex };
  } },
  { id: 'missing', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const { t, rule } = family(r, level);
    const shown = t.slice(0, 6), m = r.int(1, 4), ans = shown[m];
    const holed = shown.map((x, i) => (i === m ? NaN : x));
    for (const k of SERIES_KINDS) { const p = predict(k, holed, m); if (p !== null && Math.abs(p - ans) > 1e-6) throw new Error('ambiguous'); }
    return { q: `Find the missing number in the series: ${shown.map((x, i) => (i === m ? '?' : x)).join(', ')}`,
      ...options(r, ans, [Math.round((shown[m - 1] + shown[m + 1]) / 2), ans + 1, ans - 1, ans + 2], num),
      ex: `In this series ${rule}, so the missing term is ${ans} (the series reads ${shown.join(', ')}).` };
  } },
  { id: 'wrong', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const { t, kind, rule } = family(r, level);
    const good = t.slice(0, 6), w = r.int(1, 4);
    const delta = r.pick([1, 2, 3, -1, -2, 4, 5]) * (Math.abs(good[w]) > 60 ? r.pick([1, 2, 3]) : 1);
    const bad = good[w] + delta;
    if (bad <= 0 || good.includes(bad)) throw new Error('bad wrong term');
    const shown = good.map((x, i) => (i === w ? bad : x));
    if (predict(kind, shown, w) === null) throw new Error('not fixable');
    for (let i = 0; i < 6; i++) if (i !== w && SERIES_KINDS.some(k => predict(k, shown, i) !== null)) throw new Error('ambiguous');
    const others = r.shuffle([0, 1, 2, 3, 4, 5].filter(i => i !== w)).slice(0, 3);
    const opts = r.shuffle([w, ...others]).map(i => String(shown[i]));
    return { q: `One number in this series is wrong. Which one? ${shown.join(', ')}`, options: opts, correct: opts.indexOf(String(bad)),
      ex: `In this series ${rule}. It should read ${good.join(', ')}, so ${bad} is wrong: it should be ${good[w]}.` };
  } },
  { id: 'twostep', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const add = (/** @type {number} */ k) => [`+ ${k}`, x => x + k], sub = (/** @type {number} */ k) => [`− ${k}`, x => x - k], mul = (/** @type {number} */ k) => [`× ${k}`, x => x * k];
    const cyc = level === 'entry' ? r.pick([[add(r.int(4, 9)), sub(r.int(1, 3))], [add(r.int(2, 4)), add(r.int(5, 9))]])
      : level === 'mid' ? r.pick([[mul(2), add(r.int(1, 5))], [mul(3), sub(r.int(1, 4))], [add(r.int(2, 6)), mul(2)]])
        : r.pick([[mul(2), add(r.int(1, 4)), sub(r.int(1, 3))], [mul(3), sub(r.int(2, 5)), add(r.int(1, 3))], [add(r.int(2, 5)), mul(2), sub(r.int(1, 4))]]);
    const t = [r.int(level === 'entry' ? 5 : 2, level === 'entry' ? 30 : 9)];
    for (let i = 0; i < 6; i++) t.push(cyc[i % cyc.length][1](t[i]));
    if (t.some(x => x <= 0 || x > 9999)) throw new Error('out of range');
    const shown = t.slice(0, 6), ans = t[6], nextOp = cyc[5 % cyc.length], other = cyc[6 % cyc.length];
    return { q: `What number comes next in the series: ${shown.join(', ')}, ?`,
      ...options(r, ans, [other[1](shown[5]), 2 * shown[5] - shown[4], ans + 1, ans - 1], num),
      ex: `The operations repeat in a cycle: ${cyc.map(c => c[0]).join(', then ')}. The next step is ${nextOp[0]}: ${shown[5]} ${nextOp[0]} = ${ans}.` };
  } },
  { id: 'primes', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const P = Array.from({ length: 120 }, (_, i) => i).filter(isPrime);
    const f = r.pick(['primes', 'squares', 'products', 'gaps']);
    const s = r.int(f === 'primes' ? 3 : 0, f === 'primes' ? 15 : 3);
    /** @type {number[]} */ let t; let rule;
    if (f === 'primes') { t = P.slice(s, s + 6); rule = 'the terms are consecutive prime numbers'; }
    else if (f === 'squares') { t = P.slice(s, s + 6).map(p => p * p); rule = `the terms are the squares of consecutive primes (${P.slice(s, s + 6).map(p => p + '²').join(', ')})`; }
    else if (f === 'products') { t = P.slice(s, s + 6).map((p, i) => p * P[s + i + 1]); rule = `each term is the product of two consecutive primes (${P.slice(s, s + 6).map((p, i) => p + '×' + P[s + i + 1]).join(', ')})`; }
    else { const a = r.int(2, 20); t = [a]; for (let i = 0; i < 5; i++) t.push(t[i] + P[s + i]); rule = `the differences are consecutive primes (+${P.slice(s, s + 5).join(', +')})`; }
    const shown = t.slice(0, 5), ans = t[5];
    return { q: `What number comes next in the series: ${shown.join(', ')}, ?`,
      ...options(r, ans, [2 * shown[4] - shown[3], ans + 2, ans - 2, ans + 1], num),
      ex: `Here ${rule}, so the next term is ${ans}.` };
  } },
  { id: 'mixed', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    return bounded(50, () => {
      const g = r.int(1, 3), s = r.int(1, 6);
      const p = Array.from({ length: 5 }, (_, i) => s + i * g);
      if (p[4] > 26) return undefined;
      const rule = level === 'entry' ? r.pick(['pos', 'double']) : level === 'mid' ? r.pick(['double', 'square', 'rev']) : r.pick(['square', 'rev', 'plus']);
      const k = r.int(2, 5);
      const n = (/** @type {number} */ x) => (rule === 'pos' ? x : rule === 'double' ? 2 * x : rule === 'square' ? x * x : rule === 'rev' ? 27 - x : x + k);
      const say = rule === 'pos' ? 'the letter\'s position in the alphabet' : rule === 'double' ? 'twice the letter\'s position' : rule === 'square' ? 'the square of the letter\'s position' : rule === 'rev' ? 'the letter\'s position counted from Z (A = 26)' : `the letter's position + ${k}`;
      const term = (/** @type {number} */ x) => letter(x - 1) + n(x);
      const ans = term(p[4]);
      const wrong = [letter(p[4]) + n(p[4]), letter(p[4] - 2) + n(p[4]), letter(p[4] - 1) + (n(p[4]) + 1), letter(p[4] - 1) + n(p[4] - 1), letter(p[4]) + n(p[4] + 1)];
      return { q: `What comes next: ${p.slice(0, 4).map(term).join(', ')}, ?`, ...options(r, ans, wrong, String),
        ex: `The letters move ${g} place${g > 1 ? 's' : ''} forward (${p.slice(0, 4).map(x => letter(x - 1)).join(', ')}, ${letter(p[4] - 1)}) and each number is ${say}. So the next term is ${ans}.` };
    });
  } },
];

/* =============================================================== letters */
const ARRANGE_WORDS = ['PLANET', 'MOTHER', 'GARDEN', 'SILVER', 'BRIDGE', 'FOLDER', 'CAMPUS', 'MARKET', 'POCKET', 'WINTER', 'FRIEND', 'THRONE', 'CLOUDY', 'SPRING', 'BASKET', 'FLIGHT', 'NUMBER', 'TICKET', 'WONDER', 'PRISM', 'CHAIR', 'BLOCK', 'GUIDE', 'MANGO', 'ORBIT', 'DEPTH', 'SCORE'];
FORMATS.letters = [
  { id: 'next', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(80, () => {
    const start = r.int(0, 6), s = r.int(level === 'entry' ? 2 : 1, level === 'entry' ? 4 : 3);
    const pos = [start];
    for (let i = 1; i < 6; i++) pos.push(pos[i - 1] + (level === 'entry' ? s : s + i - 1));
    if (pos[5] > 25) return undefined;
    const shown = pos.slice(0, 5).map(p => ABC[p]), ans = ABC[pos[5]];
    const lastStep = pos[4] - pos[3];
    const wrong = [ABC[pos[4] + lastStep], ABC[pos[5] + 1], ABC[pos[5] - 1], ABC[pos[5] - 2], ABC[pos[5] + 2]].filter(Boolean);
    return { q: `Which letter comes next in the series: ${shown.join(', ')}, ?`, ...letterOptions(r, ans, wrong),
      ex: level === 'entry'
        ? `Each letter moves ${s} places forward: ${shown[4]} + ${s} = ${ans}.`
        : `The gaps grow by one each time (${pos.slice(1).map((p, i) => '+' + (p - pos[i])).slice(0, 4).join(', ')}), so the next gap is +${pos[5] - pos[4]}: ${shown[4]} → ${ans}.` };
  }) },
  { id: 'pair', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const s = r.int(0, 8), k = r.int(1, 3);
    const pair = (/** @type {number} */ i) => ABC[s + i * k] + ABC[25 - s - i * k];
    const shown = [0, 1, 2, 3].map(pair), ans = pair(4);
    const wrong = [ABC[s + 4 * k] + ABC[24 - s - 4 * k], ABC[s + 4 * k + 1] + ABC[25 - s - 4 * k], ABC[25 - s - 4 * k] + ABC[s + 4 * k], ABC[s + 4 * k - 1] + ABC[26 - s - 4 * k]];
    return { q: `Which pair comes next: ${shown.join(', ')}, ?`, ...options(r, ans, wrong, String),
      ex: `The first letters move forward ${k} at a time from ${ABC[s]}; the second letters are their mirror from Z (A↔Z, B↔Y). Next: ${ans}.` };
  } },
  { id: 'group', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(80, () => {
    const h = level === 'entry' ? 1 : r.int(2, 3), k = level === 'entry' ? 2 : r.int(1, 3), s = r.int(0, 5);
    const inner = level === 'senior' ? [0, k, 3 * k] : [0, k, 2 * k];
    const grp = (/** @type {number} */ i) => inner.map(o => s + i * h + o);
    if (grp(4)[2] > 25) return undefined;
    const word = (/** @type {number[]} */ g) => g.map(p => ABC[p]).join('');
    const ans = word(grp(4));
    const g4 = grp(4);
    const wrong = [word(g4.map(p => p + 1)), word(g4.map(p => p - 1)), word([g4[0], g4[1] + 1, g4[2] + 1]), word([g4[0], g4[1], g4[2] - 1]), word(grp(3).map(p => p + h + 1)), word([g4[0], g4[1] - 1, g4[2]]), word(g4.map(p => p - 2)), word([g4[0] + 1, g4[1], g4[2]])];
    return { q: `Which group of letters comes next: ${[0, 1, 2, 3].map(i => word(grp(i))).join(', ')}, ?`, ...options(r, ans, wrong.filter(w => /^[A-Z]{3}$/.test(w)), String),
      ex: `Within a group the letters are ${inner[1]} and ${inner[2]} places after the first letter; each group starts ${h} place${h > 1 ? 's' : ''} after the one before. The next group starts at ${ABC[g4[0]]}: ${ans}.` };
  }) },
  { id: 'position', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    if (level === 'entry') {
      const n = r.int(3, 15), k = r.int(2, 8), ans = letter(n + k - 1);
      return { q: `Which letter of the English alphabet is ${ordinal(k)} to the right of the ${ordinal(n)} letter from the left?`,
        ...letterOptions(r, ans, [letter(n + k - 2), letter(n + k), letter(n - k - 1)]),
        ex: `The ${ordinal(n)} letter from the left is ${letter(n - 1)}; ${k} places to its right is letter ${n + k}: ${ans}.` };
    }
    if (level === 'mid') {
      const n = r.int(5, 18), k = r.int(2, 8), p = 27 - n - k;
      if (p < 1) throw new Error('off the alphabet');
      const ans = letter(p - 1);
      return { q: `Which letter of the English alphabet is ${ordinal(k)} to the left of the ${ordinal(n)} letter from the right?`,
        ...letterOptions(r, ans, [letter(p - 2), letter(p), letter(27 - n + k - 1), letter(n - k - 1)]),
        ex: `The ${ordinal(n)} letter from the right is letter ${27 - n} from the left (${letter(26 - n)}). Moving ${k} to the left gives letter ${p}: ${ans}.` };
    }
    return bounded(40, () => {
      const a = r.int(2, 12), b = r.int(2, 12), pa = a, pb = 27 - b;
      if ((pa + pb) % 2 || pb - pa < 4) return undefined;
      const m = (pa + pb) / 2, ans = letter(m - 1);
      return { q: `Which letter is exactly midway between the ${ordinal(a)} letter from the left and the ${ordinal(b)} letter from the right of the English alphabet?`,
        ...letterOptions(r, ans, [letter(m - 2), letter(m), letter(Math.round((a + b) / 2) - 1)]),
        ex: `The ${ordinal(a)} letter from the left is ${letter(pa - 1)} (${pa}); the ${ordinal(b)} from the right is ${letter(pb - 1)} (${pb}). Midway: (${pa} + ${pb}) ÷ 2 = ${m}, which is ${ans}.` };
    });
  } },
  { id: 'reverse', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    if (level === 'entry') {
      const n = r.int(3, 20), ans = letter(26 - n);
      return { q: `If the English alphabet is written in reverse order (Z first), which letter is ${ordinal(n)} from the left?`,
        ...letterOptions(r, ans, [letter(n - 1), letter(25 - n), letter(27 - n)]),
        ex: `Written backwards, the ${ordinal(n)} letter from the left is the ${ordinal(n)} from Z: position ${27 - n} in the normal alphabet, ${ans}.` };
    }
    const half = level === 'senior';
    const order = half ? ABC.slice(0, 13).split('').reverse().join('') + ABC.slice(13) : ABC.split('').reverse().join('');
    return bounded(40, () => {
      const n = r.int(4, 20), k = r.int(2, 7), dir = r.pick(['right', 'left']), p = dir === 'right' ? n + k : n - k;
      if (p < 1 || p > 26) return undefined;
      const ans = order[p - 1];
      return { q: half
        ? `The first half of the alphabet (A to M) is written in reverse order, followed by N to Z in the normal order. Which letter is ${ordinal(k)} to the ${dir} of the ${ordinal(n)} letter from the left?`
        : `If the English alphabet is written in reverse order (Z first), which letter is ${ordinal(k)} to the ${dir} of the ${ordinal(n)} letter from the left?`,
      ...letterOptions(r, ans, [ABC[p - 1], order[p] || 'A', order[p - 2] || 'Z', order[(dir === 'right' ? n - k : n + k) - 1] || 'B']),
      ex: `The new order is ${order.slice(0, Math.max(n, p) + 1)}…; the ${ordinal(n)} letter is ${order[n - 1]}, and ${k} to its ${dir} (position ${p}) is ${ans}.` };
    });
  } },
  { id: 'backward', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(60, () => {
    const start = r.int(20, 25);
    const steps = level === 'entry' ? Array(5).fill(r.int(2, 4)) : level === 'mid' ? (() => { const s0 = r.int(1, 2); return [0, 1, 2, 3, 4].map(i => s0 + i); })() : (() => { const a = r.int(1, 2), b = r.int(3, 4); return [a, b, a, b, a]; })();
    const pos = [start];
    for (const s of steps) pos.push(pos[pos.length - 1] - s);
    if (pos[5] < 0) return undefined;
    const shown = pos.slice(0, 5).map(p => ABC[p]), ans = ABC[pos[5]];
    const wrong = [ABC[pos[5] + 1], ABC[pos[5] - 1], ABC[pos[4] - steps[3]], ABC[pos[5] - 2], ABC[pos[5] + 2]].filter(Boolean);
    return { q: `Which letter comes next in the series: ${shown.join(', ')}, ?`, ...letterOptions(r, ans, wrong),
      ex: `The letters move backwards by ${steps.slice(0, 4).join(', ')}, so the next step back is ${steps[4]}: ${shown[4]} − ${steps[4]} = ${ans}.` };
  }) },
  { id: 'arrange', levels: ALL, none: true, gen: (/** @type {any} */ r) => bounded(40, () => {
    const w = r.pick(ARRANGE_WORDS);
    if (new Set(w).size !== w.length) return undefined;
    const sorted = [...w].sort().join('');
    const same = [...w].filter((ch, i) => sorted[i] === ch);
    const ans = same.length;
    return { q: `If the letters of the word ${w} are arranged in alphabetical order, how many letters will stay in the same position?`,
      ...options(r, ans, [ans + 1, ans - 1, ans + 2, 0, 3].filter(x => x >= 0 && x <= w.length), num, { min: 0, max: w.length }),
      ex: `In alphabetical order ${w} becomes ${sorted}. ${ans ? `${list(same)} ${ans === 1 ? 'keeps its' : 'keep their'} place${ans === 1 ? '' : 's'}` : 'No letter keeps its place'}, so the answer is ${ans}.` };
  }) },
];

/* ================================================================ coding */
const CODE_WORDS = ['TABLE', 'MONEY', 'PAPER', 'LIGHT', 'HOUSE', 'SMART', 'CLOUD', 'PHONE', 'TRAIN', 'WATER', 'BRAIN', 'CHAIR', 'PLANT', 'MOUSE', 'SPORT', 'TEAMS', 'GOALS', 'FIELD', 'DESK', 'FILE', 'MAIL', 'CODE', 'BANK', 'SALES', 'PRICE', 'STOCK', 'TRADE', 'MEDIA', 'GLOBE', 'PILOT'];
const shiftWord = (/** @type {string} */ w, /** @type {number} */ k) => [...w].map(ch => letter(posOf(ch) - 1 + k)).join('');
const revWord = (/** @type {string} */ w) => [...w].reverse().join('');
const mirrorWord = (/** @type {string} */ w) => [...w].map(ch => letter(26 - posOf(ch))).join('');
const posSum = (/** @type {string} */ w) => [...w].reduce((s, ch) => s + posOf(ch), 0);
/** Rules for number codes of whole words: value from the word. */
const SUM_RULES = [
  { k: 'S', f: (/** @type {string} */ w) => posSum(w), d: 'the sum of the letter positions (A = 1 … Z = 26)' },
  { k: 'S+n', f: (/** @type {string} */ w) => posSum(w) + w.length, d: 'the sum of the letter positions plus the number of letters' },
  { k: 'S-n', f: (/** @type {string} */ w) => posSum(w) - w.length, d: 'the sum of the letter positions minus the number of letters' },
  { k: '2S', f: (/** @type {string} */ w) => 2 * posSum(w), d: 'twice the sum of the letter positions' },
  { k: 'S+2n', f: (/** @type {string} */ w) => posSum(w) + 2 * w.length, d: 'the sum of the letter positions plus twice the number of letters' },
];
/** Letter-by-letter number codes. */
const DIGIT_RULES = [
  { k: 'pos', f: (/** @type {number} */ p) => p, d: 'its position in the alphabet (A = 1)' },
  { k: 'rev', f: (/** @type {number} */ p) => 27 - p, d: 'its position counted from Z (Z = 1, A = 26)' },
  { k: 'p+1', f: (/** @type {number} */ p) => p + 1, d: 'its position plus 1' },
  { k: 'p+2', f: (/** @type {number} */ p) => p + 2, d: 'its position plus 2' },
  { k: '2p', f: (/** @type {number} */ p) => 2 * p, d: 'twice its position' },
];
const digitCode = (/** @type {string} */ w, /** @type {(p: number) => number} */ f) => [...w].map(ch => f(posOf(ch))).join('-');
const SUB_WORDS = ['sky', 'blue', 'is', 'good', 'team', 'wins', 'work', 'hard', 'plan', 'early', 'meet', 'today', 'sales', 'grow', 'fast', 'new', 'client', 'call'];
const SUB_CODES = ['ta', 'na', 'po', 'ki', 'lo', 'mu', 'ze', 'ra', 'fi', 'do', 've', 'su', 'ho', 'pe'];
const OPS = ['+', '−', '×', '÷'];
const OP_NAME = { '+': 'plus', '−': 'minus', '×': 'times', '÷': 'divided by' };
/** Evaluate n0 o1 n1 o2 n2 … with × and ÷ first; null unless every division is exact. */
function evalOps(/** @type {number[]} */ ns, /** @type {string[]} */ os) {
  /** @type {number[]} */ const terms = []; /** @type {string[]} */ const signs = [];
  let cur = ns[0];
  for (let i = 0; i < os.length; i++) {
    const o = os[i], n = ns[i + 1];
    if (o === '×') cur *= n;
    else if (o === '÷') { if (n === 0 || cur % n) return null; cur /= n; }
    else { terms.push(cur); signs.push(o); cur = n; }
  }
  terms.push(cur);
  let v = terms[0];
  for (let i = 0; i < signs.length; i++) v = signs[i] === '+' ? v + terms[i + 1] : v - terms[i + 1];
  return v;
}
function evalLeft(/** @type {number[]} */ ns, /** @type {string[]} */ os) {
  let v = ns[0];
  for (let i = 0; i < os.length; i++) { const n = ns[i + 1], o = os[i]; v = o === '+' ? v + n : o === '−' ? v - n : o === '×' ? v * n : v / n; }
  return v;
}

FORMATS.coding = [
  { id: 'shift', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [w1, w2] = r.shuffle(CODE_WORDS);
    const k = r.int(1, 3) * (level !== 'entry' && r.chance(0.5) ? -1 : 1);
    const ans = shiftWord(w2, k);
    const wrong = [revWord(shiftWord(w2, k)), shiftWord(w2, k + (k > 0 ? 1 : -1)), shiftWord(w2, -k), shiftWord(w2, k - (k > 0 ? 1 : -1))];
    return { q: `In a certain code, ${w1} is written as ${shiftWord(w1, k)}. How is ${w2} written in that code?`, ...options(r, ans, wrong.filter(x => x !== ans), String),
      ex: `Each letter moves ${plural(Math.abs(k), 'place', 'places')} ${k > 0 ? 'forward' : 'back'} in the alphabet (${w1[0]} → ${shiftWord(w1[0], k)}). So ${w2} → ${ans}.` };
  } },
  { id: 'reverse', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const [w1, w2] = r.shuffle(CODE_WORDS);
    const k = r.int(1, 3) * (r.chance(0.5) ? -1 : 1);
    const code = (/** @type {string} */ w) => revWord(shiftWord(w, k));
    const ans = code(w2);
    const wrong = [shiftWord(w2, k), revWord(shiftWord(w2, k + 1)), revWord(shiftWord(w2, -k)), revWord(shiftWord(w2, k - 1))];
    return { q: `In a certain code, ${w1} is written as ${code(w1)}. How is ${w2} written in that code?`, ...options(r, ans, wrong.filter(x => x !== ans), String),
      ex: `Each letter moves ${plural(Math.abs(k), 'place', 'places')} ${k > 0 ? 'forward' : 'back'} (${w1[0]} → ${shiftWord(w1[0], k)}) and the result is written in reverse. So ${w2} → ${shiftWord(w2, k)} → ${ans}.` };
  } },
  { id: 'numsum', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(60, () => {
    const pool = level === 'entry' ? SUM_RULES.slice(0, 1) : level === 'mid' ? SUM_RULES.slice(0, 3) : SUM_RULES;
    const rule = r.pick(pool);
    const [a, b, c] = r.shuffle(CODE_WORDS);
    if (a.length === b.length) return undefined;
    if (SUM_RULES.some(o => o !== rule && o.f(a) === rule.f(a) && o.f(b) === rule.f(b))) return undefined;
    const ans = rule.f(c);
    return { q: `In a certain code, ${a} = ${rule.f(a)} and ${b} = ${rule.f(b)}. What is the code for ${c}?`,
      ...options(r, ans, SUM_RULES.filter(o => o !== rule).map(o => o.f(c)), num, { min: 1 }),
      ex: `Each code is ${rule.d}: ${a} → ${[...a].map(posOf).join(' + ')} = ${posSum(a)}${rule.k === 'S' ? '' : ` → ${rule.f(a)}`}. So ${c} → ${[...c].map(posOf).join(' + ')} = ${posSum(c)}${rule.k === 'S' ? '' : ` → ${ans}`}.` };
  }) },
  { id: 'numcode', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(60, () => {
    const pool = level === 'entry' ? DIGIT_RULES.slice(0, 2) : level === 'mid' ? DIGIT_RULES.slice(0, 4) : DIGIT_RULES;
    const rule = r.pick(pool);
    const [a, c] = r.shuffle(CODE_WORDS.filter(w => w.length <= 5));
    if (DIGIT_RULES.some(o => o !== rule && digitCode(a, o.f) === digitCode(a, rule.f))) return undefined;
    const ans = digitCode(c, rule.f);
    return { q: `In a certain code, ${a} is written as ${digitCode(a, rule.f)}. How is ${c} written in that code?`,
      ...options(r, ans, DIGIT_RULES.filter(o => o !== rule).map(o => digitCode(c, o.f)).concat(digitCode(revWord(c), rule.f)), String),
      ex: `Each letter is replaced by ${rule.d}: ${a[0]} → ${rule.f(posOf(a[0]))}. So ${c} → ${ans}.` };
  }) },
  { id: 'opposite', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(40, () => {
    const [w1, w2] = r.shuffle(CODE_WORDS);
    const rev = level === 'senior';
    const code = (/** @type {string} */ w) => (rev ? revWord(mirrorWord(w)) : mirrorWord(w));
    if (w1 === revWord(w1)) return undefined;
    const ans = code(w2);
    const wrong = [rev ? mirrorWord(w2) : revWord(mirrorWord(w2)), shiftWord(w2, 13), code(shiftWord(w2, 1)), code(shiftWord(w2, -1))];
    return { q: `In a certain code, ${w1} is written as ${code(w1)}. How is ${w2} written in that code?`, ...options(r, ans, wrong.filter(x => x !== ans), String),
      ex: `Each letter is replaced by its opposite in the alphabet (A↔Z, B↔Y, C↔X …: positions add up to 27)${rev ? ' and the result is written in reverse' : ''}. So ${w2} → ${ans}.` };
  }) },
  { id: 'words', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(200, () => {
    const words = r.shuffle(SUB_WORDS).slice(0, 5), codes = r.shuffle(SUB_CODES).slice(0, 5);
    const code = Object.fromEntries(words.map((w, i) => [w, codes[i]]));
    const sents = [0, 1, 2].map(i => r.shuffle(words).slice(0, i === 2 ? 2 : 3));
    if (new Set(sents.flat()).size < 5) return undefined;
    const target = r.pick(sents.flat());
    const inS = sents.filter(s => s.includes(target)), outS = sents.filter(s => !s.includes(target));
    let cand = inS.map(s => s.map(w => code[w])).reduce((acc, cs) => acc.filter(x => cs.includes(x)));
    const common = cand.slice();
    const excluded = new Set(outS.flatMap(s => s.map(w => code[w])));
    cand = cand.filter(x => !excluded.has(x));
    if (cand.length !== 1) return undefined;
    const ans = cand[0];
    const shownCodes = sents.map(s => r.shuffle(s.map(w => code[w])).join(' '));
    const wrong = r.shuffle(codes.filter(c => c !== ans)).slice(0, 3);
    const opts = r.shuffle([ans, ...wrong]);
    const said = sents.map((s, i) => `"${s.join(' ')}" is written as "${shownCodes[i]}"`);
    const num1 = inS.map(s => sents.indexOf(s) + 1);
    const dropped = common.filter(x => excluded.has(x));
    return { q: `In a certain code language, ${said[0]}, ${said[1]}, and ${said[2]}. What is the code for "${target}"?`, options: opts, correct: opts.indexOf(ans),
      ex: `"${target}" appears in statement${num1.length > 1 ? 's' : ''} ${list(num1.map(String))}${num1.length > 1 ? (common.length === 1 ? `; the only code they share is "${common[0]}"` : `; the codes they share are ${list(common.map(x => `"${x}"`))}`) : `, whose codes are ${list(common.map(x => `"${x}"`))}`}. ${dropped.length ? `${list(dropped.map(x => `"${x}"`))} also appear${dropped.length === 1 ? 's' : ''} in a statement without "${target}", so ${dropped.length === 1 ? 'it belongs' : 'they belong'} to other words. ` : ''}That leaves "${ans}".` };
  }) },
  { id: 'symbols', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(300, () => {
    // σ maps a written symbol to the operation it stands for.
    /** @type {Record<string, string>} */ const sigma = {};
    if (level === 'entry') { const [a, b] = r.shuffle(OPS).slice(0, 2); OPS.forEach(o => { sigma[o] = o; }); sigma[a] = b; sigma[b] = a; }
    else { const p = r.shuffle(OPS); if (p.some((o, i) => o === OPS[i]) && level === 'senior') return undefined; OPS.forEach((o, i) => { sigma[o] = p[i]; }); }
    const len = level === 'entry' ? 2 : level === 'mid' ? 3 : 4;
    const written = level === 'senior' ? r.shuffle(OPS) : Array.from({ length: len }, () => r.pick(OPS));
    if (written.every(o => sigma[o] === o)) return undefined;
    const ns = Array.from({ length: len + 1 }, () => r.int(2, level === 'entry' ? 12 : 20));
    const real = written.map(o => sigma[o]);
    const ans = evalOps(ns, real);
    if (ans === null || ans < 0 || ans > 999) return undefined;
    const say = (/** @type {string[]} */ os) => ns.map((n, i) => (i ? os[i - 1] + ' ' : '') + n).join(' ');
    const changed = OPS.filter(o => sigma[o] !== o);
    const asIs = evalOps(ns, written), lr = evalLeft(ns, real);
    return { q: `If ${list(changed.map(o => `"${o}" means ${OP_NAME[sigma[o]]}`))}, what is the value of ${say(written)}?`,
      ...options(r, ans, [asIs, Number.isInteger(lr) ? lr : null, ans + 2, ans - 2].filter(x => x !== null), num),
      ex: `Replace the symbols first: ${say(written)} becomes ${say(real)}. Doing × and ÷ before + and −, this is ${ans}.` };
  }) },
];

/* ============================================================= relations */
/** "who" for the coded relations: symbol, meaning, the person's sex. */
const REL_OPS = {
  '+': { says: 'is the father of', sex: 'm' }, '÷': { says: 'is the mother of', sex: 'f' },
  '×': { says: 'is the brother of', sex: 'm' }, '−': { says: 'is the sister of', sex: 'f' },
  '@': { says: 'is the husband of', sex: 'm' }, '$': { says: 'is the wife of', sex: 'f' },
};
/** Chains P op Q op R …: how P is related to the last person. */
const REL_CHAINS = [
  { ops: ['+', '×'], a: 'Father', w: ['Uncle', 'Brother', 'Grandfather'], why: 'P is the father of Q, and Q\'s sibling shares that father' },
  { ops: ['÷', '−'], a: 'Mother', w: ['Aunt', 'Sister', 'Grandmother'], why: 'P is the mother of Q, and Q\'s sibling shares that mother' },
  { ops: ['×', '+'], a: 'Uncle', w: ['Father', 'Brother', 'Cousin'], why: 'P is the brother of Q, who is the father of the last person: a father\'s brother is an uncle' },
  { ops: ['−', '÷'], a: 'Aunt', w: ['Mother', 'Sister', 'Grandmother'], why: 'P is the sister of Q, who is the mother of the last person: a mother\'s sister is an aunt' },
  { ops: ['+', '+'], a: 'Grandfather', w: ['Father', 'Uncle', 'Great-grandfather'], why: 'P is the father of Q, who is the father of the last person' },
  { ops: ['÷', '+'], a: 'Grandmother', w: ['Mother', 'Aunt', 'Sister'], why: 'P is the mother of Q, who is the father of the last person' },
  { ops: ['×', '×'], a: 'Brother', w: ['Cousin', 'Father', 'Uncle'], why: 'P is the brother of Q, who is the brother of the last person' },
  { ops: ['@', '÷'], a: 'Father', w: ['Uncle', 'Father-in-law', 'Brother'], why: 'P is the husband of Q, who is the mother of the last person' },
  { ops: ['$', '+'], a: 'Mother', w: ['Aunt', 'Mother-in-law', 'Sister'], why: 'P is the wife of Q, who is the father of the last person' },
  { ops: ['+', '@'], a: 'Father-in-law', w: ['Father', 'Brother-in-law', 'Uncle'], why: 'P is the father of Q, who is the husband of the last person' },
  { ops: ['÷', '$'], a: 'Mother-in-law', w: ['Mother', 'Sister-in-law', 'Aunt'], why: 'P is the mother of Q, who is the wife of the last person' },
  { ops: ['+', '×', '+'], a: 'Grandfather', w: ['Uncle', 'Father', 'Great-uncle'], why: 'P is the father of Q and of Q\'s sibling R, who is the father of the last person' },
  { ops: ['−', '+', '×'], a: 'Aunt', w: ['Mother', 'Sister', 'Grandmother'], why: 'P is the sister of Q, the father of R and of R\'s sibling: a father\'s sister is an aunt' },
  { ops: ['÷', '×', '÷'], a: 'Grandmother', w: ['Mother', 'Aunt', 'Great-aunt'], why: 'P is the mother of Q and of Q\'s sibling R, who is the mother of the last person' },
];
/** "How is X's ... related to X?" chains: the person's sex, the chain and the answer. */
const REL_WORDS = [
  { g: 'any', c: "father's father", a: 'Grandfather', w: ['Father', 'Uncle', 'Great-grandfather'], why: 'a father\'s father is a grandfather' },
  { g: 'any', c: "mother's brother", a: 'Uncle', w: ['Father', 'Cousin', 'Grandfather'], why: 'a mother\'s brother is an uncle' },
  { g: 'any', c: "father's sister's son", a: 'Cousin', w: ['Brother', 'Nephew', 'Uncle'], why: 'the son of a father\'s sister is a cousin' },
  { g: 'any', c: "brother's wife", a: 'Sister-in-law', w: ['Sister', 'Cousin', 'Aunt'], why: 'a brother\'s wife is a sister-in-law' },
  { g: 'any', c: "son's wife", a: 'Daughter-in-law', w: ['Daughter', 'Sister-in-law', 'Niece'], why: 'a son\'s wife is a daughter-in-law' },
  { g: 'm', c: "wife's father", a: 'Father-in-law', w: ['Father', 'Uncle', 'Brother-in-law'], why: 'a wife\'s father is a father-in-law' },
  { g: 'f', c: "husband's sister", a: 'Sister-in-law', w: ['Sister', 'Cousin', 'Daughter-in-law'], why: 'a husband\'s sister is a sister-in-law' },
  { g: 'any', c: "brother's son's sister", a: 'Niece', w: ['Daughter', 'Sister', 'Cousin'], why: 'the sister of a brother\'s son is that brother\'s daughter: a niece' },
  { g: 'any', c: "mother's husband's mother", a: 'Grandmother', w: ['Mother', 'Aunt', 'Mother-in-law'], why: 'a mother\'s husband is the father, and his mother is a grandmother' },
  { g: 'm', c: "mother's only daughter's son", a: 'Nephew', w: ['Son', 'Brother', 'Cousin'], senior: true, why: 'he is male, so his mother\'s only daughter is his sister, and her son is his nephew' },
  { g: 'm', c: "father's only son's daughter", a: 'Daughter', w: ['Niece', 'Sister', 'Granddaughter'], senior: true, why: 'he is male, so his father\'s only son is himself: the girl is his daughter' },
  { g: 'f', c: "father's only son's daughter", a: 'Niece', w: ['Daughter', 'Sister', 'Cousin'], senior: true, why: 'she is female, so her father\'s only son is her brother, and his daughter is her niece' },
  { g: 'f', c: "mother's only daughter's husband", a: 'Husband', w: ['Brother-in-law', 'Father', 'Son-in-law'], senior: true, why: 'she is female, so her mother\'s only daughter is herself: the man is her husband' },
];

FORMATS.relations = [
  { id: 'statement', levels: ALL, gen: (/** @type {any} */ r) => {
    const [m1, m2] = r.shuffle(MALE), [f1, f2] = r.shuffle(FEMALE);
    const T = r.pick([
      { q: `${m1} is the son of ${f1}. ${f1} is the sister of ${m2}. How is ${m1} related to ${m2}?`, a: 'Nephew', w: ['Son', 'Brother', 'Cousin'], ex: `${f1} is ${m2}'s sister, so her son ${m1} is ${m2}'s nephew.` },
      { q: `${f1} is the mother of ${m1}. ${m1} is the father of ${f2}. How is ${f1} related to ${f2}?`, a: 'Grandmother', w: ['Mother', 'Aunt', 'Sister'], ex: `${f1} is the mother of ${f2}'s father, so she is ${f2}'s grandmother.` },
      { q: `${m1} is the brother of ${f1}. ${f1} is the daughter of ${m2}. ${m2} is the husband of ${f2}. How is ${m1} related to ${f2}?`, a: 'Son', w: ['Brother', 'Nephew', 'Grandson'], ex: `${f1} and ${m1} are children of ${m2}, whose wife is ${f2}. So ${m1} is ${f2}'s son.` },
      { q: `${f1} is the wife of ${m1}. ${m1} is the only son of ${f2}. How is ${f1} related to ${f2}?`, a: 'Daughter-in-law', w: ['Daughter', 'Sister-in-law', 'Niece'], ex: `${f1} is married to ${f2}'s son, so she is ${f2}'s daughter-in-law.` },
      { q: `${m1}'s father is the brother of ${f1}. How is ${m1} related to ${f1}'s son?`, a: 'Cousin', w: ['Brother', 'Nephew', 'Uncle'], ex: `${m1}'s father and ${f1} are siblings, so their children are cousins.` },
      { q: `${m1} is the father of ${m2}. ${f1} is the mother of ${m1}. How is ${m2} related to ${f1}?`, a: 'Grandson', w: ['Son', 'Nephew', 'Brother'], ex: `${m2}'s father is ${f1}'s son, so ${m2} is ${f1}'s grandson.` },
      { q: `${f1} is the sister of ${f2}. ${f2} is the mother of ${m1}. How is ${m1} related to ${f1}?`, a: 'Nephew', w: ['Son', 'Cousin', 'Brother'], ex: `${f1} is the sister of ${m1}'s mother, so ${m1} is ${f1}'s nephew.` },
      { q: `${m1} is the husband of ${f1}. ${f1} is the sister of ${m2}. How is ${m2} related to ${m1}?`, a: 'Brother-in-law', w: ['Brother', 'Cousin', 'Father-in-law'], ex: `${m2} is the brother of ${m1}'s wife, so ${m2} is ${m1}'s brother-in-law.` },
    ]);
    return { q: T.q, ...options(r, T.a, T.w, String), ex: T.ex };
  } },
  { id: 'pointing', levels: ALL, gen: (/** @type {any} */ r) => {
    const [m1] = r.shuffle(MALE), [f1] = r.shuffle(FEMALE);
    const T = r.pick([
      { q: `Pointing to a man, ${f1} said, "His mother is the only daughter of my mother." How is ${f1} related to the man?`, a: 'Mother', w: ['Sister', 'Aunt', 'Grandmother'], ex: `The only daughter of ${f1}'s mother is ${f1} herself, so ${f1} is the man's mother.` },
      { q: `Pointing to a photograph, ${m1} said, "She is the daughter of my grandfather's only son." How is the girl related to ${m1}?`, a: 'Sister', w: ['Cousin', 'Aunt', 'Niece'], ex: `${m1}'s grandfather's only son is ${m1}'s father, and his daughter is ${m1}'s sister.` },
      { q: `Pointing to a woman, ${m1} said, "Her father is the only son of my father." How is the woman related to ${m1}?`, a: 'Daughter', w: ['Sister', 'Niece', 'Mother'], ex: `The only son of ${m1}'s father is ${m1} himself, so the woman's father is ${m1}: she is his daughter.` },
      { q: `Introducing a man, ${f1} said, "His wife is the only daughter of my father." How is the man related to ${f1}?`, a: 'Husband', w: ['Brother', 'Brother-in-law', 'Father'], ex: `The only daughter of ${f1}'s father is ${f1} herself, so the man's wife is ${f1}: he is her husband.` },
      { q: `Pointing to a boy, ${m1} said, "He is the son of my father's only son." How is the boy related to ${m1}?`, a: 'Son', w: ['Brother', 'Nephew', 'Cousin'], ex: `The only son of ${m1}'s father is ${m1} himself, so the boy is ${m1}'s son.` },
      { q: `Pointing to a girl, ${f1} said, "She is the daughter of the only sister of my father." How is the girl related to ${f1}?`, a: 'Cousin', w: ['Sister', 'Niece', 'Aunt'], ex: `The only sister of ${f1}'s father is ${f1}'s aunt, and the aunt's daughter is ${f1}'s cousin.` },
    ]);
    return { q: T.q, ...options(r, T.a, T.w, String), ex: T.ex };
  } },
  { id: 'coded', levels: MID_UP, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const pool = REL_CHAINS.filter(c => (level === 'senior' ? true : c.ops.length === 2 && !c.ops.some(o => o === '@' || o === '$')));
    const T = r.pick(pool);
    const names = ['P', 'Q', 'R', 'S', 'T'].slice(0, T.ops.length + 1);
    const used = [...new Set(T.ops)];
    const keyText = used.map(o => `"A ${o} B" means A ${REL_OPS[o].says} B`).join('; ');
    const expr = names.map((n, i) => (i ? T.ops[i - 1] + ' ' : '') + n).join(' ');
    const last = names[names.length - 1];
    return { q: `In a code, ${keyText}. If ${expr}, how is P related to ${last}?`, ...options(r, T.a, T.w, String),
      ex: `Read the code one link at a time: ${names.slice(0, -1).map((n, i) => `${n} ${REL_OPS[T.ops[i]].says} ${names[i + 1]}`).join(', ')}. So ${T.why.replace('the last person', last)}: P is ${last}'s ${T.a.toLowerCase()}.` };
  } },
  { id: 'chain', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const T = r.pick(REL_WORDS.filter(x => (level === 'senior' ? true : level === 'mid' ? true : !x.senior)));
    const g = T.g === 'any' ? r.pick(['m', 'f']) : T.g;
    const X = r.pick(g === 'm' ? MALE : FEMALE);
    return { q: `How is ${X}'s ${T.c} related to ${X}? (${X} is ${g === 'm' ? 'male' : 'female'}.)`, ...options(r, T.a, T.w, String),
      ex: `${T.why[0].toUpperCase() + T.why.slice(1)}, so the answer is ${T.a.toLowerCase()}.` };
  } },
  { id: 'family', levels: MID_UP, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [m1] = r.shuffle(MALE);
    const k = r.int(2, 5), j = r.int(1, 3), single = level === 'senior' ? r.int(1, k - 1) : 0, married = k - single;
    const kids = married * j;
    if (r.chance(0.5)) {
      const total = 2 + k + married + kids;
      return { q: `${m1} and his wife have ${k} children. ${single ? (married === 1 ? 'One of the children is married' : `${married} of the children are married`) : 'Each child is married'} and each married child has ${plural(j, 'child', 'children')}${single ? '; the others are single with no children' : ''}. How many people are in the family in all?`,
        ...options(r, total, [2 + k + kids, k + married + kids, total + 1, total - 2], num, { min: 1 }),
        ex: `${m1} and his wife (2) + ${k} children + ${married} spouse${married > 1 ? 's' : ''} + ${married} × ${j} = ${kids} grandchildren = ${total}.` };
    }
    return { q: `${m1} and his wife have ${k} children. ${single ? (married === 1 ? 'One of the children is married' : `${married} of the children are married`) : 'Each child is married'} and each married child has ${plural(j, 'child', 'children')}${single ? '; the others are single with no children' : ''}. How many grandchildren do ${m1} and his wife have?`,
      ...options(r, kids, [k * j, kids + married, k + kids, kids + 2], num, { min: 1 }),
      ex: `Only the ${married} married child${married > 1 ? 'ren' : ''} have children: ${married} × ${j} = ${kids} grandchildren.` };
  } },
];

/* ============================================================= direction */
/** A random walk on the grid: start heading h0, turns of 90°. */
function walk(/** @type {any} */ r, /** @type {number} */ moves, /** @type {string} */ X) {
  const h0 = r.int(0, 3);
  let h = h0, x = 0, y = 0, path = 0;
  const parts = [];
  for (let i = 0; i < moves; i++) {
    const d = r.pick([2, 3, 4, 5, 6, 8, 10, 12, 15]);
    if (i > 0) { const right = r.chance(0.5); h = (h + (right ? 1 : 3)) % 4; parts.push(`turns ${right ? 'right' : 'left'} and walks ${d} km`); }
    else parts.push(`walks ${d} km ${HEAD[h]}`);
    x += [0, 1, 0, -1][h] * d; y += [1, 0, -1, 0][h] * d; path += d;
  }
  return { text: `${X} ${parts.slice(0, -1).join(', ')}, then ${parts[parts.length - 1]}.`, h0, h, x, y, path };
}
const ew = (/** @type {number} */ x) => `${Math.abs(x)} km ${x > 0 ? 'east' : 'west'}`;
const ns = (/** @type {number} */ y) => `${Math.abs(y)} km ${y > 0 ? 'north' : 'south'}`;
const quad = (/** @type {number} */ x, /** @type {number} */ y) => (y > 0 ? 'North' : 'South') + '-' + (x > 0 ? 'East' : 'West');

FORMATS.direction = [
  { id: 'facing', levels: ENTRY_MID, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [X] = r.shuffle(PEOPLE);
    const w = walk(r, level === 'entry' ? 3 : 4, X);
    const ans = HEAD[w.h][0].toUpperCase() + HEAD[w.h].slice(1);
    return { q: `${w.text} Which direction is ${X} facing now?`, ...options(r, ans, COMPASS.filter((_, i) => i % 2 === 0 && COMPASS[i] !== ans), String),
      ex: `${X} starts facing ${HEAD[w.h0]}. Each right turn is a quarter turn clockwise and each left turn a quarter turn anticlockwise, so after the turns ${X} faces ${ans.toLowerCase()}.` };
  } },
  { id: 'distance', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [X] = r.shuffle(PEOPLE);
    return bounded(600, () => {
      const w = walk(r, level === 'entry' ? 3 : 4, X);
      const dist = Math.hypot(w.x, w.y);
      if (!Number.isInteger(dist) || dist === 0 || (level !== 'entry' && (w.x === 0 || w.y === 0))) return undefined;
      return { q: `${w.text} How far is ${X} from the starting point, in a straight line?`,
        ...options(r, dist, [Math.abs(w.x) + Math.abs(w.y), w.path, dist + 2], (/** @type {number} */ v) => num(v) + ' km', { min: 1 }),
        ex: w.x === 0 || w.y === 0
          ? `Net movement: ${w.x ? ew(w.x) : ns(w.y)}, so ${X} is ${dist} km from the start.`
          : `Net movement: ${ew(w.x)} and ${ns(w.y)}. Distance = √(${Math.abs(w.x)}² + ${Math.abs(w.y)}²) = ${dist} km.` };
    });
  } },
  { id: 'bearing', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const [X] = r.shuffle(PEOPLE);
    return bounded(200, () => {
      const w = walk(r, 4, X);
      if (w.x === 0 || w.y === 0) return undefined;
      const ans = quad(w.x, w.y);
      return { q: `${w.text} In which direction is ${X} now from the starting point?`, ...options(r, ans, [quad(-w.x, -w.y), quad(-w.x, w.y), quad(w.x, -w.y)], String),
        ex: `Net movement: ${ew(w.x)} and ${ns(w.y)}, so ${X} is ${ans} of the start.` };
    });
  } },
  { id: 'final', levels: SENIOR, none: true, gen: (/** @type {any} */ r) => {
    const [X] = r.shuffle(PEOPLE);
    return bounded(800, () => {
      const w = walk(r, 4, X);
      const dist = Math.hypot(w.x, w.y);
      if (!Number.isInteger(dist) || w.x === 0 || w.y === 0) return undefined;
      const ans = `${dist} km ${quad(w.x, w.y)}`;
      return { q: `${w.text} How far and in which direction is ${X} from the starting point?`,
        ...options(r, ans, [`${Math.abs(w.x) + Math.abs(w.y)} km ${quad(w.x, w.y)}`, `${dist} km ${quad(-w.x, -w.y)}`, `${dist} km ${quad(-w.x, w.y)}`, `${dist} km ${quad(w.x, -w.y)}`], String),
        ex: `Net movement: ${ew(w.x)} and ${ns(w.y)}. Distance = √(${Math.abs(w.x)}² + ${Math.abs(w.y)}²) = ${dist} km, towards the ${quad(w.x, w.y)}.` };
    });
  } },
  { id: 'degrees', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [X] = r.shuffle(PEOPLE);
    const start = level === 'entry' ? 2 * r.int(0, 3) : r.int(0, 7);
    const sizes = level === 'entry' ? [90, 180] : level === 'mid' ? [45, 90, 135, 180] : [45, 90, 135, 180, 225, 270, 315];
    const n = level === 'senior' ? 3 : 2;
    const turns = Array.from({ length: n }, () => ({ deg: r.pick(sizes), cw: r.chance(0.5) }));
    const net = turns.reduce((s, t) => s + (t.cw ? t.deg : -t.deg), 0);
    const end = ((start + net / 45) % 8 + 8) % 8;
    const ans = COMPASS[end], flipped = COMPASS[((start - net / 45) % 8 + 8) % 8];
    return { q: `${X} is facing ${COMPASS[start]}. ${X} turns ${turns.map(t => `${t.deg}° ${t.cw ? 'clockwise' : 'anticlockwise'}`).join(', then ')}. Which direction is ${X} facing now?`,
      ...options(r, ans, [flipped, COMPASS[(end + 4) % 8], COMPASS[(end + 2) % 8], COMPASS[(end + 6) % 8]], String),
      ex: `Net turn: ${turns.map((t, i) => (i ? (t.cw ? '+ ' : '− ') : (t.cw ? '' : '−')) + t.deg).join(' ')} = ${net < 0 ? '−' : ''}${Math.abs(net)}° (${net >= 0 ? 'clockwise' : 'anticlockwise'} ${Math.abs(net)}°). ${Math.abs(net) % 360 === 0 ? `That is a full turn, so ${X} faces ${ans} again.` : `From ${COMPASS[start]}, that ends at ${ans}.`}` };
  } },
  { id: 'shadow', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const [X, Y] = r.shuffle(PEOPLE);
    const morning = r.chance(0.5);
    const S = morning ? 3 : 1; // shadow direction index in HEAD: west (3) in the morning, east (1) in the evening
    const sides = [{ w: 'in front of', o: 0 }, { w: 'to the right of', o: 1 }, { w: 'behind', o: 2 }, { w: 'to the left of', o: 3 }];
    const cap = (/** @type {string} */ s) => s[0].toUpperCase() + s.slice(1);
    const when = morning ? 'One morning, soon after sunrise,' : 'One evening, shortly before sunset,';
    const shadowWhy = morning ? 'In the morning the sun is in the east, so shadows fall to the west' : 'In the evening the sun is in the west, so shadows fall to the east';
    if (level === 'entry' || r.chance(0.4)) {
      const side = r.pick(sides.filter(s => level !== 'entry' || s.o !== 0));
      const f = ((S - side.o) % 4 + 4) % 4, ans = cap(HEAD[f]);
      return { q: `${when} ${X} stands so that ${X}'s shadow falls ${side.w} ${X}. Which direction is ${X} facing?`,
        ...options(r, ans, HEAD.filter((_, i) => i !== f).map(cap), String),
        ex: `${shadowWhy}. The shadow is ${side.w} ${X}, so ${X} faces ${HEAD[f]} (the ${HEAD[S]} lies ${side.w} anyone facing ${HEAD[f]}).` };
    }
    const side = r.pick(sides.filter(s => s.o % 2 === 1));
    const fy = ((S - side.o) % 4 + 4) % 4, fx = (fy + 2) % 4;
    const askX = r.chance(0.5), f = askX ? fx : fy, ans = cap(HEAD[f]);
    return { q: `${when} ${X} and ${Y} stand facing each other. ${X}'s shadow falls exactly ${side.w} ${Y}. Which direction is ${askX ? X : Y} facing?`,
      ...options(r, ans, HEAD.filter((_, i) => i !== f).map(cap), String),
      ex: `${shadowWhy}. That is ${side.w} ${Y}, so ${Y} faces ${HEAD[fy]}; facing each other, ${X} faces ${HEAD[fx]}. The answer is ${ans}.` };
  } },
];

/* =============================================================== ranking */
FORMATS.ranking = [
  { id: 'row', levels: ALL, none: true, gen: (/** @type {any} */ r) => {
    const [X] = r.shuffle(PEOPLE);
    const k = r.int(5, 25), m = r.int(5, 25), n = k + m - 1;
    return { q: `In a queue, ${X} is ${ordinal(k)} from the front and ${ordinal(m)} from the back. How many people are in the queue?`,
      ...options(r, n, [k + m, k + m - 2, k + m + 1], num, { min: 1 }),
      ex: `${X} is counted from both ends, so the total is ${k} + ${m} − 1 = ${n}.` };
  } },
  { id: 'rank', levels: ALL, none: true, gen: (/** @type {any} */ r) => {
    const [X] = r.shuffle(PEOPLE);
    const N = r.int(30, 60), k = r.int(5, N - 5), b = N - k + 1;
    return { q: `In a class of ${N} trainees, ${X} ranks ${ordinal(k)} from the top. What is ${X}'s rank from the bottom?`,
      ...options(r, b, [N - k, N - k + 2, k], (/** @type {number} */ x) => ordinal(x), { min: 1, max: N }),
      ex: `Rank from bottom = total − rank from top + 1 = ${N} − ${k} + 1 = ${b}.` };
  } },
  { id: 'order', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'entry' ? 4 : 5;
    const names = r.shuffle(PEOPLE).slice(0, n); // tallest first
    const clues = [];
    for (let i = 0; i < n - 1; i++) clues.push(r.chance(0.5) ? `${names[i]} is taller than ${names[i + 1]}` : `${names[i + 1]} is shorter than ${names[i]}`);
    const asks = [[0, 'the tallest'], [n - 1, 'the shortest'], [1, 'the second tallest']].concat(n === 5 ? [[2, 'in the middle (third tallest)'], [3, 'the second shortest']] : []);
    const ask = r.pick(asks);
    const ans = names[/** @type {number} */ (ask[0])];
    return { q: `Among ${n === 4 ? 'four' : 'five'} colleagues: ${r.shuffle(clues).join('; ')}. Who is ${ask[1]}?`,
      ...options(r, ans, r.shuffle(names.filter(x => x !== ans)), String),
      ex: `Putting the clues together, tallest to shortest: ${names.join(' > ')}. So ${ans} is ${ask[1]}.` };
  } },
  { id: 'between', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(80, () => {
    const [X, Y] = r.shuffle(PEOPLE);
    const N = r.int(20, 50), a = r.int(3, N - 3), bRight = r.int(3, N - 3), b = N - bRight + 1;
    if (a === b || (level === 'entry' && b < a)) return undefined;
    const ans = Math.abs(b - a) - 1;
    return { q: `In a row of ${N} people, ${X} is ${ordinal(a)} from the left and ${Y} is ${ordinal(bRight)} from the right. How many people stand between ${X} and ${Y}?`,
      ...options(r, ans, [Math.abs(b - a), N - a - bRight, Math.abs(b - a) + 1, ans - 1], num, { min: 0 }),
      ex: `${Y} is ${ordinal(bRight)} from the right, so ${N} − ${bRight} + 1 = ${ordinal(b)} from the left. Between the ${ordinal(Math.min(a, b))} and ${ordinal(Math.max(a, b))} places there are ${Math.max(a, b)} − ${Math.min(a, b)} − 1 = ${ans} people.` };
  }) },
  { id: 'interchange', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => bounded(80, () => {
    const [X, Y] = r.shuffle(PEOPLE);
    const a = r.int(4, 20), bRight = r.int(4, 20), newA = r.int(a + 2, a + 25);
    const N = newA + bRight - 1;
    if (N - bRight + 1 !== newA) return undefined;
    if (r.chance(0.5)) {
      return { q: `In a row, ${X} is ${ordinal(a)} from the left and ${Y} is ${ordinal(bRight)} from the right. When they swap places, ${X} becomes ${ordinal(newA)} from the left. How many people are in the row?`,
        ...options(r, N, [a + bRight - 1, newA + bRight, newA + a - 1, N + 1], num, { min: 1 }),
        ex: `After the swap ${X} stands where ${Y} stood, which is ${ordinal(newA)} from the left and ${ordinal(bRight)} from the right. Total = ${newA} + ${bRight} − 1 = ${N}.` };
    }
    const yNew = N - a + 1;
    return { q: `In a row of ${N} people, ${X} is ${ordinal(a)} from the left and ${Y} is ${ordinal(bRight)} from the right. If they swap places, what is ${Y}'s new position from the right?`,
      ...options(r, yNew, [a, newA, N - a, yNew + 1], (/** @type {number} */ x) => ordinal(x), { min: 1, max: N }),
      ex: `${Y} moves to ${X}'s place, ${ordinal(a)} from the left, which is ${N} − ${a} + 1 = ${ordinal(yNew)} from the right.` };
  }) },
  { id: 'compare', levels: MID_UP, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'senior' ? 5 : 4;
    const names = r.shuffle(PEOPLE).slice(0, n);
    const truth = r.shuffle(Array.from({ length: n }, (_, i) => i)); // truth[k] = person with the (k+1)th highest score
    const at = (/** @type {number[]} */ w, /** @type {number} */ p) => w.indexOf(p);
    const make = () => {
      const [a, b, c] = r.shuffle(Array.from({ length: n }, (_, i) => i));
      const kind = r.int(0, 4);
      if (kind === 0) return { text: `${names[a]} scored more than ${names[b]}.`, test: (/** @type {number[]} */ w) => at(w, a) < at(w, b) };
      if (kind === 1) return { text: `${names[a]} scored more than ${names[b]} but less than ${names[c]}.`, test: (/** @type {number[]} */ w) => at(w, a) < at(w, b) && at(w, a) > at(w, c) };
      if (kind === 2) { const k = at(truth, a); return { text: k === 0 ? `${names[a]} scored the highest.` : k === n - 1 ? `${names[a]} scored the lowest.` : `Exactly ${k} ${k === 1 ? 'person' : 'people'} scored more than ${names[a]}.`, test: (/** @type {number[]} */ w) => at(w, a) === k }; }
      if (kind === 3) return { text: `${names[a]} did not score the highest.`, test: (/** @type {number[]} */ w) => at(w, a) !== 0 };
      return { text: `${names[a]} scored less than ${names[b]}.`, test: (/** @type {number[]} */ w) => at(w, a) > at(w, b) };
    };
    const clues = settle(r, perms(n), truth, make);
    const k = r.int(0, n - 1), ans = names[truth[k]];
    const label = k === 0 ? 'the highest' : k === n - 1 ? 'the lowest' : `the ${ordinal(k + 1)} highest`;
    return { q: `${n === 5 ? 'Five' : 'Four'} trainees took a test and no two scored the same.\n\n${clues.map(c => '• ' + c.text).join('\n')}\n\nWho scored ${label}?`,
      ...options(r, ans, r.shuffle(names.filter(x => x !== ans)), String),
      ex: `Only one order fits every clue, highest to lowest: ${truth.map(p => names[p]).join(' > ')}. So ${ans} scored ${label}.` };
  } },
];

/* ============================================================= syllogism */
const THINGS = ['pens', 'books', 'tables', 'doctors', 'artists', 'cars', 'flowers', 'rings', 'clouds', 'chairs', 'phones', 'trainers', 'managers', 'bottles', 'lamps', 'kites', 'files', 'desks', 'trees', 'boxes'];
const SYLL = [
  { s: 'All A are B. All B are C.', t: ['All A are C.', 'Some C are A.'], f: ['All C are A.', 'No A are C.'], why: 'All A sit inside B, and all B sit inside C, so all A are C (and therefore some C are A).' },
  { s: 'All A are B. No B are C.', t: ['No A are C.', 'No C are A.'], f: ['Some A are C.', 'All C are A.'], why: 'All A sit inside B, and no B are C, so no A are C (and no C are A).' },
  { s: 'Some A are B. All B are C.', t: ['Some A are C.', 'Some C are A.'], f: ['All A are C.', 'No A are C.'], why: 'Some A are B and all B are C, so those A are C: some A are C. Nothing says all A are C.' },
  { s: 'Some A are B. Some B are C.', t: [], f: ['Some A are C.', 'All A are C.', 'All C are B.', 'Some C are not B.'], why: 'Two "some" statements do not link A and C: they may or may not overlap, so no definite conclusion follows.' },
  { s: 'No A are B. All C are B.', t: ['No C are A.', 'No A are C.'], f: ['Some A are C.', 'All C are A.'], why: 'All C sit inside B, and no A are B, so no C are A (and no A are C).' },
  { s: 'All A are B. Some C are A.', t: ['Some C are B.', 'Some B are C.'], f: ['All C are B.', 'No C are B.'], why: 'Some C are A and all A are B, so those C are B: some C are B. Nothing says all C are B.' },
];
/** Two contradictory sentences ("Some X are Y" / "No X is Y") make an either-or case: never paired. */
const contradicts = (/** @type {string} */ a, /** @type {string} */ b) => {
  const k = (/** @type {string} */ s) => { const m = /^(Some|No) (\w+) are (\w+)\.$/.exec(s); return m ? [m[1], [m[2], m[3]].sort().join(' ')] : null; };
  const x = k(a), y = k(b);
  return !!(x && y && x[1] === y[1] && x[0] !== y[0]);
};
const SYLL_OPTIONS = ['Only conclusion I follows', 'Only conclusion II follows', 'Both I and II follow', 'Neither I nor II follows'];

/*
 * A small Venn-diagram checker for the other formats. With k sets there are
 * 2^k − 1 regions; a model says which regions have members. Every set is
 * assumed to have members, as aptitude tests assume. A conclusion follows if
 * it holds in every model the statements allow; a possibility follows if it
 * holds in at least one.
 */
/** @type {Record<number, { AB: number[][], AnB: number[][], nonEmpty: number[] }>} */
const VENN = {};
function venn(/** @type {number} */ k) {
  if (VENN[k]) return VENN[k];
  const R = (1 << k) - 1;
  const AB = [], AnB = [], nonEmpty = [];
  for (let a = 0; a < k; a++) {
    AB.push([]); AnB.push([]);
    let ne = 0;
    for (let rg = 1; rg <= R; rg++) if ((rg >> a) & 1) ne |= 1 << (rg - 1);
    nonEmpty.push(ne);
    for (let b = 0; b < k; b++) {
      let x = 0, y = 0;
      for (let rg = 1; rg <= R; rg++) {
        if (!((rg >> a) & 1)) continue;
        if ((rg >> b) & 1) x |= 1 << (rg - 1); else y |= 1 << (rg - 1);
      }
      AB[a].push(x); AnB[a].push(y);
    }
  }
  return (VENN[k] = { AB, AnB, nonEmpty });
}
/** @typedef {{ t: 'all' | 'no' | 'some' | 'somenot', a: number, b: number }} Sent */
function holds(/** @type {number} */ m, /** @type {Sent} */ s, /** @type {ReturnType<typeof venn>} */ V) {
  if (s.t === 'all') return (m & V.AnB[s.a][s.b]) === 0;
  if (s.t === 'no') return (m & V.AB[s.a][s.b]) === 0;
  if (s.t === 'some') return (m & V.AB[s.a][s.b]) !== 0;
  return (m & V.AnB[s.a][s.b]) !== 0;
}
function models(/** @type {number} */ k, /** @type {Sent[]} */ sts) {
  const V = venn(k), R = (1 << k) - 1, out = [];
  for (let m = 1; m < (1 << R); m++) {
    if (!V.nonEmpty.every(ne => (m & ne) !== 0)) continue;
    if (sts.every(s => holds(m, s, V))) out.push(m);
  }
  return { V, list: out };
}
const sayS = (/** @type {Sent} */ s, /** @type {string[]} */ N) => (s.t === 'all' ? `All ${N[s.a]} are ${N[s.b]}.` : s.t === 'no' ? `No ${N[s.a]} are ${N[s.b]}.` : s.t === 'some' ? `Some ${N[s.a]} are ${N[s.b]}.` : `Some ${N[s.a]} are not ${N[s.b]}.`);
const sayP = (/** @type {Sent} */ s, /** @type {string[]} */ N) => (s.t === 'all' ? `All ${N[s.a]} being ${N[s.b]} is a possibility.` : s.t === 'no' ? `No ${N[s.a]} being ${N[s.b]} is a possibility.` : s.t === 'some' ? `Some ${N[s.a]} being ${N[s.b]} is a possibility.` : `Some ${N[s.a]} not being ${N[s.b]} is a possibility.`);
const counter = (/** @type {Sent} */ s, /** @type {string[]} */ N) => (s.t === 'all' ? `some ${N[s.a]} are not ${N[s.b]}` : s.t === 'no' ? `some ${N[s.a]} are ${N[s.b]}` : s.t === 'some' ? `no ${N[s.a]} are ${N[s.b]}` : `all ${N[s.a]} are ${N[s.b]}`);
/**
 * Judge a conclusion against the models.
 * @param {{ s: Sent, poss: boolean }} c
 * @param {ReturnType<typeof models>} M
 * @param {string[]} N
 */
function judge(c, M, N) {
  const text = c.poss ? sayP(c.s, N) : sayS(c.s, N);
  if (c.poss) {
    const ok = M.list.some(m => holds(m, c.s, M.V));
    return { text, ok, why: ok ? `"${text}" follows: nothing in the statements rules it out.` : `"${text}" does not follow: the statements force that ${counter(c.s, N)}.` };
  }
  const ok = M.list.every(m => holds(m, c.s, M.V));
  return { text, ok, why: ok ? `"${text}" follows: it holds in every arrangement the statements allow.` : `"${text}" does not follow: the statements allow a case where ${counter(c.s, N)}.` };
}
const TYPES = /** @type {Array<Sent['t']>} */ (['all', 'no', 'some', 'somenot']);
/** Random statements linking sets 0-1, 1-2 (and 2-3), each in a random direction. */
function premises(/** @type {any} */ r, /** @type {number} */ k, /** @type {Array<Sent['t']>} */ types) {
  /** @type {Sent[]} */ const out = [];
  for (let i = 0; i < k - 1; i++) {
    const t = r.pick(types), flip = t !== 'somenot' && r.chance(0.4);
    out.push({ t, a: flip ? i + 1 : i, b: flip ? i : i + 1 });
  }
  return out;
}
/** Answer for two conclusions judged true/false; null for an either-or case. */
function twoAnswer(/** @type {any} */ j1, /** @type {any} */ j2, /** @type {{ s: Sent, poss: boolean }[]} */ cs, /** @type {ReturnType<typeof models>} */ M) {
  if (!j1.ok && !j2.ok && !cs[0].poss && !cs[1].poss && M.list.every(m => holds(m, cs[0].s, M.V) || holds(m, cs[1].s, M.V))) return null;
  return j1.ok && j2.ok ? 2 : j1.ok ? 0 : j2.ok ? 1 : 3;
}
function syllQuestion(/** @type {any} */ r, /** @type {number} */ k, /** @type {Sent[]} */ sts, /** @type {(r: any) => { s: Sent, poss: boolean }} */ concl) {
  const N = r.shuffle(THINGS).slice(0, k);
  const M = models(k, sts);
  if (!M.list.length) return undefined;
  const cs = [concl(r), concl(r)];
  if (cs[0].s.a === cs[0].s.b || cs[1].s.a === cs[1].s.b) return undefined;
  const j = cs.map(c => judge(c, M, N));
  if (j[0].text === j[1].text || sts.some(s => sayS(s, N) === j[0].text || sayS(s, N) === j[1].text)) return undefined;
  const ans = twoAnswer(j[0], j[1], cs, M);
  if (ans === null) return undefined;
  return { q: `Statements: ${sts.map(s => sayS(s, N)).join(' ')} Conclusions: I. ${j[0].text} II. ${j[1].text} Which conclusion(s) follow?`,
    options: SYLL_OPTIONS.slice(), correct: ans, ex: `${j[0].why} ${j[1].why}` };
}

FORMATS.syllogism = [
  { id: 'classic', levels: ALL, gen: (/** @type {any} */ r) => bounded(100, () => {
    const tpl = r.pick(SYLL);
    const [A, B, Cc] = r.shuffle(THINGS).slice(0, 3);
    const fill = (/** @type {string} */ s) => s.replace(/\bA\b/g, A).replace(/\bB\b/g, B).replace(/\bC\b/g, Cc);
    const pool = [...tpl.t.map(x => ({ x, ok: true })), ...tpl.f.map(x => ({ x, ok: false }))];
    const [c1, c2] = r.shuffle(pool).slice(0, 2);
    if (contradicts(c1.x, c2.x)) return undefined;
    const ans = c1.ok && c2.ok ? 2 : c1.ok ? 0 : c2.ok ? 1 : 3;
    return { q: `Statements: ${fill(tpl.s)} Conclusions: I. ${fill(c1.x)} II. ${fill(c2.x)} Which conclusion(s) follow?`,
      options: SYLL_OPTIONS.slice(), correct: ans,
      ex: `${fill(tpl.why)} Conclusion I ${c1.ok ? 'follows' : 'does not follow'}; conclusion II ${c2.ok ? 'follows' : 'does not follow'}.` };
  }) },
  { id: 'possibility', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(200, () => {
    const sts = premises(r, 3, ['all', 'no', 'some']);
    const pair = () => r.pick([[0, 2], [2, 0], [0, 1], [1, 2], [2, 1]]);
    return syllQuestion(r, 3, sts, (/** @type {any} */ rr) => { const [a, b] = pair(); return { s: { t: rr.pick(['all', 'no', 'some']), a, b }, poss: rr.chance(0.6) }; });
  }) },
  { id: 'chain', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(200, () => {
    const sts = premises(r, 4, ['all', 'all', 'some', 'no']);
    return syllQuestion(r, 4, sts, (/** @type {any} */ rr) => { const [a, b] = rr.pick([[0, 2], [0, 3], [1, 3], [3, 0], [2, 0], [3, 1]]); return { s: { t: rr.pick(['all', 'some', 'no', 'somenot']), a, b }, poss: false }; });
  }) },
  { id: 'somenot', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(200, () => {
    const sts = premises(r, 3, ['all', 'no', 'some', 'somenot']);
    if (!sts.some(s => s.t === 'somenot')) return undefined;
    return syllQuestion(r, 3, sts, (/** @type {any} */ rr) => { const [a, b] = rr.pick([[0, 2], [2, 0], [0, 1], [1, 0], [2, 1], [1, 2]]); return { s: { t: rr.pick(TYPES), a, b }, poss: false }; });
  }) },
  { id: 'single', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(200, () => {
    const sts = premises(r, 3, level === 'entry' ? ['all', 'no'] : ['all', 'no', 'some']);
    const N = r.shuffle(THINGS).slice(0, 3);
    const M = models(3, sts);
    if (!M.list.length) return undefined;
    const said = new Set(sts.map(s => sayS(s, N)));
    /** @type {Array<{ s: Sent, poss: boolean }>} */ const all = [];
    for (const t of TYPES) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) all.push({ s: { t, a, b }, poss: false });
    const judged = all.map(c => ({ ...judge(c, M, N), c })).filter(j => !said.has(j.text));
    const yes = judged.filter(j => j.ok), no = judged.filter(j => !j.ok);
    const linked = yes.filter(j => (j.c.s.a === 0 && j.c.s.b === 2) || (j.c.s.a === 2 && j.c.s.b === 0));
    if (!linked.length || no.length < 3) return undefined;
    const right = r.pick(linked), wrong = r.shuffle(no).slice(0, 3);
    const opts = r.shuffle([right, ...wrong]);
    return { q: `Statements: ${sts.map(s => sayS(s, N)).join(' ')} Which conclusion definitely follows?`, options: opts.map(j => j.text), correct: opts.indexOf(right),
      ex: `${right.why} The others do not: ${wrong.map(j => j.why.replace(/^"[^"]*" does not follow: /, '').replace(/\.$/, '')).join('; ')}.` };
  }) },
];

/* =============================================================== analogy */
const RULES = [
  { f: (/** @type {number} */ n) => n * n, d: 'the square of the first (n²)' },
  { f: (/** @type {number} */ n) => n * n * n, d: 'the cube of the first (n³)' },
  { f: (/** @type {number} */ n) => n * n + 1, d: 'the square of the first plus one (n² + 1)' },
  { f: (/** @type {number} */ n) => n * n - 1, d: 'the square of the first minus one (n² − 1)' },
  { f: (/** @type {number} */ n) => n * (n + 1), d: 'the first times the next number (n × (n + 1))' },
  { f: (/** @type {number} */ n) => 2 * n + 1, d: 'twice the first plus one (2n + 1)' },
  { f: (/** @type {number} */ n) => n * n + n * 2, d: 'the square of the first plus twice the first (n² + 2n)' },
];
const TRIPLE_RULES = [
  { f: (/** @type {number} */ a, /** @type {number} */ b) => a * b, d: 'the product of the first two' },
  { f: (/** @type {number} */ a, /** @type {number} */ b) => a * a + b, d: 'the square of the first plus the second' },
  { f: (/** @type {number} */ a, /** @type {number} */ b) => a + b * b, d: 'the first plus the square of the second' },
  { f: (/** @type {number} */ a, /** @type {number} */ b) => 2 * (a + b), d: 'twice the sum of the first two' },
  { f: (/** @type {number} */ a, /** @type {number} */ b) => a * b + a, d: 'the product of the first two plus the first' },
  { f: (/** @type {number} */ a, /** @type {number} */ b) => a * a - b, d: 'the square of the first minus the second' },
];
const NUMLET = [
  { k: 'pos', f: (/** @type {number} */ p) => p, d: 'the letter\'s position (A = 1)' },
  { k: 'sq', f: (/** @type {number} */ p) => p * p, d: 'the square of the letter\'s position' },
  { k: 'rev', f: (/** @type {number} */ p) => 27 - p, d: 'the letter\'s position counted from Z (Z = 1)' },
  { k: 'dbl', f: (/** @type {number} */ p) => 2 * p, d: 'twice the letter\'s position' },
  { k: 'p+3', f: (/** @type {number} */ p) => p + 3, d: 'the letter\'s position plus 3' },
];
FORMATS.analogy = [
  { id: 'pairs', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(200, () => {
    const rules = level === 'entry' ? RULES.slice(0, 2).concat(RULES[5]) : RULES;
    const rule = r.pick(rules);
    const [a, b, c] = r.shuffle([2, 3, 4, 5, 6, 7, 8, 9].filter(n => rule.f !== RULES[1].f || n <= 7)).slice(0, 3);
    if (RULES.some(o => o !== rule && o.f(a) === rule.f(a) && o.f(b) === rule.f(b))) return undefined;
    const ans = rule.f(c);
    return { q: `Find the missing number: ${a} : ${rule.f(a)} :: ${b} : ${rule.f(b)} :: ${c} : ?`, ...options(r, ans, r.shuffle(RULES.filter(o => o !== rule).map(o => o.f(c))), num, { min: 1 }),
      ex: `In each pair the second number is ${rule.d}: ${a} → ${rule.f(a)}, ${b} → ${rule.f(b)}, so ${c} → ${ans}.` };
  }) },
  { id: 'triplets', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => bounded(200, () => {
    const rule = r.pick(TRIPLE_RULES);
    const xs = Array.from({ length: 3 }, () => [r.int(2, 9), r.int(2, 9)]);
    const vals = xs.map(([a, b]) => rule.f(a, b));
    if (vals.some(v => v <= 0)) return undefined;
    const fits = TRIPLE_RULES.filter(o => xs.slice(0, 2).every(([a, b], i) => o.f(a, b) === vals[i]));
    if (fits.some(o => o.f(xs[2][0], xs[2][1]) !== vals[2])) return undefined;
    const ans = vals[2];
    const tri = (/** @type {number[]} */ x, /** @type {any} */ v) => `(${x[0]}, ${x[1]}, ${v})`;
    return { q: `Find the missing number: ${tri(xs[0], vals[0])}, ${tri(xs[1], vals[1])}, ${tri(xs[2], '?')}`,
      ...options(r, ans, TRIPLE_RULES.filter(o => o !== rule).map(o => o.f(xs[2][0], xs[2][1])), num),
      ex: `In each group the third number is ${rule.d}: ${xs.slice(0, 2).map((x, i) => `(${x[0]}, ${x[1]}) → ${vals[i]}`).join(', ')}. So (${xs[2][0]}, ${xs[2][1]}) → ${ans}.` };
  }) },
  { id: 'letterpair', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const a1 = r.int(0, 10), g = r.int(1, 4), c1 = r.int(0, 15);
    const p1 = [a1, a1 + g], p3 = [c1, c1 + g + (level === 'entry' ? 0 : r.int(0, 2))];
    let p2, p4, why;
    if (level === 'senior') {
      p2 = p1.map(x => 25 - x); p4 = p3.map(x => 25 - x);
      why = 'each letter is replaced by its opposite in the alphabet (A↔Z, B↔Y …)';
    } else {
      const s1 = r.int(2, 7), s2 = level === 'entry' ? s1 : r.int(2, 7);
      p2 = [p1[0] + s1, p1[1] + s2]; p4 = [p3[0] + s1, p3[1] + s2];
      why = s1 === s2 ? `each letter moves ${s1} places forward` : `the first letter moves ${s1} places forward and the second ${s2}`;
    }
    if ([...p2, ...p3, ...p4].some(x => x < 0 || x > 25) || p3.join() === p1.join() || p3.join() === p2.join()) return undefined;
    const w = (/** @type {number[]} */ p) => p.map(x => ABC[x]).join('');
    const ans = w(p4);
    return { q: `Find the missing pair: ${w(p1)} : ${w(p2)} :: ${w(p3)} : ?`,
      ...options(r, ans, [w([p4[0] + 1, p4[1] + 1]), w([p4[0], p4[1] + 1]), w([p4[1], p4[0]]), w([p4[0] - 1, p4[1]]), w([p4[0] + 1, p4[1]])].filter(x => /^[A-Z]{2}$/.test(x)), String),
      ex: `From ${w(p1)} to ${w(p2)}, ${why}. Doing the same to ${w(p3)} gives ${ans}.` };
  }) },
  { id: 'numletter', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const pool = level === 'entry' ? NUMLET.slice(0, 1).concat(NUMLET[2]) : level === 'mid' ? NUMLET.slice(0, 4) : NUMLET;
    const rule = r.pick(pool);
    const [a, b, c] = r.shuffle(Array.from({ length: rule.k === 'sq' ? 12 : 23 }, (_, i) => i + 1)).slice(0, 3);
    if (NUMLET.some(o => o !== rule && o.f(a) === rule.f(a) && o.f(b) === rule.f(b))) return undefined;
    const ans = letter(c - 1);
    return { q: `Find the missing letter: ${rule.f(a)} : ${letter(a - 1)} :: ${rule.f(b)} : ${letter(b - 1)} :: ${rule.f(c)} : ?`,
      ...letterOptions(r, ans, [letter(c), letter(c - 2), letter(rule.f(c) - 1), letter(26 - c)]),
      ex: `Each number is ${rule.d}: ${letter(a - 1)} is letter ${a} → ${rule.f(a)}. ${rule.f(c)} goes with letter ${c}, which is ${ans}.` };
  }) },
  { id: 'choosepair', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(200, () => {
    const rule = r.pick(RULES);
    const a = r.int(2, 7);
    if (RULES.some(o => o !== rule && o.f(a) === rule.f(a))) return undefined;
    const [c, ...ds] = r.shuffle([2, 3, 4, 5, 6, 7, 8, 9].filter(x => x !== a));
    const others = r.shuffle(RULES.filter(o => o !== rule)).slice(0, 3);
    const wrong = others.map((o, i) => { const d = ds[i]; return o.f(d) === rule.f(d) ? null : `${d} : ${o.f(d)}`; });
    if (wrong.some(x => x === null)) return undefined;
    const ans = `${c} : ${rule.f(c)}`;
    const opts = r.shuffle([ans, ...wrong]);
    if (new Set(opts).size !== 4) return undefined;
    return { q: `Which pair has the same relationship as ${a} : ${rule.f(a)}?`, options: opts, correct: opts.indexOf(ans),
      ex: `In ${a} : ${rule.f(a)} the second number is ${rule.d}. Only ${ans} follows that rule (${c} → ${rule.f(c)}).` };
  }) },
];

/* =============================================================== oddone */
FORMATS.oddone = [
  { id: 'numbers', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const v = r.pick(level === 'entry' ? ['square', 'even'] : ['square', 'prime', 'multiple', 'cube']);
    if (v === 'even') {
      const ev = r.shuffle([12, 18, 24, 36, 42, 48, 54, 66, 72, 84]).slice(0, 3), odd = r.pick([15, 21, 27, 33, 45, 57, 63, 75]);
      return { q: `Which number is the odd one out: ${r.shuffle([...ev, odd]).join(', ')}?`, ...options(r, odd, ev, String),
        ex: `${ev.join(', ')} are even (multiples of 6); ${odd} is odd.` };
    }
    if (v === 'square' || v === 'cube') {
      const p = v === 'cube' ? 3 : 2;
      const ns = r.shuffle(p === 3 ? [2, 3, 4, 5, 6, 7] : [3, 5, 7, 9, 11, 13]).slice(0, 3), sq = ns.map(n => n ** p);
      let odd = sq[0] + r.pick([2, -2, 4]);
      while ((p === 2 ? isSquare(odd) : Math.round(Math.cbrt(odd)) ** 3 === odd) || sq.includes(odd)) odd += 2;
      return { q: `Which number is the odd one out: ${r.shuffle([...sq, odd]).join(', ')}?`, ...options(r, odd, sq, String),
        ex: `${sq.map((s, i) => `${s} = ${ns[i]}${p === 3 ? '³' : '²'}`).join(', ')} are perfect ${p === 3 ? 'cubes' : 'squares'}; ${odd} is not.` };
    }
    if (v === 'prime') {
      const ps = r.shuffle([11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97]).slice(0, 3);
      const odd = r.pick([51, 57, 87, 91, 93, 77, 119, 133, 143, 161]);
      let f = 2; while (odd % f) f++;
      return { q: `Which number is the odd one out: ${r.shuffle([...ps, odd]).join(', ')}?`, ...options(r, odd, ps, String),
        ex: `${ps.join(', ')} are prime; ${odd} = ${f} × ${odd / f} is not.` };
    }
    const ks = r.shuffle([3, 5, 9, 11, 13, 15, 17]).slice(0, 3), ms = ks.map(k => 7 * k);
    let odd = ms[0] + r.pick([2, 4, -2, -4]); while (odd % 7 === 0 || ms.includes(odd)) odd += 2;
    return { q: `Which number is the odd one out: ${r.shuffle([...ms, odd]).join(', ')}?`, ...options(r, odd, ms, String),
      ex: `${ms.join(', ')} are all multiples of 7; ${odd} is not.` };
  } },
  { id: 'groups', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const kind = level === 'entry' ? 'step' : r.pick(['step', 'mirror']);
    const starts = r.shuffle(Array.from({ length: 16 }, (_, i) => i)).slice(0, 4);
    const oddAt = r.int(0, 3);
    let groups, why;
    if (kind === 'step') {
      const k = r.int(1, 3), bad = k + r.pick([1, -1].filter(x => k + x > 0));
      groups = starts.map((s, i) => { const kk = i === oddAt ? bad : k; return [s, s + kk, s + 2 * kk]; });
      why = `in the others each letter is ${k} place${k > 1 ? 's' : ''} after the one before`;
    } else {
      groups = starts.map((s, i) => [s, i === oddAt ? 24 - s : 25 - s]);
      why = 'the others are pairs of opposite letters (A↔Z, B↔Y …), whose positions add up to 27';
    }
    if (groups.flat().some(x => x < 0 || x > 25) || groups.some(g => g[0] === g[1])) return undefined;
    const words = groups.map(g => g.map(x => ABC[x]).join(''));
    if (new Set(words).size !== 4) return undefined;
    return { q: `Which letter group is the odd one out: ${words.join(', ')}?`, options: words, correct: oddAt,
      ex: `${words[oddAt]} is different: ${why}.` };
  }) },
  { id: 'pairs', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(100, () => {
    const rule = r.pick(RULES);
    const xs = r.shuffle([2, 3, 4, 5, 6, 7, 8, 9].filter(n => rule.f !== RULES[1].f || n <= 6)).slice(0, 4);
    const oddAt = r.int(0, 3);
    const ys = xs.map((x, i) => (i === oddAt ? rule.f(x) + r.pick([1, 2, -1, 3]) : rule.f(x)));
    if (RULES.some(o => o !== rule && xs.every((x, i) => i === oddAt || o.f(x) === ys[i]))) return undefined;
    const words = xs.map((x, i) => `${x} : ${ys[i]}`);
    return { q: `Which number pair is the odd one out: ${words.join(', ')}?`, options: words, correct: oddAt,
      ex: `In the others the second number is ${rule.d}; ${xs[oddAt]} would give ${rule.f(xs[oddAt])}, not ${ys[oddAt]}.` };
  }) },
  { id: 'digits', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(300, () => {
    const S = r.int(10, 20);
    const make = (/** @type {number} */ want) => bounded(100, () => { const a = r.int(1, 9), b = r.int(0, 9), c = want - a - b; return c >= 0 && c <= 9 ? 100 * a + 10 * b + c : undefined; });
    const ds = (/** @type {number} */ n) => [...String(n)].reduce((s, x) => s + Number(x), 0);
    const good = [make(S), make(S), make(S)], odd = make(S + r.pick([1, -1, 2]));
    const all = [...good, odd];
    if (new Set(all).size !== 4) return undefined;
    const shown = r.shuffle(all);
    return { q: `Which number is the odd one out: ${shown.join(', ')}?`, options: shown.map(String), correct: shown.indexOf(odd),
      ex: `The digits of ${good.join(', ')} each add up to ${S}; the digits of ${odd} add up to ${ds(odd)}.` };
  }) },
  { id: 'single', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    if (level === 'entry') {
      const vowels = r.shuffle(['A', 'E', 'I', 'O', 'U']).slice(0, 3), odd = r.pick([...'BCDFGHJKLMNPRSTVWZ']);
      const shown = r.shuffle([...vowels, odd]);
      return { q: `Which letter is the odd one out: ${shown.join(', ')}?`, options: shown, correct: shown.indexOf(odd),
        ex: `${vowels.join(', ')} are vowels; ${odd} is a consonant.` };
    }
    const k = r.pick([3, 4, 5]);
    const good = r.shuffle(Array.from({ length: Math.floor(26 / k) }, (_, i) => (i + 1) * k)).slice(0, 3);
    let odd = good[0] + r.pick([1, -1, 2]);
    if (odd % k === 0 || odd < 1 || odd > 26) return undefined;
    const shown = r.shuffle([...good, odd].map(p => letter(p - 1)));
    return { q: `Which letter is the odd one out: ${shown.join(', ')}?`, options: shown, correct: shown.indexOf(letter(odd - 1)),
      ex: `${good.map(p => `${letter(p - 1)} = ${p}`).join(', ')}: their positions are multiples of ${k}. ${letter(odd - 1)} is letter ${odd}, which is not.` };
  }) },
];

/* ================================================================= clock */
const hhmm = (/** @type {number} */ total) => { const t = ((total % 720) + 720) % 720; const h = Math.floor(t / 60); return `${h === 0 ? 12 : h}:${String(t % 60).padStart(2, '0')}`; };
/** m/11 minutes as "16 4/11 minutes". */
const elevenths = (/** @type {number} */ m11) => { const w = Math.floor(m11 / 11), rem = m11 % 11; return `${w}${rem ? ` ${frac(rem, 11)}` : ''} minutes`; };
const ampm = (/** @type {number} */ minutes) => { const t = ((minutes % 1440) + 1440) % 1440, h = Math.floor(t / 60), m = t % 60; return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
const CLOCK_FACTS = [
  { q: 'How many times do the hands of a clock coincide in a day (24 hours)?', a: 22, w: [24, 11, 12, 48], ex: 'The hands coincide 11 times in 12 hours (once between each pair of hours, except that 11–1 has a single meeting at 12), so 22 times in a day.' },
  { q: 'How many times do the hands of a clock coincide in 12 hours?', a: 11, w: [12, 22, 10, 24], ex: 'The hands meet every 65 5/11 minutes, which happens 11 times in 12 hours.' },
  { q: 'How many times are the hands of a clock at right angles in a day (24 hours)?', a: 44, w: [48, 22, 24, 40], ex: 'They are at right angles 22 times in 12 hours (twice an hour, except twice between 2–4 and 8–10), so 44 times in a day.' },
  { q: 'How many times are the hands of a clock at right angles in 12 hours?', a: 22, w: [24, 44, 11, 20], ex: 'Twice every hour would be 24, but between 2 and 4 and between 8 and 10 one right angle is shared (at 3 and 9 o\'clock), so 22.' },
  { q: 'How many times do the hands of a clock point in opposite directions in a day (24 hours)?', a: 22, w: [24, 44, 11, 12], ex: 'They are opposite 11 times in 12 hours (the 5–7 window has a single one, at 6 o\'clock), so 22 times in a day.' },
  { q: 'How many times are the hands of a clock in a straight line (together or opposite) in a day?', a: 44, w: [22, 48, 24, 40], ex: 'They coincide 22 times and are opposite 22 times a day: 44 in all.' },
];
FORMATS.clock = [
  { id: 'angle', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const H = r.int(1, 12), M = level === 'entry' ? r.pick([0, 30]) : level === 'mid' ? 5 * r.int(0, 11) : r.int(1, 59);
    const hh = (H % 12) * 30 + M * 0.5, mm = M * 6;
    const diff = Math.abs(hh - mm), reflex = diff > 180, ans = reflex ? 360 - diff : diff;
    if (ans === 0 || ans === 180) return undefined;
    let naive = Math.abs((H % 12) * 30 - mm); if (naive > 180) naive = 360 - naive;
    const time = `${H}:${String(M).padStart(2, '0')}`;
    return { q: `What is the smaller angle between the hour and minute hands of a clock at ${time}?`,
      ...options(r, ans, [naive, 360 - ans, ans + 15], (/** @type {number} */ x) => num(x) + '°', { min: 0.5, max: 360, step: 7.5 }),
      ex: `Hour hand: 30 × ${H % 12} + 0.5 × ${M} = ${num(hh)}°. Minute hand: 6 × ${M} = ${mm}°. Difference: ${num(diff)}°${reflex ? `, so the smaller angle is 360 − ${num(diff)} = ${num(ans)}°` : ''}.` };
  }) },
  { id: 'coincide', levels: MID_UP, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const kind = level === 'mid' ? r.pick(['together', 'together', 'right']) : r.pick(['together', 'right', 'opposite']);
    const H = r.int(1, 10);
    // Minutes past H, in elevenths: the angle 30H − 5.5M = target gives M = (60H − 2·target)/11.
    const target = kind === 'together' ? [0] : kind === 'right' ? [90, -90] : [180, -180];
    const cands = target.map(t => 60 * H - 2 * t).filter(m11 => m11 > 0 && m11 < 660).sort((a, b) => a - b);
    if (!cands.length) return undefined;
    const m11 = cands[0];
    const ans = elevenths(m11) + ` past ${H}`;
    const t = (60 * H - m11) / 2;
    const wrong = [`${Math.floor(m11 / 11)} minutes past ${H}`, `${5 * H} minutes past ${H}`, elevenths(m11 + 11) + ` past ${H}`, elevenths(Math.abs(m11 - 22)) + ` past ${H}`, elevenths(m11 + 5) + ` past ${H}`];
    const say = kind === 'together' ? 'together (coincide)' : kind === 'right' ? 'at right angles for the first time' : 'pointing in opposite directions';
    return { q: `At what time between ${H} and ${H + 1} o'clock are the hands of a clock ${say}?`, ...options(r, ans, wrong, String),
      ex: `At ${H} o'clock the hour hand is ${30 * H}° ahead of the minute hand, which gains 5.5° a minute. It must gain ${t === 0 ? `${30 * H}°` : `${30 * H}° ${t > 0 ? '−' : '+'} ${Math.abs(t)}° = ${num(m11 / 2)}°`}, which takes ${num(m11 / 2)} ÷ 5.5 = ${m11}/11 = ${elevenths(m11)}. So the time is ${ans}.` };
  }) },
  { id: 'mirror', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const H = r.int(1, 12), M = level === 'entry' ? 5 * r.int(1, 11) : level === 'mid' ? 5 * r.int(0, 11) : r.int(1, 59);
    const t = (H % 12) * 60 + M, ans = hhmm(720 - t);
    const naive = `${12 - H === 0 ? 12 : 12 - H}:${String(M).padStart(2, '0')}`, swap = hhmm(t + 360);
    return { q: `A clock seen in a mirror shows ${H}:${String(M).padStart(2, '0')}. What is the actual time?`,
      ...options(r, ans, [naive, swap, hhmm(720 - t + 60), hhmm(720 - t - 60), hhmm(660 - t), hhmm(720 - t + 5), hhmm(720 - t - 5), hhmm(720 - t + 10)], String),
      ex: `A mirror time and the real time add up to 12:00. 12:00 − ${H}:${String(M).padStart(2, '0')} = ${ans}.` };
  } },
  { id: 'gain', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const g = r.int(2, 6), fast = r.chance(0.5), h0 = r.int(6, 10), hours = r.int(3, 10);
    const drift = g * hours * (fast ? 1 : -1);
    const shows = (h0 + hours) * 60 + drift;
    const ans = ampm(shows);
    return { q: `A clock ${fast ? 'gains' : 'loses'} ${g} minutes every hour. It is set right at ${ampm(h0 * 60)}. What time will it show at ${ampm((h0 + hours) * 60)} the same day?`,
      ...options(r, ans, [ampm((h0 + hours) * 60 - drift), ampm((h0 + hours) * 60 + drift + g * (fast ? 1 : -1)), ampm((h0 + hours) * 60), ampm((h0 + hours) * 60 + g * (fast ? 1 : -1))], String),
      ex: `In ${hours} hours it ${fast ? 'gains' : 'loses'} ${hours} × ${g} = ${hours * g} minutes, so it shows ${ampm((h0 + hours) * 60)} ${fast ? '+' : '−'} ${hours * g} min = ${ans}.` };
  } },
  { id: 'times', levels: ALL, gen: (/** @type {any} */ r) => {
    const T = r.pick(CLOCK_FACTS);
    return { q: T.q, ...options(r, T.a, T.w, String), ex: T.ex };
  } },
  { id: 'elapsed', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const hand = level === 'entry' ? 'hour' : r.pick(['hour', 'minute']);
    const from = r.int(1, 11) * 60 + (level === 'senior' ? 5 * r.int(0, 11) : 0);
    const span = level === 'entry' ? 60 * r.int(1, 6) : level === 'mid' ? 30 * r.int(1, 12) : 5 * r.int(5, 90);
    const per = hand === 'hour' ? 0.5 : 6, ans = per * span;
    return { q: `Through how many degrees does the ${hand} hand of a clock turn between ${ampm(from)} and ${ampm(from + span)}?`,
      ...options(r, ans, [hand === 'hour' ? 6 * span : 0.5 * span, ans + 30, ans / 2, 30 * Math.round(span / 60)], (/** @type {number} */ x) => num(x) + '°', { min: 0.5 }),
      ex: `That is ${span} minutes. The ${hand} hand turns ${per}° a minute (${hand === 'hour' ? '360° in 12 hours' : '360° in 60 minutes'}), so ${span} × ${per} = ${num(ans)}°.` };
  } },
];

/* ============================================================== calendar */
const isLeap = (/** @type {number} */ y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dow = (/** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ d) => new Date(Date.UTC(y, m, d)).getUTCDay();
FORMATS.calendar = [
  { id: 'weekday', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const Y = r.int(2001, 2035);
    const start = Date.UTC(Y, 0, 1) + r.int(0, 200) * 86400000;
    const delta = level === 'entry' ? r.int(8, 40) : level === 'mid' ? r.int(30, 150) : r.int(120, 330);
    const a = new Date(start), b = new Date(start + delta * 86400000);
    const fmt = (/** @type {Date} */ d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    const da = a.getUTCDay(), db = b.getUTCDay(), ans = DAYS[db];
    const rem = delta % 7;
    return { q: `If ${fmt(a)} is a ${DAYS[da]}, what day of the week is ${fmt(b)}?`, ...options(r, ans, [DAYS[(db + 1) % 7], DAYS[(db + 6) % 7], DAYS[(db + 2) % 7], DAYS[(db + 5) % 7]], String),
      ex: `${fmt(b)} is ${delta} days after ${fmt(a)}. ${delta} = 7 × ${Math.floor(delta / 7)} + ${rem}, so it falls ${rem === 0 ? 'on the same weekday' : `${rem} day${rem > 1 ? 's' : ''} after ${DAYS[da]}`}: ${ans}.` };
  } },
  { id: 'after', levels: ALL, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const d0 = r.int(0, 6), n = level === 'entry' ? r.int(9, 40) : level === 'mid' ? r.int(40, 200) : r.int(200, 1000);
    const back = level !== 'entry' && r.chance(0.4);
    const d = (((d0 + (back ? -n : n)) % 7) + 7) % 7, rem = n % 7, ans = DAYS[d];
    return { q: `Today is ${DAYS[d0]}. What day of the week ${back ? `was it ${n} days ago` : `will it be ${n} days from today`}?`,
      ...options(r, ans, [DAYS[(((d0 + (back ? n : -n)) % 7) + 7) % 7], DAYS[(d + 1) % 7], DAYS[(d + 6) % 7], DAYS[(d + 2) % 7]], String),
      ex: `${n} = 7 × ${Math.floor(n / 7)} + ${rem}. Whole weeks change nothing, so count ${rem} day${rem === 1 ? '' : 's'} ${back ? 'back' : 'on'} from ${DAYS[d0]}: ${ans}.` };
  } },
  { id: 'samecal', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const Y = r.int(2001, 2040);
    let ans = Y + 1;
    while (!(dow(ans, 0, 1) === dow(Y, 0, 1) && isLeap(ans) === isLeap(Y))) ans++;
    const odd = (/** @type {number} */ y) => (isLeap(y) ? 2 : 1);
    const steps = []; let s = 0;
    for (let y = Y; y < ans; y++) { s += odd(y); steps.push(odd(y)); }
    return { q: `Which year will have exactly the same calendar as ${Y}?`,
      ...options(r, ans, [Y + 7, Y + 6, Y + 5, Y + 11, Y + 28, Y + 4].filter(x => x !== ans), String),
      ex: `${Y} is ${isLeap(Y) ? 'a leap year' : 'not a leap year'}. Each normal year moves the weekday on by 1 and each leap year by 2; from ${Y} to ${ans} the shift is ${steps.join(' + ')} = ${s}, a whole number of weeks, and ${ans} is ${isLeap(ans) ? 'also a leap year' : 'also not a leap year'}. So ${ans} repeats the calendar.` };
  } },
  { id: 'leap', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const right = level === 'senior' ? r.pick([1600, 2000, 2400]) : 4 * r.int(476, 524);
    if (!isLeap(right)) return undefined;
    const traps = level === 'entry' ? [] : [1700, 1800, 1900, 2100, 2200, 2300];
    const plain = Array.from({ length: 6 }, () => r.int(1950, 2099)).filter(y => !isLeap(y));
    const wrong = r.shuffle([...r.shuffle(traps).slice(0, level === 'senior' ? 2 : 1), ...plain]).filter(y => !isLeap(y)).slice(0, 3);
    if (wrong.length < 3 || new Set(wrong).size < 3) return undefined;
    const opts = r.shuffle([right, ...wrong]).map(String);
    return { q: 'Which of these years is a leap year?', options: opts, correct: opts.indexOf(String(right)),
      ex: `A year is a leap year if it divides by 4, except century years, which must divide by 400. ${right} qualifies; ${wrong.map(y => `${y} ${y % 100 === 0 ? 'is a century year not divisible by 400' : 'does not divide by 4'}`).join(', ')}.` };
  }) },
  { id: 'first', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => {
    const Y = r.int(2001, 2040);
    const d1 = dow(Y, 0, 1);
    const target = r.pick([[2, 1, '1 March'], [3, 1, '1 April'], [11, 31, '31 December'], [12, 1, `1 January ${Y + 1}`], [4, 1, '1 May']]);
    const [m, d, label] = /** @type {[number, number, string]} */ (target);
    const days = Math.round((Date.UTC(Y, m, d) - Date.UTC(Y, 0, 1)) / 86400000);
    const ans = DAYS[dow(Y, m, d)];
    const wrongLeap = DAYS[(d1 + days + (isLeap(Y) && m >= 2 ? -1 : 1)) % 7];
    return { q: `1 January ${Y} was a ${DAYS[d1]}. What day of the week was ${label}${m === 12 ? '' : ' ' + Y}?`,
      ...options(r, ans, [wrongLeap, DAYS[(d1 + days + 2) % 7], DAYS[(d1 + days + 6) % 7], DAYS[(d1 + days + 3) % 7]], String),
      ex: `${label}${m === 12 ? '' : ' ' + Y} is ${days} days after 1 January (${Y} ${isLeap(Y) ? 'is' : 'is not'} a leap year). ${days} = 7 × ${Math.floor(days / 7)} + ${days % 7}, so it falls ${days % 7} day${days % 7 === 1 ? '' : 's'} after ${DAYS[d1]}: ${ans}.` };
  } },
  { id: 'count', levels: ALL, none: true, gen: (/** @type {any} */ r) => {
    const len = r.pick([28, 29, 30, 31]), d1 = r.int(0, 6);
    if (r.chance(0.5)) {
      const ask = r.int(0, 6), off = ((ask - d1) % 7 + 7) % 7;
      const ans = Math.floor((len - 1 - off) / 7) + 1;
      return { q: `A month has ${len} days and its 1st is a ${DAYS[d1]}. How many ${DAYS[ask]}s are in the month?`,
        ...options(r, ans, [4, 5, 3, 6].filter(x => x !== ans), String),
        ex: `The first ${DAYS[ask]} is the ${ordinal(1 + off)}; then every 7 days: ${Array.from({ length: ans }, (_, i) => ordinal(1 + off + 7 * i)).join(', ')}. That is ${ans}.` };
    }
    const day = r.int(8, len), ans = DAYS[(d1 + day - 1) % 7];
    return { q: `A month has ${len} days and its 1st is a ${DAYS[d1]}. On which day of the week is the ${ordinal(day)}?`,
      ...options(r, ans, [DAYS[(d1 + day) % 7], DAYS[(d1 + day + 5) % 7], DAYS[(d1 + day + 1) % 7]], String),
      ex: `The ${ordinal(day)} is ${day - 1} days after the 1st. ${day - 1} = 7 × ${Math.floor((day - 1) / 7)} + ${(day - 1) % 7}, so it is ${(day - 1) % 7} day${(day - 1) % 7 === 1 ? '' : 's'} after ${DAYS[d1]}: ${ans}.` };
  } },
];

/* =============================================================== seating */
const COUNT_WORD = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
/** Clue makers for people 0..n-1 in a row (w[pos] = person, pos 0 = left end). */
function rowClue(/** @type {any} */ r, /** @type {string[]} */ N, /** @type {string} */ level) {
  const n = N.length;
  const p = (/** @type {number[]} */ w, /** @type {number} */ x) => w.indexOf(x);
  const [a, b] = r.shuffle(Array.from({ length: n }, (_, i) => i));
  const kinds = level === 'entry' ? ['left', 'right', 'next', 'end', 'pos'] : ['left', 'right', 'next', 'notnext', 'end', 'notend', 'gap', 'somewhere', 'pos'];
  const kind = r.pick(kinds);
  if (kind === 'left') return { text: `${N[a]} sits immediately to the left of ${N[b]}.`, test: (/** @type {number[]} */ w) => p(w, a) === p(w, b) - 1 };
  if (kind === 'right') return { text: `${N[a]} sits immediately to the right of ${N[b]}.`, test: (/** @type {number[]} */ w) => p(w, a) === p(w, b) + 1 };
  if (kind === 'next') return { text: `${N[a]} sits next to ${N[b]}.`, test: (/** @type {number[]} */ w) => Math.abs(p(w, a) - p(w, b)) === 1 };
  if (kind === 'notnext') return { text: `${N[a]} does not sit next to ${N[b]}.`, test: (/** @type {number[]} */ w) => Math.abs(p(w, a) - p(w, b)) !== 1 };
  if (kind === 'end') return { text: `${N[a]} sits at one of the ends.`, test: (/** @type {number[]} */ w) => p(w, a) === 0 || p(w, a) === n - 1 };
  if (kind === 'notend') return { text: `${N[a]} does not sit at either end.`, test: (/** @type {number[]} */ w) => p(w, a) !== 0 && p(w, a) !== n - 1 };
  if (kind === 'gap') { const k = r.int(1, n - 2); return { text: `Exactly ${k === 1 ? 'one person sits' : `${COUNT_WORD[k].toLowerCase()} people sit`} between ${N[a]} and ${N[b]}.`, test: (/** @type {number[]} */ w) => Math.abs(p(w, a) - p(w, b)) === k + 1 }; }
  if (kind === 'somewhere') return { text: `${N[a]} sits somewhere to the left of ${N[b]}.`, test: (/** @type {number[]} */ w) => p(w, a) < p(w, b) };
  const k = r.int(1, n - 2), fromLeft = r.chance(0.5);
  return { text: `${N[a]} sits ${ordinal(k + 1)} from the ${fromLeft ? 'left' : 'right'} end.`, test: (/** @type {number[]} */ w) => (fromLeft ? p(w, a) : n - 1 - p(w, a)) === k };
}
/** Clue makers around a round table facing the centre (w[seat] = person, seats clockwise; left = clockwise). */
function circleClue(/** @type {any} */ r, /** @type {string[]} */ N) {
  const n = N.length;
  const s = (/** @type {number[]} */ w, /** @type {number} */ x) => w.indexOf(x);
  const cw = (/** @type {number[]} */ w, /** @type {number} */ x, /** @type {number} */ y) => ((s(w, y) - s(w, x)) % n + n) % n; // steps clockwise from x to y
  const [a, b] = r.shuffle(Array.from({ length: n }, (_, i) => i));
  const kind = r.pick(['left', 'right', 'next', 'notnext', 'second', 'opposite']);
  if (kind === 'left') return { text: `${N[a]} sits immediately to the left of ${N[b]}.`, test: (/** @type {number[]} */ w) => cw(w, b, a) === 1 };
  if (kind === 'right') return { text: `${N[a]} sits immediately to the right of ${N[b]}.`, test: (/** @type {number[]} */ w) => cw(w, a, b) === 1 };
  if (kind === 'next') return { text: `${N[a]} sits next to ${N[b]}.`, test: (/** @type {number[]} */ w) => cw(w, a, b) === 1 || cw(w, b, a) === 1 };
  if (kind === 'notnext') return { text: `${N[a]} does not sit next to ${N[b]}.`, test: (/** @type {number[]} */ w) => cw(w, a, b) !== 1 && cw(w, b, a) !== 1 };
  if (kind === 'second') { const left = r.chance(0.5); return { text: `${N[a]} sits second to the ${left ? 'left' : 'right'} of ${N[b]}.`, test: (/** @type {number[]} */ w) => (left ? cw(w, b, a) : cw(w, a, b)) === 2 }; }
  if (n % 2) return null;
  return { text: `${N[a]} sits opposite ${N[b]}.`, test: (/** @type {number[]} */ w) => cw(w, a, b) === n / 2 };
}
/** A settled seating puzzle: names, the arrangement and its clues. */
function seatingPuzzle(/** @type {any} */ r, /** @type {number} */ n, /** @type {boolean} */ circle, /** @type {string} */ level) {
  const N = r.shuffle(PEOPLE.filter(x => x.length <= 6)).slice(0, n);
  let truth = r.shuffle(Array.from({ length: n }, (_, i) => i));
  if (circle) { const k = truth.indexOf(0); truth = truth.slice(k).concat(truth.slice(0, k)); }
  const worlds = circle ? perms(n).filter(w => w[0] === 0) : perms(n);
  const clues = settle(r, worlds, truth, () => (circle ? circleClue(r, N) : rowClue(r, N, level)), 12);
  const intro = circle
    ? `${COUNT_WORD[n]} colleagues — ${list(N)} — sit around a round table, facing the centre.`
    : `${COUNT_WORD[n]} colleagues — ${list(N)} — sit in a row, facing north. Left and right are as they face.`;
  const body = `${intro}\n\n${clues.map(c => '• ' + c.text).join('\n')}\n\n`;
  const order = circle ? `Going clockwise from ${N[truth[0]]}: ${truth.map(i => N[i]).join(', ')} (for people facing the centre, the next seat clockwise is on their left)` : `From left to right: ${truth.map(i => N[i]).join(', ')}`;
  return { N, truth, body, ex: `Only one arrangement fits every clue. ${order}.` };
}
const pickOthers = (/** @type {any} */ r, /** @type {string[]} */ N, /** @type {string} */ ans) => r.shuffle(N.filter(x => x !== ans));

FORMATS.seating = [
  { id: 'row-end', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'entry' ? 4 : level === 'mid' ? 5 : 6;
    const P = seatingPuzzle(r, n, false, level);
    const k = r.int(0, level === 'entry' ? 0 : 1), fromLeft = r.chance(0.5);
    const ans = P.N[P.truth[fromLeft ? k : n - 1 - k]];
    const label = k === 0 ? `at the ${fromLeft ? 'left' : 'right'} end` : `${ordinal(k + 1)} from the ${fromLeft ? 'left' : 'right'} end`;
    return { q: `${P.body}Who sits ${label}?`, ...options(r, ans, pickOthers(r, P.N, ans), String), ex: `${P.ex} So ${ans} sits ${label}.` };
  } },
  { id: 'row-neighbour', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'senior' ? 6 : 5;
    const P = seatingPuzzle(r, n, false, level);
    if (r.chance(0.4)) {
      const i = r.int(1, n - 2), ans = P.N[P.truth[i]], x = P.N[P.truth[i - 1]], y = P.N[P.truth[i + 1]];
      return { q: `${P.body}Who sits between ${x} and ${y}?`, ...options(r, ans, pickOthers(r, P.N, ans).filter(z => z !== x && z !== y).concat([x, y]), String), ex: `${P.ex} So ${ans} sits between ${x} and ${y}.` };
    }
    const right = r.chance(0.5), i = right ? r.int(0, n - 2) : r.int(1, n - 1);
    const X = P.N[P.truth[i]], ans = P.N[P.truth[right ? i + 1 : i - 1]];
    return { q: `${P.body}Who sits immediately to the ${right ? 'right' : 'left'} of ${X}?`, ...options(r, ans, pickOthers(r, P.N, ans).filter(z => z !== X), String),
      ex: `${P.ex} So ${ans} is immediately to the ${right ? 'right' : 'left'} of ${X}.` };
  } },
  { id: 'row-count', levels: MID_UP, none: true, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'mid' ? 5 : 6;
    const P = seatingPuzzle(r, n, false, level);
    const [i, j] = r.shuffle(Array.from({ length: n }, (_, k) => k)).slice(0, 2);
    const ans = Math.abs(i - j) - 1;
    return { q: `${P.body}How many people sit between ${P.N[P.truth[i]]} and ${P.N[P.truth[j]]}?`,
      ...options(r, ans, [ans + 1, ans - 1, ans + 2, n - 2 - ans].filter(x => x >= 0 && x <= n - 2), num, { min: 0, max: n - 2 }),
      ex: `${P.ex} ${P.N[P.truth[i]]} is ${ordinal(i + 1)} and ${P.N[P.truth[j]]} is ${ordinal(j + 1)} from the left, so ${ans} ${ans === 1 ? 'person sits' : 'people sit'} between them.` };
  } },
  { id: 'circle-neighbour', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'senior' ? 6 : 5;
    const P = seatingPuzzle(r, n, true, level);
    const i = r.int(0, n - 1), left = r.chance(0.5);
    const X = P.N[P.truth[i]], ans = P.N[P.truth[(i + (left ? 1 : n - 1)) % n]];
    return { q: `${P.body}Who sits immediately to the ${left ? 'left' : 'right'} of ${X}?`, ...options(r, ans, pickOthers(r, P.N, ans).filter(z => z !== X), String),
      ex: `${P.ex} So ${ans} sits immediately to the ${left ? 'left' : 'right'} of ${X}.` };
  } },
  { id: 'circle-across', levels: MID_UP, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'mid' ? r.pick([5, 6]) : 6;
    const P = seatingPuzzle(r, n, true, level);
    const i = r.int(0, n - 1), X = P.N[P.truth[i]];
    if (n % 2 === 0 && r.chance(0.6)) {
      const ans = P.N[P.truth[(i + n / 2) % n]];
      return { q: `${P.body}Who sits opposite ${X}?`, ...options(r, ans, pickOthers(r, P.N, ans).filter(z => z !== X), String), ex: `${P.ex} So ${ans} sits opposite ${X}.` };
    }
    const left = r.chance(0.5), ans = P.N[P.truth[(i + (left ? 2 : n - 2)) % n]];
    return { q: `${P.body}Who sits second to the ${left ? 'left' : 'right'} of ${X}?`, ...options(r, ans, pickOthers(r, P.N, ans).filter(z => z !== X), String),
      ex: `${P.ex} So ${ans} sits second to the ${left ? 'left' : 'right'} of ${X}.` };
  } },
  { id: 'true-statement', levels: SENIOR, gen: (/** @type {any} */ r) => bounded(40, () => {
    const n = 6, P = seatingPuzzle(r, n, false, 'senior');
    const at = (/** @type {number} */ x) => P.truth.indexOf(x);
    /** @type {Array<{ text: string, ok: boolean }>} */ const pool = [];
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b) {
      pool.push({ text: `${P.N[a]} sits immediately to the left of ${P.N[b]}.`, ok: at(a) === at(b) - 1 });
      pool.push({ text: `${P.N[a]} sits next to ${P.N[b]}.`, ok: Math.abs(at(a) - at(b)) === 1 });
      pool.push({ text: `Exactly two people sit between ${P.N[a]} and ${P.N[b]}.`, ok: Math.abs(at(a) - at(b)) === 3 });
    }
    for (let a = 0; a < n; a++) pool.push({ text: `${P.N[a]} sits at one of the ends.`, ok: at(a) === 0 || at(a) === n - 1 });
    const clueText = new Set(P.body.split('\n').map(l => l.replace(/^• /, '')));
    const fresh = pool.filter(x => !clueText.has(x.text));
    const yes = fresh.filter(x => x.ok), no = fresh.filter(x => !x.ok);
    if (!yes.length || no.length < 3) return undefined;
    const right = r.pick(yes), opts = r.shuffle([right, ...r.shuffle(no).slice(0, 3)]);
    return { q: `${P.body}Which of the following is true?`, options: opts.map(x => x.text), correct: opts.indexOf(right), ex: `${P.ex} Of the four, only "${right.text}" fits.` };
  }) },
];

/* ============================================================ inequality */
const REL = ['>', '≥', '=', '≤', '<'];
const FLIP = { '>': '<', '≥': '≤', '=': '=', '≤': '≥', '<': '>' };
/** The orderings (of x against y) a relation allows: subset of > = <. */
const ALLOWS = { '>': ['>'], '≥': ['>', '='], '=': ['='], '≤': ['<', '='], '<': ['<'], none: ['>', '=', '<'] };
const INEQ_OPTIONS = ['Only conclusion I follows', 'Only conclusion II follows', 'Either I or II follows', 'Neither I nor II follows', 'Both I and II follow'];
/** What a chain of signs says about letters i and j (i before j): a sign, or 'none'. */
function derive(/** @type {string[]} */ signs, /** @type {number} */ i, /** @type {number} */ j) {
  if (i === j) return '=';
  if (i > j) { const d = derive(signs, j, i); return d === 'none' ? 'none' : FLIP[d]; }
  const path = signs.slice(i, j);
  const down = path.every(s => s === '>' || s === '≥' || s === '='), up = path.every(s => s === '<' || s === '≤' || s === '=');
  if (path.every(s => s === '=')) return '=';
  if (down) return path.includes('>') ? '>' : '≥';
  if (up) return path.includes('<') ? '<' : '≤';
  return 'none';
}
const implies = (/** @type {string} */ d, /** @type {string} */ op) => ALLOWS[d].every((/** @type {string} */ o) => ALLOWS[op].includes(o));
/** A chain of k letters and signs. */
function ineqChain(/** @type {any} */ r, /** @type {number} */ k, /** @type {string} */ level) {
  const L = r.shuffle([...'ABCDEFGHJKLMNPQRSTUVWXYZ']).slice(0, k);
  const pool = level === 'entry' ? ['>', '<', '=', '>', '<', '≥'] : REL;
  const signs = Array.from({ length: k - 1 }, () => r.pick(pool));
  return { L, signs };
}
/** Explain one conclusion. */
function ineqWhy(/** @type {string[]} */ L, /** @type {string[]} */ signs, /** @type {{ i: number, j: number, op: string }} */ c, /** @type {string} */ tag) {
  const d = derive(signs, c.i, c.j), ok = implies(d, c.op);
  const lo = Math.min(c.i, c.j), hi = Math.max(c.i, c.j);
  const path = L.slice(lo, hi + 1).map((x, k) => (k ? signs[lo + k - 1] + ' ' : '') + x).join(' ');
  const said = `${L[c.i]} ${c.op} ${L[c.j]}`;
  if (d === 'none') return `${tag} (${said}): between ${L[c.i]} and ${L[c.j]} the signs (${path}) point both ways, so nothing definite follows.`;
  return `${tag} (${said}): ${path} gives ${L[c.i]} ${d} ${L[c.j]}, so it ${ok ? 'follows' : 'does not follow'}.`;
}
function ineqAnswer(/** @type {string[]} */ signs, /** @type {Array<{ i: number, j: number, op: string }>} */ cs) {
  const ok = cs.map(c => implies(derive(signs, c.i, c.j), c.op));
  if (ok[0] && ok[1]) return 4;
  if (ok[0]) return 0;
  if (ok[1]) return 1;
  const [a, b] = cs;
  const same = (a.i === b.i && a.j === b.j) || (a.i === b.j && a.j === b.i);
  if (same) {
    const bop = a.i === b.i ? b.op : FLIP[b.op];
    const d = derive(signs, a.i, a.j);
    if (ALLOWS[d].every((/** @type {string} */ o) => ALLOWS[a.op].includes(o) || ALLOWS[bop].includes(o))) return 2;
  }
  return 3;
}
/** Two conclusions, aiming at a chosen answer so all five turn up. */
function ineqConclusions(/** @type {any} */ r, /** @type {number} */ k, /** @type {string[]} */ signs) {
  const want = r.int(0, 4);
  const pick = () => { const [i, j] = r.shuffle(Array.from({ length: k }, (_, x) => x)).slice(0, 2); return { i, j, op: r.pick(REL) }; };
  /** @type {Array<{ i: number, j: number, op: string }>} */ let best = [pick(), pick()];
  for (let t = 0; t < 300; t++) {
    const a = pick();
    const b = want === 2 && r.chance(0.8) ? (r.chance(0.5) ? { i: a.i, j: a.j, op: r.pick(REL) } : { i: a.j, j: a.i, op: r.pick(REL) }) : pick();
    if (b.i === b.j || (a.i === b.i && a.j === b.j && a.op === b.op) || (a.i === b.j && a.j === b.i && a.op === FLIP[b.op])) continue;
    best = [a, b];
    if (ineqAnswer(signs, best) === want) break;
  }
  return best;
}
const sayChain = (/** @type {string[]} */ L, /** @type {string[]} */ signs) => L.map((x, k) => (k ? signs[k - 1] + ' ' : '') + x).join(' ');

FORMATS.inequality = [
  { id: 'direct', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const k = level === 'entry' ? 4 : level === 'mid' ? 5 : 6;
    const { L, signs } = ineqChain(r, k, level);
    const cs = ineqConclusions(r, k, signs);
    const say = (/** @type {any} */ c) => `${L[c.i]} ${c.op} ${L[c.j]}`;
    return { q: `Statement: ${sayChain(L, signs)}\nConclusions: I. ${say(cs[0])}   II. ${say(cs[1])}\nWhich conclusion(s) follow?`,
      ...fixed(INEQ_OPTIONS, INEQ_OPTIONS[ineqAnswer(signs, cs)]),
      ex: `${ineqWhy(L, signs, cs[0], 'I')} ${ineqWhy(L, signs, cs[1], 'II')}${ineqAnswer(signs, cs) === 2 ? ' Neither is certain alone, but between them they cover every possibility, so either I or II follows.' : ''}` };
  } },
  { id: 'combined', levels: MID_UP, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const k = level === 'mid' ? 5 : 6;
    const { L, signs } = ineqChain(r, k, level);
    const cut = r.int(2, k - 2);
    const first = sayChain(L.slice(0, cut + 1), signs.slice(0, cut));
    const restL = L.slice(cut), restS = signs.slice(cut);
    const second = r.chance(0.5) ? sayChain(restL, restS) : sayChain(restL.slice().reverse(), restS.slice().reverse().map(s => FLIP[s]));
    const cs = ineqConclusions(r, k, signs);
    const say = (/** @type {any} */ c) => `${L[c.i]} ${c.op} ${L[c.j]}`;
    return { q: `Statements: ${first};  ${second}\nConclusions: I. ${say(cs[0])}   II. ${say(cs[1])}\nWhich conclusion(s) follow?`,
      ...fixed(INEQ_OPTIONS, INEQ_OPTIONS[ineqAnswer(signs, cs)]),
      ex: `Joined at ${L[cut]}, the statements read ${sayChain(L, signs)}. ${ineqWhy(L, signs, cs[0], 'I')} ${ineqWhy(L, signs, cs[1], 'II')}${ineqAnswer(signs, cs) === 2 ? ' Between them the two conclusions cover every possibility, so either I or II follows.' : ''}` };
  } },
  { id: 'coded', levels: MID_UP, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const k = level === 'mid' ? 4 : 5;
    const { L, signs } = ineqChain(r, k, level);
    const syms = r.shuffle(['@', '#', '$', '%', '&', '*']).slice(0, 5);
    const code = Object.fromEntries(REL.map((s, i) => [s, syms[i]]));
    const MEAN = { '>': 'is greater than', '≥': 'is either greater than or equal to', '=': 'is equal to', '≤': 'is either smaller than or equal to', '<': 'is smaller than' };
    const key = REL.map(s => `"P ${code[s]} Q" means P ${MEAN[s]} Q`).join('; ');
    const cs = ineqConclusions(r, k, signs);
    const pairs = signs.map((s, i) => `${L[i]} ${code[s]} ${L[i + 1]}`);
    const say = (/** @type {any} */ c) => `${L[c.i]} ${code[c.op]} ${L[c.j]}`;
    return { q: `${key}.\n\nStatements: ${r.shuffle(pairs).join(', ')}\nConclusions: I. ${say(cs[0])}   II. ${say(cs[1])}\nWhich conclusion(s) follow?`,
      ...fixed(INEQ_OPTIONS, INEQ_OPTIONS[ineqAnswer(signs, cs)]),
      ex: `Decoded, the statements give ${sayChain(L, signs)}. ${ineqWhy(L, signs, cs[0], 'I')} ${ineqWhy(L, signs, cs[1], 'II')}${ineqAnswer(signs, cs) === 2 ? ' Between them the two conclusions cover every possibility, so either I or II follows.' : ''}` };
  } },
  { id: 'whichtrue', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => bounded(100, () => {
    const k = level === 'entry' ? 4 : 5;
    const { L, signs } = ineqChain(r, k, level);
    /** @type {Array<{ i: number, j: number, op: string }>} */ const yes = [], no = [];
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (Math.abs(i - j) > 1) for (const op of REL) (implies(derive(signs, i, j), op) ? yes : no).push({ i, j, op });
    if (!yes.length || no.length < 3) return undefined;
    const right = r.pick(yes), wrong = r.shuffle(no).slice(0, 3);
    const say = (/** @type {any} */ c) => `${L[c.i]} ${c.op} ${L[c.j]}`;
    const opts = r.shuffle([right, ...wrong]);
    if (new Set(opts.map(say)).size !== 4) return undefined;
    return { q: `If ${sayChain(L, signs)}, which of the following is definitely true?`, options: opts.map(say), correct: opts.indexOf(right),
      ex: `${ineqWhy(L, signs, right, say(right)).replace(/^[^(]*\([^)]*\): /, '')} None of the others is certain.` };
  }) },
  { id: 'largest', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const k = level === 'entry' ? 4 : 5;
    const L = r.shuffle([...'ABCDEFGHJKLMNPQRSTUVWXYZ']).slice(0, k); // largest first
    const facts = r.shuffle(L.slice(1).map((x, i) => (r.chance(0.5) ? `${L[i]} > ${x}` : `${x} < ${L[i]}`)));
    const asks = [[0, 'the largest'], [k - 1, 'the smallest'], [1, 'the second largest'], [k - 2, 'the second smallest']];
    const ask = r.pick(asks), ans = L[/** @type {number} */ (ask[0])];
    return { q: `If ${list(facts)}, which letter stands for ${ask[1]} number?`, ...options(r, ans, r.shuffle(L.filter(x => x !== ans)), String),
      ex: `Chaining the facts: ${L.join(' > ')}. So ${ans} is ${ask[1]}.` };
  } },
];

/* =========================================================== sufficiency */
const DS_OPTIONS = ['Statement I alone is sufficient', 'Statement II alone is sufficient', 'Either statement alone is sufficient', 'Both statements together are needed', 'Both statements together are not sufficient'];
/**
 * Work out the data-sufficiency answer by checking every world.
 * @template W
 * @param {W[]} worlds
 * @param {(w: W) => string} f
 * @param {{ text: string, test: (w: W) => boolean }} s1
 * @param {{ text: string, test: (w: W) => boolean }} s2
 */
function dsSolve(worlds, f, s1, s2) {
  const vals = (/** @type {W[]} */ ws) => [...new Set(ws.map(f))];
  const a = vals(worlds.filter(s1.test)), b = vals(worlds.filter(s2.test)), ab = vals(worlds.filter(w => s1.test(w) && s2.test(w)));
  if (!ab.length) throw new Error('the statements contradict each other');
  const one = a.length === 1, two = b.length === 1, both = ab.length === 1;
  const k = one && two ? 2 : one ? 0 : two ? 1 : both ? 3 : 4;
  const say = (/** @type {string[]} */ v) => (v.length === 1 ? `gives ${v[0]}` : `still allows ${v.slice(0, 2).join(' or ')}${v.length > 2 ? ' and more' : ''}`);
  return { k, ex: `Statement I alone ${say(a)}. Statement II alone ${say(b)}.${one || two ? '' : ` Together they ${both ? `give ${ab[0]}` : `still allow ${ab.slice(0, 2).join(' or ')}`}.`} So: ${DS_OPTIONS[k][0].toLowerCase() + DS_OPTIONS[k].slice(1)}.` };
}
function dsQuestion(/** @type {any} */ r, /** @type {string} */ question, /** @type {any[]} */ worlds, /** @type {(w: any) => string} */ f, /** @type {any[]} */ pool, note = '') {
  const [s1, s2] = r.shuffle(pool).slice(0, 2);
  if (!s1 || !s2 || s1.text === s2.text) return undefined;
  const { k, ex } = dsSolve(worlds, f, s1, s2);
  return { q: `${question}${note ? ' ' + note : ''}\n\nI. ${s1.text}\nII. ${s2.text}\n\nWhich statements are sufficient to answer the question?`, ...fixed(DS_OPTIONS, DS_OPTIONS[k]), ex };
}
/** Pairs (a, b) for small domains. */
const GRID = (/** @type {number} */ lo, /** @type {number} */ hi) => { const out = []; for (let a = lo; a <= hi; a++) for (let b = lo; b <= hi; b++) out.push([a, b]); return out; };
const AGE_WORLDS = GRID(1, 120), PRICE_WORLDS = GRID(1, 80);
/** R − Q = (a, b) and P − R = (c, d), each coordinate −4 … 4. */
const DIR_WORLDS = [];
for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let c = -4; c <= 4; c++) for (let d = -4; d <= 4; d++) DIR_WORLDS.push([a, b, c, d]);
const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

FORMATS.sufficiency = [
  { id: 'ages', levels: ALL, gen: (/** @type {any} */ r) => bounded(100, () => {
    const [X, Y] = r.shuffle(PEOPLE);
    const b = r.int(8, 30), k = r.pick([2, 3]), a = r.chance(0.5) ? k * b : b + r.int(3, 20), n = r.int(2, 9);
    const g = gcd(a, b);
    /** @type {Array<{ text: string, test: (w: number[]) => boolean }>} */
    const pool = [
      { text: `${Y} is ${b} years old.`, test: w => w[1] === b },
      { text: `${X} is ${a - b} years older than ${Y}.`, test: w => w[0] - w[1] === a - b },
      { text: `The sum of their ages is ${a + b}.`, test: w => w[0] + w[1] === a + b },
      { text: `In ${n} years, ${X} will be ${a + n}.`, test: w => w[0] + n === a + n },
      { text: `${n} years ago, ${Y} was ${b - n}.`, test: w => w[1] - n === b - n },
      { text: `${X} is older than ${Y}.`, test: w => w[0] > w[1] },
      { text: `The ratio of ${X}'s age to ${Y}'s age is ${a / g} : ${b / g}.`, test: w => w[0] * (b / g) === w[1] * (a / g) },
    ];
    if (a === k * b) pool.push({ text: `${X} is ${k} times as old as ${Y}.`, test: w => w[0] === k * w[1] });
    const askX = r.chance(0.6);
    return dsQuestion(r, `What is ${askX ? X : Y}'s age?`, AGE_WORLDS, w => String(askX ? w[0] : w[1]), pool, '(Ages are whole numbers of years.)');
  }) },
  { id: 'money', levels: ALL, gen: (/** @type {any} */ r) => bounded(100, () => {
    const q = r.int(2, 15), p = q + r.int(2, 20), x = r.int(2, 4), y = r.int(1, 4);
    /** @type {Array<{ text: string, test: (w: number[]) => boolean }>} */
    const pool = [
      { text: `${x} pens and ${y} pencils cost ₹${x * p + y * q} in all.`, test: w => x * w[0] + y * w[1] === x * p + y * q },
      { text: `A pen costs ₹${p - q} more than a pencil.`, test: w => w[0] - w[1] === p - q },
      { text: `A pencil costs ₹${q}.`, test: w => w[1] === q },
      { text: `${y + 1} pencils cost ₹${(y + 1) * q}.`, test: w => (y + 1) * w[1] === (y + 1) * q },
      { text: `A pen costs more than a pencil.`, test: w => w[0] > w[1] },
      { text: `One pen and one pencil together cost ₹${p + q}.`, test: w => w[0] + w[1] === p + q },
    ];
    if (p % q === 0) pool.push({ text: `A pen costs ${p / q} times as much as a pencil.`, test: w => w[0] === (p / q) * w[1] });
    return dsQuestion(r, 'What is the price of one pen?', PRICE_WORLDS, w => '₹' + w[0], pool, '(Prices are whole rupees.)');
  }) },
  { id: 'number', levels: ALL, gen: (/** @type {any} */ r) => bounded(100, () => {
    const N = r.int(10, 99);
    const worlds = Array.from({ length: 99 }, (_, i) => i + 1);
    const ds = (/** @type {number} */ n) => [...String(n)].reduce((s, d) => s + Number(d), 0);
    const divs = [2, 3, 4, 5, 6, 7, 8, 9].filter(d => N % d === 0);
    /** @type {Array<{ text: string, test: (n: number) => boolean }>} */
    const pool = [
      { text: 'N is a two-digit number.', test: n => n >= 10 },
      { text: `The digits of N add up to ${ds(N)}.`, test: n => ds(n) === ds(N) },
      { text: `N is ${N % 2 ? 'odd' : 'even'}.`, test: n => n % 2 === N % 2 },
      { text: `The tens digit of N is ${Math.floor(N / 10)}.`, test: n => Math.floor(n / 10) === Math.floor(N / 10) },
      { text: `The units digit of N is ${N % 10}.`, test: n => n % 10 === N % 10 },
    ];
    const lo = N - r.int(1, 6), hi = N + r.int(1, 6);
    pool.push({ text: `N lies between ${lo} and ${hi}.`, test: n => n > lo && n < hi });
    if (divs.length) { const d = r.pick(divs); pool.push({ text: `N is divisible by ${d}.`, test: n => n % d === 0 }); }
    if (isPrime(N)) pool.push({ text: 'N is a prime number.', test: n => isPrime(n) });
    if (isSquare(N)) pool.push({ text: 'N is a perfect square.', test: n => isSquare(n) });
    const yesno = r.chance(0.5), d6 = r.pick([3, 4, 6, 9]);
    return yesno
      ? dsQuestion(r, `N is a whole number from 1 to 99. Is N divisible by ${d6}?`, worlds, n => (n % d6 === 0 ? 'yes' : 'no'), pool)
      : dsQuestion(r, 'N is a whole number from 1 to 99. What is N?', worlds, n => String(n), pool);
  }) },
  { id: 'weekday', levels: ALL, gen: (/** @type {any} */ r) => bounded(100, () => {
    const d = r.int(0, 6), [X] = r.shuffle(PEOPLE);
    const worlds = [0, 1, 2, 3, 4, 5, 6];
    const k = r.int(1, 3), before = d - k;
    /** @type {Array<{ text: string, test: (w: number) => boolean }>} */
    const pool = [
      { text: `The meeting is ${d >= 5 ? 'at the weekend' : 'on a weekday'}.`, test: w => (w >= 5) === (d >= 5) },
      { text: `The meeting's day begins with the letter ${WEEK[d][0]}.`, test: w => WEEK[w][0] === WEEK[d][0] },
      { text: `The meeting is ${d > 2 ? 'after' : 'not after'} Wednesday.`, test: w => (w > 2) === (d > 2) },
    ];
    if (before >= 0) pool.push({ text: `The meeting is ${k === 1 ? 'the day' : `${k} days`} after ${WEEK[before]}.`, test: w => w === d });
    if (d < 6) pool.push({ text: `The meeting is on the day before ${WEEK[d + 1]}.`, test: w => w === d });
    const notDay = (d + r.int(1, 6)) % 7;
    pool.push({ text: `The meeting is not on ${WEEK[notDay]}.`, test: w => w !== notDay });
    return dsQuestion(r, `On which day of the week (Monday to Sunday) is ${X}'s meeting?`, worlds, w => WEEK[w], pool);
  }) },
  { id: 'direction', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(100, () => {
    const worlds = DIR_WORLDS;
    const axis = () => { const k = r.int(1, 4) * (r.chance(0.5) ? -1 : 1); return r.chance(0.5) ? [k, 0] : [0, k]; };
    const [a, b] = axis(), [c, d] = axis();
    const dir8 = (/** @type {number} */ x, /** @type {number} */ y) => (x === 0 && y === 0 ? 'the same place' : x === 0 ? (y > 0 ? 'North' : 'South') : y === 0 ? (x > 0 ? 'East' : 'West') : quad(x, y));
    const vec = (/** @type {number} */ x, /** @type {number} */ y) => (x ? `${Math.abs(x)} km ${x > 0 ? 'east' : 'west'}` : `${Math.abs(y)} km ${y > 0 ? 'north' : 'south'}`);
    const due = (/** @type {number} */ x, /** @type {number} */ y) => (x ? (x > 0 ? 'east' : 'west') : (y > 0 ? 'north' : 'south'));
    const sameDir = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ X, /** @type {number} */ Y) => Math.sign(x) === Math.sign(X) && Math.sign(y) === Math.sign(Y);
    /** @type {Array<{ text: string, test: (w: number[]) => boolean }>} */
    const pool = [
      { text: `R is ${vec(a, b)} of Q.`, test: w => w[0] === a && w[1] === b },
      { text: `R is due ${due(a, b)} of Q.`, test: w => sameDir(w[0], w[1], a, b) },
      { text: `P is ${vec(c, d)} of R.`, test: w => w[2] === c && w[3] === d },
      { text: `P is due ${due(c, d)} of R.`, test: w => sameDir(w[2], w[3], c, d) },
    ];
    const tx = a + c, ty = b + d;
    if (tx || ty) pool.push({ text: tx && ty ? `P is somewhere to the ${dir8(tx, ty).toLowerCase()} of Q.` : `P is due ${dir8(tx, ty).toLowerCase()} of Q.`, test: w => dir8(w[0] + w[2], w[1] + w[3]) === dir8(tx, ty) });
    return dsQuestion(r, 'In which direction is P from Q?', worlds, w => dir8(w[0] + w[2], w[1] + w[3]), pool, '(Distances are whole kilometres, at most 4 km.)');
  }) },
  { id: 'ranking', levels: MID_UP, gen: (/** @type {any} */ r) => bounded(100, () => {
    const N = r.shuffle(PEOPLE).slice(0, 4);
    const truth = r.shuffle([0, 1, 2, 3]); // truth[k] = person in kth place, tallest first
    const at = (/** @type {number[]} */ w, /** @type {number} */ p) => w.indexOf(p);
    /** @type {Array<{ text: string, test: (w: number[]) => boolean }>} */ const pool = [];
    for (let t = 0; t < 12; t++) {
      const [a, b, c] = r.shuffle([0, 1, 2, 3]);
      const kind = r.int(0, 3);
      if (kind === 0 && at(truth, a) < at(truth, b)) pool.push({ text: `${N[a]} is taller than ${N[b]}.`, test: w => at(w, a) < at(w, b) });
      if (kind === 1 && at(truth, a) < at(truth, b) && at(truth, a) < at(truth, c)) pool.push({ text: `${N[a]} is taller than both ${N[b]} and ${N[c]}.`, test: w => at(w, a) < at(w, b) && at(w, a) < at(w, c) });
      if (kind === 2) { const k = at(truth, a); pool.push({ text: k === 0 ? `Nobody is taller than ${N[a]}.` : `Exactly ${k} ${k === 1 ? 'person is' : 'people are'} taller than ${N[a]}.`, test: w => at(w, a) === k }); }
      if (kind === 3 && at(truth, a) !== 3) pool.push({ text: `${N[a]} is not the shortest.`, test: w => at(w, a) !== 3 });
    }
    const uniq = [...new Map(pool.map(p => [p.text, p])).values()];
    const tall = r.chance(0.6);
    return dsQuestion(r, `Among ${list(N)}, who is the ${tall ? 'tallest' : 'shortest'}? (No two are the same height.)`, perms(4), w => N[tall ? w[0] : w[3]], uniq);
  }) },
];

/* ================================================================ matrix */
/**
 * Number-grid rules: each knows whether the complete lines fit and what it
 * predicts for the missing cell. g is 3×3 with one null.
 */
const GRID_RULES = [
  { k: 'rowsum', lines: 'row', ok: (/** @type {number[]} */ l) => l[2] === l[0] + l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 2 ? l[0] + l[1] : l[2] - l[1 - m]), d: 'in each row the third number is the sum of the first two' },
  { k: 'avg', lines: 'row', ok: (/** @type {number[]} */ l) => 2 * l[1] === l[0] + l[2], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 1 ? (l[0] + l[2]) / 2 : 2 * l[1] - l[2 - m]), d: 'in each row the middle number is the average of the other two' },
  { k: 'colsum', lines: 'col', ok: (/** @type {number[]} */ l) => l[2] === l[0] + l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 2 ? l[0] + l[1] : l[2] - l[1 - m]), d: 'in each column the bottom number is the sum of the two above it' },
  { k: 'colprod', lines: 'col', ok: (/** @type {number[]} */ l) => l[2] === l[0] * l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 2 ? l[0] * l[1] : l[2] / l[1 - m]), d: 'in each column the bottom number is the product of the two above it' },
  { k: 'rowsq', lines: 'row', ok: (/** @type {number[]} */ l) => l[2] === l[0] * l[0] + l[1] * l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 2 ? l[0] * l[0] + l[1] * l[1] : Math.sqrt(l[2] - l[1 - m] * l[1 - m])), d: 'in each row the third number is the sum of the squares of the first two' },
  { k: 'rowsqm', lines: 'row', ok: (/** @type {number[]} */ l) => l[2] === l[0] * l[0] - l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m) => (m === 2 ? l[0] * l[0] - l[1] : m === 1 ? l[0] * l[0] - l[2] : Math.sqrt(l[2] + l[1])), d: 'in each row the third number is the square of the first minus the second' },
];
/** Rules with a constant read from the complete lines. */
const GRID_K_RULES = [
  { k: 'rowprodk', lines: 'row', K: (/** @type {number[]} */ l) => l[2] - l[0] * l[1], solve: (/** @type {any[]} */ l, /** @type {number} */ m, /** @type {number} */ K) => (m === 2 ? l[0] * l[1] + K : (l[2] - K) / l[1 - m]), d: (/** @type {number} */ K) => `in each row the third number is the product of the first two ${K >= 0 ? 'plus' : 'minus'} ${Math.abs(K)}` },
  { k: 'eqsum', lines: 'row', K: (/** @type {number[]} */ l) => l[0] + l[1] + l[2], solve: (/** @type {any[]} */ l, /** @type {number} */ m, /** @type {number} */ K) => K - l.reduce((s, x, i) => s + (i === m ? 0 : x), 0), d: (/** @type {number} */ K) => `every row adds up to ${K}` },
  { k: 'coleqsum', lines: 'col', K: (/** @type {number[]} */ l) => l[0] + l[1] + l[2], solve: (/** @type {any[]} */ l, /** @type {number} */ m, /** @type {number} */ K) => K - l.reduce((s, x, i) => s + (i === m ? 0 : x), 0), d: (/** @type {number} */ K) => `every column adds up to ${K}` },
];
const lineOf = (/** @type {any[][]} */ g, /** @type {string} */ kind, /** @type {number} */ i) => (kind === 'row' ? g[i] : g.map(row => row[i]));
/** Every rule's prediction for the hole that fits the complete lines. */
function gridPredictions(/** @type {any[][]} */ g, /** @type {number} */ mr, /** @type {number} */ mc) {
  /** @type {Array<{ k: string, v: number, d: string }>} */ const out = [];
  const tryRule = (/** @type {any} */ R, /** @type {number | null} */ K0) => {
    const holeLine = R.lines === 'row' ? mr : mc, at = R.lines === 'row' ? mc : mr;
    const full = [0, 1, 2].filter(i => i !== holeLine).map(i => lineOf(g, R.lines, i));
    let K = K0;
    if (R.K) { const ks = full.map(R.K); if (ks[0] !== ks[1]) return; K = ks[0]; }
    else if (!full.every(R.ok)) return;
    const v = R.solve(lineOf(g, R.lines, holeLine), at, K);
    if (Number.isInteger(v) && v > 0) out.push({ k: R.k, v, d: R.K ? R.d(K) : R.d });
  };
  GRID_RULES.forEach(R => tryRule(R, null));
  GRID_K_RULES.forEach(R => tryRule(R, null));
  return out;
}
/** Build a grid from a rule, punch a hole and check no other rule reads it differently. */
function gridQuestion(/** @type {any} */ r, /** @type {string} */ k, /** @type {(r: any) => number[][] | undefined} */ build) {
  return bounded(200, () => {
    const full = build(r);
    if (!full || full.flat().some(x => !Number.isInteger(x) || x <= 0 || x > 999)) return undefined;
    const mr = r.int(0, 2), mc = r.int(0, 2), ans = full[mr][mc];
    const g = full.map((row, i) => row.map((x, j) => (i === mr && j === mc ? null : x)));
    const preds = gridPredictions(g, mr, mc);
    const mine = preds.find(p => p.k === k);
    if (!mine || mine.v !== ans || preds.some(p => p.v !== ans)) return undefined;
    const show = g.map(row => row.map(x => (x === null ? '?' : x)));
    const lines = GRID_RULES.concat(/** @type {any} */ (GRID_K_RULES)).find(R => R.k === k).lines;
    const checks = [0, 1, 2].filter(i => i !== (lines === 'row' ? mr : mc)).map(i => lineOf(full, lines, i).join(', '));
    // The grid is drawn as a table; the text says only what to do.
    return { q: 'Find the missing number in the grid. One rule holds along every row, or down every column.',
      data: { kind: 'table', caption: 'Number grid', cols: ['', 'Column 1', 'Column 2', 'Column 3'], rows: show.map((row, i) => [`Row ${i + 1}`, ...row.map(String)]) },
      ...options(r, ans, [ans + 1, ans - 1, ans + 2, ans * 2, ans - 3], num, { min: 1 }),
      ex: `The rule: ${mine.d} (check: ${checks.join(' and ')}). Applying it to the ${lines === 'row' ? 'row' : 'column'} with the gap gives ${ans}.` };
  });
}
FORMATS.matrix = [
  { id: 'rowsum', levels: ALL, none: true, gen: (/** @type {any} */ r) => gridQuestion(r, 'rowsum', rr => [0, 1, 2].map(() => { const a = rr.int(2, 30), b = rr.int(2, 30); return [a, b, a + b]; })) },
  { id: 'average', levels: ALL, none: true, gen: (/** @type {any} */ r) => gridQuestion(r, 'avg', rr => [0, 1, 2].map(() => { const a = rr.int(2, 30), d = rr.int(1, 12) * (rr.chance(0.5) ? 1 : -1); return [a, a + d, a + 2 * d]; })) },
  { id: 'eqsum', levels: ALL, none: true, gen: (/** @type {any} */ r) => { const S = r.int(15, 40); return gridQuestion(r, 'eqsum', rr => [0, 1, 2].map(() => { const a = rr.int(1, S - 3), b = rr.int(1, S - a - 1); return [a, b, S - a - b]; })); } },
  { id: 'colsum', levels: ALL, none: true, gen: (/** @type {any} */ r) => gridQuestion(r, 'colsum', rr => { const top = [0, 1, 2].map(() => rr.int(2, 25)), mid = [0, 1, 2].map(() => rr.int(2, 25)); return [top, mid, top.map((x, i) => x + mid[i])]; }) },
  { id: 'rowprod', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => { const K = r.int(-5, 6); return gridQuestion(r, 'rowprodk', rr => [0, 1, 2].map(() => { const a = rr.int(2, 9), b = rr.int(2, 9); return [a, b, a * b + K]; })); } },
  { id: 'colprod', levels: MID_UP, none: true, gen: (/** @type {any} */ r) => gridQuestion(r, 'colprod', rr => { const top = [0, 1, 2].map(() => rr.int(2, 9)), mid = [0, 1, 2].map(() => rr.int(2, 9)); return [top, mid, top.map((x, i) => x * mid[i])]; }) },
  { id: 'squares', levels: SENIOR, none: true, gen: (/** @type {any} */ r) => {
    const k = r.chance(0.5) ? 'rowsq' : 'rowsqm';
    return gridQuestion(r, k, rr => [0, 1, 2].map(() => { const a = rr.int(2, 9), b = rr.int(1, k === 'rowsq' ? 9 : 20); return [a, b, k === 'rowsq' ? a * a + b * b : a * a - b]; }));
  } },
];

/* ================================================================ puzzle */
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
/** Clues for n people in n ordered slots (w[slot] = person): days or floors. */
function slotClue(/** @type {any} */ r, /** @type {string[]} */ N, /** @type {'day' | 'floor'} */ kind) {
  const n = N.length;
  const s = (/** @type {number[]} */ w, /** @type {number} */ x) => w.indexOf(x);
  const [a, b] = r.shuffle(Array.from({ length: n }, (_, i) => i));
  const k = r.int(0, n - 1), t = r.int(0, 7);
  const slot = (/** @type {number} */ i) => (kind === 'day' ? `on ${WEEKDAYS[i]}` : `on floor ${i + 1}`);
  if (kind === 'day') {
    if (t === 0) return { text: `${N[a]}'s appraisal is ${slot(k)}.`, test: (/** @type {number[]} */ w) => s(w, a) === k };
    if (t === 1) return { text: `${N[a]}'s appraisal is not ${slot(k)}.`, test: (/** @type {number[]} */ w) => s(w, a) !== k };
    if (t === 2) return { text: `${N[a]}'s appraisal is the day after ${N[b]}'s.`, test: (/** @type {number[]} */ w) => s(w, a) === s(w, b) + 1 };
    if (t === 3) return { text: `${N[a]}'s appraisal is some time before ${N[b]}'s.`, test: (/** @type {number[]} */ w) => s(w, a) < s(w, b) };
    if (t === 4) { const g = r.int(1, n - 2); return { text: `There ${g === 1 ? 'is one day' : `are ${g} days`} between ${N[a]}'s and ${N[b]}'s appraisals.`, test: (/** @type {number[]} */ w) => Math.abs(s(w, a) - s(w, b)) === g + 1 }; }
    if (t === 5) { const first = r.chance(0.5); return { text: `${N[a]}'s appraisal is on the ${first ? 'first' : 'last'} day.`, test: (/** @type {number[]} */ w) => s(w, a) === (first ? 0 : n - 1) }; }
    if (t === 6) return { text: `${N[a]}'s and ${N[b]}'s appraisals are not on consecutive days.`, test: (/** @type {number[]} */ w) => Math.abs(s(w, a) - s(w, b)) !== 1 };
    return { text: `${N[a]}'s appraisal is later in the week than ${N[b]}'s.`, test: (/** @type {number[]} */ w) => s(w, a) > s(w, b) };
  }
  if (t === 0) return { text: `${N[a]} lives ${slot(k)}.`, test: (/** @type {number[]} */ w) => s(w, a) === k };
  if (t === 1) return { text: `${N[a]} does not live ${slot(k)}.`, test: (/** @type {number[]} */ w) => s(w, a) !== k };
  if (t === 2) return { text: `${N[a]} lives immediately above ${N[b]}.`, test: (/** @type {number[]} */ w) => s(w, a) === s(w, b) + 1 };
  if (t === 3) return { text: `${N[a]} lives on a floor somewhere below ${N[b]}.`, test: (/** @type {number[]} */ w) => s(w, a) < s(w, b) };
  if (t === 4) { const g = r.int(1, n - 2); return { text: `There ${g === 1 ? 'is one floor' : `are ${g} floors`} between ${N[a]}'s floor and ${N[b]}'s.`, test: (/** @type {number[]} */ w) => Math.abs(s(w, a) - s(w, b)) === g + 1 }; }
  if (t === 5) { const even = r.chance(0.5); return { text: `${N[a]} lives on an ${even ? 'even' : 'odd'}-numbered floor.`, test: (/** @type {number[]} */ w) => (s(w, a) + 1) % 2 === (even ? 0 : 1) }; }
  if (t === 6) { const top = r.chance(0.5); return { text: `${N[a]} lives on the ${top ? 'top' : 'bottom'} floor.`, test: (/** @type {number[]} */ w) => s(w, a) === (top ? n - 1 : 0) }; }
  return { text: `${N[a]} does not live next to ${N[b]} (on an adjacent floor).`, test: (/** @type {number[]} */ w) => Math.abs(s(w, a) - s(w, b)) !== 1 };
}
function slotPuzzle(/** @type {any} */ r, /** @type {number} */ n, /** @type {'day' | 'floor'} */ kind) {
  const N = r.shuffle(PEOPLE).slice(0, n);
  const truth = r.shuffle(Array.from({ length: n }, (_, i) => i));
  const clues = settle(r, perms(n), truth, () => slotClue(r, N, kind), 12);
  const intro = kind === 'day'
    ? `${COUNT_WORD[n]} colleagues — ${list(N)} — each have their appraisal on a different day from Monday to ${WEEKDAYS[n - 1]}.`
    : `${COUNT_WORD[n]} friends — ${list(N)} — each live on a different floor of a ${n}-storey building. The bottom floor is floor 1 and the top floor is floor ${n}.`;
  const order = kind === 'day' ? truth.map((p, i) => `${WEEKDAYS[i]} ${N[p]}`).join(', ') : truth.map((p, i) => `floor ${i + 1} ${N[p]}`).join(', ');
  return { N, truth, body: `${intro}\n\n${clues.map(c => '• ' + c.text).join('\n')}\n\n`, ex: `Only one arrangement fits every clue: ${order}.` };
}
const PAIR_SETS = [
  { what: 'plays a different sport', not: (/** @type {string} */ v) => `does not play ${v}`, vals: ['cricket', 'chess', 'tennis', 'football', 'badminton'], has: (/** @type {string} */ v) => `plays ${v}`, who: (/** @type {string} */ v) => `The ${v} player` },
  { what: 'is from a different city', not: (/** @type {string} */ v) => `is not from ${v}`, vals: ['Pune', 'Delhi', 'Chennai', 'Kolkata', 'Jaipur'], has: (/** @type {string} */ v) => `is from ${v}`, who: (/** @type {string} */ v) => `The person from ${v}` },
  { what: 'works in a different team', not: (/** @type {string} */ v) => `does not work in ${v}`, vals: ['Sales', 'Finance', 'HR', 'Design', 'IT'], has: (/** @type {string} */ v) => `works in ${v}`, who: (/** @type {string} */ v) => `The ${v} employee` },
];

FORMATS.puzzle = [
  { id: 'days', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'entry' ? 4 : 5;
    const P = slotPuzzle(r, n, 'day');
    if (r.chance(0.5)) {
      const i = r.int(0, n - 1), ans = WEEKDAYS[i], X = P.N[P.truth[i]];
      return { q: `${P.body}On which day is ${X}'s appraisal?`, ...options(r, ans, r.shuffle(WEEKDAYS.slice(0, n).filter(d => d !== ans)), String), ex: `${P.ex} So ${X}'s is on ${ans}.` };
    }
    const i = r.int(0, n - 1), ans = P.N[P.truth[i]];
    return { q: `${P.body}Whose appraisal is on ${WEEKDAYS[i]}?`, ...options(r, ans, r.shuffle(P.N.filter(x => x !== ans)), String), ex: `${P.ex} So ${ans}'s is on ${WEEKDAYS[i]}.` };
  } },
  { id: 'floors', levels: ALL, gen: (/** @type {any} */ r, /** @type {string} */ level) => {
    const n = level === 'entry' ? 4 : 5;
    const P = slotPuzzle(r, n, 'floor');
    if (r.chance(0.5)) {
      const i = r.int(0, n - 1), X = P.N[P.truth[i]], ans = `Floor ${i + 1}`;
      return { q: `${P.body}On which floor does ${X} live?`, ...options(r, ans, r.shuffle(Array.from({ length: n }, (_, k) => `Floor ${k + 1}`).filter(x => x !== ans)), String), ex: `${P.ex} So ${X} lives on floor ${i + 1}.` };
    }
    const i = r.int(0, n - 1), ans = P.N[P.truth[i]];
    return { q: `${P.body}Who lives on floor ${i + 1}?`, ...options(r, ans, r.shuffle(P.N.filter(x => x !== ans)), String), ex: `${P.ex} So ${ans} lives on floor ${i + 1}.` };
  } },
  { id: 'neighbours', levels: MID_UP, gen: (/** @type {any} */ r) => {
    const kind = r.pick(['day', 'floor']);
    const n = 5, P = slotPuzzle(r, n, kind);
    if (r.chance(0.5)) {
      const [i, j] = r.shuffle([0, 1, 2, 3, 4]).slice(0, 2), ans = Math.abs(i - j) - 1;
      const what = kind === 'day' ? `How many appraisals take place between ${P.N[P.truth[i]]}'s and ${P.N[P.truth[j]]}'s?` : `How many people live between ${P.N[P.truth[i]]} and ${P.N[P.truth[j]]}?`;
      return { q: `${P.body}${what}`, ...options(r, ans, [0, 1, 2, 3].filter(x => x !== ans), String), ex: `${P.ex} There ${ans === 1 ? 'is' : 'are'} ${ans} between them.` };
    }
    const up = r.chance(0.5), i = up ? r.int(0, n - 2) : r.int(1, n - 1);
    const X = P.N[P.truth[i]], ans = P.N[P.truth[up ? i + 1 : i - 1]];
    const what = kind === 'day' ? `Whose appraisal is on the day ${up ? 'after' : 'before'} ${X}'s?` : `Who lives immediately ${up ? 'above' : 'below'} ${X}?`;
    return { q: `${P.body}${what}`, ...options(r, ans, r.shuffle(P.N.filter(x => x !== ans && x !== X)), String), ex: `${P.ex} So the answer is ${ans}.` };
  } },
  { id: 'pairing', levels: MID_UP, gen: (/** @type {any} */ r) => {
    const n = 4, set = r.pick(PAIR_SETS);
    const N = r.shuffle(PEOPLE).slice(0, n), V = r.shuffle(set.vals).slice(0, n);
    // A world: day order of people (p) and the attribute of each person (q[person] = value index).
    const worlds = [];
    for (const p of perms(n)) for (const q of perms(n)) worlds.push({ p, q });
    const truth = worlds[r.int(0, worlds.length - 1)];
    const day = (/** @type {any} */ w, /** @type {number} */ x) => w.p.indexOf(x);
    const holder = (/** @type {any} */ w, /** @type {number} */ v) => w.q.indexOf(v);
    const make = () => {
      const [a, b] = r.shuffle([0, 1, 2, 3]), v = r.int(0, n - 1), d = r.int(0, n - 1), t = r.int(0, 6);
      const cap = (/** @type {string} */ s) => s[0].toUpperCase() + s.slice(1);
      if (t === 0) return { text: `${N[a]} ${set.has(V[v])}.`, test: (/** @type {any} */ w) => w.q[a] === v };
      if (t === 1) return { text: `${N[a]} ${set.not(V[v])}.`, test: (/** @type {any} */ w) => w.q[a] !== v };
      if (t === 2) return { text: `${cap(set.who(V[v]))} meets on ${WEEKDAYS[d]}.`, test: (/** @type {any} */ w) => day(w, holder(w, v)) === d };
      if (t === 3) return { text: `${N[a]} meets on ${WEEKDAYS[d]}.`, test: (/** @type {any} */ w) => day(w, a) === d };
      if (t === 4) return { text: `${N[a]} meets the day after ${set.who(V[v]).replace(/^The/, 'the')}.`, test: (/** @type {any} */ w) => day(w, a) === day(w, holder(w, v)) + 1 };
      if (t === 5) return { text: `${N[a]} meets some day before ${N[b]}.`, test: (/** @type {any} */ w) => day(w, a) < day(w, b) };
      return { text: `${cap(set.who(V[v]))} meets some day after ${N[a]}.`, test: (/** @type {any} */ w) => day(w, holder(w, v)) > day(w, a) };
    };
    const clues = settle(r, worlds, truth, make, 12);
    const body = `Four colleagues — ${list(N)} — each have a meeting on a different day from Monday to Thursday, and each ${set.what}: ${list(V)}.\n\n${clues.map(c => '• ' + c.text).join('\n')}\n\n`;
    const ex = `Only one arrangement fits every clue: ${truth.p.map((x, i) => `${WEEKDAYS[i]} ${N[x]} (${V[truth.q[x]]})`).join(', ')}.`;
    const ask = r.int(0, 2), x = r.int(0, n - 1);
    if (ask === 0) { const ans = V[truth.q[x]]; return { q: `${body}Which of these goes with ${N[x]}?`, ...options(r, ans, r.shuffle(V.filter(v => v !== ans)), String), ex: `${ex} So ${N[x]} ${set.has(ans)}.` }; }
    if (ask === 1) { const ans = N[holder(truth, x)]; return { q: `${body}Who ${set.has(V[x])}?`, ...options(r, ans, r.shuffle(N.filter(v => v !== ans)), String), ex: `${ex} So ${ans} ${set.has(V[x])}.` }; }
    const ans = WEEKDAYS[day(truth, holder(truth, x))];
    return { q: `${body}On which day does ${set.who(V[x]).replace(/^The/, 'the')} meet?`, ...options(r, ans, r.shuffle(WEEKDAYS.slice(0, n).filter(v => v !== ans)), String), ex: `${ex} So the answer is ${ans}.` };
  } },
  { id: 'true-statement', levels: SENIOR, gen: (/** @type {any} */ r) => bounded(40, () => {
    const n = 5, kind = r.pick(['day', 'floor']), P = slotPuzzle(r, n, kind);
    const at = (/** @type {number} */ x) => P.truth.indexOf(x);
    /** @type {Array<{ text: string, ok: boolean }>} */ const pool = [];
    for (let a = 0; a < n; a++) {
      for (let k = 0; k < n; k++) pool.push({ text: kind === 'day' ? `${P.N[a]}'s appraisal is on ${WEEKDAYS[k]}.` : `${P.N[a]} lives on floor ${k + 1}.`, ok: at(a) === k });
      for (let b = 0; b < n; b++) if (a !== b) pool.push({ text: kind === 'day' ? `${P.N[a]}'s appraisal is the day after ${P.N[b]}'s.` : `${P.N[a]} lives immediately above ${P.N[b]}.`, ok: at(a) === at(b) + 1 });
    }
    const clueText = new Set(P.body.split('\n').map(l => l.replace(/^• /, '')));
    const fresh = pool.filter(x => !clueText.has(x.text));
    const yes = fresh.filter(x => x.ok), no = fresh.filter(x => !x.ok);
    if (!yes.length || no.length < 3) return undefined;
    const right = r.pick(yes), opts = r.shuffle([right, ...r.shuffle(no).slice(0, 3)]);
    return { q: `${P.body}Which of the following is true?`, options: opts.map(x => x.text), correct: opts.indexOf(right), ex: `${P.ex} Of the four, only "${right.text}" fits.` };
  }) },
];

module.exports = { TOPICS, FORMATS, _internal: { predict, derive, implies, ineqAnswer, models, holds, venn, perms, settle, gridPredictions, dsSolve, contradicts, isLeap } };
