// @ts-check
// Shared tools for the aptitude question formats (lib/aptitude/*.js).
//
// A topic is a list of FORMATS. A format is one way of asking about the topic
// (for percentages: "percent of", "successive changes", "income from what is
// left", ...), each with its own wording and its own computed answer. The
// registry (lib/aptitude-bank.js) picks a format per question so a test mixes
// formats and avoids those the person saw recently.
//
//   Format  { id, levels, gen(r, level) => Q, none? }
//     id      short kebab-case name, unique within its topic ("successive")
//     levels  the levels it may be asked at: any of 'entry', 'mid', 'senior'
//     gen     makes one question; r is tools(rng); throw to have it retried
//     none    true for formats with one computed answer and options from
//             options() below: the registry may add a "None of these" option
//             (sometimes the right one, using the spare distractor)
//
//   Q       { q, options, correct, ex, data?, fig?, spare? }
//     q        the question text. A passage goes between blank lines:
//              "intro\n\npassage\n\nStatement: ..." (the page lays it out)
//     options  4 strings (3 for true / false / cannot say), all distinct
//     correct  index of the right option
//     ex       the working, which must prove the marked option right
//     data     a table or chart the page draws (see DATA below)
//     fig      figures the page draws (see lib/aptitude/figures.js)
//
//   DATA, one of:
//     { kind: 'table', caption, cols: string[], rows: (string|number)[][] }   (kind may be left out)
//     { kind: 'bar',   caption, unit?, labels: string[], series: [{ name, values: number[] }] }
//     { kind: 'line',  caption, unit?, labels: string[], series: [{ name, values: number[] }] }
//     { kind: 'pie',   caption, total?: number, unit?, slices: [{ label, pct }] }   (pct add up to 100)
'use strict';
const crypto = require('node:crypto');

const LEVELS = ['entry', 'mid', 'senior'];
const ALL = LEVELS;
const MID_UP = ['mid', 'senior'];

/** mulberry32: a small seeded generator, so a test can be reproduced. */
function rngFrom(/** @type {number} */ seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function newRng() { return rngFrom(crypto.randomBytes(4).readUInt32LE(0)); }

/** @param {() => number} rng */
function tools(rng) {
  const int = (/** @type {number} */ lo, /** @type {number} */ hi) => lo + Math.floor(rng() * (hi - lo + 1));
  /** @template T @param {T[]} arr @returns {T} */
  const pick = arr => arr[Math.floor(rng() * arr.length)];
  /** @template T @param {T[]} arr @returns {T[]} */
  const shuffle = arr => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return { rng, int, pick, shuffle, chance: (/** @type {number} */ p) => rng() < p };
}
/** @typedef {ReturnType<typeof tools>} R */

const round2 = (/** @type {number} */ n) => Math.round(n * 100) / 100;
/** A number as it is written in an Indian office: 1,25,000 and at most two decimals. */
function num(/** @type {number} */ n) {
  const r = round2(n);
  return r.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
const money = (/** @type {number} */ n) => '₹' + num(n);
const pct = (/** @type {number} */ n) => num(n) + '%';
const gcd = (/** @type {number} */ a, /** @type {number} */ b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const lcm = (/** @type {number} */ a, /** @type {number} */ b) => a / gcd(a, b) * b;
const ordinal = (/** @type {number} */ n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
const isSquare = (/** @type {number} */ n) => n >= 0 && Number.isInteger(Math.sqrt(n));
const isPrime = (/** @type {number} */ n) => { if (n < 2 || !Number.isInteger(n)) return false; for (let k = 2; k * k <= n; k++) if (n % k === 0) return false; return true; };
/** A fraction in lowest terms, "3/8" (or "2" when whole). */
function frac(/** @type {number} */ a, /** @type {number} */ b) {
  if (b < 0) { a = -a; b = -b; }
  const g = gcd(a, b) || 1;
  return b / g === 1 ? String(a / g) : `${a / g}/${b / g}`;
}
/** "a, b and c" */
function list(/** @type {string[]} */ xs) { return xs.length > 1 ? xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1] : (xs[0] || ''); }
/** "an apple" / "a pear" */
const an = (/** @type {string} */ w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;

const MALE = ['Arjun', 'Rahul', 'Vikram', 'Karan', 'Rohan', 'Aditya', 'Sameer', 'Nikhil', 'Imran', 'Ravi', 'Dev', 'Kabir', 'Farhan', 'Manoj', 'Suresh', 'Joseph'];
const FEMALE = ['Priya', 'Ananya', 'Meera', 'Kavya', 'Sneha', 'Riya', 'Neha', 'Divya', 'Fatima', 'Asha', 'Isha', 'Pooja', 'Lakshmi', 'Sara', 'Tanvi', 'Zoya'];
const PEOPLE = [...MALE, ...FEMALE];
const NONE = 'None of these';

/**
 * The options for a question with one computed answer: the answer, the
 * listed tempting mistakes first, then near misses; all distinct as shown.
 * Also returns `spare`, one more distinct wrong option, which the registry
 * uses when it makes "None of these" the right answer.
 * @param {R} r
 * @param {any} answer
 * @param {any[]} mistakes
 * @param {(v: any) => string} show
 * @param {{ step?: number, min?: number, max?: number, count?: number }} [o]
 * @returns {{ options: string[], correct: number, spare?: string }}
 */
function options(r, answer, mistakes, show, o = {}) {
  const want = (o.count || 4) - 1;
  const shown = show(answer);
  const seen = new Set([shown]);
  /** @type {string[]} */ const out = [];
  const ok = (/** @type {any} */ v) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return false;
      if (o.min != null && v < o.min) return false;
      if (o.max != null && v > o.max) return false;
    }
    const s = show(v);
    if (!s || seen.has(s)) return false;
    seen.add(s); out.push(s); return true;
  };
  for (const m of mistakes) { if (out.length >= want + 1) break; ok(m); }
  if (typeof answer === 'number') {
    const step = o.step || Math.max(1, Math.round(Math.abs(answer) / 10));
    for (const k of r.shuffle([1, -1, 2, -2, 3, -3, 4, -4, 5, 6, -5, 7, 8])) { if (out.length >= want + 1) break; ok(answer + k * step); }
  }
  if (out.length < want) throw new Error('not enough distinct options');
  const spare = out.length > want ? out[want] : undefined;
  const all = r.shuffle([shown, ...out.slice(0, want)]);
  return { options: all, correct: all.indexOf(shown), ...(spare ? { spare } : {}) };
}

/**
 * Options for a question whose answer is one of a fixed list (True / False /
 * Cannot say, conclusion choices...): kept in the listed order.
 * @param {string[]} list
 * @param {string} answer
 */
function fixed(list, answer) {
  const i = list.indexOf(answer);
  if (i < 0) throw new Error('answer not in list: ' + answer);
  return { options: list.slice(), correct: i };
}

module.exports = {
  LEVELS, ALL, MID_UP, rngFrom, newRng, tools, options, fixed,
  round2, num, money, pct, gcd, lcm, ordinal, isSquare, isPrime, frac, list, an,
  MALE, FEMALE, PEOPLE, NONE,
};
