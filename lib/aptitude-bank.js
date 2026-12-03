// @ts-check
// Aptitude and reasoning questions made by code, not by the AI.
//
// Every question here is generated from a template with fresh numbers, and
// its answer is COMPUTED, so the answer key can never disagree with the
// working. (Questions the AI wrote for these sections used to carry a wrong
// "correct" index next to an explanation that proved another option right.)
// The AI is kept for what code cannot write well: verbal, role knowledge,
// workplace judgement and the written task (lib/ai-assessment.js).
//
//   generate(topic, level, rng)          one question { q, options, correct, ex, skill, topic, data? }
//   buildSet(topics, count, level, rng)  `count` distinct questions spread across `topics`
//
// Tested in tests/aptitude-bank.test.js: every topic at every level, many
// times over, plus worked examples with known answers.
'use strict';
const crypto = require('node:crypto');
const VB = require('./verbal-bank');

/* --------------------------------------------------------------- topics */
const QUANT_TOPICS = [
  { key: 'percent', name: 'Percentages', d: 'Percent of, percentage change, successive changes' },
  { key: 'profit', name: 'Profit, loss and discount', d: 'Cost and selling price, mark-up, discounts' },
  { key: 'ratio', name: 'Ratio and proportion', d: 'Sharing in a ratio, combining ratios' },
  { key: 'average', name: 'Averages', d: 'Mean, adding or replacing a value' },
  { key: 'interest', name: 'Simple and compound interest', d: 'Interest and amount over time' },
  { key: 'timework', name: 'Time and work', d: 'Working together, pipes and cisterns' },
  { key: 'speed', name: 'Speed, time and distance', d: 'Trains, average speed, meeting points' },
  { key: 'numbers', name: 'Number system', d: 'LCM, HCF, remainders, unit digits' },
  { key: 'ages', name: 'Problems on ages', d: 'Present, past and future ages' },
  { key: 'data', name: 'Data interpretation', d: 'Reading and comparing a data table' },
];
const REASONING_TOPICS = [
  { key: 'series', name: 'Number series', d: 'Find the rule, find the next term' },
  { key: 'letters', name: 'Letter series', d: 'Alphabet patterns and pairs' },
  { key: 'coding', name: 'Coding and decoding', d: 'Letter-shift codes' },
  { key: 'relations', name: 'Blood relations', d: 'Family-tree statements' },
  { key: 'direction', name: 'Direction sense', d: 'Turns, distances and bearings' },
  { key: 'ranking', name: 'Ranking and order', d: 'Positions in a row, ordering clues' },
  { key: 'syllogism', name: 'Syllogisms', d: 'Which conclusions follow' },
  { key: 'analogy', name: 'Number analogies', d: 'Find the shared rule' },
  { key: 'oddone', name: 'Odd one out', d: 'Spot the number that does not fit' },
  { key: 'clock', name: 'Clocks', d: 'Angles between the hands' },
  { key: 'calendar', name: 'Calendars', d: 'Days of the week across dates' },
];
const VERBAL_TOPICS = [
  { key: 'comprehension', name: 'Reading comprehension', d: 'True, false or cannot say from a passage' },
  { key: 'synonyms', name: 'Synonyms', d: 'Words closest in meaning' },
  { key: 'antonyms', name: 'Antonyms', d: 'Words opposite in meaning' },
  { key: 'wordanalogy', name: 'Word analogies', d: 'Find the shared relationship' },
  { key: 'oddword', name: 'Odd word out', d: 'The word that does not belong' },
];
const ABSTRACT_TOPICS = [
  { key: 'figseries', name: 'Figure series', d: 'Which figure comes next' },
  { key: 'figodd', name: 'Odd figure out', d: 'Rotations and mirror images' },
];
const TOPIC_NAMES = Object.fromEntries([...QUANT_TOPICS, ...REASONING_TOPICS, ...VERBAL_TOPICS, ...ABSTRACT_TOPICS].map(t => [t.key, t.name]));

/** One practical tip per topic, for the plan when the AI report is unavailable. */
const TIPS = {
  percent: 'Percentages: practise converting between fractions and percents (1/8 = 12.5%) and always check which value is the base.',
  profit: 'Profit and discount: work from cost price for profit % and from marked price for discount %; write both bases down before calculating.',
  ratio: 'Ratios: add the parts first, find one part, then multiply; to combine A:B and B:C, make the B terms equal.',
  average: 'Averages: think in totals (average x count); a new member changes the total, not just the average.',
  interest: 'Interest: learn the two-year compound shortcut (2R + R x R/100 percent) and compare it with simple interest.',
  timework: 'Time and work: add the daily rates (1/a + 1/b), never the days; for pipes, subtract the emptying rate.',
  speed: 'Speed: convert km/h to m/s with x5/18, and for a round trip use 2xy/(x+y), not the simple mean.',
  numbers: 'Number system: practise LCM/HCF by prime factors and learn the unit-digit cycles of 2, 3, 7 and 8.',
  ages: 'Ages: let the younger age be x, write one equation per sentence and remember both people age equally.',
  data: 'Data interpretation: read the column headers and units first; estimate before you calculate to catch slips.',
  series: 'Number series: write the differences under the terms; if they are not constant, look at the differences of the differences or at squares and cubes.',
  letters: 'Letter series: number the alphabet (A=1 ... Z=26) and work with the positions.',
  coding: 'Coding: compare the first letter of the word and its code to find the shift, then check it on a second letter.',
  relations: 'Blood relations: draw a small family tree with genders marked before answering.',
  direction: 'Directions: sketch every move on a grid; right from north is east, left from north is west.',
  ranking: 'Ranking: total = position from left + position from right - 1; for ordering clues, build the chain one clue at a time.',
  syllogism: 'Syllogisms: draw Venn diagrams and accept a conclusion only if it holds in every possible drawing.',
  analogy: 'Analogies: test squares, cubes and n(n+1) against both example pairs before choosing.',
  oddone: 'Odd one out: check primes, squares, cubes and divisibility in turn.',
  clock: 'Clocks: the hour hand moves 0.5 degrees a minute and the minute hand 6; the angle is |30H - 5.5M|.',
  calendar: 'Calendars: count the days between the dates and use the remainder after dividing by 7.',
  comprehension: 'Reading: answer from the passage alone. "Cannot say" is right whenever the passage neither confirms nor contradicts the statement.',
  synonyms: 'Vocabulary: read widely at work (reports, news) and note words you would not use yourself, with a synonym beside each.',
  antonyms: 'Vocabulary: for each new word, learn one synonym and one opposite together.',
  wordanalogy: 'Word analogies: say the link between the first pair as a sentence ("a pen is used to write"), then test each option in the same sentence.',
  oddword: 'Odd word out: name the group the most words share (fruits, metals, days) before looking for the exception.',
  figseries: 'Figure series: change one feature at a time - rotation, number of sides, dots, shading, position - and track each across the series.',
  figodd: 'Odd figure out: a rotation keeps a shape the same way round; a mirror image flips it. Look at which way the flag points from its pole.',
};

/* ---------------------------------------------------------------- tools */
/** mulberry32: a small seeded generator, so a test can be reproduced. */
function rngFrom(seed) {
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
  return { int, pick, shuffle, chance: (/** @type {number} */ p) => rng() < p };
}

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
const isSquare = (/** @type {number} */ n) => Number.isInteger(Math.sqrt(n));

const MALE = ['Arjun', 'Rahul', 'Vikram', 'Karan', 'Rohan', 'Aditya', 'Sameer', 'Nikhil', 'Imran', 'Ravi'];
const FEMALE = ['Priya', 'Ananya', 'Meera', 'Kavya', 'Sneha', 'Riya', 'Neha', 'Divya', 'Fatima', 'Asha'];
const PEOPLE = [...MALE, ...FEMALE];

/**
 * The four options for a question with one computed answer: the answer, the
 * listed tempting mistakes first, then near misses; distinct as shown.
 * @param {ReturnType<typeof tools>} r
 * @param {any} answer
 * @param {any[]} mistakes
 * @param {(v: any) => string} show
 * @param {{ step?: number, min?: number, max?: number }} [o]
 */
function options(r, answer, mistakes, show, o = {}) {
  const shown = show(answer);
  const seen = new Set([shown]);
  const out = [];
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
  for (const m of mistakes) { if (out.length >= 3) break; ok(m); }
  if (typeof answer === 'number') {
    const step = o.step || Math.max(1, Math.round(Math.abs(answer) / 10));
    for (const k of r.shuffle([1, -1, 2, -2, 3, -3, 4, -4, 5, 6, -5, 7, 8])) { if (out.length >= 3) break; ok(answer + k * step); }
  }
  if (out.length < 3) throw new Error('not enough distinct options');
  const all = r.shuffle([shown, ...out]);
  return { options: all, correct: all.indexOf(shown) };
}

/* ------------------------------------------------------- quantitative */
/** @typedef {{ q: string, options: string[], correct: number, ex: string, skill?: string, data?: any, fig?: any }} Q */
/** @typedef {(r: ReturnType<typeof tools>, level: string) => Q} Gen */

/** @type {Record<string, Gen>} */
const GEN = {};

GEN.percent = (r, level) => {
  const v = r.pick(level === 'entry' ? ['of', 'left', 'what'] : level === 'mid' ? ['left', 'what', 'change', 'successive'] : ['change', 'successive', 'successive', 'left']);
  if (v === 'of') {
    const P = r.pick([5, 10, 15, 20, 25, 30, 40, 60, 75]), N = 20 * r.int(3, 60), ans = P * N / 100;
    return { q: `What is ${P}% of ${num(N)}?`, ...options(r, ans, [N * P / 10, N - ans, ans * 2], num, { min: 1 }),
      ex: `${P}% of ${num(N)} = ${num(N)} × ${P} ÷ 100 = ${num(ans)}.` };
  }
  if (v === 'left') {
    const P = r.pick([10, 15, 20, 25, 30, 35, 40, 45, 55, 60, 65, 70, 75, 80, 85]), X = 20 * r.int(3, 40), done = X * P / 100, ans = X - done;
    const ctx = r.pick([
      { q: `A project is estimated at ${X} hours of work. After the first week, ${P}% of it is complete. How many hours of work are left?`, show: (/** @type {number} */ n) => num(n) + ' hours', unit: 'hours' },
      { q: `A warehouse holds ${num(X)} cartons. ${P}% of them are shipped on Monday. How many cartons remain?`, show: (/** @type {number} */ n) => num(n) + ' cartons', unit: 'cartons' },
      { q: `A team has a budget of ${money(X * 100)} and has spent ${P}% of it. How much is left?`, show: (/** @type {number} */ n) => money(n * 100), unit: '' },
    ]);
    const s = ctx.unit ? (/** @type {number} */ n) => num(n) : (/** @type {number} */ n) => money(n * 100);
    return { q: ctx.q, ...options(r, ans, [done, X - P, ans + P], ctx.show, { min: 1 }),
      ex: `${P}% of ${s(X)} is ${s(done)}, so ${s(X)} − ${s(done)} = ${s(ans)}${ctx.unit ? ' ' + ctx.unit : ''} are left.` };
  }
  if (v === 'what') {
    for (;;) {
      const B = r.pick([40, 50, 80, 120, 150, 160, 200, 240, 250, 300, 400, 500, 600, 800]), P = r.pick([10, 15, 20, 25, 30, 40, 60, 75, 80, 90]);
      if ((B * P) % 100) continue;
      const A = B * P / 100;
      return { q: `In a team of ${B} employees, ${A} work remotely. What percentage of the team works remotely?`,
        ...options(r, P, [100 - P, A, round2(A / B * 10)], pct, { min: 1, step: 5 }),
        ex: `${A} ÷ ${B} × 100 = ${P}%.` };
    }
  }
  if (v === 'change') {
    const A = 20 * r.int(3, 40), p = r.pick([5, 10, 15, 20, 25, 30, 40, 50, 60]), up = r.chance(0.5);
    const B = up ? A + A * p / 100 : A - A * p / 100;
    return { q: `Monthly sales ${up ? 'rose' : 'fell'} from ${money(A * 100)} to ${money(B * 100)}. What is the percentage ${up ? 'increase' : 'decrease'}?`,
      ...options(r, p, [round2(Math.abs(B - A) / B * 100), p + 5, p * 2], pct, { min: 1, step: 5 }),
      ex: `Change = ${money(Math.abs(B - A) * 100)}. As a share of the starting value: ${money(Math.abs(B - A) * 100)} ÷ ${money(A * 100)} × 100 = ${p}%. (The base is always the starting value.)` };
  }
  // successive changes
  const a = r.pick([10, 20, 25, 30, 40, 50]), b = r.pick([10, 20, 25, 30, 40, 50]);
  const net = a - b - a * b / 100;
  const show = (/** @type {number} */ x) => x === 0 ? 'No change' : x > 0 ? `${pct(x)} increase` : `${pct(-x)} decrease`;
  return { q: `The price of a laptop is increased by ${a}% and then the new price is reduced by ${b}%. What is the overall change in price?`,
    ...options(r, net, [a - b, -(a * b / 100), net + 2 * (net >= 0 ? 1 : -1) * 5], show, { step: 2.5 }),
    ex: `Net change = ${a} − ${b} − (${a} × ${b}) ÷ 100 = ${num(net).replace('-', '−')}%: overall, ${show(net).toLowerCase()}.` };
};

GEN.profit = (r, level) => {
  const v = r.pick(level === 'entry' ? ['sp', 'pct', 'discount'] : level === 'mid' ? ['pct', 'discount', 'markup'] : ['markup', 'markup', 'discount']);
  if (v === 'sp' || v === 'pct') {
    for (;;) {
      const CP = 50 * r.int(4, 60), p = r.pick([5, 10, 12, 15, 20, 25, 30, 40]);
      if ((CP * p) % 100) continue;
      const SP = CP + CP * p / 100;
      if (v === 'sp') return { q: `A shopkeeper buys a printer for ${money(CP)} and sells it at a ${p}% profit. What is the selling price?`,
        ...options(r, SP, [CP + p, CP * p / 100, CP - CP * p / 100], money, { min: 1 }),
        ex: `Profit = ${p}% of ${money(CP)} = ${money(CP * p / 100)}, so the selling price is ${money(CP)} + ${money(CP * p / 100)} = ${money(SP)}.` };
      return { q: `An item bought for ${money(CP)} is sold for ${money(SP)}. What is the profit percentage?`,
        ...options(r, p, [round2((SP - CP) / SP * 100), p + 5, p * 2], pct, { min: 1, step: 5 }),
        ex: `Profit = ${money(SP - CP)}. Profit % is on cost: ${money(SP - CP)} ÷ ${money(CP)} × 100 = ${p}%.` };
    }
  }
  if (v === 'discount') {
    const MP = 100 * r.int(5, 80), d = r.pick([5, 10, 15, 20, 25, 30, 40]), SP = MP - MP * d / 100;
    return { q: `A jacket is marked at ${money(MP)} and sold at a ${d}% discount. How much does the customer pay?`,
      ...options(r, SP, [MP - d, MP * d / 100, MP + MP * d / 100], money, { min: 1 }),
      ex: `Discount = ${d}% of ${money(MP)} = ${money(MP * d / 100)}; the customer pays ${money(MP)} − ${money(MP * d / 100)} = ${money(SP)}.` };
  }
  for (;;) {
    const m = r.pick([20, 25, 30, 40, 50, 60, 80]), d = r.pick([10, 20, 25, 40]);
    const res = round2((1 + m / 100) * (1 - d / 100) * 100 - 100);
    if (Math.round(res * 10) !== res * 10) continue;
    const show = (/** @type {number} */ x) => x === 0 ? 'No profit, no loss' : x > 0 ? `${pct(x)} profit` : `${pct(-x)} loss`;
    return { q: `A retailer marks goods ${m}% above cost price and then offers a ${d}% discount on the marked price. What is the profit or loss?`,
      ...options(r, res, [m - d, m + d, round2(m - d - m * d / 100 + 2 * d / 5)], show, { step: 2.5 }),
      ex: `Take cost = 100. Marked price = ${100 + m}; after ${d}% off, the selling price = ${num((100 + m) * (1 - d / 100))}. So the result is ${show(res).toLowerCase()} on cost.` };
  }
};

GEN.ratio = (r, level) => {
  const [X, Y, Z] = r.shuffle(PEOPLE);
  if (level === 'entry' || (level === 'mid' && r.chance(0.4))) {
    for (;;) {
      const a = r.int(1, 9), b = r.int(1, 9);
      if (a === b || gcd(a, b) !== 1) continue;
      const k = 50 * r.int(2, 40), T = (a + b) * k;
      return { q: `${money(T)} is shared between ${X} and ${Y} in the ratio ${a} : ${b}. What is ${Y}'s share?`,
        ...options(r, b * k, [a * k, T / 2, b * k + k], money, { min: 1 }),
        ex: `There are ${a} + ${b} = ${a + b} parts, each worth ${money(T)} ÷ ${a + b} = ${money(k)}. ${Y} gets ${b} × ${money(k)} = ${money(b * k)}.` };
    }
  }
  if (level === 'mid') {
    for (;;) {
      const a = r.int(1, 7), b = r.int(1, 7), c = r.int(1, 7);
      if (new Set([a, b, c]).size < 3) continue;
      const k = 100 * r.int(1, 20), T = (a + b + c) * k;
      return { q: `A bonus pool of ${money(T)} is split among ${X}, ${Y} and ${Z} in the ratio ${a} : ${b} : ${c}. How much does ${Z} receive?`,
        ...options(r, c * k, [a * k, b * k, T / 3], money, { min: 1 }),
        ex: `${a} + ${b} + ${c} = ${a + b + c} parts of ${money(k)} each, so ${Z} receives ${c} × ${money(k)} = ${money(c * k)}.` };
    }
  }
  for (;;) {
    const a = r.int(1, 7), b = r.int(2, 9), c = r.int(1, 7), d = r.int(2, 9);
    if (gcd(a, b) !== 1 || gcd(c, d) !== 1 || a === b || c === d) continue;
    const g = gcd(a * c, b * d), n1 = a * c / g, n2 = b * d / g;
    const rs = (/** @type {number} */ x, /** @type {number} */ y) => { const h = gcd(x, y); return `${x / h} : ${y / h}`; };
    const ans = `${n1} : ${n2}`;
    const wrong = [rs(a, d), rs(a * d, b * c), rs(c, b), rs(a + c, b + d)].filter(w => w !== ans);
    if (new Set(wrong).size < 3) continue;
    const o = options(r, ans, wrong, s => String(s));
    return { q: `If A : B = ${a} : ${b} and B : C = ${c} : ${d}, what is A : C?`, ...o,
      ex: `A/C = (A/B) × (B/C) = (${a}/${b}) × (${c}/${d}) = ${a * c}/${b * d} = ${n1}/${n2}, so A : C = ${ans}.` };
  }
};

GEN.average = (r, level) => {
  if (level === 'entry') {
    const vals = Array.from({ length: 4 }, () => r.int(20, 90));
    const s4 = vals.reduce((x, y) => x + y, 0);
    let last = r.int(20, 90); while ((s4 + last) % 5) last++;
    vals.push(last);
    const avg = (s4 + last) / 5;
    return { q: `A salesperson closed ${vals.join(', ')} deals in five consecutive weeks. What is the average per week?`,
      ...options(r, avg, [round2((s4 + last) / 4), [...vals].sort((x, y) => x - y)[2], avg + 3], num, { min: 1 }),
      ex: `Total = ${s4 + last}; ${s4 + last} ÷ 5 = ${avg}.` };
  }
  if (level === 'mid') {
    const n = r.int(5, 12), A = r.int(22, 45), dlt = r.int(1, 3), B = A + dlt, X = A + (n + 1) * dlt;
    return { q: `The average age of ${n} team members is ${A} years. When one more person joins, the average becomes ${B} years. How old is the new member?`,
      ...options(r, X, [B, A + n * dlt, X + dlt], (/** @type {number} */ x) => num(x) + ' years', { min: 1 }),
      ex: `Total before = ${n} × ${A} = ${n * A}. Total after = ${n + 1} × ${B} = ${(n + 1) * B}. The new member is ${(n + 1) * B} − ${n * A} = ${X} years old.` };
  }
  const n = r.int(6, 12), d = r.pick([0.5, 1, 1.5, 2, 2.5]), W = r.int(50, 75), ans = W + n * d;
  return { q: `The average weight of ${n} people rises by ${num(d)} kg when one of them, weighing ${W} kg, is replaced by a new person. What does the new person weigh?`,
    ...options(r, ans, [W + d, W - n * d, W + (n - 1) * d], (/** @type {number} */ x) => num(x) + ' kg', { min: 1, step: 1.5 }),
    ex: `The total rises by ${n} × ${num(d)} = ${num(n * d)} kg, so the new person weighs ${W} + ${num(n * d)} = ${num(ans)} kg.` };
};

GEN.interest = (r, level) => {
  if (level === 'entry' || (level === 'mid' && r.chance(0.5))) {
    const P = 1000 * r.int(2, 50), R = r.pick([4, 5, 6, 8, 10, 12]), T = r.int(2, 5), SI = P * R * T / 100;
    if (r.chance(0.5)) return { q: `What is the simple interest on ${money(P)} at ${R}% per year for ${T} years?`,
      ...options(r, SI, [P * R / 100, P + SI, SI * 2], money, { min: 1 }),
      ex: `SI = P × R × T ÷ 100 = ${money(P)} × ${R} × ${T} ÷ 100 = ${money(SI)}.` };
    return { q: `${money(P)} is invested at ${R}% simple interest per year. What is the total amount after ${T} years?`,
      ...options(r, P + SI, [SI, P + P * R / 100, P + 2 * SI], money, { min: 1 }),
      ex: `Interest = ${money(P)} × ${R} × ${T} ÷ 100 = ${money(SI)}, so the amount is ${money(P)} + ${money(SI)} = ${money(P + SI)}.` };
  }
  const R = r.pick([5, 10, 20]), T = level === 'senior' && R === 10 && r.chance(0.5) ? 3 : 2;
  const P = r.pick(T === 3 ? [1000, 2000, 5000, 10000, 20000] : [4000, 5000, 8000, 10000, 12000, 15000, 20000, 25000, 40000]);
  const amount = P * Math.pow(1 + R / 100, T), CI = round2(amount - P), SI = P * R * T / 100;
  return { q: `What is the compound interest on ${money(P)} at ${R}% per year, compounded yearly, for ${T} years?`,
    ...options(r, CI, [SI, round2(amount), round2(CI + P * R / 100)], money, { min: 1 }),
    ex: `Amount = ${money(P)} × (1 + ${R}/100)^${T} = ${money(amount)}, so CI = ${money(amount)} − ${money(P)} = ${money(CI)} (simple interest would be only ${money(SI)}).` };
};

/** Pairs (a, b) whose combined time ab/(a+b) is a whole number. */
const WORK_PAIRS = [];
for (let a = 4; a <= 40; a++) for (let b = a + 1; b <= 90; b++) if ((a * b) % (a + b) === 0) WORK_PAIRS.push([a, b, a * b / (a + b)]);
const PIPE_PAIRS = [];
for (let a = 2; a <= 30; a++) for (let b = a + 1; b <= 60; b++) if ((a * b) % (b - a) === 0 && a * b / (b - a) <= 60) PIPE_PAIRS.push([a, b, a * b / (b - a)]);

GEN.timework = (r, level) => {
  const [X, Y] = r.shuffle(PEOPLE);
  const days = (/** @type {number} */ n) => num(n) + (n === 1 ? ' day' : ' days');
  if (level === 'entry' || (level === 'mid' && r.chance(0.5))) {
    const [a, b, t] = r.pick(WORK_PAIRS.filter(p => p[1] <= (level === 'entry' ? 40 : 90)));
    return { q: `${X} can finish a report in ${a} days and ${Y} can finish it in ${b} days. Working together, how long will they take?`,
      ...options(r, t, [(a + b) / 2, b - a, a + b], days, { min: 1 }),
      ex: `Together they do 1/${a} + 1/${b} = ${a + b}/${a * b} = 1/${t} of the work a day, so they need ${days(t)}.` };
  }
  if (level === 'mid' || r.chance(0.5)) {
    const [a, b, t] = r.pick(WORK_PAIRS);
    return { q: `${X} and ${Y} together complete a task in ${t} days. ${X} alone takes ${a} days. How long would ${Y} take alone?`,
      ...options(r, b, [a - t, a + t, 2 * t], days, { min: 1 }),
      ex: `${Y}'s daily share = 1/${t} − 1/${a} = ${a - t}/${a * t} = 1/${b}, so ${Y} alone needs ${days(b)}.` };
  }
  const [a, b, t] = r.pick(PIPE_PAIRS);
  return { q: `Pipe A fills a tank in ${a} hours; pipe B empties it in ${b} hours. If both are opened together on an empty tank, how long will it take to fill?`,
    ...options(r, t, [round2(a * b / (a + b)), b - a, (a + b) / 2], (/** @type {number} */ x) => num(x) + ' hours', { min: 0.5 }),
    ex: `Net filling per hour = 1/${a} − 1/${b} = ${b - a}/${a * b} = 1/${t}, so the tank fills in ${num(t)} hours.` };
};

const AVG_SPEED_PAIRS = [];
for (let x = 20; x <= 90; x += 5) for (let y = x + 5; y <= 120; y += 5) if ((2 * x * y) % (x + y) === 0) AVG_SPEED_PAIRS.push([x, y, 2 * x * y / (x + y)]);

GEN.speed = (r, level) => {
  if (level === 'entry') {
    const s = r.pick([30, 40, 45, 50, 60, 72, 80]), t = r.pick([1.5, 2, 2.5, 3, 4]), d = s * t;
    return { q: `A delivery van travels at ${s} km/h for ${num(t)} hours. How far does it travel?`,
      ...options(r, d, [s + t, d / 2, d + s], (/** @type {number} */ x) => num(x) + ' km', { min: 1 }),
      ex: `Distance = speed × time = ${s} × ${num(t)} = ${num(d)} km.` };
  }
  const v = r.pick(level === 'mid' ? ['train', 'train', 'avg'] : ['avg', 'meet', 'train']);
  if (v === 'train') {
    const kmh = r.pick([36, 54, 72, 90, 108]), ms = kmh * 5 / 18, T = r.int(8, 30), L = ms * T;
    return { q: `A train ${L} m long runs at ${kmh} km/h. How many seconds does it take to pass a signal post?`,
      ...options(r, T, [round2(L / kmh), round2(L * 18 / (kmh * 5) / 2), T + 6], (/** @type {number} */ x) => num(x) + ' seconds', { min: 1 }),
      ex: `${kmh} km/h = ${kmh} × 5/18 = ${num(ms)} m/s. To pass a post the train covers its own length: ${L} ÷ ${num(ms)} = ${T} seconds.` };
  }
  if (v === 'avg') {
    const [x, y, a] = r.pick(AVG_SPEED_PAIRS);
    return { q: `A courier drives to a client at ${x} km/h and returns by the same road at ${y} km/h. What is the average speed for the whole trip?`,
      ...options(r, a, [(x + y) / 2, y - x, a + 5], (/** @type {number} */ s) => num(s) + ' km/h', { min: 1, step: 2 }),
      ex: `For equal distances the average speed is 2xy/(x + y) = 2 × ${x} × ${y} ÷ ${x + y} = ${num(a)} km/h, not the simple mean ${num((x + y) / 2)}.` };
  }
  const s1 = 5 * r.int(8, 16), s2 = 5 * r.int(8, 16), t = r.pick([1.5, 2, 2.5, 3]), D = (s1 + s2) * t;
  return { q: `Two cars start at the same time from two cities ${num(D)} km apart and drive towards each other at ${s1} km/h and ${s2} km/h. After how many hours do they meet?`,
    ...options(r, t, [s1 === s2 ? t * 2 : round2(D / Math.abs(s1 - s2)), t * 2, t + 1], (/** @type {number} */ x) => num(x) + ' hours', { min: 0.5, step: 0.5 }),
    ex: `They close the gap at ${s1} + ${s2} = ${s1 + s2} km/h, so they meet after ${num(D)} ÷ ${s1 + s2} = ${num(t)} hours.` };
};

GEN.numbers = (r, level) => {
  const v = r.pick(level === 'entry' ? ['lcm', 'lcm', 'hcf'] : level === 'mid' ? ['hcf', 'remainder', 'lcm'] : ['unit', 'remainder', 'hcf']);
  if (v === 'lcm') {
    const [a, b, c] = r.shuffle([4, 6, 8, 9, 10, 12, 15, 18, 20]).slice(0, 3);
    const L = lcm(lcm(a, b), c);
    return { q: `What is the smallest number that is exactly divisible by ${a}, ${b} and ${c}?`,
      ...options(r, L, [a * b * c, L * 2, L / 2], num, { min: 1 }),
      ex: `The LCM of ${a}, ${b} and ${c} is ${L}: it is the smallest number all three divide.` };
  }
  if (v === 'hcf') {
    for (;;) {
      const g = r.int(3, 18), m = r.int(2, 9), n = r.int(2, 9);
      if (m === n || gcd(m, n) !== 1) continue;
      const A = g * m, B = g * n;
      return { q: `Two cables are ${A} m and ${B} m long. They must be cut into pieces of equal length with nothing left over. What is the longest possible piece?`,
        ...options(r, g, [g * 2, m * n, Math.min(A, B)], (/** @type {number} */ x) => num(x) + ' m', { min: 1 }),
        ex: `The longest piece is the HCF: ${A} = ${g} × ${m} and ${B} = ${g} × ${n}, so it is ${g} m.` };
    }
  }
  if (v === 'remainder') {
    const d = r.pick([7, 9, 11, 13]), N = r.int(1000, 9999), rem = N % d;
    const others = r.shuffle(Array.from({ length: d }, (_, i) => i).filter(i => i !== rem));
    return { q: `What is the remainder when ${num(N)} is divided by ${d}?`, ...options(r, rem, others, String),
      ex: `${num(N)} = ${d} × ${Math.floor(N / d)} + ${rem}, so the remainder is ${rem}.` };
  }
  const a = r.pick([2, 3, 7, 8]), n = r.int(21, 99);
  const cyc = []; let x = a % 10; do { cyc.push(x); x = (x * a) % 10; } while (x !== cyc[0]);
  const ans = cyc[(n - 1) % cyc.length];
  const others = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(i => i !== ans && cyc.includes(i)).concat([1, 3, 5, 9].filter(i => i !== ans && !cyc.includes(i))));
  return { q: `What is the unit digit of ${a}^${n}?`, ...options(r, ans, others, String),
    ex: `The unit digits of powers of ${a} repeat every ${cyc.length}: ${cyc.join(', ')}. ${n} ÷ ${cyc.length} leaves remainder ${n % cyc.length}${n % cyc.length === 0 ? ' (the end of a cycle)' : ''}, so the unit digit of ${a}^${n} is ${ans}.` };
};

GEN.ages = (r, level) => {
  const [X, Y] = r.shuffle(PEOPLE);
  const yrs = (/** @type {number} */ n) => num(n) + ' years';
  if (level !== 'senior' || r.chance(0.4)) {
    const B = r.int(5, 20), k = r.pick([2, 3, 4]), A = k * B, n = r.int(2, 10), S = A + B + 2 * n;
    return { q: `${X} is ${k} times as old as ${Y}. In ${n} years, the sum of their ages will be ${S}. How old is ${X} now?`,
      ...options(r, A, [B, A + n, Math.round(S / 2)], yrs, { min: 1 }),
      ex: `Let ${Y} be x. Then ${k}x + x + 2 × ${n} = ${S}, so ${k + 1}x = ${S - 2 * n} and x = ${B}. ${X} is ${k} × ${B} = ${A}.` };
  }
  const n = r.int(3, 10), y0 = r.int(4, 15), k = r.pick([2, 3, 4]), B = y0 + n, A = k * y0 + n;
  return { q: `${n} years ago, ${X} was ${k} times as old as ${Y}. ${Y} is ${B} today. How old is ${X} today?`,
    ...options(r, A, [k * B, k * y0, k * B - n], yrs, { min: 1 }),
    ex: `${n} years ago ${Y} was ${B} − ${n} = ${y0}, so ${X} was ${k} × ${y0} = ${k * y0}. Today ${X} is ${k * y0} + ${n} = ${A}.` };
};

const PRODUCTS = ['Footballs', 'Cricket bats', 'Running shoes', 'Yoga mats', 'Water bottles', 'Badminton rackets', 'Gym gloves', 'Tracksuits'];
GEN.data = (r, level) => {
  const names = r.shuffle(PRODUCTS).slice(0, 4);
  const cols = ['Q1', 'Q2', 'Q3'];
  const rows = names.map(nm => [nm, 5 * r.int(8, 60), 5 * r.int(8, 60), 5 * r.int(8, 60)]);
  const v = r.pick(level === 'entry' ? ['total', 'highest'] : level === 'mid' ? ['total', 'growth', 'colavg'] : ['growth', 'share', 'colavg']);
  const i = r.int(0, 3), row = rows[i];
  const data = { caption: 'Units sold by product, per quarter', cols: ['Product', ...cols], rows };
  const intro = 'Use the table of units sold by product, per quarter.';
  if (v === 'highest') {
    const totals = rows.map(x => Number(x[1]) + Number(x[2]) + Number(x[3]));
    const max = Math.max(...totals);
    if (totals.filter(t => t === max).length > 1) return GEN.data(r, level);
    const best = rows[totals.indexOf(max)][0];
    return { q: `${intro} Which product sold the most units over the three quarters?`, data,
      ...options(r, best, names.filter(n => n !== best), String),
      ex: `Totals: ${rows.map((x, k) => `${x[0]} ${totals[k]}`).join(', ')}. ${best} is highest with ${max}.` };
  }
  if (v === 'total') {
    const t = Number(row[1]) + Number(row[2]) + Number(row[3]);
    return { q: `${intro} How many ${String(row[0]).toLowerCase()} were sold in total across Q1 to Q3?`, data,
      ...options(r, t, [Number(row[1]) + Number(row[2]), t + 10, t - 15], num, { min: 1, step: 5 }),
      ex: `${row[1]} + ${row[2]} + ${row[3]} = ${t}.` };
  }
  if (v === 'growth') {
    const p = r.pick([10, 20, 25, 40, 50, 60, 75]), base = 20 * r.int(2, 12), up = r.chance(0.7);
    row[1] = base; row[3] = up ? base + base * p / 100 : base - base * p / 100;
    return { q: `${intro} By what percentage did sales of ${String(row[0]).toLowerCase()} ${up ? 'increase' : 'decrease'} from Q1 to Q3?`, data,
      ...options(r, p, [round2(Math.abs(Number(row[3]) - base) / Number(row[3]) * 100), Math.abs(Number(row[3]) - base), p + 10], pct, { min: 1, step: 5 }),
      ex: `Change = ${Math.abs(Number(row[3]) - base)} on a Q1 base of ${base}: ${Math.abs(Number(row[3]) - base)} ÷ ${base} × 100 = ${p}%.` };
  }
  if (v === 'colavg') {
    const c = r.int(1, 3);
    let s = rows.reduce((acc, x) => acc + Number(x[c]), 0);
    while (s % 4) { rows[3][c] = Number(rows[3][c]) + 5; s += 5; }
    const avg = s / 4;
    return { q: `${intro} What is the average number of units sold per product in ${cols[c - 1]}?`, data,
      ...options(r, avg, [s / 3, s, avg + 5], num, { min: 1, step: 2.5 }),
      ex: `${cols[c - 1]} total = ${rows.map(x => x[c]).join(' + ')} = ${s}; ${s} ÷ 4 = ${num(avg)}.` };
  }
  // share of a column
  const T = r.pick([200, 400, 500, 800, 1000]);
  for (;;) {
    const parts = [r.int(1, 7), r.int(1, 7), r.int(1, 7)].map(x => x * 5);
    const last = 100 - parts.reduce((a, b) => a + b, 0);
    if (last < 5) continue;
    const shares = [...parts, last];
    rows.forEach((x, k) => { x[2] = T * shares[k] / 100; });
    if (rows.some(x => !Number.isInteger(x[2]))) continue;
    const ans = shares[i];
    return { q: `${intro} What percentage of all Q2 units were ${String(row[0]).toLowerCase()}?`, data,
      ...options(r, ans, [Number(row[2]), round2(Number(row[2]) / T * 10), ans + 10], pct, { min: 1, step: 5 }),
      ex: `Q2 total = ${T}. ${row[0]}: ${row[2]} ÷ ${T} × 100 = ${ans}%.` };
  }
};

/* ------------------------------------------------------------ reasoning */
GEN.series = (r, level) => {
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
    ex = `Each term is n${sup} ${c > 0 ? '+' : '−'} ${Math.abs(c)} for n = ${n0}, ${n0 + 1}, ${n0 + 2}, …, so the next is ${n0 + 5}${sup} ${c > 0 ? '+' : '−'} ${Math.abs(c)} = ${ans}.`;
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
    ex = `Each term is the previous one × ${m} ${c > 0 ? '+' : '−'} ${Math.abs(c)}: ${terms[4]} × ${m} ${c > 0 ? '+' : '−'} ${Math.abs(c)} = ${ans}.`;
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
  return { q: `What number comes next in the series: ${terms.join(', ')}, ?`,
    ...options(r, ans, [2 * last - prev, ans + 1, ans - 2], num), ex };
};

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
GEN.letters = (r, level) => {
  if (level === 'senior' && r.chance(0.6)) {
    const s = r.int(0, 8), k = r.int(1, 3);
    const pair = (/** @type {number} */ i) => ABC[s + i * k] + ABC[25 - s - i * k];
    const shown = [0, 1, 2, 3].map(pair), ans = pair(4);
    const wrong = [ABC[s + 4 * k] + ABC[24 - s - 4 * k], ABC[s + 4 * k + 1] + ABC[25 - s - 4 * k], ABC[25 - s - 4 * k] + ABC[s + 4 * k]];
    return { q: `Which pair comes next: ${shown.join(', ')}, ?`, ...options(r, ans, wrong, String),
      ex: `The first letters move forward ${k} at a time from ${ABC[s]}; the second letters are their mirror from Z (A↔Z, B↔Y). Next: ${ans}.` };
  }
  for (;;) {
    const start = r.int(0, 6), s = r.int(level === 'entry' ? 2 : 1, level === 'entry' ? 4 : 3);
    const pos = [start];
    for (let i = 1; i < 6; i++) pos.push(pos[i - 1] + (level === 'entry' ? s : s + i - 1));
    if (pos[5] > 25) continue;
    const shown = pos.slice(0, 5).map(p => ABC[p]), ans = ABC[pos[5]];
    const lastStep = pos[4] - pos[3];
    const wrong = [ABC[pos[4] + lastStep], ABC[pos[5] + 1], ABC[pos[5] - 1], ABC[pos[5] - 2], ABC[pos[5] + 2]].filter(Boolean);
    return { q: `Which letter comes next in the series: ${shown.join(', ')}, ?`, ...options(r, ans, wrong, String),
      ex: level === 'entry'
        ? `Each letter moves ${s} places forward: ${shown[4]} + ${s} = ${ans}.`
        : `The gaps grow by one each time (${pos.slice(1).map((p, i) => '+' + (p - pos[i])).slice(0, 4).join(', ')}), so the next gap is +${pos[5] - pos[4]}: ${shown[4]} → ${ans}.` };
  }
};

const WORDS = ['TABLE', 'MONEY', 'PAPER', 'LIGHT', 'HOUSE', 'SMART', 'CLOUD', 'PHONE', 'TRAIN', 'WATER', 'BRAIN', 'CHAIR', 'PLANT', 'MOUSE', 'SPORT', 'TEAMS', 'GOALS', 'FIELD'];
GEN.coding = (r, level) => {
  const shift = (/** @type {string} */ w, /** @type {number} */ k) => [...w].map(ch => ABC[(ABC.indexOf(ch) + k + 26 * 3) % 26]).join('');
  const rev = (/** @type {string} */ w) => [...w].reverse().join('');
  const [w1, w2] = r.shuffle(WORDS);
  const k = r.int(1, 3) * (level === 'mid' && r.chance(0.5) ? -1 : 1);
  const reversed = level === 'senior';
  const code = (/** @type {string} */ w) => reversed ? rev(shift(w, k)) : shift(w, k);
  const ans = code(w2);
  const wrong = [reversed ? shift(w2, k) : rev(shift(w2, k)), reversed ? rev(shift(w2, k + 1)) : shift(w2, k + 1), reversed ? rev(shift(w2, -k)) : shift(w2, -k), shift(w2, k - (k > 0 ? 1 : -1))];
  const dir = k > 0 ? 'forward' : 'back';
  return { q: `In a certain code, ${w1} is written as ${code(w1)}. How is ${w2} written in that code?`, ...options(r, ans, wrong, String),
    ex: `Each letter moves ${Math.abs(k)} place${Math.abs(k) > 1 ? 's' : ''} ${dir} in the alphabet (${w1[0]} → ${shift(w1[0], k)})${reversed ? ' and the result is written in reverse' : ''}. So ${w2} → ${ans}.` };
};

GEN.relations = (r) => {
  const [m1, m2] = r.shuffle(MALE), [f1, f2] = r.shuffle(FEMALE);
  const t = r.int(0, 7);
  const T = [
    { q: `${m1} is the son of ${f1}. ${f1} is the sister of ${m2}. How is ${m1} related to ${m2}?`, a: 'Nephew', w: ['Son', 'Brother', 'Cousin'], ex: `${f1} is ${m2}'s sister, so her son ${m1} is ${m2}'s nephew.` },
    { q: `${f1} is the mother of ${m1}. ${m1} is the father of ${f2}. How is ${f1} related to ${f2}?`, a: 'Grandmother', w: ['Mother', 'Aunt', 'Sister'], ex: `${f1} is the mother of ${f2}'s father, so she is ${f2}'s grandmother.` },
    { q: `Pointing to a man, ${f1} said, "His mother is the only daughter of my mother." How is ${f1} related to the man?`, a: 'Mother', w: ['Sister', 'Aunt', 'Grandmother'], ex: `The only daughter of ${f1}'s mother is ${f1} herself, so ${f1} is the man's mother.` },
    { q: `Pointing to a photograph, ${m1} said, "She is the daughter of my grandfather's only son." How is the girl related to ${m1}?`, a: 'Sister', w: ['Cousin', 'Aunt', 'Niece'], ex: `${m1}'s grandfather's only son is ${m1}'s father, and his daughter is ${m1}'s sister.` },
    { q: `${m1} is the brother of ${f1}. ${f1} is the daughter of ${m2}. ${m2} is the husband of ${f2}. How is ${m1} related to ${f2}?`, a: 'Son', w: ['Brother', 'Nephew', 'Grandson'], ex: `${f1} and ${m1} are children of ${m2}, whose wife is ${f2}. So ${m1} is ${f2}'s son.` },
    { q: `${f1} is the wife of ${m1}. ${m1} is the only son of ${f2}. How is ${f1} related to ${f2}?`, a: 'Daughter-in-law', w: ['Daughter', 'Sister-in-law', 'Niece'], ex: `${f1} is married to ${f2}'s son, so she is ${f2}'s daughter-in-law.` },
    { q: `${m1}'s father is the brother of ${f1}. How is ${m1} related to ${f1}'s son?`, a: 'Cousin', w: ['Brother', 'Nephew', 'Uncle'], ex: `${m1}'s father and ${f1} are siblings, so their children are cousins.` },
    { q: `${m1} is the father of ${m2}. ${f1} is the mother of ${m1}. How is ${m2} related to ${f1}?`, a: 'Grandson', w: ['Son', 'Nephew', 'Brother'], ex: `${m2}'s father is ${f1}'s son, so ${m2} is ${f1}'s grandson.` },
  ][t];
  return { q: T.q, ...options(r, T.a, T.w, String), ex: T.ex };
};

const HEAD = ['north', 'east', 'south', 'west'];
const COMPASS = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
GEN.direction = (r, level) => {
  const [X] = r.shuffle(PEOPLE);
  for (let tries = 0; tries < 400; tries++) {
    const h0 = r.int(0, 3);
    let h = h0, x = 0, y = 0, path = 0;
    const moves = level === 'entry' ? 3 : 4, parts = [];
    for (let i = 0; i < moves; i++) {
      const d = r.pick([2, 3, 4, 5, 6, 8, 10, 12, 15]);
      if (i > 0) { const right = r.chance(0.5); h = (h + (right ? 1 : 3)) % 4; parts.push(`turns ${right ? 'right' : 'left'} and walks ${d} km`); }
      else parts.push(`walks ${d} km ${HEAD[h]}`);
      x += [0, 1, 0, -1][h] * d; y += [1, 0, -1, 0][h] * d; path += d;
    }
    const text = `${X} ${parts.slice(0, -1).join(', ')}, then ${parts[parts.length - 1]}.`;
    if (level === 'entry') {
      const ans = HEAD[h][0].toUpperCase() + HEAD[h].slice(1);
      return { q: `${text} Which direction is ${X} facing now?`, ...options(r, ans, COMPASS.filter((_, i) => i % 2 === 0 && COMPASS[i] !== ans), String),
        ex: `${X} starts facing ${HEAD[h0]}. Each right turn is a quarter turn clockwise and each left turn a quarter turn anticlockwise, so after the turns ${X} faces ${ans.toLowerCase()}.` };
    }
    const dist = Math.sqrt(x * x + y * y);
    if (level === 'mid') {
      if (!Number.isInteger(dist) || dist === 0 || x === 0 || y === 0) continue;
      return { q: `${text} How far is ${X} from the starting point, in a straight line?`,
        ...options(r, dist, [Math.abs(x) + Math.abs(y), path, dist + 2], (/** @type {number} */ v) => num(v) + ' km', { min: 1 }),
        ex: `Net movement: ${Math.abs(x)} km ${x > 0 ? 'east' : 'west'} and ${Math.abs(y)} km ${y > 0 ? 'north' : 'south'}. Distance = √(${Math.abs(x)}² + ${Math.abs(y)}²) = ${dist} km.` };
    }
    if (x === 0 || y === 0) continue;
    const ans = (y > 0 ? 'North' : 'South') + '-' + (x > 0 ? 'East' : 'West');
    const opp = (y > 0 ? 'South' : 'North') + '-' + (x > 0 ? 'West' : 'East');
    return { q: `${text} In which direction is ${X} now from the starting point?`, ...options(r, ans, [opp, (y > 0 ? 'North' : 'South') + '-' + (x > 0 ? 'West' : 'East'), (y > 0 ? 'South' : 'North') + '-' + (x > 0 ? 'East' : 'West')], String),
      ex: `Net movement: ${Math.abs(x)} km ${x > 0 ? 'east' : 'west'} and ${Math.abs(y)} km ${y > 0 ? 'north' : 'south'}, so ${X} is ${ans} of the start.` };
  }
  return GEN.direction(r, 'entry');
};

GEN.ranking = (r, level) => {
  const v = r.pick(level === 'entry' ? ['row', 'rank'] : level === 'mid' ? ['rank', 'order', 'row'] : ['order', 'order', 'rank']);
  const [X] = r.shuffle(PEOPLE);
  if (v === 'row') {
    const k = r.int(5, 25), m = r.int(5, 25), n = k + m - 1;
    return { q: `In a queue, ${X} is ${ordinal(k)} from the front and ${ordinal(m)} from the back. How many people are in the queue?`,
      ...options(r, n, [k + m, k + m - 2, k + m + 1], num, { min: 1 }),
      ex: `${X} is counted from both ends, so the total is ${k} + ${m} − 1 = ${n}.` };
  }
  if (v === 'rank') {
    const N = r.int(30, 60), k = r.int(5, N - 5), b = N - k + 1;
    return { q: `In a class of ${N} trainees, ${X} ranks ${ordinal(k)} from the top. What is ${X}'s rank from the bottom?`,
      ...options(r, b, [N - k, N - k + 2, k], (/** @type {number} */ x) => ordinal(x), { min: 1, max: N }),
      ex: `Rank from bottom = total − rank from top + 1 = ${N} − ${k} + 1 = ${b}.` };
  }
  const names = r.shuffle(PEOPLE).slice(0, 5); // tallest first
  const clues = [];
  for (let i = 0; i < 4; i++) clues.push(r.chance(0.5) ? `${names[i]} is taller than ${names[i + 1]}` : `${names[i + 1]} is shorter than ${names[i]}`);
  const ask = r.pick([[0, 'the tallest'], [4, 'the shortest'], [2, 'in the middle (third tallest)'], [1, 'the second tallest']]);
  const ans = names[/** @type {number} */ (ask[0])];
  return { q: `Among five colleagues: ${r.shuffle(clues).join('; ')}. Who is ${ask[1]}?`,
    ...options(r, ans, r.shuffle(names.filter(n => n !== ans)), String),
    ex: `Putting the clues together, tallest to shortest: ${names.join(' > ')}. So ${ans} is ${ask[1]}.` };
};

const THINGS = ['pens', 'books', 'tables', 'doctors', 'artists', 'cars', 'flowers', 'rings', 'clouds', 'chairs', 'phones', 'trainers', 'managers', 'bottles', 'lamps', 'kites'];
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
  const k = (/** @type {string} */ s) => { const m = /^(Some|No) (\w) are (\w)\.$/.exec(s); return m ? [m[1], [m[2], m[3]].sort().join('')] : null; };
  const x = k(a), y = k(b);
  return !!(x && y && x[1] === y[1] && x[0] !== y[0]);
};
const SYLL_OPTIONS = ['Only conclusion I follows', 'Only conclusion II follows', 'Both I and II follow', 'Neither I nor II follows'];
GEN.syllogism = (r) => {
  for (;;) {
    const tpl = r.pick(SYLL);
    const [A, B, C] = r.shuffle(THINGS).slice(0, 3);
    const fill = (/** @type {string} */ s) => s.replace(/\bA\b/g, A).replace(/\bB\b/g, B).replace(/\bC\b/g, C);
    const pool = [...tpl.t.map(x => ({ x, ok: true })), ...tpl.f.map(x => ({ x, ok: false }))];
    const [c1, c2] = r.shuffle(pool).slice(0, 2);
    if (contradicts(c1.x, c2.x)) continue;
    const ans = c1.ok && c2.ok ? 2 : c1.ok ? 0 : c2.ok ? 1 : 3;
    return {
      q: `Statements: ${fill(tpl.s)} Conclusions: I. ${fill(c1.x)} II. ${fill(c2.x)} Which conclusion(s) follow?`,
      options: SYLL_OPTIONS.slice(), correct: ans,
      ex: `${fill(tpl.why)} Conclusion I ${c1.ok ? 'follows' : 'does not follow'}; conclusion II ${c2.ok ? 'follows' : 'does not follow'}.`,
    };
  }
};

const RULES = [
  { f: (/** @type {number} */ n) => n * n, d: 'the square of the first (n²)' },
  { f: (/** @type {number} */ n) => n * n * n, d: 'the cube of the first (n³)' },
  { f: (/** @type {number} */ n) => n * n + 1, d: 'the square of the first plus one (n² + 1)' },
  { f: (/** @type {number} */ n) => n * n - 1, d: 'the square of the first minus one (n² − 1)' },
  { f: (/** @type {number} */ n) => n * (n + 1), d: 'the first times the next number (n × (n + 1))' },
  { f: (/** @type {number} */ n) => 2 * n + 1, d: 'twice the first plus one (2n + 1)' },
  { f: (/** @type {number} */ n) => n * n + n * 2, d: 'the square of the first plus twice the first (n² + 2n)' },
];
GEN.analogy = (r, level) => {
  const rules = level === 'entry' ? RULES.slice(0, 2).concat(RULES[5]) : RULES;
  for (;;) {
    const rule = r.pick(rules);
    const [a, b, c] = r.shuffle([2, 3, 4, 5, 6, 7, 8, 9].filter(n => rule.f !== RULES[1].f || n <= 7)).slice(0, 3);
    // Two worked pairs must rule out every other rule.
    if (RULES.some(o => o !== rule && o.f(a) === rule.f(a) && o.f(b) === rule.f(b))) continue;
    const ans = rule.f(c);
    const wrong = RULES.filter(o => o !== rule).map(o => o.f(c));
    return { q: `Find the missing number: ${a} : ${rule.f(a)} :: ${b} : ${rule.f(b)} :: ${c} : ?`, ...options(r, ans, r.shuffle(wrong), num, { min: 1 }),
      ex: `In each pair the second number is ${rule.d}: ${a} → ${rule.f(a)}, ${b} → ${rule.f(b)}, so ${c} → ${ans}.` };
  }
};

GEN.oddone = (r, level) => {
  const v = r.pick(level === 'entry' ? ['square', 'even'] : ['square', 'prime', 'multiple']);
  if (v === 'even') {
    const ev = r.shuffle([12, 18, 24, 36, 42, 48, 54, 66, 72, 84]).slice(0, 3), odd = r.pick([15, 21, 27, 33, 45, 57, 63, 75]);
    return { q: `Which number is the odd one out: ${r.shuffle([...ev, odd]).join(', ')}?`, ...options(r, odd, ev, String),
      ex: `${ev.join(', ')} are even (multiples of 6); ${odd} is odd.` };
  }
  if (v === 'square') {
    const ns = r.shuffle([3, 5, 7, 9, 11, 13]).slice(0, 3), sq = ns.map(n => n * n);
    let odd = sq[0] + r.pick([2, -2, 4]); if (isSquare(odd) || sq.includes(odd)) odd += 2;
    return { q: `Which number is the odd one out: ${r.shuffle([...sq, odd]).join(', ')}?`, ...options(r, odd, sq, String),
      ex: `${sq.map((s, i) => `${s} = ${ns[i]}²`).join(', ')} are perfect squares; ${odd} is not.` };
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
};

GEN.clock = (r, level) => {
  for (;;) {
    const H = r.int(1, 12), M = level === 'entry' ? r.pick([0, 30]) : level === 'mid' ? 5 * r.int(0, 11) : r.int(1, 59);
    const hh = (H % 12) * 30 + M * 0.5, mm = M * 6;
    let diff = Math.abs(hh - mm); const reflex = diff > 180; const ans = reflex ? 360 - diff : diff;
    if (ans === 0 || ans === 180) continue;
    let naive = Math.abs((H % 12) * 30 - mm); if (naive > 180) naive = 360 - naive;
    const time = `${H}:${String(M).padStart(2, '0')}`;
    return { q: `What is the smaller angle between the hour and minute hands of a clock at ${time}?`,
      ...options(r, ans, [naive, 360 - ans, ans + 15], (/** @type {number} */ x) => num(x) + '°', { min: 0.5, max: 360, step: 7.5 }),
      ex: `Hour hand: 30 × ${H % 12} + 0.5 × ${M} = ${num(hh)}°. Minute hand: 6 × ${M} = ${mm}°. Difference: ${num(diff)}°${reflex ? `, so the smaller angle is 360 − ${num(diff)} = ${num(ans)}°` : ''}.` };
  }
};

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
GEN.calendar = (r, level) => {
  const Y = r.int(2001, 2035);
  const start = Date.UTC(Y, 0, 1) + r.int(0, 200) * 86400000;
  const delta = level === 'entry' ? r.int(8, 40) : level === 'mid' ? r.int(30, 150) : r.int(120, 330);
  const a = new Date(start), b = new Date(start + delta * 86400000);
  const fmt = (/** @type {Date} */ d) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const da = a.getUTCDay(), db = b.getUTCDay(), ans = DAYS[db];
  const wrong = [DAYS[(db + 1) % 7], DAYS[(db + 6) % 7], DAYS[(db + 2) % 7]];
  const rem = delta % 7;
  return { q: `If ${fmt(a)} is a ${DAYS[da]}, what day of the week is ${fmt(b)}?`, ...options(r, ans, wrong, String),
    ex: `${fmt(b)} is ${delta} days after ${fmt(a)}. ${delta} = 7 × ${Math.floor(delta / 7)} + ${rem}, so it falls ${rem === 0 ? 'on the same weekday' : `${rem} day${rem > 1 ? 's' : ''} after ${DAYS[da]}`}: ${ans}.` };
};

/* --------------------------------------------------------------- verbal */
// Content from lib/verbal-bank.js, checked by hand.
const TFCS = ['True', 'False', 'Cannot say'];
GEN.comprehension = (r) => {
  const p = r.pick(VB.PASSAGES), [stmt, ans, why] = r.pick(p.s);
  return { q: `Read the passage, then decide whether the statement is true, false, or cannot be determined from the passage alone.\n\n${p.text}\n\nStatement: ${stmt}`,
    options: TFCS.slice(), correct: TFCS.indexOf(ans),
    ex: `${ans}. ${why}${ans === 'Cannot say' ? ' Use only what the passage states, not outside knowledge.' : ''}` };
};
GEN.synonyms = (r) => {
  const [w, syn, , others] = r.pick(VB.WORDS);
  return { q: `Which word is closest in meaning to "${w.toUpperCase()}"?`, ...options(r, syn, r.shuffle(others), String), ex: `"${w}" means ${syn.toLowerCase()}.` };
};
GEN.antonyms = (r) => {
  const [w, syn, ant, others] = r.pick(VB.WORDS);
  return { q: `Which word is most nearly OPPOSITE in meaning to "${w.toUpperCase()}"?`, ...options(r, ant, r.shuffle(others), String),
    ex: `"${w}" means ${syn.toLowerCase()}; its opposite is ${ant.toLowerCase()}.` };
};
GEN.wordanalogy = (r) => {
  const [a, b, c, ans, wrong, why] = r.pick(VB.ANALOGIES);
  return { q: `${a} is to ${b} as ${c} is to …?`, ...options(r, ans, r.shuffle(wrong), String), ex: `The link: ${why}.` };
};
GEN.oddword = (r) => {
  const [words, odd, why] = r.pick(VB.ODD_WORDS);
  const shown = r.shuffle(words);
  return { q: `Which word does not belong with the others: ${shown.join(', ')}?`, ...options(r, odd, shown.filter(w => w !== odd), String),
    ex: `${odd}: ${why}.` };
};

/* ------------------------------------------------------------ non-verbal */
// Figures are described, not drawn, here: { k: shape, n: sides, r: rotation,
// f: shaded, d: dots, m: corner marker (-1 none, 0-3 clockwise from top
// left), x: mirrored }. The page draws them (aitest/index.html, figSvg).
const fkey = (/** @type {any} */ f) => [f.k, f.n || 0, ((f.r || 0) % 360 + 360) % 360, f.f ? 1 : 0, f.d || 0, f.m == null ? -1 : f.m, f.x ? 1 : 0].join('|');
const POLY = { 3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon' };
GEN.figseries = (r, level) => {
  const family = r.pick(['arrow', 'poly']);
  const all = family === 'arrow' ? ['rot', 'dots', 'fill', 'marker'] : ['sides', 'dots', 'fill', 'marker'];
  const rules = (family === 'arrow' || r.chance(0.5) ? [all[0]] : []).concat(r.shuffle(all.slice(1)));
  const count = level === 'entry' ? 1 : level === 'mid' ? 2 : 3;
  const use = new Set(rules.slice(0, count));
  const step = r.pick([45, 90]) * (level === 'senior' && r.chance(0.5) ? -1 : 1);
  const n0 = r.int(3, 4), r0 = 45 * r.int(0, 7), d0 = r.int(0, 2), f0 = r.int(0, 1), m0 = r.int(0, 3);
  const dFixed = r.int(0, 3), fFixed = r.int(0, 1), mFixed = r.chance(0.5) ? -1 : r.int(0, 3);
  const at = (/** @type {number} */ i) => ({
    k: family, n: family === 'poly' ? (use.has('sides') ? n0 + i : n0) : 0,
    r: family === 'arrow' ? (use.has('rot') ? r0 + i * step : r0) : 0,
    f: use.has('fill') ? (f0 + i) % 2 : fFixed,
    d: use.has('dots') ? d0 + i : dFixed,
    m: use.has('marker') ? (m0 + i) % 4 : mFixed,
  });
  const seq = [0, 1, 2, 3].map(at), ans = at(4);
  const variants = [];
  const vary = (/** @type {any} */ o) => variants.push({ ...ans, ...o });
  if (use.has('rot')) { vary({ r: ans.r + step }); vary({ r: ans.r + 180 }); }
  if (use.has('sides')) { vary({ n: ans.n + 1 }); vary({ n: ans.n - 1 }); }
  if (use.has('dots')) { vary({ d: ans.d + 1 }); vary({ d: ans.d - 1 }); }
  if (use.has('fill')) vary({ f: 1 - ans.f });
  if (use.has('marker')) { vary({ m: (ans.m + 2) % 4 }); vary({ m: (ans.m + 3) % 4 }); }
  variants.push(seq[3]);
  if (!use.has('fill')) vary({ f: 1 - ans.f });
  if (!use.has('dots')) vary({ d: ans.d + 1 });
  const seen = new Set([fkey(ans)]), wrong = [];
  for (const v of r.shuffle(variants.slice(0, -2)).concat(variants.slice(-2))) {
    if (wrong.length === 3) break;
    if (v.d < 0 || v.d > 7 || (v.k === 'poly' && (v.n < 3 || v.n > 8))) continue;
    const k = fkey(v); if (seen.has(k)) continue; seen.add(k); wrong.push(v);
  }
  if (wrong.length < 3) throw new Error('not enough figures');
  const opts = r.shuffle([ans, ...wrong]);
  const why = [];
  if (use.has('rot')) why.push(`the arrow turns ${Math.abs(step)}° ${step > 0 ? 'clockwise' : 'anticlockwise'} each step`);
  if (use.has('sides')) why.push(`the shape gains one side each step (${POLY[n0]} to ${POLY[n0 + 3]}, so next ${/^[aeiou]/.test(POLY[n0 + 4]) ? 'an' : 'a'} ${POLY[n0 + 4]})`);
  if (use.has('dots')) why.push('one dot is added each step');
  if (use.has('fill')) why.push('the shape alternates between shaded and unshaded');
  if (use.has('marker')) why.push('the small square moves one corner clockwise each step');
  const list = why.length > 1 ? why.slice(0, -1).join(', ') + ' and ' + why[why.length - 1] : why[0];
  return { q: 'Which figure comes next in the series?', options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: opts.indexOf(ans),
    fig: { seq, opts }, ex: `In this series ${list}. Only figure ${'ABCD'[opts.indexOf(ans)]} continues every change.` };
};
GEN.figodd = (r, level) => {
  const angles = r.shuffle(level === 'entry' ? [0, 90, 180, 270] : [0, 45, 90, 135, 180, 225, 270, 315]).slice(0, 4);
  const d = level === 'senior' ? r.int(1, 3) : 0, f = r.int(0, 1);
  const odd = r.int(0, 3);
  const figs = angles.map((a, i) => ({ k: 'flag', n: 0, r: a, f, d, m: -1, x: i === odd ? 1 : 0 }));
  return { q: 'Three of these figures are the same shape turned to different angles. Which figure is different?',
    options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: odd, fig: { opts: figs },
    ex: `Figure ${'ABCD'[odd]} is a mirror image of the others: turning a shape can never flip it over, so no rotation of the others matches it.` };
};

/* ------------------------------------------------------------------ api */
const LEVEL_KEYS = ['entry', 'mid', 'senior'];

/**
 * One question for a topic.
 * @param {string} topic
 * @param {string} level  entry | mid | senior
 * @param {() => number} [rng]
 */
function generate(topic, level, rng = newRng()) {
  const g = GEN[topic];
  if (!g) throw new Error('unknown topic ' + topic);
  let q, err;
  for (let i = 0; i < 8 && !q; i++) { try { q = g(tools(rng), LEVEL_KEYS.includes(level) ? level : 'mid'); } catch (e) { err = e; } }
  if (!q) throw err;
  return { q: q.q, options: q.options, correct: q.correct, ex: q.ex, skill: TOPIC_NAMES[topic], topic, ...(q.data ? { data: q.data } : {}), ...(q.fig ? { fig: q.fig } : {}), level: LEVEL_KEYS.includes(level) ? level : 'mid' };
}

/**
 * `count` questions spread as evenly as possible across `topics`, in topic
 * order, with no question text repeated.
 * @param {string[]} topics
 * @param {number} count
 * @param {string} level
 * @param {() => number} [rng]
 */
function buildSet(topics, count, level, rng = newRng()) {
  const t = tools(rng);
  const order = topics.length > count ? t.shuffle(topics).slice(0, count) : topics;
  const per = order.map((_, i) => Math.floor(count / order.length) + (i < count % order.length ? 1 : 0));
  const seen = new Set();
  const out = [];
  order.forEach((topic, i) => {
    for (let n = 0, tries = 0; n < per[i] && tries < per[i] * 25; tries++) {
      const q = generate(topic, level, rng);
      if (seen.has(q.q)) continue;
      seen.add(q.q); out.push(q); n++;
    }
  });
  return out;
}

module.exports = { QUANT_TOPICS, REASONING_TOPICS, VERBAL_TOPICS, ABSTRACT_TOPICS, TOPIC_NAMES, TIPS, generate, buildSet, rngFrom, newRng, _internal: { options, tools, num, GEN, SYLL, contradicts, fkey } };
