// @ts-check
// Numerical reasoning formats (see lib/aptitude/core.js for the contract).
//
// Every topic has several genuinely different ways of being asked, each with
// its own wording and a COMPUTED answer whose working is spelled out in `ex`.
// Tested in tests/aptitude-numerical.test.js, with independent solvers for a
// dozen formats.
'use strict';
const C = require('./core');
const { options, round2, num, money, pct, gcd, lcm, isSquare, isPrime, frac, list, PEOPLE } = C;

const ALL = C.ALL, MS = C.MID_UP, E = ['entry'], EM = ['entry', 'mid'], S = ['senior'];
/**
 * @param {string} id
 * @param {string[]} levels
 * @param {(r: import('./core').R, level: string) => any} gen
 * @param {boolean} [none]
 */
const F = (id, levels, gen, none = true) => ({ id, levels, gen, none });
/** Retry until fn returns something; bounded, so a bad draw throws and the registry retries. */
function until(/** @type {() => any} */ fn, tries = 2000) {
  for (let i = 0; i < tries; i++) { const v = fn(); if (v) return v; }
  throw new Error('no clean numbers');
}
const ratio = (/** @type {number} */ a, /** @type {number} */ b) => { const g = gcd(a, b) || 1; return `${a / g} : ${b / g}`; };
const unit = (/** @type {string} */ u) => (/** @type {number} */ n) => num(n) + ' ' + u;
const yrs = unit('years'), km = unit('km'), kmh = unit('km/h'), secs = unit('seconds'), litres = unit('litres');
const days = (/** @type {number} */ n) => num(n) + (n === 1 ? ' day' : ' days');
const hours = (/** @type {number} */ n) => num(n) + (n === 1 ? ' hour' : ' hours');
const minus = (/** @type {number} */ n) => num(n).replace('-', '−');
const two = (/** @type {import('./core').R} */ r) => r.shuffle(PEOPLE).slice(0, 3);
/** "6/36 = 1/6", or just "7/8" when it is already in lowest terms. */
const fr = (/** @type {number} */ n, /** @type {number} */ d) => { const f = frac(n, d); return f === `${n}/${d}` ? f : `${n}/${d} = ${f}`; };
/** "x" or "3x" */
const cx = (/** @type {number} */ a) => (a === 1 ? 'x' : a + 'x');

/* ============================================================ topics */
const TOPICS = [
  { key: 'percent', name: 'Percentages', d: 'Percent of, percentage change, successive and reverse changes', tip: 'Percentages: practise converting between fractions and percents (1/8 = 12.5%) and always check which value is the base.' },
  { key: 'profit', name: 'Profit, loss and discount', d: 'Cost and selling price, mark-up, discounts', tip: 'Profit and discount: work from cost price for profit % and from marked price for discount %; write both bases down before calculating.' },
  { key: 'ratio', name: 'Ratio and proportion', d: 'Sharing in a ratio, combining and changing ratios', tip: 'Ratios: add the parts first, find one part, then multiply; to combine A:B and B:C, make the B terms equal.' },
  { key: 'average', name: 'Averages', d: 'Mean, adding, removing or replacing a value', tip: 'Averages: think in totals (average x count); a new member changes the total, not just the average.' },
  { key: 'interest', name: 'Simple and compound interest', d: 'Interest, amount, rate and principal over time', tip: 'Interest: learn the two-year compound shortcut (2R + R x R/100 percent) and compare it with simple interest.' },
  { key: 'timework', name: 'Time and work', d: 'Working together, pipes and cisterns, wages', tip: 'Time and work: add the daily rates (1/a + 1/b), never the days; for pipes, subtract the emptying rate.' },
  { key: 'speed', name: 'Speed, time and distance', d: 'Trains, boats, average speed, meeting points', tip: 'Speed: convert km/h to m/s with x5/18, and for a round trip use 2xy/(x+y), not the simple mean.' },
  { key: 'numbers', name: 'Number system', d: 'LCM, HCF, remainders, divisibility, factors', tip: 'Number system: practise LCM/HCF by prime factors and learn the unit-digit cycles of 2, 3, 7 and 8.' },
  { key: 'ages', name: 'Problems on ages', d: 'Present, past and future ages', tip: 'Ages: let the younger age be x, write one equation per sentence and remember both people age equally.' },
  { key: 'data', name: 'Data interpretation', d: 'Tables, bar, line and pie charts, and caselets', tip: 'Data interpretation: read the title, labels and units first; estimate before you calculate to catch slips.' },
  { key: 'mixture', name: 'Mixtures and alligation', d: 'Mixing prices and strengths, dilution, replacement', tip: 'Mixtures: for two ingredients use alligation - the ratio is (dearer - mean) : (mean - cheaper); for dilution, the amount of the pure substance stays the same.' },
  { key: 'probability', name: 'Probability', d: 'Dice, coins, cards, drawing from a bag', tip: 'Probability: count the equally likely outcomes first, then the favourable ones; for "at least one", work out 1 - P(none).' },
  { key: 'mensuration', name: 'Area and volume', d: 'Rectangles, circles, triangles, cuboids and cylinders', tip: 'Area and volume: write the formula before the numbers, keep the units the same, and remember area scales with the square of the length.' },
  { key: 'simplify', name: 'Quick arithmetic', d: 'BODMAS, approximation, fractions, decimals, squares and roots', tip: 'Quick arithmetic: learn squares to 30 and fraction-percent equivalents, apply BODMAS strictly, and round to friendly numbers when an approximate answer is asked.' },
];

/* =========================================================== percent */
const percent = [
  F('of', EM, (r) => {
    const P = r.pick([5, 10, 15, 20, 25, 30, 40, 60, 75]), N = 20 * r.int(3, 60), ans = P * N / 100;
    const q = r.pick([
      `What is ${P}% of ${num(N)}?`,
      `A survey of ${num(N)} customers found that ${P}% were repeat buyers. How many customers were repeat buyers?`,
      `${P}% of the ${num(N)} seats at a conference are reserved for speakers. How many seats are reserved?`,
    ]);
    return { q, ...options(r, ans, [N * P / 10, N - ans, ans * 2], num, { min: 1 }),
      ex: `${P}% of ${num(N)} = ${num(N)} × ${P} ÷ 100 = ${num(ans)}.` };
  }),
  F('left', EM, (r) => {
    const P = r.pick([10, 15, 20, 25, 30, 35, 40, 45, 55, 60, 65, 70, 75, 80, 85]), X = 20 * r.int(3, 40), done = X * P / 100, ans = X - done;
    const c = r.pick([
      { q: `A project is estimated at ${X} hours of work. After the first week, ${P}% of it is complete. How many hours of work are left?`, show: unit('hours'), s: num },
      { q: `A warehouse holds ${num(X)} cartons. ${P}% of them are shipped on Monday. How many cartons remain?`, show: unit('cartons'), s: num },
      { q: `A team has a budget of ${money(X * 100)} and has spent ${P}% of it. How much is left?`, show: (/** @type {number} */ n) => money(n * 100), s: (/** @type {number} */ n) => money(n * 100) },
    ]);
    return { q: c.q, ...options(r, ans, [done, X - P, ans + P], c.show, { min: 1 }),
      ex: `${P}% of ${c.s(X)} is ${c.s(done)}, so ${c.s(X)} − ${c.s(done)} = ${c.show(ans)} are left.` };
  }),
  F('what', ALL, (r) => until(() => {
    const B = r.pick([40, 50, 80, 120, 150, 160, 200, 240, 250, 300, 400, 500, 600, 800]), P = r.pick([10, 15, 20, 25, 30, 40, 60, 75, 80, 90]);
    if ((B * P) % 100) return null;
    const A = B * P / 100;
    const q = r.pick([
      `In a team of ${B} employees, ${A} work remotely. What percentage of the team works remotely?`,
      `${A} of the ${B} invoices sent last month were paid late. What percentage were paid late?`,
      `A batch of ${B} parts was inspected and ${A} were rejected. What percentage of the batch was rejected?`,
    ]);
    return { q, ...options(r, P, [100 - P, A, round2(A / B * 10)], pct, { min: 1, step: 5 }), ex: `${A} ÷ ${B} × 100 = ${P}%.` };
  })),
  F('change', MS, (r) => {
    const A = 20 * r.int(3, 40), p = r.pick([5, 10, 15, 20, 25, 30, 40, 50, 60]), up = r.chance(0.5);
    const B = up ? A + A * p / 100 : A - A * p / 100;
    const money2 = r.chance(0.6);
    const sh = money2 ? (/** @type {number} */ n) => money(n * 100) : num;
    const q = money2
      ? `Monthly sales ${up ? 'rose' : 'fell'} from ${sh(A)} to ${sh(B)}. What is the percentage ${up ? 'increase' : 'decrease'}?`
      : `Daily visitors to a website ${up ? 'grew' : 'dropped'} from ${sh(A)} to ${sh(B)}. By what percentage did they ${up ? 'grow' : 'drop'}?`;
    return { q, ...options(r, p, [round2(Math.abs(B - A) / B * 100), p + 5, p * 2], pct, { min: 1, step: 5 }),
      ex: `Change = ${sh(Math.abs(B - A))}. As a share of the starting value: ${sh(Math.abs(B - A))} ÷ ${sh(A)} × 100 = ${p}%. (The base is always the starting value.)` };
  }),
  F('successive', MS, (r) => {
    const a = r.pick([10, 20, 25, 30, 40, 50]), b = r.pick([10, 20, 25, 30, 40, 50]);
    const net = a - b - a * b / 100;
    const show = (/** @type {number} */ x) => x === 0 ? 'No change' : x > 0 ? `${pct(x)} increase` : `${pct(-x)} decrease`;
    const q = r.pick([
      `The price of a laptop is increased by ${a}% and then the new price is reduced by ${b}%. What is the overall change in price?`,
      `A company's headcount grew by ${a}% last year and then fell by ${b}% this year. What is the overall change in headcount over the two years?`,
      `A share price rises ${a}% on Monday and falls ${b}% on Tuesday. What is the net change over the two days?`,
    ]);
    return { q, ...options(r, net, [a - b, -(a * b / 100), net + 2 * (net >= 0 ? 1 : -1) * 5], show, { step: 2.5 }),
      ex: `Net change = ${a} − ${b} − (${a} × ${b}) ÷ 100 = ${minus(net)}%: overall, ${show(net).toLowerCase()}.` };
  }),
  F('reverse', MS, (r) => {
    const up = r.chance(0.5), p = r.pick(up ? [10, 20, 25, 40, 50, 60] : [10, 20, 25, 40, 50]);
    const O = 100 * r.int(20, 400), X = O * (100 + (up ? p : -p)) / 100;
    const what = r.pick(['the monthly rent of an office', 'the price of a printer', 'a monthly salary', 'the annual software licence fee']);
    const word = up ? 'rise' : 'cut';
    return { q: `After a ${p}% ${word}, ${what} is now ${money(X)}. What was it before the ${word}?`,
      ...options(r, O, [up ? X - X * p / 100 : X + X * p / 100, up ? X * (100 - p) / 100 - 100 : X * (100 + p) / 100 + 100, O + 1000], money, { min: 1, step: 500 }),
      ex: `The new value is ${100 + (up ? p : -p)}% of the old one: old × ${num((100 + (up ? p : -p)) / 100)} = ${money(X)}, so old = ${money(X)} ÷ ${num((100 + (up ? p : -p)) / 100)} = ${money(O)}. (Taking ${p}% of the new value uses the wrong base.)` };
  }),
  F('moreless', MS, (r) => {
    const more = r.chance(0.5), p = r.pick(more ? [20, 25, 50, 60, 100, 150, 300] : [10, 20, 25, 40, 50, 60, 75, 80]);
    const [X, Y] = two(r);
    const base = more ? 100 + p : 100 - p, ans = round2(p / base * 100);
    const q = more
      ? `${X}'s salary is ${p}% more than ${Y}'s. By what percentage is ${Y}'s salary less than ${X}'s?`
      : `${X}'s salary is ${p}% less than ${Y}'s. By what percentage is ${Y}'s salary more than ${X}'s?`;
    return { q, ...options(r, ans, [p, Math.abs(100 - p), round2(ans + 5)], pct, { min: 1, step: 5 }),
      ex: `Take ${Y}'s salary as 100. Then ${X}'s is ${base}. The difference, ${p}, as a share of ${X}'s ${base}: ${p} ÷ ${base} × 100 = ${pct(ans)}. (The base changes, so the answer is not ${p}%.)` };
  }),
  F('rest', MS, (r) => until(() => {
    const p = r.pick([10, 20, 25, 30, 40, 50]), q = r.pick([10, 20, 25, 30, 40, 50]), I = 1000 * r.int(12, 90);
    const Sv = I * (100 - p) * (100 - q) / 10000;
    if (!Number.isInteger(Sv)) return null;
    const [X] = two(r);
    const A = r.pick(['rent', 'a loan instalment', 'school fees']), B = r.pick(['household expenses', 'groceries', 'travel']);
    return { q: `${X} spends ${p}% of a monthly income on ${A} and ${q}% of the remainder on ${B}, and saves the remaining ${money(Sv)}. What is ${X}'s monthly income?`,
      ...options(r, I, [p + q < 100 ? round2(Sv * 100 / (100 - p - q)) : I + 2000, round2(Sv * 100 / (100 - p)), round2(Sv * 100 / (100 - q))], money, { min: 1, step: 1000 }),
      ex: `After ${A}, ${100 - p}% of the income is left; after ${B}, ${100 - q}% of that. So income × ${num((100 - p) / 100)} × ${num((100 - q) / 100)} = ${money(Sv)}, and income = ${money(Sv)} ÷ ${num((100 - p) * (100 - q) / 10000)} = ${money(I)}.` };
  })),
  F('passmark', MS, (r, level) => until(() => {
    const T = r.pick([200, 250, 300, 400, 500, 600, 750, 800]);
    const [X, Y] = two(r);
    if (level === 'senior' && r.chance(0.5)) {
      const a = r.pick([20, 25, 30, 32, 36]), b = a + r.pick([8, 10, 12, 15, 20]);
      if ((a * T) % 100 || (b * T) % 100) return null;
      const x = r.int(5, 40), pass = a * T / 100 + x, y = b * T / 100 - pass;
      if (y < 3) return null;
      return { q: `${X} scored ${a}% of the maximum marks in an exam and failed by ${x} marks. ${Y} scored ${b}% and got ${y} marks more than the pass mark. What are the maximum marks?`,
        ...options(r, T, [round2((x + y) * 100 / b), round2((y - x) * 100 / (b - a)) || T + 50, T / 2], num, { min: 1, step: 50 }),
        ex: `The gap between ${a}% and ${b}% of the maximum is ${x} + ${y} = ${x + y} marks. So ${b - a}% of the maximum = ${x + y}, and the maximum = ${x + y} × 100 ÷ ${b - a} = ${T}.` };
    }
    const p = r.pick([30, 33, 35, 36, 40, 45, 50]);
    if ((T * p) % 100) return null;
    const pass = T * p / 100, M = r.int(5, 30), N = pass - M;
    if (N < 10) return null;
    return { q: `To pass an exam a candidate needs ${p}% of the maximum marks. ${X} scored ${N} marks and failed by ${M} marks. What are the maximum marks?`,
      ...options(r, T, [round2(N * 100 / p), round2((N - M) * 100 / p), pass], num, { min: 1, step: 50 }),
      ex: `The pass mark is ${N} + ${M} = ${pass}, which is ${p}% of the maximum. Maximum = ${pass} × 100 ÷ ${p} = ${T}.` };
  })),
  F('growth', MS, (r, level) => {
    const up = r.chance(0.7), p = up ? r.pick([5, 10, 20]) : r.pick([10, 20]);
    const n = level === 'senior' && p === 10 && r.chance(0.5) ? 3 : 2;
    const P = 10000 * r.int(2, 30), f = (100 + (up ? p : -p)) / 100;
    const ans = Math.round(P * Math.pow(f, n));
    const q = up
      ? r.pick([`A town has a population of ${num(P)}, growing by ${p}% a year. What will the population be after ${n} years?`,
        `An app has ${num(P)} users, and the number grows by ${p}% each year. How many users will it have after ${n} years?`])
      : `A delivery van worth ${money(P)} loses ${p}% of its value each year. What will it be worth after ${n} years?`;
    const sh = up && !/van/.test(q) ? num : money;
    return { q, ...options(r, ans, [P * (1 + (up ? 1 : -1) * n * p / 100), Math.round(P * Math.pow(f, n - 1)), Math.round(ans + P * p / 100)], sh, { min: 1 }),
      ex: `Each year multiplies the value by ${num(f)}: ${num(P)} × ${num(f)}${n === 3 ? '³' : '²'} = ${num(ans)}. (Adding ${n} × ${p}% = ${n * p}% would ignore the change on the change.)` };
  }),
  F('points', MS, (r) => until(() => {
    const a = r.pick([4, 5, 6, 8, 10, 12, 15, 20, 25, 40]), b = a + r.int(1, 10);
    if (((b - a) * 100) % a) return null;
    const ans = (b - a) * 100 / a;
    const ctx = r.pick([`A bank's home-loan interest rate rose from ${a}% to ${b}%.`, `A brand's market share grew from ${a}% to ${b}%.`, `The office's staff turnover rate went up from ${a}% to ${b}%.`]);
    return { q: `${ctx} By what percentage did the rate itself increase (not by how many percentage points)?`,
      ...options(r, ans, [b - a, round2((b - a) * 100 / b), ans / 2], pct, { min: 0.5, step: 5 }),
      ex: `The rise is ${b - a} percentage points. As a share of the starting ${a}%: ${b - a} ÷ ${a} × 100 = ${pct(ans)}.` };
  })),
];

/* ============================================================ profit */
const plShow = (/** @type {number} */ x) => x === 0 ? 'No profit, no loss' : x > 0 ? `${pct(x)} profit` : `${pct(-x)} loss`;
const profit = [
  F('sp', EM, (r) => until(() => {
    const CP = 50 * r.int(4, 60), p = r.pick([5, 10, 12, 15, 20, 25, 30, 40]);
    if ((CP * p) % 100) return null;
    const SP = CP + CP * p / 100;
    const item = r.pick(['a printer', 'a used laptop', 'an office chair', 'a smartwatch']);
    return { q: `A shopkeeper buys ${item} for ${money(CP)} and sells it at a ${p}% profit. What is the selling price?`,
      ...options(r, SP, [CP + p, CP * p / 100, CP - CP * p / 100], money, { min: 1 }),
      ex: `Profit = ${p}% of ${money(CP)} = ${money(CP * p / 100)}, so the selling price is ${money(CP)} + ${money(CP * p / 100)} = ${money(SP)}.` };
  })),
  F('profit-pct', EM, (r) => until(() => {
    const CP = 50 * r.int(4, 60), p = r.pick([5, 10, 12, 15, 20, 25, 30, 40]), loss = r.chance(0.35);
    if ((CP * p) % 100) return null;
    const SP = CP + (loss ? -1 : 1) * CP * p / 100, s = loss ? -p : p;
    return { q: `An item bought for ${money(CP)} is sold for ${money(SP)}. What is the profit or loss percentage?`,
      ...options(r, s, [round2((SP - CP) / SP * 100), -s, s + (loss ? -5 : 5), s * 2], plShow, { step: 5 }),
      ex: `${loss ? 'Loss' : 'Profit'} = ${money(Math.abs(SP - CP))}. It is a percentage of the cost: ${money(Math.abs(SP - CP))} ÷ ${money(CP)} × 100 = ${p}% ${loss ? 'loss' : 'profit'}.` };
  })),
  F('discount', EM, (r) => {
    const MP = 100 * r.int(5, 80), d = r.pick([5, 10, 15, 20, 25, 30, 40]), SP = MP - MP * d / 100;
    const item = r.pick(['A jacket', 'A pair of running shoes', 'A desk lamp', 'A cricket bat']);
    return { q: `${item} is marked at ${money(MP)} and sold at a ${d}% discount. How much does the customer pay?`,
      ...options(r, SP, [MP - d, MP * d / 100, MP + MP * d / 100], money, { min: 1 }),
      ex: `Discount = ${d}% of ${money(MP)} = ${money(MP * d / 100)}; the customer pays ${money(MP)} − ${money(MP * d / 100)} = ${money(SP)}.` };
  }),
  F('markup', MS, (r) => until(() => {
    const m = r.pick([20, 25, 30, 40, 50, 60, 80]), d = r.pick([10, 20, 25, 40]);
    const res = round2((1 + m / 100) * (1 - d / 100) * 100 - 100);
    if (Math.round(res * 10) !== res * 10) return null;
    return { q: `A ${r.pick(['retailer', 'furniture store', 'phone shop', 'sports store'])} marks goods ${m}% above cost price and then offers a ${d}% discount on the marked price. What is the profit or loss?`,
      ...options(r, res, [m - d, m + d, round2(m - d - m * d / 100 + 2 * d / 5)], plShow, { step: 2.5 }),
      ex: `Take cost = 100. Marked price = ${100 + m}; after ${d}% off, the selling price = ${num((100 + m) * (1 - d / 100))}. So the result is ${plShow(res).toLowerCase()} on cost.` };
  })),
  F('cost-back', MS, (r) => until(() => {
    const CP = 100 * r.int(5, 120), loss = r.chance(0.5), l = r.pick([5, 10, 12, 15, 20, 25, 30]);
    const SP = CP * (100 + (loss ? -l : l)) / 100;
    if (!Number.isInteger(SP)) return null;
    const item = r.pick(['A used bike', 'A batch of T-shirts', 'An old projector', 'A sofa']);
    return { q: `${item} was sold for ${money(SP)} at a ${loss ? 'loss' : 'profit'} of ${l}%. What was the cost price?`,
      ...options(r, CP, [loss ? SP + SP * l / 100 : SP - SP * l / 100, loss ? SP - SP * l / 100 : SP + SP * l / 100, CP + 100 * r.pick([1, 2])], money, { min: 1, step: 100 }),
      ex: `The selling price is ${100 + (loss ? -l : l)}% of the cost, so cost = ${money(SP)} × 100 ÷ ${100 + (loss ? -l : l)} = ${money(CP)}. (${l}% of the selling price is the wrong base.)` };
  })),
  F('two-discounts', MS, (r) => {
    const a = r.pick([10, 15, 20, 25, 30, 40, 50]), b = r.pick([5, 10, 15, 20, 25, 30]);
    const ans = round2(a + b - a * b / 100);
    return { q: `A sale offers ${a}% off the marked price, followed by a further ${b}% off at the counter. What single discount is this equivalent to?`,
      ...options(r, ans, [a + b, round2((a + b) / 2 + 10), round2(a + b - a * b / 50)], pct, { min: 1, step: 2.5 }),
      ex: `On ₹100: after ${a}% off it is ₹${100 - a}; a further ${b}% off leaves ₹${num((100 - a) * (100 - b) / 100)}. The total discount is ${a} + ${b} − ${a} × ${b} ÷ 100 = ${pct(ans)}, not ${a + b}%.` };
  }),
  F('articles', MS, (r) => until(() => {
    const Sn = r.int(8, 25), loss = r.chance(0.4), g = r.pick([10, 20, 25, 50]);
    const Cn = Sn * (100 + (loss ? -g : g)) / 100;
    if (!Number.isInteger(Cn) || Cn === Sn) return null;
    const s = round2((Cn - Sn) / Sn * 100);
    const thing = r.pick(['notebooks', 'pens', 'mugs', 'caps']);
    return { q: `The cost price of ${Cn} ${thing} equals the selling price of ${Sn} ${thing}. What is the profit or loss percentage?`,
      ...options(r, s, [round2((Cn - Sn) / Cn * 100), -s, Cn - Sn], plShow, { step: 5 }),
      ex: `Let one item cost ₹1. ${Sn} items then sell for ₹${Cn}, so each sells for ₹${Cn}/${Sn}. ${s > 0 ? 'Profit' : 'Loss'} on ${Sn} items = ${Math.abs(Cn - Sn)} on a cost of ${Sn}: ${Math.abs(Cn - Sn)} ÷ ${Sn} × 100 = ${pct(Math.abs(s))} ${s > 0 ? 'profit' : 'loss'}.` };
  })),
  F('false-weight', S, (r) => {
    const w = r.pick([800, 750, 900, 875, 950, 960, 980, 940, 920, 850, 500, 600]), ans = round2((1000 - w) / w * 100), item = r.pick(['rice', 'sugar', 'dal', 'flour', 'tea']);
    return { q: r.pick([`A shopkeeper claims to sell ${item} at cost price but uses a weight of ${w} g in place of 1 kg. What is the shopkeeper's actual gain percentage?`,
      `A dishonest trader sells ${item} at cost price but gives only ${w} g for every kilogram. What is the trader's gain percentage?`]),
      ...options(r, ans, [(1000 - w) / 10, round2((1000 - w) / 10 * 2), 0], pct, { min: 0.5, step: 2.5 }),
      ex: `For every ${w} g given, the shopkeeper is paid for 1,000 g: a gain of ${1000 - w} g on ${w} g actually sold. Gain = ${1000 - w} ÷ ${w} × 100 = ${pct(ans)}.` };
  }),
  F('mark-up-for', S, (r) => until(() => {
    const CP = 100 * r.int(4, 60), p = r.pick([10, 20, 25, 50]), d = r.pick([10, 20, 25, 40]);
    const MP = CP * (100 + p) / (100 - d);
    if (!Number.isInteger(MP)) return null;
    return { q: `An item costs a shop ${money(CP)}. The shop wants a ${p}% profit even after giving a ${d}% discount. At what price must the item be marked?`,
      ...options(r, MP, [CP * (100 + p + d) / 100, round2(CP * (100 + p) * (100 + d) / 10000), CP * (100 + p) / 100], money, { min: 1, step: 50 }),
      ex: `Selling price = ${money(CP)} × ${100 + p}% = ${money(CP * (100 + p) / 100)}. This is ${100 - d}% of the marked price, so marked price = ${money(CP * (100 + p) / 100)} × 100 ÷ ${100 - d} = ${money(MP)}.` };
  })),
];

/* ============================================================= ratio */
const ratioF = [
  F('share-two', EM, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(1, 9), b = r.int(1, 9);
    if (a === b || gcd(a, b) !== 1) return null;
    const k = 50 * r.int(2, 40), T = (a + b) * k;
    return { q: `${money(T)} is shared between ${X} and ${Y} in the ratio ${a} : ${b}. What is ${Y}'s share?`,
      ...options(r, b * k, [a * k, T / 2, b * k + k], money, { min: 1 }),
      ex: `There are ${a} + ${b} = ${a + b} parts, each worth ${money(T)} ÷ ${a + b} = ${money(k)}. ${Y} gets ${b} × ${money(k)} = ${money(b * k)}.` };
  })),
  F('share-three', MS, (r) => until(() => {
    const [X, Y, Z] = two(r);
    const a = r.int(1, 7), b = r.int(1, 7), c = r.int(1, 7);
    if (new Set([a, b, c]).size < 3) return null;
    const k = 100 * r.int(1, 20), T = (a + b + c) * k;
    return { q: `A bonus pool of ${money(T)} is split among ${X}, ${Y} and ${Z} in the ratio ${a} : ${b} : ${c}. How much does ${Z} receive?`,
      ...options(r, c * k, [a * k, b * k, T / 3], money, { min: 1 }),
      ex: `${a} + ${b} + ${c} = ${a + b + c} parts of ${money(k)} each, so ${Z} receives ${c} × ${money(k)} = ${money(c * k)}.` };
  })),
  F('combine', MS, (r) => until(() => {
    const a = r.int(1, 7), b = r.int(2, 9), c = r.int(1, 7), d = r.int(2, 9);
    if (gcd(a, b) !== 1 || gcd(c, d) !== 1 || a === b || c === d) return null;
    const ans = ratio(a * c, b * d);
    const wrong = [ratio(a, d), ratio(a * d, b * c), ratio(c, b), ratio(a + c, b + d)].filter(w => w !== ans);
    if (new Set(wrong).size < 3) return null;
    return { q: `If A : B = ${a} : ${b} and B : C = ${c} : ${d}, what is A : C?`, ...options(r, ans, wrong, String),
      ex: `A/C = (A/B) × (B/C) = (${a}/${b}) × (${c}/${d}) = ${a * c}/${b * d}, so A : C = ${ans}.` };
  })),
  F('from-share', EM, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(1, 9), b = r.int(1, 9);
    if (a === b || gcd(a, b) !== 1) return null;
    const k = 500 * r.int(1, 20), A = a * k, T = (a + b) * k;
    return { q: `${X} and ${Y} split the profit of a joint venture in the ratio ${a} : ${b}. ${X} receives ${money(A)}. What is the total profit?`,
      ...options(r, T, [b * k, A * 2, T + k], money, { min: 1 }),
      ex: `${X}'s ${a} part${a > 1 ? 's are' : ' is'} worth ${money(A)}, so one part is ${money(k)}. The total is ${a + b} parts: ${a + b} × ${money(k)} = ${money(T)}.` };
  })),
  F('difference', ALL, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(1, 8), b = r.int(2, 9);
    if (a >= b || gcd(a, b) !== 1) return null;
    const k = 1000 * r.int(2, 15), D = (b - a) * k, askBig = r.chance(0.5);
    const ans = askBig ? b * k : a * k;
    return { q: `The monthly salaries of ${X} and ${Y} are in the ratio ${a} : ${b}, and ${Y} earns ${money(D)} more than ${X}. What is ${askBig ? Y : X}'s salary?`,
      ...options(r, ans, [askBig ? a * k : b * k, D * (askBig ? b : a), ans + k], money, { min: 1, step: 1000 }),
      ex: `The difference is ${b} − ${a} = ${b - a} part${b - a > 1 ? 's' : ''}, worth ${money(D)}, so one part is ${money(k)}. ${askBig ? Y : X} has ${askBig ? b : a} parts: ${money(ans)}.` };
  })),
  F('unitary', E, (r) => {
    const n1 = r.int(3, 12), up = 5 * r.int(4, 60);
    let n2 = r.int(2, 20); if (n2 === n1) n2 += 3;
    const item = r.pick(['printer cartridges', 'kilograms of rice', 'metres of network cable', 'office chairs']);
    return { q: `If ${n1} ${item} cost ${money(n1 * up)}, how much do ${n2} ${item} cost?`,
      ...options(r, n2 * up, [n1 * up + (n2 - n1), round2(n1 * up * n1 / n2), n2 * up + up], money, { min: 1 }),
      ex: `One costs ${money(n1 * up)} ÷ ${n1} = ${money(up)}, so ${n2} cost ${n2} × ${money(up)} = ${money(n2 * up)}.` };
  }),
  F('fourth', MS, (r, level) => until(() => {
    if (level === 'senior' && r.chance(0.4)) {
      const a = r.int(2, 9), m = r.int(2, 5), b = a * m, c = b * m;
      return { q: `What is the third proportional to ${a} and ${b}?`, ...options(r, c, [b + (b - a), a * b, b * b], num, { min: 1 }),
        ex: `The third proportional x satisfies ${a} : ${b} = ${b} : x, so x = ${b}² ÷ ${a} = ${c}.` };
    }
    const a = r.int(2, 12), b = r.int(3, 20), c = r.int(3, 30);
    if ((b * c) % a || a === b || b === c) return null;
    const ans = b * c / a;
    return { q: `What is the fourth proportional to ${a}, ${b} and ${c}?`, ...options(r, ans, [round2(a * c / b), round2(a * b / c), c + b - a], num, { min: 1 }),
      ex: `The fourth proportional x satisfies ${a} : ${b} = ${c} : x, so x = ${b} × ${c} ÷ ${a} = ${num(ans)}.` };
  })),
  F('changed', S, (r) => until(() => {
    const a = r.int(1, 7), b = r.int(2, 9);
    if (gcd(a, b) !== 1 || a === b) return null;
    const k = r.int(2, 9), c = r.int(2, 12);
    const g = gcd(a * k + c, b * k), p = (a * k + c) / g, q = b * k / g;
    if (p > 30 || q > 30) return null;
    return { q: `In a training batch, the ratio of men to women is ${a} : ${b}. After ${c} more men join, the ratio becomes ${p} : ${q}. How many women are in the batch?`,
      ...options(r, b * k, [a * k, (a + b) * k, b * k + b], num, { min: 1 }),
      ex: `Let there be ${cx(a)} men and ${cx(b)} women. Then (${cx(a)} + ${c}) : ${cx(b)} = ${p} : ${q}, so ${q}(${cx(a)} + ${c}) = ${p} × ${cx(b)}, i.e. ${cx(q * a)} + ${q * c} = ${cx(p * b)} and x = ${k}. Women = ${b} × ${k} = ${b * k}.` };
  })),
  F('increment', S, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(1, 6), b = r.int(2, 9);
    if (gcd(a, b) !== 1 || a >= b) return null;
    const k = 1000 * r.int(2, 8), I = 1000 * r.int(1, 10);
    const g = gcd(a * k + I, b * k + I), c = (a * k + I) / g, d = (b * k + I) / g;
    if (c > 25 || d > 25) return null;
    return { q: `The salaries of ${X} and ${Y} are in the ratio ${a} : ${b}. If each gets a raise of ${money(I)}, the ratio becomes ${c} : ${d}. What is ${X}'s salary before the raise?`,
      ...options(r, a * k, [b * k, a * k + I, c * 1000], money, { min: 1, step: 1000 }),
      ex: `Let the salaries be ${cx(a)} and ${cx(b)}. Then ${d}(${cx(a)} + ${I}) = ${c}(${cx(b)} + ${I}), so ${cx(d * a)} + ${d * I} = ${cx(c * b)} + ${c * I}, giving ${cx(c * b - d * a)} = ${d * I - c * I} and x = ${num(k)}. ${X}'s salary = ${a} × ${num(k)} = ${money(a * k)}.` };
  })),
];

/* =========================================================== average */
const average = [
  F('mean', E, (r) => {
    const vals = Array.from({ length: 4 }, () => r.int(20, 90));
    const s4 = vals.reduce((x, y) => x + y, 0);
    let last = r.int(20, 90); while ((s4 + last) % 5) last++;
    vals.push(last);
    const avg = (s4 + last) / 5;
    const ctx = r.pick([['A salesperson closed', 'deals in five consecutive weeks', 'per week'], ['A help desk answered', 'calls on five consecutive days', 'per day'], ['A machine produced', 'units in five shifts', 'per shift']]);
    return { q: `${ctx[0]} ${vals.join(', ')} ${ctx[1]}. What is the average ${ctx[2]}?`,
      ...options(r, avg, [round2((s4 + last) / 4), [...vals].sort((x, y) => x - y)[2], avg + 3], num, { min: 1 }),
      ex: `Total = ${s4 + last}; ${s4 + last} ÷ 5 = ${avg}.` };
  }),
  F('sequence', EM, (r) => {
    const v = r.pick(['natural', 'odd', 'even', 'mult']);
    if (v === 'natural') {
      const n = r.int(10, 99), ans = (n + 1) / 2;
      return { q: `What is the average of the first ${n} natural numbers?`, ...options(r, ans, [n / 2, (n - 1) / 2, n], num, { min: 0.5, step: 1 }),
        ex: `The numbers 1 to ${n} are evenly spaced, so the average is (first + last) ÷ 2 = (1 + ${n}) ÷ 2 = ${num(ans)}.` };
    }
    if (v === 'odd' || v === 'even') {
      const n = r.int(8, 60), ans = v === 'odd' ? n : n + 1;
      return { q: `What is the average of the first ${n} ${v} numbers${v === 'even' ? ' (2, 4, 6, …)' : ' (1, 3, 5, …)'}?`,
        ...options(r, ans, v === 'odd' ? [n + 1, n / 2, 2 * n] : [n, n + 2, 2 * n], num, { min: 1 }),
        ex: `The last of them is ${v === 'odd' ? 2 * n - 1 : 2 * n}; the average of an evenly spaced list is (first + last) ÷ 2 = (${v === 'odd' ? 1 : 2} + ${v === 'odd' ? 2 * n - 1 : 2 * n}) ÷ 2 = ${ans}.` };
    }
    const k = r.int(3, 13), m = r.int(8, 30), ans = k * (m + 1) / 2;
    return { q: `What is the average of all the multiples of ${k} from ${k} to ${k * m}?`, ...options(r, ans, [k * m / 2, k * (m - 1) / 2, k * m], num, { min: 1 }),
      ex: `They are evenly spaced, so the average is (${k} + ${k * m}) ÷ 2 = ${num(ans)}.` };
  }),
  F('consecutive', ALL, (r) => {
    const kind = r.pick(['whole', 'even', 'odd']), s = kind === 'whole' ? 1 : 2, n = r.pick([5, 7, 9]);
    let A = r.int(15, 80); if (kind === 'even' && A % 2) A++; if (kind === 'odd' && A % 2 === 0) A++;
    const big = r.chance(0.5), half = s * (n - 1) / 2, ans = big ? A + half : A - half;
    return { q: `The average of ${n} consecutive ${kind} numbers is ${A}. What is the ${big ? 'largest' : 'smallest'} of them?`,
      ...options(r, ans, [big ? A + s * (n - 1) : A - s * (n - 1), big ? A + (n - 1) / 2 + (s === 1 ? 1 : 0) : A - (n - 1) / 2 - (s === 1 ? 1 : 0), big ? A + s * n : A - s * n], num, { min: 1 }),
      ex: `With an odd count, the average is the middle number, ${A}. There are ${(n - 1) / 2} numbers on each side, ${s} apart, so the ${big ? 'largest' : 'smallest'} is ${A} ${big ? '+' : '−'} ${(n - 1) / 2} × ${s} = ${ans}.` };
  }),
  F('new-member', MS, (r) => {
    const n = r.int(5, 12), A = r.int(22, 45), dlt = r.int(1, 3), B = A + dlt, X = A + (n + 1) * dlt;
    return { q: `The average age of ${n} team members is ${A} years. When one more person joins, the average becomes ${B} years. How old is the new member?`,
      ...options(r, X, [B, A + n * dlt, X + dlt], yrs, { min: 1 }),
      ex: `Total before = ${n} × ${A} = ${n * A}. Total after = ${n + 1} × ${B} = ${(n + 1) * B}. The new member is ${(n + 1) * B} − ${n * A} = ${X} years old.` };
  }),
  F('replace', MS, (r) => {
    const n = r.int(6, 12), d = r.pick([0.5, 1, 1.5, 2, 2.5]), W = r.int(50, 75), ans = W + n * d;
    return { q: `The average weight of ${n} people rises by ${num(d)} kg when one of them, weighing ${W} kg, is replaced by a new person. What does the new person weigh?`,
      ...options(r, ans, [W + d, W - n * d, W + (n - 1) * d], unit('kg'), { min: 1, step: 1.5 }),
      ex: `The total rises by ${n} × ${num(d)} = ${num(n * d)} kg, so the new person weighs ${W} + ${num(n * d)} = ${num(ans)} kg.` };
  }),
  F('target', MS, (r) => {
    const n = r.int(5, 20), A = r.int(25, 60), B = A + r.int(1, 4), ans = (n + 1) * B - n * A;
    return { q: `A batter has an average of ${A} runs over ${n} innings. How many runs must the batter score in the next innings to raise the average to ${B}?`,
      ...options(r, ans, [B, B + (B - A), n * (B - A)], num, { min: 1 }),
      ex: `Runs so far = ${n} × ${A} = ${n * A}. For an average of ${B} over ${n + 1} innings the total must be ${n + 1} × ${B} = ${(n + 1) * B}. Needed: ${(n + 1) * B} − ${n * A} = ${ans}.` };
  }),
  F('removed', MS, (r) => until(() => {
    const n = r.int(5, 12), B = r.int(20, 80), x = r.int(5, 150), tot = (n - 1) * B + x;
    if (tot % n) return null;
    const A = tot / n;
    if (A === B) return null;
    return { q: `The average of ${n} numbers is ${A}. When one number is removed, the average of the rest is ${B}. What number was removed?`,
      ...options(r, x, [Math.abs(A - B), Math.abs(n * (A - B)), x + n], num, { min: 1 }),
      ex: `Total of ${n} = ${n} × ${A} = ${n * A}; total of the other ${n - 1} = ${n - 1} × ${B} = ${(n - 1) * B}. Removed number = ${n * A} − ${(n - 1) * B} = ${x}.` };
  })),
  F('combined', MS, (r) => until(() => {
    const n1 = r.int(10, 40), n2 = r.int(10, 40), A1 = r.int(40, 90), A2 = r.int(40, 90);
    if (A1 === A2 || n1 === n2 || (n1 * A1 + n2 * A2) % (n1 + n2)) return null;
    const ans = (n1 * A1 + n2 * A2) / (n1 + n2);
    if ((A1 + A2) / 2 === ans) return null;
    return { q: `One batch of ${n1} trainees averaged ${A1} marks in a test and another batch of ${n2} averaged ${A2}. What is the average of all ${n1 + n2} trainees together?`,
      ...options(r, ans, [(A1 + A2) / 2, ans + 2, Math.round((A1 * n2 + A2 * n1) / (n1 + n2))], num, { min: 1 }),
      ex: `Totals: ${n1} × ${A1} = ${n1 * A1} and ${n2} × ${A2} = ${n2 * A2}. Combined: ${n1 * A1 + n2 * A2} ÷ ${n1 + n2} = ${ans}. (The simple mean of the two averages ignores the different batch sizes.)` };
  })),
];

/* ========================================================== interest */
const interest = [
  F('simple', EM, (r) => {
    const P = 1000 * r.int(2, 50), R = r.pick([4, 5, 6, 8, 10, 12]), T = r.int(2, 5), SI = P * R * T / 100;
    return { q: `What is the simple interest on ${money(P)} at ${R}% per year for ${T} years?`,
      ...options(r, SI, [P * R / 100, P + SI, SI * 2], money, { min: 1 }),
      ex: `SI = P × R × T ÷ 100 = ${money(P)} × ${R} × ${T} ÷ 100 = ${money(SI)}.` };
  }),
  F('amount', EM, (r) => {
    const P = 1000 * r.int(2, 50), R = r.pick([4, 5, 6, 8, 10, 12]), T = r.int(2, 5), SI = P * R * T / 100;
    return { q: `${money(P)} is invested at ${R}% simple interest per year. What is the total amount after ${T} years?`,
      ...options(r, P + SI, [SI, P + P * R / 100, P + 2 * SI], money, { min: 1 }),
      ex: `Interest = ${money(P)} × ${R} × ${T} ÷ 100 = ${money(SI)}, so the amount is ${money(P)} + ${money(SI)} = ${money(P + SI)}.` };
  }),
  F('rate', ALL, (r) => {
    const P = 1000 * r.int(2, 50), R = r.pick([4, 5, 6, 8, 10, 12, 15]), T = r.int(2, 6), A = P + P * R * T / 100;
    return { q: `At what rate of simple interest per year will ${money(P)} amount to ${money(A)} in ${T} years?`,
      ...options(r, R, [round2((A - P) * 100 / P), round2((A - P) * 100 / (A * T)), R + 2], pct, { min: 0.5, step: 1 }),
      ex: `Interest = ${money(A)} − ${money(P)} = ${money(A - P)}. R = SI × 100 ÷ (P × T) = ${num(A - P)} × 100 ÷ (${num(P)} × ${T}) = ${R}%.` };
  }),
  F('compound', MS, (r, level) => {
    const R = r.pick([5, 10, 20]), T = level === 'senior' && R === 10 && r.chance(0.5) ? 3 : 2;
    const P = r.pick(T === 3 ? [1000, 2000, 5000, 10000, 20000] : [4000, 5000, 8000, 10000, 12000, 15000, 20000, 25000, 40000]);
    const amount = round2(P * Math.pow(1 + R / 100, T)), CI = round2(amount - P), SI = P * R * T / 100;
    return { q: `What is the compound interest on ${money(P)} at ${R}% per year, compounded yearly, for ${T} years?`,
      ...options(r, CI, [SI, amount, round2(CI + P * R / 100)], money, { min: 1 }),
      ex: `Amount = ${money(P)} × (1 + ${R}/100)^${T} = ${money(amount)}, so CI = ${money(amount)} − ${money(P)} = ${money(CI)} (simple interest would be only ${money(SI)}).` };
  }),
  F('doubling', MS, (r) => {
    if (r.chance(0.5)) {
      const k = r.pick([2, 3]), n = r.pick(k === 2 ? [4, 5, 8, 10, 16, 20, 25] : [5, 8, 10, 20, 25]), ans = round2((k - 1) * 100 / n);
      return { q: `A sum of money ${k === 2 ? 'doubles' : 'triples'} itself in ${n} years at simple interest. What is the rate of interest per year?`,
        ...options(r, ans, [round2(100 / n * k), round2(k * 100 / n / 2), round2(ans + 2.5)], pct, { min: 0.5, step: 2.5 }),
        ex: `To ${k === 2 ? 'double' : 'triple'}, the interest must equal ${k === 2 ? 'the sum itself (100%)' : 'twice the sum (200%)'} in ${n} years: ${(k - 1) * 100}% ÷ ${n} = ${pct(ans)} a year.` };
    }
    const R = r.pick([4, 5, 8, 10, 20, 25]), k = r.pick([2, 3]), ans = (k - 1) * 100 / R;
    return { q: `At ${R}% simple interest per year, in how many years will a sum of money become ${k === 2 ? 'double' : 'three times'} itself?`,
      ...options(r, ans, [k * 100 / R, 100 / (R * k) * 10, ans + 5], yrs, { min: 1, step: 2 }),
      ex: `The interest must reach ${(k - 1) * 100}% of the sum, at ${R}% a year: ${(k - 1) * 100} ÷ ${R} = ${ans} years.` };
  }),
  F('principal', MS, (r) => {
    const P = 1000 * r.int(2, 60), R = r.pick([4, 5, 6, 8, 10, 12]), T = r.int(2, 6), SI = P * R * T / 100;
    return { q: `The simple interest on a sum of money at ${R}% a year for ${T} years is ${money(SI)}. What is the sum?`,
      ...options(r, P, [SI * R * T / 100 || P + 1000, round2(SI * 100 / R), round2(SI * 100 / T)], money, { min: 1, step: 1000 }),
      ex: `P = SI × 100 ÷ (R × T) = ${num(SI)} × 100 ÷ (${R} × ${T}) = ${money(P)}.` };
  }),
  F('ci-si-gap', MS, (r, level) => {
    const R = r.pick([5, 10, 20]), P = R === 5 ? 4000 * r.int(1, 12) : 1000 * r.int(2, 40), D = P * R * R / 10000;
    if (level === 'senior' && r.chance(0.5)) {
      return { q: `The difference between compound interest (compounded yearly) and simple interest on a sum for 2 years at ${R}% a year is ${money(D)}. What is the sum?`,
        ...options(r, P, [D * 100 / R, D * 10000 / (2 * R * R), P * 2], money, { min: 1, step: 1000 }),
        ex: `For 2 years, CI − SI = P × (R/100)² = P × ${num(R * R / 10000)}. So P = ${money(D)} ÷ ${num(R * R / 10000)} = ${money(P)}.` };
    }
    return { q: `What is the difference between the compound interest (compounded yearly) and the simple interest on ${money(P)} at ${R}% a year for 2 years?`,
      ...options(r, D, [P * R / 100, D * 2, P * R * 2 / 100 - D], money, { min: 1 }),
      ex: `For 2 years, CI − SI = P × (R/100)² = ${money(P)} × (${R}/100)² = ${money(D)}: the interest earned on the first year's interest.` };
  }),
  F('half-yearly', S, (r) => {
    const R = r.pick([10, 20]), P = R === 10 ? 400 * r.int(5, 100) : 100 * r.int(20, 400);
    const amt = round2(P * Math.pow(1 + R / 200, 2)), CI = round2(amt - P);
    return { q: `What is the compound interest on ${money(P)} for 1 year at ${R}% a year, compounded half-yearly?`,
      ...options(r, CI, [P * R / 100, round2(P * Math.pow(1 + R / 100, 2) - P), round2(CI + P / 100)], money, { min: 1 }),
      ex: `Half-yearly means ${R / 2}% for each of 2 half-years: ${money(P)} × (1 + ${R / 2}/100)² = ${money(amt)}, so CI = ${money(CI)} (yearly compounding would give ${money(P * R / 100)}).` };
  }),
];

/* ========================================================== timework */
const WORK_PAIRS = [];
for (let a = 4; a <= 40; a++) for (let b = a + 1; b <= 90; b++) if ((a * b) % (a + b) === 0) WORK_PAIRS.push([a, b, a * b / (a + b)]);
const PIPE_PAIRS = [];
for (let a = 2; a <= 30; a++) for (let b = a + 1; b <= 60; b++) if ((a * b) % (b - a) === 0 && a * b / (b - a) <= 60) PIPE_PAIRS.push([a, b, a * b / (b - a)]);
const WORK_TRIPLES = [];
for (let a = 4; a <= 30; a++) for (let b = a + 1; b <= 45; b++) for (let c = b + 1; c <= 60; c++) { const s = a * b + b * c + c * a; if ((a * b * c) % s === 0) WORK_TRIPLES.push([a, b, c, a * b * c / s]); }

const timework = [
  F('together', EM, (r, level) => {
    const [X, Y] = two(r);
    const [a, b, t] = r.pick(WORK_PAIRS.filter(p => p[1] <= (level === 'entry' ? 40 : 90)));
    return { q: `${X} can finish a report in ${a} days and ${Y} can finish it in ${b} days. Working together, how long will they take?`,
      ...options(r, t, [(a + b) / 2, b - a, a + b], days, { min: 1 }),
      ex: `Together they do 1/${a} + 1/${b} = ${fr(a + b, a * b)} of the work a day, so they need ${days(t)}.` };
  }),
  F('alone', MS, (r) => {
    const [X, Y] = two(r);
    const [a, b, t] = r.pick(WORK_PAIRS);
    return { q: `${X} and ${Y} together complete a task in ${t} days. ${X} alone takes ${a} days. How long would ${Y} take alone?`,
      ...options(r, b, [a - t, a + t, 2 * t], days, { min: 1 }),
      ex: `${Y}'s daily share = 1/${t} − 1/${a} = ${fr(a - t, a * t)}, so ${Y} alone needs ${days(b)}.` };
  }),
  F('pipes', MS, (r) => {
    const [a, b, t] = r.pick(PIPE_PAIRS);
    return { q: `Pipe A fills a tank in ${a} hours; pipe B empties it in ${b} hours. If both are opened together on an empty tank, how long will it take to fill?`,
      ...options(r, t, [round2(a * b / (a + b)), b - a, (a + b) / 2], hours, { min: 0.5 }),
      ex: `Net filling per hour = 1/${a} − 1/${b} = ${fr(b - a, a * b)}, so the tank fills in ${hours(t)}.` };
  }),
  F('man-days', EM, (r) => until(() => {
    const M1 = r.int(4, 30), D1 = r.int(4, 30), M2 = r.int(2, 60);
    if (M2 === M1 || (M1 * D1) % M2) return null;
    const D2 = M1 * D1 / M2;
    const c = r.pick([['workers', 'build a wall', 'days'], ['machines', 'pack an order', 'hours'], ['painters', 'paint an office', 'days'], ['clerks', 'scan an archive', 'days']]);
    return { q: `${M1} ${c[0]} can ${c[1]} in ${D1} ${c[2]}. How many ${c[2]} would ${M2} ${c[0]} take, working at the same rate?`,
      ...options(r, D2, [round2(M2 * D1 / M1), D1 + M1 - M2, D2 + 2], (/** @type {number} */ v) => num(v) + ' ' + c[2], { min: 0.5 }),
      ex: `The job takes ${M1} × ${D1} = ${M1 * D1} ${c[0].slice(0, -1)}-${c[2]}. Shared among ${M2}: ${M1 * D1} ÷ ${M2} = ${num(D2)} ${c[2]}.` };
  })),
  F('leaves', MS, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(6, 30), b = r.int(6, 40), t = r.int(1, 8);
    if (a === b || t * (a + b) >= a * b || (t * b) % a) return null;
    const rem = b - t * b / a - t;
    if (rem <= 0) return null;
    const done = frac(t * (a + b), a * b), left = frac(a * b - t * (a + b), a * b);
    return { q: `${X} can complete a project in ${a} days and ${Y} in ${b} days. They work together for ${t} day${t > 1 ? 's' : ''}, then ${X} leaves. How many more days does ${Y} need to finish the project?`,
      ...options(r, rem, [b - t, rem + t, b - 2 * t], days, { min: 1 }),
      ex: `Together they do 1/${a} + 1/${b} = ${frac(a + b, a * b)} a day, so in ${t} day${t > 1 ? 's' : ''} they finish ${done}, leaving ${left}. ${Y} does 1/${b} a day: ${left} × ${b} = ${days(rem)}.` };
  })),
  F('efficiency', MS, (r) => {
    const [X, Y] = two(r);
    const k = r.pick([2, 3, 4]), t = k * r.int(2, 8), askX = r.chance(0.5);
    const A = (k + 1) * t / k, B = (k + 1) * t, ans = askX ? A : B;
    return { q: `${X} is ${k === 2 ? 'twice' : k + ' times'} as efficient as ${Y}. Working together, they finish a job in ${t} days. How long would ${askX ? X : Y} take alone?`,
      ...options(r, ans, [askX ? B : A, t * k, t * 2], days, { min: 1 }),
      ex: `Say ${Y} does 1 unit a day and ${X} does ${k}. Together: ${k + 1} units a day for ${t} days = ${(k + 1) * t} units. ${askX ? X : Y} alone: ${(k + 1) * t} ÷ ${askX ? k : 1} = ${days(ans)}.` };
  }),
  F('wages', ALL, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(4, 20), b = r.int(4, 20);
    if (a === b) return null;
    const W = (a + b) * 50 * r.int(2, 20), ans = W * b / (a + b);
    return { q: `${X} can finish a job in ${a} days and ${Y} can finish it in ${b} days. They do it together and are paid ${money(W)} in all. What is ${X}'s fair share?`,
      ...options(r, ans, [W * a / (a + b), W / 2, ans + 100], money, { min: 1, step: 50 }),
      ex: `Pay follows work done, and each day ${X} does 1/${a} and ${Y} 1/${b}: a ratio of ${b} : ${a}. ${X}'s share = ${money(W)} × ${b}/${a + b} = ${money(ans)}.` };
  })),
  F('three', S, (r) => {
    const [a, b, c, t] = r.pick(WORK_TRIPLES);
    const [X, Y, Z] = two(r);
    return { q: `${X}, ${Y} and ${Z} can finish a job alone in ${a}, ${b} and ${c} days respectively. How long will they take working together?`,
      ...options(r, t, [round2((a + b + c) / 3), round2(a * b / (a + b)), t + 2], days, { min: 1 }),
      ex: `Daily work = 1/${a} + 1/${b} + 1/${c} = ${fr(a * b + b * c + c * a, a * b * c)}, so together they take ${days(t)}.` };
  }),
];

/* ============================================================= speed */
const AVG_SPEED_PAIRS = [];
for (let x = 20; x <= 90; x += 5) for (let y = x + 5; y <= 120; y += 5) if ((2 * x * y) % (x + y) === 0) AVG_SPEED_PAIRS.push([x, y, 2 * x * y / (x + y)]);

const speed = [
  F('dst', EM, (r) => {
    const s = r.pick([30, 40, 45, 50, 60, 72, 80]), t = r.pick([1.5, 2, 2.5, 3, 4]), d = s * t;
    const v = r.pick(['d', 't', 's']);
    if (v === 'd') return { q: `A delivery van travels at ${s} km/h for ${hours(t)}. How far does it travel?`,
      ...options(r, d, [s + t, d / 2, d + s], km, { min: 1 }), ex: `Distance = speed × time = ${s} × ${num(t)} = ${km(d)}.` };
    if (v === 't') return { q: `A bus covers ${num(d)} km at a steady ${s} km/h. How long does the journey take?`,
      ...options(r, t, [t + 1, t - 0.5, round2(s / d * 10)], hours, { min: 0.5, step: 0.5 }), ex: `Time = distance ÷ speed = ${num(d)} ÷ ${s} = ${hours(t)}.` };
    return { q: `A cyclist covers ${num(d)} km in ${hours(t)}. What is the cyclist's average speed?`,
      ...options(r, s, [d * t, s + 10, round2(d / (t + 1))], kmh, { min: 1, step: 5 }), ex: `Speed = distance ÷ time = ${num(d)} ÷ ${num(t)} = ${kmh(s)}.` };
  }),
  F('convert', E, (r) => {
    const k = r.int(1, 7), K = 18 * k, ms = 5 * k;
    if (r.chance(0.5)) return { q: `${r.pick(['A car is travelling', 'A metro train runs', 'A delivery scooter moves', 'A conveyor belt carries parcels'])} at ${K} km/h. What is this speed in metres per second?`,
      ...options(r, ms, [K * 18 / 5, round2(K / 60), ms + 5], unit('m/s'), { min: 1 }), ex: `Multiply by 5/18 to go from km/h to m/s: ${K} × 5/18 = ${ms} m/s.` };
    return { q: `${r.pick(['A sprinter runs', 'A cyclist rides', 'A lift travels', 'A drone flies'])} at ${ms} metres per second. What is this speed in km/h?`,
      ...options(r, K, [round2(ms * 5 / 18), ms * 10, K + 9], kmh, { min: 0.5 }), ex: `Multiply by 18/5 to go from m/s to km/h: ${ms} × 18/5 = ${K} km/h.` };
  }),
  F('apart', EM, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(4, 20), b = r.int(4, 20), t = r.int(2, 6), same = r.chance(0.5);
    if (a === b) return null;
    const ans = (same ? Math.abs(a - b) : a + b) * t;
    return { q: `${X} and ${Y} cycle away from the same point at the same time, ${same ? 'in the same direction' : 'in opposite directions'}, at ${a} km/h and ${b} km/h. How far apart are they after ${t} hours?`,
      ...options(r, ans, [(same ? a + b : Math.abs(a - b)) * t, ans / t, ans + t], km, { min: 1 }),
      ex: `${same ? 'In the same direction the gap grows at the difference' : 'In opposite directions the gap grows at the sum'} of the speeds: ${same ? Math.abs(a - b) : a + b} km/h × ${t} h = ${km(ans)}.` };
  })),
  F('train-post', MS, (r) => {
    const K = r.pick([36, 54, 72, 90, 108]), ms = K * 5 / 18, T = r.int(8, 30), L = ms * T;
    return { q: `A train ${L} m long runs at ${K} km/h. How many seconds does it take to pass a signal post?`,
      ...options(r, T, [round2(L / K), round2(T / 2), T + 6], secs, { min: 1 }),
      ex: `${K} km/h = ${K} × 5/18 = ${num(ms)} m/s. To pass a post the train covers its own length: ${L} ÷ ${num(ms)} = ${T} seconds.` };
  }),
  F('platform', MS, (r) => until(() => {
    const K = r.pick([36, 54, 72, 90, 108]), ms = K * 5 / 18, T = r.int(15, 45), tot = ms * T;
    if (tot < 260) return null;
    const L = 10 * r.int(10, Math.floor((tot - 100) / 10)), P = tot - L;
    if (P < 80) return null;
    return { q: `A train ${L} m long, running at ${K} km/h, crosses a platform ${P} m long. How many seconds does it take?`,
      ...options(r, T, [round2(P / ms), round2(L / ms), T + 5], secs, { min: 1 }),
      ex: `To clear the platform the train covers its own length plus the platform: ${L} + ${P} = ${tot} m. At ${K} × 5/18 = ${ms} m/s that takes ${tot} ÷ ${ms} = ${T} seconds.` };
  })),
  F('average-speed', MS, (r) => {
    const [x, y, a] = r.pick(AVG_SPEED_PAIRS);
    return { q: `A courier drives to a client at ${x} km/h and returns by the same road at ${y} km/h. What is the average speed for the whole trip?`,
      ...options(r, a, [(x + y) / 2, y - x, a + 5], kmh, { min: 1, step: 2 }),
      ex: `For equal distances the average speed is 2xy/(x + y) = 2 × ${x} × ${y} ÷ ${x + y} = ${kmh(a)}, not the simple mean ${num((x + y) / 2)}.` };
  }),
  F('meet', MS, (r) => {
    const s1 = 5 * r.int(8, 16), s2 = 5 * r.int(8, 16), t = r.pick([1.5, 2, 2.5, 3]), D = (s1 + s2) * t;
    return { q: `Two cars start at the same time from two cities ${num(D)} km apart and drive towards each other at ${s1} km/h and ${s2} km/h. After how many hours do they meet?`,
      ...options(r, t, [s1 === s2 ? t * 2 : round2(D / Math.abs(s1 - s2)), t * 2, t + 1], hours, { min: 0.5, step: 0.5 }),
      ex: `They close the gap at ${s1} + ${s2} = ${s1 + s2} km/h, so they meet after ${num(D)} ÷ ${s1 + s2} = ${hours(t)}.` };
  }),
  F('boat', MS, (r) => {
    const b = r.int(6, 20), s = r.int(1, 5), t1 = r.int(2, 5), t2 = r.int(2, 5), d1 = (b + s) * t1, d2 = (b - s) * t2;
    const askBoat = r.chance(0.5), ans = askBoat ? b : s;
    return { q: `A boat goes ${d1} km downstream in ${t1} hours and ${d2} km upstream in ${t2} hours. What is the speed of ${askBoat ? 'the boat in still water' : 'the stream'}?`,
      ...options(r, ans, [askBoat ? s : b, b + s, round2((d1 + d2) / (t1 + t2))], kmh, { min: 0.5 }),
      ex: `Downstream speed = ${d1} ÷ ${t1} = ${b + s} km/h; upstream = ${d2} ÷ ${t2} = ${b - s} km/h. ${askBoat ? `Boat = (${b + s} + ${b - s}) ÷ 2 = ${b}` : `Stream = (${b + s} − ${b - s}) ÷ 2 = ${s}`} km/h.` };
  }),
  F('trains', S, (r) => until(() => {
    const sum = r.pick([72, 90, 108, 126, 144]), s1 = 9 * r.int(2, Math.floor(sum / 9) - 2), s2 = sum - s1;
    if (s2 <= 0 || s1 === s2) return null;
    const ms = sum * 5 / 18, T = r.int(6, 20), tot = ms * T;
    const L1 = 10 * r.int(8, Math.max(8, Math.floor((tot - 80) / 10))), L2 = tot - L1;
    if (L2 < 80) return null;
    return { q: `Two trains, ${L1} m and ${L2} m long, run on parallel tracks in opposite directions at ${s1} km/h and ${s2} km/h. How many seconds do they take to cross each other?`,
      ...options(r, T, [round2(tot / (Math.abs(s1 - s2) * 5 / 18)), round2(L1 / ms), T + 4], secs, { min: 1 }),
      ex: `Moving in opposite directions, their relative speed is ${s1} + ${s2} = ${sum} km/h = ${ms} m/s. Together they must cover ${L1} + ${L2} = ${tot} m: ${tot} ÷ ${ms} = ${T} seconds.` };
  })),
  F('late', S, (r) => until(() => {
    const [X] = two(r);
    const s1 = r.pick([3, 4, 5, 6, 10, 12]), s2 = s1 + r.int(1, 6), m1 = 5 * r.int(1, 6), m2 = 5 * r.int(1, 6);
    const D = s1 * s2 * (m1 + m2) / (60 * (s2 - s1));
    if (!Number.isInteger(D) || D > 60) return null;
    return { q: `Walking at ${s1} km/h, ${X} reaches the office ${m1} minutes late. Walking at ${s2} km/h, ${X} is ${m2} minutes early. How far is the office?`,
      ...options(r, D, [round2(s1 * s2 * Math.abs(m1 - m2) / (60 * (s2 - s1))) || D + 2, round2(D / 2), D + 1], km, { min: 0.5 }),
      ex: `The two journeys differ by ${m1} + ${m2} = ${m1 + m2} minutes = ${frac(m1 + m2, 60)} hour. D/${s1} − D/${s2} = ${frac(m1 + m2, 60)}, so D × ${frac(s2 - s1, s1 * s2)} = ${frac(m1 + m2, 60)} and D = ${km(D)}.` };
  })),
];

/* =========================================================== numbers */
const numbers = [
  F('lcm', EM, (r) => {
    const [a, b, c] = r.shuffle([4, 6, 8, 9, 10, 12, 15, 18, 20]).slice(0, 3);
    const L = lcm(lcm(a, b), c);
    if (r.chance(0.5)) return { q: `What is the smallest number that is exactly divisible by ${a}, ${b} and ${c}?`,
      ...options(r, L, [a * b * c, L * 2, L / 2], num, { min: 1 }), ex: `The LCM of ${a}, ${b} and ${c} is ${L}: it is the smallest number all three divide.` };
    return { q: `Three office alarms beep every ${a}, ${b} and ${c} minutes. They all beep together at 9:00 am. After how many minutes will they next beep together?`,
      ...options(r, L, [a * b * c, L * 2, a + b + c], unit('minutes'), { min: 1 }), ex: `They coincide again after the LCM of ${a}, ${b} and ${c}, which is ${L} minutes.` };
  }),
  F('hcf', ALL, (r) => until(() => {
    const g = r.int(3, 18), m = r.int(2, 9), n = r.int(2, 9);
    if (m === n || gcd(m, n) !== 1) return null;
    const A = g * m, B = g * n;
    return { q: `Two cables are ${A} m and ${B} m long. They must be cut into pieces of equal length with nothing left over. What is the longest possible piece?`,
      ...options(r, g, [g * 2, m * n, Math.min(A, B)], unit('m'), { min: 1 }),
      ex: `The longest piece is the HCF: ${A} = ${g} × ${m} and ${B} = ${g} × ${n}, so it is ${g} m.` };
  })),
  F('remainder', MS, (r) => {
    const d = r.pick([7, 9, 11, 13]), N = r.int(1000, 9999), rem = N % d;
    const others = r.shuffle(Array.from({ length: d }, (_, i) => i).filter(i => i !== rem));
    return { q: `What is the remainder when ${num(N)} is divided by ${d}?`, ...options(r, rem, others, String),
      ex: `${num(N)} = ${d} × ${Math.floor(N / d)} + ${rem}, so the remainder is ${rem}.` };
  }),
  F('unit-digit', S, (r) => {
    const a = r.pick([2, 3, 7, 8]), n = r.int(21, 99);
    const cyc = []; let x = a % 10; do { cyc.push(x); x = (x * a) % 10; } while (x !== cyc[0]);
    const ans = cyc[(n - 1) % cyc.length];
    const others = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(i => i !== ans && cyc.includes(i)).concat([1, 3, 5, 9].filter(i => i !== ans && !cyc.includes(i))));
    return { q: `What is the unit digit of ${a}^${n}?`, ...options(r, ans, others, String),
      ex: `The unit digits of powers of ${a} repeat every ${cyc.length}: ${cyc.join(', ')}. ${n} ÷ ${cyc.length} leaves remainder ${n % cyc.length}${n % cyc.length === 0 ? ' (the end of a cycle)' : ''}, so the unit digit of ${a}^${n} is ${ans}.` };
  }),
  F('digit', EM, (r) => until(() => {
    const d = r.pick([3, 9]), digits = Array.from({ length: 4 }, () => r.int(1, 9)), at = r.int(1, 3);
    const s = digits.reduce((a, b) => a + b, 0) - digits[at];
    const ans = (d - (s % d)) % d;
    const shown = digits.map((x, i) => i === at ? '*' : String(x)).join('');
    const others = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter(x => x !== ans && (s + x) % d !== 0));
    if (others.length < 3) return null;
    return { q: `What is the smallest digit that can replace * in ${shown} so that the number is divisible by ${d}?`, ...options(r, ans, others, String),
      ex: `A number is divisible by ${d} when its digit sum is. The known digits add to ${s}; the smallest digit that makes a multiple of ${d} is ${ans} (${s} + ${ans} = ${s + ans}).` };
  }), false),
  F('largest', MS, (r) => {
    const d = r.int(13, 97), digs = r.pick([4, 5]), big = r.chance(0.6);
    const maxN = Math.pow(10, digs) - 1, minN = Math.pow(10, digs - 1);
    const ans = big ? maxN - maxN % d : minN + (d - minN % d) % d;
    return { q: `What is the ${big ? 'largest' : 'smallest'} ${digs}-digit number that is exactly divisible by ${d}?`,
      ...options(r, ans, big ? [ans - d, maxN - (maxN % d) + 1, ans - 2 * d] : [ans + d, minN + minN % d, ans + 2 * d], num, big ? { step: d, max: maxN, min: minN } : { step: d, min: minN, max: maxN }),
      ex: big ? `${num(maxN)} ÷ ${d} leaves remainder ${maxN % d}, so ${num(maxN)} − ${maxN % d} = ${num(ans)} is the largest multiple of ${d} with ${digs} digits.`
        : `${num(minN)} ÷ ${d} leaves remainder ${minN % d}, so add ${(d - minN % d) % d}: ${num(ans)} is the smallest multiple of ${d} with ${digs} digits.` };
  }),
  F('factors', MS, (r) => until(() => {
    const a = r.int(1, 5), b = r.int(0, 3), c = r.int(0, 2), N = Math.pow(2, a) * Math.pow(3, b) * Math.pow(5, c);
    if (N > 3000 || N < 20) return null;
    const ans = (a + 1) * (b + 1) * (c + 1);
    const fac = [[2, a], [3, b], [5, c]].filter(x => x[1] > 0);
    return { q: `How many positive factors (divisors) does ${num(N)} have?`, ...options(r, ans, [a + b + c, ans - 1, ans + 2], num, { min: 1 }),
      ex: `${num(N)} = ${fac.map(x => x[1] > 1 ? `${x[0]}^${x[1]}` : String(x[0])).join(' × ')}. The number of factors is the product of (each power + 1): ${fac.map(x => `(${x[1]} + 1)`).join(' × ')} = ${ans}.` };
  })),
  F('hcf-lcm', MS, (r) => until(() => {
    const h = r.int(2, 15), m = r.int(2, 9), n = r.int(2, 9);
    if (m === n || gcd(m, n) !== 1) return null;
    const a = h * m, b = h * n, L = h * m * n;
    return { q: `The HCF of two numbers is ${h} and their LCM is ${L}. One of the numbers is ${a}. What is the other?`,
      ...options(r, b, [L / h, L / a, a + h], num, { min: 1 }),
      ex: `HCF × LCM = product of the two numbers: ${h} × ${L} = ${h * L}. The other number = ${h * L} ÷ ${a} = ${b}.` };
  })),
  F('count', ALL, (r, level) => until(() => {
    if (level === 'senior') {
      const a = r.int(3, 9), b = r.int(4, 12), N = r.pick([100, 150, 200, 250, 300, 500]);
      if (a === b || a % b === 0 || b % a === 0) return null;
      const L = lcm(a, b), ans = Math.floor(N / a) + Math.floor(N / b) - Math.floor(N / L);
      return { q: `How many whole numbers from 1 to ${N} are divisible by ${a} or ${b} (or both)?`,
        ...options(r, ans, [Math.floor(N / a) + Math.floor(N / b), ans - Math.floor(N / L), ans + 1], num, { min: 1 }),
        ex: `Multiples of ${a}: ${Math.floor(N / a)}; of ${b}: ${Math.floor(N / b)}; of both (multiples of ${L}): ${Math.floor(N / L)}, counted twice. ${Math.floor(N / a)} + ${Math.floor(N / b)} − ${Math.floor(N / L)} = ${ans}.` };
    }
    const k = r.int(3, 13), x = r.int(10, 200), y = x + r.int(40, 400);
    const ans = Math.floor(y / k) - Math.floor((x - 1) / k);
    return { q: `How many multiples of ${k} are there from ${x} to ${y}, including both?`,
      ...options(r, ans, [Math.floor((y - x) / k), ans + 1, ans - 2], num, { min: 1 }),
      ex: `Multiples of ${k} up to ${y}: ${Math.floor(y / k)}. Up to ${x - 1}: ${Math.floor((x - 1) / k)}. So ${Math.floor(y / k)} − ${Math.floor((x - 1) / k)} = ${ans}.` };
  })),
];

/* ============================================================== ages */
const ages = [
  F('times-sum', ALL, (r) => {
    const [X, Y] = two(r);
    const B = r.int(5, 20), k = r.pick([2, 3, 4]), A = k * B, n = r.int(2, 10), Sv = A + B + 2 * n;
    return { q: `${X} is ${k} times as old as ${Y}. In ${n} years, the sum of their ages will be ${Sv}. How old is ${X} now?`,
      ...options(r, A, [B, A + n, Math.round(Sv / 2)], yrs, { min: 1 }),
      ex: `Let ${Y} be x. Then ${k}x + x + 2 × ${n} = ${Sv}, so ${k + 1}x = ${Sv - 2 * n} and x = ${B}. ${X} is ${k} × ${B} = ${A}.` };
  }),
  F('years-ago', MS, (r) => {
    const [X, Y] = two(r);
    const n = r.int(3, 10), y0 = r.int(4, 15), k = r.pick([2, 3, 4]), B = y0 + n, A = k * y0 + n;
    return { q: `${n} years ago, ${X} was ${k} times as old as ${Y}. ${Y} is ${B} today. How old is ${X} today?`,
      ...options(r, A, [k * B, k * y0, k * B - n], yrs, { min: 1 }),
      ex: `${n} years ago ${Y} was ${B} − ${n} = ${y0}, so ${X} was ${k} × ${y0} = ${k * y0}. Today ${X} is ${k * y0} + ${n} = ${A}.` };
  }),
  F('ratio-later', MS, (r) => until(() => {
    const [X, Y] = two(r);
    const a = r.int(1, 7), b = r.int(2, 9), k = r.int(2, 10), n = r.int(2, 12);
    if (a >= b || gcd(a, b) !== 1) return null;
    const g = gcd(a * k + n, b * k + n), c = (a * k + n) / g, d = (b * k + n) / g;
    if (d > 25) return null;
    return { q: `The ages of ${X} and ${Y} are in the ratio ${a} : ${b}. In ${n} years, the ratio will be ${c} : ${d}. How old is ${X} now?`,
      ...options(r, a * k, [b * k, a * k + n, c * (n > 5 ? 2 : 3)], yrs, { min: 1 }),
      ex: `Let the ages be ${cx(a)} and ${cx(b)}. Then ${d}(${cx(a)} + ${n}) = ${c}(${cx(b)} + ${n}), so ${cx(d * a)} + ${d * n} = ${cx(c * b)} + ${c * n}, giving x = ${k}. ${X} is ${a} × ${k} = ${a * k}.` };
  })),
  F('at-birth', EM, (r) => {
    const [X] = two(r);
    const k = r.pick([2, 3, 4, 5]), age = r.int(4, 14), g = (k - 1) * age;
    if (g < 18) return { q: `${X}'s father was ${24 + age % 10} years old when ${X} was born. ${X} is ${age} now. How old will the father be in ${k} years?`,
      ...options(r, 24 + age % 10 + age + k, [24 + age % 10 + k, 24 + age % 10 + age, 24 + age % 10 + age + 2 * k], yrs, { min: 1 }),
      ex: `The father is ${24 + age % 10} + ${age} = ${24 + age % 10 + age} now, and in ${k} years will be ${24 + age % 10 + age + k}.` };
    return { q: `${X}'s mother was ${g} years old when ${X} was born. Today she is ${k} times as old as ${X}. How old is ${X}?`,
      ...options(r, age, [Math.round(g / k), g / 2 === age ? g / 3 : Math.round(g / 2), age + k], yrs, { min: 1 }),
      ex: `The age gap never changes: mother − ${X} = ${g}. If ${X} is x, then ${k}x − x = ${g}, so x = ${g} ÷ ${k - 1} = ${age}.` };
  }),
  F('intervals', EM, (r) => {
    const n = r.pick([4, 5, 6]), g = r.pick([2, 3, 4]), y = r.int(1, 10), Sv = n * y + g * n * (n - 1) / 2;
    return { q: `The sum of the ages of ${n} children born at intervals of ${g} years each is ${Sv} years. How old is the youngest child?`,
      ...options(r, y, [Math.round(Sv / n), y + g, Math.round(Sv / n) - g === y ? y + 2 * g : Math.round(Sv / n) - g], yrs, { min: 1 }),
      ex: `If the youngest is x, the ages are x, x + ${g}, …, x + ${g * (n - 1)}: total ${n}x + ${g * n * (n - 1) / 2} = ${Sv}. So ${n}x = ${n * y} and x = ${y}.` };
  }),
  F('older-by', EM, (r) => {
    const [X, Y] = two(r);
    const k = 2, y0 = r.int(4, 15), n = r.int(2, 10), d = (k - 1) * y0, Yn = y0 + n;
    return { q: `${X} is ${d} years older than ${Y}. ${n} years ago, ${X} was twice as old as ${Y}. How old is ${Y} now?`,
      ...options(r, Yn, [d, y0 === d ? d + 1 : y0, 2 * y0 + n], yrs, { min: 1 }),
      ex: `${n} years ago the gap was still ${d}, and ${X} was twice ${Y}'s age, so ${Y} was ${d} then. Now ${Y} is ${d} + ${n} = ${Yn}.` };
  }),
  F('family-average', S, (r) => until(() => {
    const n = r.int(4, 7), A = r.int(20, 35), y = r.int(2, 10);
    if ((n * (A - y)) % (n - 1)) return null;
    const ans = n * (A - y) / (n - 1);
    return { q: `The average age of a family of ${n} is ${A} years. The youngest member is ${y}. What was the average age of the family when the youngest was born?`,
      ...options(r, ans, [A - y, round2((n * A - y) / (n - 1)), A], yrs, { min: 1 }),
      ex: `The total now is ${n} × ${A} = ${n * A}. ${y} years ago the other ${n - 1} were each ${y} years younger and the youngest was not born: ${n * A} − ${y} − ${n - 1} × ${y} = ${n * (A - y)}. Average = ${n * (A - y)} ÷ ${n - 1} = ${num(ans)}.` };
  })),
];

/* ============================================================== data */
const DSETS = [
  { cap: 'Units sold by product', noun: 'products', cats: ['Footballs', 'Cricket bats', 'Running shoes', 'Yoga mats', 'Water bottles', 'Rackets'], fmt: unit('units') },
  { cap: 'Sales by store (₹ lakh)', noun: 'stores', cats: ['Andheri', 'Koramangala', 'Salt Lake', 'Banjara Hills', 'Connaught Place', 'T. Nagar'], fmt: (/** @type {number} */ v) => '₹' + num(v) + ' lakh' },
  { cap: 'Website visitors by source (thousands)', noun: 'sources', cats: ['Search', 'Social', 'Email', 'Direct', 'Referral', 'Ads'], fmt: unit('thousand') },
  { cap: 'Output by plant (tonnes)', noun: 'plants', cats: ['Pune', 'Chennai', 'Nagpur', 'Surat', 'Hosur', 'Indore'], fmt: unit('tonnes') },
  { cap: 'Spending by department (₹ thousand)', noun: 'departments', cats: ['Sales', 'Marketing', 'IT', 'HR', 'Operations', 'Finance'], fmt: (/** @type {number} */ v) => '₹' + num(v) + ' thousand' },
  { cap: 'Support tickets resolved by team', noun: 'teams', cats: ['Team A', 'Team B', 'Team C', 'Team D', 'Team E', 'Team F'], fmt: unit('tickets') },
];
const PERIODS = [['Q1', 'Q2', 'Q3'], ['Jan', 'Feb', 'Mar'], ['2023', '2024', '2025']];
const LINE_SETS = [
  { cap: 'Monthly website visitors (thousands)', labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'], series: ['Mobile', 'Desktop'], fmt: unit('thousand') },
  { cap: 'Monthly revenue (₹ lakh)', labels: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], series: ['Online', 'Stores'], fmt: (/** @type {number} */ v) => '₹' + num(v) + ' lakh' },
  { cap: 'Yearly production (tonnes)', labels: ['2020', '2021', '2022', '2023', '2024', '2025'], series: ['Plant 1', 'Plant 2'], fmt: unit('tonnes') },
  { cap: 'Gym members at year end', labels: ['2020', '2021', '2022', '2023', '2024', '2025'], series: ['Members', 'Trial members'], fmt: unit('members') },
];
const PIE_SETS = [
  { cap: 'Monthly marketing budget', totals: [240000, 480000, 600000, 1200000], labels: ['Search ads', 'Social media', 'Events', 'Print', 'Email', 'Influencers'], fmt: money,
    ask: (/** @type {string} */ a) => `How much of the budget goes to ${a}?`, more: (/** @type {string} */ a, /** @type {string} */ b) => `How much more of the budget goes to ${a} than to ${b}?` },
  { cap: 'Employees by department', totals: [400, 600, 800, 1200, 2000], labels: ['Sales', 'Operations', 'IT', 'HR', 'Finance', 'Marketing'], fmt: unit('employees'),
    ask: (/** @type {string} */ a) => `How many employees work in ${a}?`, more: (/** @type {string} */ a, /** @type {string} */ b) => `How many more employees work in ${a} than in ${b}?` },
  { cap: 'Household monthly spending', totals: [40000, 60000, 80000, 120000], labels: ['Rent', 'Food', 'Transport', 'Education', 'Savings', 'Other'], fmt: money,
    ask: (/** @type {string} */ a) => `How much goes to ${a} each month?`, more: (/** @type {string} */ a, /** @type {string} */ b) => `How much more goes to ${a} than to ${b} each month?` },
  { cap: 'Online orders by city', totals: [2000, 4000, 6000, 8000], labels: ['Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad'], fmt: unit('orders'),
    ask: (/** @type {string} */ a) => `How many orders came from ${a}?`, more: (/** @type {string} */ a, /** @type {string} */ b) => `How many more orders came from ${a} than from ${b}?` },
];

/** A table of 4 categories by 3 periods. @param {import('./core').R} r */
function table(r) {
  const ds = r.pick(DSETS), per = r.pick(PERIODS), names = r.shuffle(ds.cats).slice(0, 4);
  const rows = names.map(nm => [nm, ...per.map(() => 5 * r.int(8, 60))]);
  return { ds, per, names, rows, data: { kind: 'table', caption: `${ds.cap}, ${per[0]} to ${per[2]}`, cols: [ds.noun[0].toUpperCase() + ds.noun.slice(1, -1), ...per], rows } };
}
const rowSum = (/** @type {any[]} */ row) => row.slice(1).reduce((a, b) => a + Number(b), 0);
/** Line series of 6 values, multiples of 5. @param {import('./core').R} r */
const lineVals = (r) => Array.from({ length: 6 }, () => 5 * r.int(6, 40));
/** Pie slices with distinct shares, multiples of 5, adding to 100. @param {import('./core').R} r */
function pieSlices(r, n) {
  return until(() => {
    const ps = Array.from({ length: n - 1 }, () => 5 * r.int(1, 8)), last = 100 - ps.reduce((a, b) => a + b, 0);
    if (last < 5) return null;
    const all = [...ps, last];
    return new Set(all).size === all.length ? all : null;
  });
}

const data = [
  F('table-total', EM, (r) => {
    const t = table(r);
    if (r.chance(0.5)) {
      const row = r.pick(t.rows), s = rowSum(row);
      return { q: `According to the table, what was the total for ${row[0]} over ${list(t.per)}?`, data: t.data,
        ...options(r, s, [Number(row[1]) + Number(row[2]), s + 10, s - 15], t.ds.fmt, { min: 1, step: 5 }),
        ex: `${row.slice(1).join(' + ')} = ${num(s)}.` };
    }
    const c = r.int(1, 3), s = t.rows.reduce((a, x) => a + Number(x[c]), 0);
    return { q: `According to the table, what was the total for all four ${t.ds.noun} in ${t.per[c - 1]}?`, data: t.data,
      ...options(r, s, [s - Number(t.rows[0][c]), s + 10, s - 15], t.ds.fmt, { min: 1, step: 5 }),
      ex: `${t.rows.map(x => x[c]).join(' + ')} = ${num(s)}.` };
  }),
  F('table-highest', EM, (r) => until(() => {
    const t = table(r);
    if (r.chance(0.5)) {
      const totals = t.rows.map(rowSum), max = Math.max(...totals);
      if (totals.filter(x => x === max).length > 1) return null;
      const best = String(t.rows[totals.indexOf(max)][0]);
      return { q: `According to the table, which of the ${t.ds.noun} had the highest total over ${list(t.per)}?`, data: t.data,
        ...options(r, best, t.names.filter(n => n !== best), String),
        ex: `Totals: ${t.rows.map((x, k) => `${x[0]} ${num(totals[k])}`).join(', ')}. ${best} is highest with ${num(max)}.` };
    }
    const cols = [1, 2, 3].map(c => t.rows.reduce((a, x) => a + Number(x[c]), 0)), min = Math.min(...cols);
    if (cols.filter(x => x === min).length > 1) return null;
    const ans = t.per[cols.indexOf(min)];
    return { q: `According to the table, in which period was the combined figure for all four ${t.ds.noun} the lowest?`, data: t.data,
      ...options(r, ans, [...t.per.filter(p => p !== ans), 'All periods were equal'], String),
      ex: `Period totals: ${t.per.map((p, k) => `${p} ${num(cols[k])}`).join(', ')}. The lowest is ${ans}.` };
  }), false),
  F('table-growth', MS, (r) => {
    const t = table(r), i = r.int(0, 3), row = t.rows[i];
    const p = r.pick([10, 20, 25, 40, 50, 60, 75]), base = 20 * r.int(2, 12), up = r.chance(0.7);
    row[1] = base; row[3] = up ? base + base * p / 100 : base - base * p / 100;
    const diff = Math.abs(Number(row[3]) - base);
    return { q: `According to the table, by what percentage did the figure for ${row[0]} ${up ? 'increase' : 'decrease'} from ${t.per[0]} to ${t.per[2]}?`, data: t.data,
      ...options(r, p, [round2(diff / Number(row[3]) * 100), diff, p + 10], pct, { min: 1, step: 5 }),
      ex: `Change = ${diff} on a ${t.per[0]} base of ${base}: ${diff} ÷ ${base} × 100 = ${p}%.` };
  }),
  F('table-share', MS, (r) => {
    const t = table(r), i = r.int(0, 3), T = r.pick([200, 400, 500, 800, 1000]);
    const shares = until(() => {
      const parts = [r.int(1, 7), r.int(1, 7), r.int(1, 7)].map(x => x * 5);
      const last = 100 - parts.reduce((a, b) => a + b, 0);
      return last >= 5 ? [...parts, last] : null;
    });
    t.rows.forEach((x, k) => { x[2] = T * shares[k] / 100; });
    const row = t.rows[i], ans = shares[i];
    return { q: `According to the table, what percentage of the ${t.per[1]} total came from ${row[0]}?`, data: t.data,
      ...options(r, ans, [Number(row[2]), round2(Number(row[2]) / T * 10), ans + 10], pct, { min: 1, step: 5 }),
      ex: `${t.per[1]} total = ${t.rows.map(x => x[2]).join(' + ')} = ${T}. ${row[0]}: ${row[2]} ÷ ${T} × 100 = ${ans}%.` };
  }),
  F('bar-diff', EM, (r) => until(() => {
    const ds = r.pick(DSETS), per = r.pick(PERIODS), nS = r.int(1, 2), labels = r.shuffle(ds.cats).slice(0, 5);
    const series = per.slice(-nS).map(name => ({ name, values: labels.map(() => 5 * r.int(6, 40)) }));
    const s = r.pick(series), [i, j] = r.shuffle([0, 1, 2, 3, 4]).slice(0, 2);
    const a = s.values[i], b = s.values[j];
    if (a === b) return null;
    const [hi, lo] = a > b ? [i, j] : [j, i], ans = Math.abs(a - b);
    return { q: `According to the bar chart, how much higher was the ${s.name} figure for ${labels[hi]} than for ${labels[lo]}?`,
      data: { kind: 'bar', caption: `${ds.cap}${nS === 1 ? ', ' + s.name : ''}`, labels, series },
      ...options(r, ans, [a + b, ans + 5, Math.max(a, b)], ds.fmt, { min: 1, step: 5 }),
      ex: `${labels[hi]}: ${num(Math.max(a, b))}; ${labels[lo]}: ${num(Math.min(a, b))}. Difference = ${num(ans)}.` };
  })),
  F('bar-ratio', MS, (r) => until(() => {
    const ds = r.pick(DSETS), labels = r.shuffle(ds.cats).slice(0, 5), year = r.pick(['2024', '2025']);
    const values = labels.map(() => 10 * r.int(2, 20));
    const [i, j] = r.shuffle([0, 1, 2, 3, 4]).slice(0, 2), a = values[i], b = values[j];
    if (a === b) return null;
    const ans = ratio(a, b);
    const same = (/** @type {number} */ x, /** @type {number} */ y) => x * b === y * a;
    const wrong = [[b, a], [a + 10, b], [a, b + 10], [values[(i + 1) % 5] === a ? a + 20 : values[(i + 1) % 5], b]].filter(p => !same(p[0], p[1])).map(p => ratio(p[0], p[1]));
    if (new Set(wrong.filter(w => w !== ans)).size < 3) return null;
    return { q: `According to the bar chart, what is the ratio of the figure for ${labels[i]} to the figure for ${labels[j]}?`,
      data: { kind: 'bar', caption: `${ds.cap}, ${year}`, labels, series: [{ name: year, values }] },
      ...options(r, ans, wrong, String),
      ex: `${labels[i]} : ${labels[j]} = ${a} : ${b} = ${ans} (dividing both by ${gcd(a, b)}).` };
  })),
  F('bar-average', EM, (r) => {
    const ds = r.pick(DSETS), labels = r.shuffle(ds.cats).slice(0, 4), per = r.pick(PERIODS).slice(-2);
    const series = per.map(name => ({ name, values: labels.map(() => 5 * r.int(6, 40)) }));
    const s = r.pick(series);
    let sum = s.values.reduce((a, b) => a + b, 0);
    while (sum % 4) { s.values[3] += 5; sum += 5; }
    const avg = sum / 4;
    return { q: `According to the bar chart, what is the average ${s.name} figure across the four ${ds.noun}?`,
      data: { kind: 'bar', caption: ds.cap, labels, series },
      ...options(r, avg, [sum / 3, sum, avg + 5], ds.fmt, { min: 1, step: 2.5 }),
      ex: `${s.name} total = ${s.values.join(' + ')} = ${sum}; ${sum} ÷ 4 = ${num(avg)}.` };
  }),
  F('line-change', MS, (r) => {
    const ls = r.pick(LINE_SETS), nS = r.int(1, 2), series = ls.series.slice(0, nS).map(name => ({ name, values: lineVals(r) }));
    const s = r.pick(series), i = r.int(0, 3), j = r.int(i + 1, 5);
    const p = r.pick([10, 20, 25, 40, 50, 60, 75]), up = r.chance(0.65), base = 20 * r.int(2, 10);
    s.values[i] = base; s.values[j] = up ? base + base * p / 100 : base - base * p / 100;
    const diff = Math.abs(s.values[j] - base);
    return { q: `According to the line chart, by what percentage did the ${nS > 1 ? s.name + ' ' : ''}figure ${up ? 'rise' : 'fall'} from ${ls.labels[i]} to ${ls.labels[j]}?`,
      data: { kind: 'line', caption: ls.cap, labels: ls.labels.slice(), series },
      ...options(r, p, [round2(diff / s.values[j] * 100), diff, p + 5], pct, { min: 1, step: 5 }),
      ex: `${ls.labels[i]}: ${base}; ${ls.labels[j]}: ${s.values[j]}. Change = ${diff} on a base of ${base}: ${diff} ÷ ${base} × 100 = ${p}%.` };
  }),
  F('line-average', EM, (r) => {
    const ls = r.pick(LINE_SETS), nS = r.int(1, 2), series = ls.series.slice(0, nS).map(name => ({ name, values: lineVals(r) }));
    const s = r.pick(series);
    let sum = s.values.reduce((a, b) => a + b, 0);
    while (sum % 6) { s.values[5] += 5; sum += 5; }
    const avg = sum / 6;
    return { q: `According to the line chart, what was the average ${nS > 1 ? s.name + ' ' : ''}figure over the six ${/\d/.test(ls.labels[0]) ? 'years' : 'months'}?`,
      data: { kind: 'line', caption: ls.cap, labels: ls.labels.slice(), series },
      ...options(r, avg, [sum / 5, (s.values[0] + s.values[5]) / 2 === avg ? avg + 10 : (s.values[0] + s.values[5]) / 2, avg + 5], ls.fmt, { min: 1, step: 2.5 }),
      ex: `Total = ${s.values.join(' + ')} = ${sum}; ${sum} ÷ 6 = ${num(avg)}.` };
  }),
  F('line-peak', ALL, (r, level) => until(() => {
    const ls = r.pick(LINE_SETS), nS = level === 'entry' ? 1 : r.int(1, 2), series = ls.series.slice(0, nS).map(name => ({ name, values: lineVals(r) }));
    const s = r.pick(series), v = s.values, who = nS > 1 ? s.name + ' ' : '';
    const dataObj = { kind: 'line', caption: ls.cap, labels: ls.labels.slice(), series };
    if (level !== 'senior') {
      const hi = r.chance(0.5), ext = hi ? Math.max(...v) : Math.min(...v);
      if (v.filter(x => x === ext).length > 1) return null;
      const ans = ls.labels[v.indexOf(ext)];
      return { q: `According to the line chart, in which ${/\d/.test(ls.labels[0]) ? 'year' : 'month'} was the ${who}figure ${hi ? 'highest' : 'lowest'}?`, data: dataObj,
        ...options(r, ans, r.shuffle(ls.labels.filter(l => l !== ans)), String),
        ex: `The ${hi ? 'highest' : 'lowest'} point is ${num(ext)}, in ${ans}.` };
    }
    const d = v.slice(1).map((x, k) => x - v[k]), max = Math.max(...d);
    if (max <= 0 || d.filter(x => x === max).length > 1) return null;
    const k = d.indexOf(max), lab = (/** @type {number} */ t) => `${ls.labels[t]} to ${ls.labels[t + 1]}`;
    return { q: `According to the line chart, between which two consecutive ${/\d/.test(ls.labels[0]) ? 'years' : 'months'} did the ${who}figure rise the most?`, data: dataObj,
      ...options(r, lab(k), r.shuffle([0, 1, 2, 3, 4].filter(t => t !== k)).map(lab), String),
      ex: `The changes are ${d.map((x, t) => `${lab(t)}: ${x > 0 ? '+' : ''}${minus(x)}`).join(', ')}. The largest rise is ${lab(k)} (+${max}).` };
  }), false),
  F('pie', ALL, (r, level) => {
    const ps = r.pick(PIE_SETS), T = r.pick(ps.totals), n = r.int(4, 5);
    const labels = r.shuffle(ps.labels).slice(0, n), shares = pieSlices(r, n);
    const data = { kind: 'pie', caption: `${ps.cap} (total ${ps.fmt(T)})`, total: T, slices: labels.map((label, i) => ({ label, pct: shares[i] })) };
    const val = (/** @type {number} */ i) => T * shares[i] / 100;
    const [i, j] = r.shuffle(labels.map((_, k) => k)).slice(0, 2);
    const v = level === 'entry' ? 'value' : level === 'mid' ? r.pick(['value', 'more']) : r.pick(['more', 'angle']);
    if (v === 'value') return { q: `The pie chart shows how a total of ${ps.fmt(T)} is split. ${ps.ask(labels[i])}`, data,
      ...options(r, val(i), [shares[i], val(i) * 2, T * (shares[i] + 5) / 100], ps.fmt, { min: 1 }),
      ex: `${labels[i]} is ${shares[i]}% of ${ps.fmt(T)}: ${num(T)} × ${shares[i]} ÷ 100 = ${ps.fmt(val(i))}.` };
    if (v === 'angle') return { q: `In the pie chart, what is the angle at the centre of the ${labels[i]} slice?`, data,
      ...options(r, shares[i] * 3.6, [shares[i], shares[i] * 3, shares[i] * 3.6 + 18], (/** @type {number} */ x) => num(x) + '°', { min: 1, max: 359 }),
      ex: `A full circle is 360° for 100%, so each 1% is 3.6°: ${shares[i]} × 3.6 = ${num(shares[i] * 3.6)}°.` };
    const [hi, lo] = shares[i] > shares[j] ? [i, j] : [j, i], ans = val(hi) - val(lo);
    return { q: `The pie chart shows how a total of ${ps.fmt(T)} is split. ${ps.more(labels[hi], labels[lo])}`, data,
      ...options(r, ans, [shares[hi] - shares[lo], val(hi), ans + T * 5 / 100], ps.fmt, { min: 1 }),
      ex: `The difference is ${shares[hi]}% − ${shares[lo]}% = ${shares[hi] - shares[lo]}% of ${ps.fmt(T)}: ${ps.fmt(ans)}.` };
  }),
  F('caselet', MS, (r) => until(() => {
    if (r.chance(0.5)) {
      const N = 100 * r.int(4, 30), s = r.pick([20, 25, 30, 40, 50, 60]), w = r.pick([20, 25, 40, 50, 60]), v = r.pick([10, 20, 25, 30, 40, 50]);
      const sales = N * s / 100, ws = sales * w / 100, rest = N - sales, wr = rest * v / 100;
      if (!Number.isInteger(ws) || !Number.isInteger(wr)) return null;
      const ans = ws + wr;
      return { q: `A company has ${num(N)} employees. ${s}% of them work in sales, and ${w}% of the sales staff are women. Of the employees outside sales, ${v}% are women. How many women work at the company?`,
        ...options(r, ans, [N * (w + v) / 200, ws, wr + sales * v / 100 === ans ? ans + 20 : wr + sales * v / 100], num, { min: 1, step: 10 }),
        ex: `Sales: ${num(sales)} staff, of whom ${w}% = ${num(ws)} are women. Others: ${num(rest)}, of whom ${v}% = ${num(wr)} are women. Total women = ${num(ws)} + ${num(wr)} = ${num(ans)}.` };
    }
    const N = 100 * r.int(4, 40), a = 5 * r.int(6, 14), b = 5 * r.int(4, 12), c = 5 * r.int(1, 6);
    if (c >= Math.min(a, b) || a + b - c > 95) return null;
    const ask = r.pick(['neither', 'only']);
    const ans = ask === 'neither' ? N * (100 - a - b + c) / 100 : N * (a - c) / 100;
    return { q: `In a survey of ${num(N)} office workers, ${a}% use a laptop at home, ${b}% use a tablet, and ${c}% use both. How many use ${ask === 'neither' ? 'neither a laptop nor a tablet' : 'a laptop but not a tablet'}?`,
      ...options(r, ans, ask === 'neither' ? [N * (100 - a - b) / 100, N * c / 100, ans + 20] : [N * a / 100, N * (a - b) / 100 > 0 ? N * Math.abs(a - b) / 100 : ans + 30, ans - 10], num, { min: 1, step: 10 }),
      ex: ask === 'neither'
        ? `Laptop or tablet = ${a}% + ${b}% − ${c}% = ${a + b - c}%, so ${100 - a - b + c}% use neither: ${num(N)} × ${100 - a - b + c} ÷ 100 = ${num(ans)}.`
        : `Laptop only = ${a}% − ${c}% (those with both) = ${a - c}%: ${num(N)} × ${a - c} ÷ 100 = ${num(ans)}.` };
  })),
];

/* =========================================================== mixture */
const mixture = [
  F('mean-price', EM, (r) => until(() => {
    const x = r.int(2, 20), y = r.int(2, 20), a = r.int(20, 300), b = r.int(20, 300);
    if (a === b || x === y || (x * a + y * b) % (x + y)) return null;
    const ans = (x * a + y * b) / (x + y);
    if (ans === (a + b) / 2) return null;
    const item = r.pick(['tea', 'rice', 'coffee', 'lentils']);
    return { q: `A shop mixes ${x} kg of ${item} costing ₹${a} per kg with ${y} kg costing ₹${b} per kg. What is the cost per kg of the mixture?`,
      ...options(r, ans, [(a + b) / 2, round2((x * b + y * a) / (x + y)), ans + 5], money, { min: 1 }),
      ex: `Total cost = ${x} × ${a} + ${y} × ${b} = ₹${num(x * a + y * b)} for ${x + y} kg, so ₹${num(x * a + y * b)} ÷ ${x + y} = ${money(ans)} per kg.` };
  })),
  F('strength', EM, (r) => until(() => {
    const x = r.int(2, 20), y = r.int(2, 20), p = 5 * r.int(2, 16), q = 5 * r.int(2, 16);
    if (p === q || x === y) return null;
    const ans = (x * p + y * q) / (x + y);
    if (!Number.isInteger(ans * 2) || ans === (p + q) / 2) return null;
    return { q: `${x} litres of a ${p}% sugar syrup are mixed with ${y} litres of a ${q}% sugar syrup. What is the strength of the mixture?`,
      ...options(r, ans, [(p + q) / 2, round2((x * q + y * p) / (x + y)), ans + 5], pct, { min: 1 }),
      ex: `Sugar = ${x} × ${p}% + ${y} × ${q}% = ${num((x * p + y * q) / 100)} litres in ${x + y} litres: ${num((x * p + y * q) / 100)} ÷ ${x + y} × 100 = ${pct(ans)}.` };
  })),
  F('dilute', EM, (r) => until(() => {
    const V = 10 * r.int(2, 12), p = 5 * r.int(3, 12), q = 5 * r.int(1, 10);
    if (q >= p || (V * p) % q) return null;
    const W = V * p / q - V;
    return { q: `How much water must be added to ${V} litres of a ${p}% salt solution to make it a ${q}% solution?`,
      ...options(r, W, [V * (p - q) / 100, V * p / q, W + 5], litres, { min: 1 }),
      ex: `The salt stays the same: ${p}% of ${V} = ${num(V * p / 100)} litres. For that to be ${q}%, the total must be ${num(V * p / 100)} × 100 ÷ ${q} = ${num(V * p / q)} litres. Add ${num(V * p / q)} − ${V} = ${num(W)} litres of water.` };
  })),
  F('alligation', MS, (r) => until(() => {
    const a = r.int(20, 80), b = a + r.int(10, 50), m = r.int(a + 1, b - 1);
    const ans = ratio(b - m, m - a);
    const wrong = [ratio(m - a, b - m), ratio(m - a, b - a), ratio(b - m, b - a), ratio(b, a)].filter(w => w !== ans);
    if (new Set(wrong).size < 3) return null;
    const item = r.pick(['rice', 'tea', 'sugar', 'coffee']);
    return { q: `In what ratio must ${item} costing ₹${a} per kg be mixed with ${item} costing ₹${b} per kg to get a mixture worth ₹${m} per kg?`,
      ...options(r, ans, wrong, String),
      ex: `By alligation, cheaper : dearer = (dearer − mean) : (mean − cheaper) = (${b} − ${m}) : (${m} − ${a}) = ${b - m} : ${m - a}${ans === `${b - m} : ${m - a}` ? '' : ' = ' + ans}.` };
  })),
  F('add-water', MS, (r) => until(() => {
    const a = r.int(2, 9), b = r.int(1, 6);
    if (gcd(a, b) !== 1) return null;
    const k = r.int(2, 12), milk = a * k, water = b * k, W = r.int(2, 30);
    const g = gcd(milk, water + W), c = milk / g, d = (water + W) / g;
    if (d > 20 || c > 20) return null;
    return { q: `A ${milk + water}-litre mixture contains milk and water in the ratio ${a} : ${b}. How much water must be added to make the ratio ${c} : ${d}?`,
      ...options(r, W, [Math.abs(d - b) * k, water + W, W + 2], litres, { min: 1 }),
      ex: `Milk = ${milk} L and water = ${water} L. Milk stays the same, so for ${c} : ${d} the water must be ${milk} × ${d} ÷ ${c} = ${water + W} L. Add ${water + W} − ${water} = ${W} L.` };
  })),
  F('replace', S, (r) => until(() => {
    const V = r.pick([20, 40, 50, 60, 80, 100]), x = r.int(2, V / 4);
    const ans = (V - x) * (V - x) / V;
    if (!Number.isInteger(ans * 100)) return null;
    return { q: `A container holds ${V} litres of milk. ${x} litres are taken out and replaced with water. This is done once more. How much milk is left?`,
      ...options(r, ans, [V - 2 * x, V - x, round2(ans - x)], litres, { min: 1 }),
      ex: `Each time, the milk left is multiplied by (${V} − ${x})/${V}. After two times: ${V} × (${V - x}/${V})² = ${num(ans)} litres.` };
  })),
  F('mix-profit', S, (r) => until(() => {
    const a = r.int(100, 300), b = r.int(100, 400), m = r.int(1, 5), n = r.int(1, 5), p = r.pick([10, 20, 25, 50]);
    if (a === b || m === n || (m * a + n * b) % (m + n)) return null;
    const cost = (m * a + n * b) / (m + n), sp = cost * (100 + p) / 100;
    if (!Number.isInteger(sp)) return null;
    const naive = round2((sp - (a + b) / 2) / ((a + b) / 2) * 100);
    return { q: `A grocer mixes tea costing ₹${a} per kg and tea costing ₹${b} per kg in the ratio ${m} : ${n}, and sells the mixture at ₹${sp} per kg. What is the profit percentage?`,
      ...options(r, p, [naive, p + 5, round2((sp - cost) / sp * 100)], pct, { min: 0.5, step: 5 }),
      ex: `Cost of the mixture = (${m} × ${a} + ${n} × ${b}) ÷ ${m + n} = ₹${num(cost)} per kg. Profit = ${num(sp)} − ${num(cost)} = ${num(sp - cost)}: ${num(sp - cost)} ÷ ${num(cost)} × 100 = ${p}%.` };
  })),
  F('two-vessels', MS, (r) => until(() => {
    const a = r.int(1, 7), b = r.int(1, 7), c = r.int(1, 7), d = r.int(1, 7);
    if (gcd(a, b) !== 1 || gcd(c, d) !== 1 || a * d === b * c) return null;
    const milk = a * (c + d) + c * (a + b), water = b * (c + d) + d * (a + b);
    const ans = ratio(milk, water), naiveSame = (a + c) * water === (b + d) * milk;
    const wrong = [naiveSame ? ratio(water, milk) : ratio(a + c, b + d), ratio(water, milk), ratio(a * c, b * d), ratio(milk + water, water)].filter(w => w !== ans);
    if (new Set(wrong).size < 3) return null;
    return { q: `Two vessels of the same size hold milk and water in the ratios ${a} : ${b} and ${c} : ${d}. Both are emptied into a larger container. What is the ratio of milk to water now?`,
      ...options(r, ans, wrong, String),
      ex: `Milk = ${a}/${a + b} + ${c}/${c + d} and water = ${b}/${a + b} + ${d}/${c + d} of one vessel. Over ${(a + b) * (c + d)}: milk ${milk}, water ${water}, so ${ans}.` };
  })),
];

/* ======================================================= probability */
/** Options for a probability n/d. @param {import('./core').R} r */
function pOpts(r, n, d, extra = /** @type {number[][]} */ ([])) {
  const cands = [...extra, [d - n, d], [n + 1, d], [n - 1, d], [n, 2 * d], [n + 2, d], [n * 2, d], [1, d], [n, d - 1]]
    .filter(([a, b]) => a > 0 && b > 0 && a < b && Number.isInteger(a) && Number.isInteger(b)).map(([a, b]) => frac(a, b));
  return options(r, frac(n, d), cands, String);
}
const choose2 = (/** @type {number} */ n) => n * (n - 1) / 2;
const CARDS = [];
for (const s of ['hearts', 'diamonds', 'clubs', 'spades']) for (const k of ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']) CARDS.push({ s, k, red: s === 'hearts' || s === 'diamonds' });

const probability = [
  F('dice', ALL, (r, level) => {
    const outs = []; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) outs.push([a, b]);
    const ev = level === 'entry' ? 'sum' : r.pick(level === 'mid' ? ['sum', 'atleast', 'doubles', 'diff'] : ['atleast', 'prime', 'product', 'diff']);
    /** @type {string} */ let desc; /** @type {(o: number[]) => boolean} */ let test;
    if (ev === 'sum') { const s = r.int(3, 11); desc = `the sum of the two numbers is ${s}`; test = ([a, b]) => a + b === s; }
    else if (ev === 'atleast') { const s = r.int(8, 11); desc = `the sum of the two numbers is at least ${s}`; test = ([a, b]) => a + b >= s; }
    else if (ev === 'doubles') { desc = 'both dice show the same number'; test = ([a, b]) => a === b; }
    else if (ev === 'diff') { const k = r.int(1, 4); desc = `the two numbers differ by exactly ${k}`; test = ([a, b]) => Math.abs(a - b) === k; }
    else if (ev === 'prime') { desc = 'the sum of the two numbers is a prime number'; test = ([a, b]) => isPrime(a + b); }
    else { desc = 'the product of the two numbers is even'; test = ([a, b]) => (a * b) % 2 === 0; }
    const hits = outs.filter(test), n = hits.length;
    return { q: `Two fair dice are rolled. What is the probability that ${desc}?`, ...pOpts(r, n, 36, [[n, 6], [n, 12]]),
      ex: `There are 6 × 6 = 36 equally likely outcomes, and ${n} of them qualify${n <= 6 ? ': ' + hits.map(([a, b]) => `(${a}, ${b})`).join(', ') : ''}. Probability = ${fr(n, 36)}.` };
  }),
  F('coins', EM, (r, level) => {
    const n = level === 'entry' ? r.int(2, 3) : r.int(3, 4), tot = Math.pow(2, n);
    const C2 = (/** @type {number} */ k) => { let c = 1; for (let i = 0; i < k; i++) c = c * (n - i) / (i + 1); return c; };
    const ev = r.pick(['exact', 'atleast1', 'none', 'atleast2']);
    let fav, desc, why;
    if (ev === 'exact') { const k = r.int(1, n - 1); fav = C2(k); desc = `exactly ${k} head${k > 1 ? 's' : ''}`; why = `choose which ${k} of the ${n} coins land heads: ${fav} way${fav > 1 ? 's' : ''}`; }
    else if (ev === 'atleast1') { fav = tot - 1; desc = 'at least one head'; why = `every outcome except all tails: ${tot} − 1 = ${fav}`; }
    else if (ev === 'none') { fav = 1; desc = 'no heads at all'; why = 'only all tails: 1 way'; }
    else { fav = tot - 1 - n; desc = 'at least two heads'; why = `all outcomes minus no heads (1) and exactly one head (${n}): ${tot} − 1 − ${n} = ${fav}`; }
    return { q: `${n} fair coins are tossed together. What is the probability of getting ${desc}?`, ...pOpts(r, fav, tot, [[1, n], [fav, n * 2]]),
      ex: `There are 2^${n} = ${tot} equally likely outcomes; for ${desc}, ${why}. Probability = ${fr(fav, tot)}.` };
  }),
  F('bag', ALL, (r, level) => {
    const R = r.int(2, 8), B = r.int(2, 8), G = r.int(1, 6), T = R + B + G;
    const intro = `A bag holds ${R} red, ${B} blue and ${G} green balls.`;
    if (level === 'senior') {
      const both = r.chance(0.5), pairs = choose2(T), fav = both ? choose2(R) : R * B;
      return { q: `${intro} Two balls are drawn at random without replacement. What is the probability that ${both ? 'both are red' : 'one is red and the other is blue'}?`,
        ...pOpts(r, fav, pairs, [[R * R, T * T], [R, T]]),
        ex: `There are ${T} × ${T - 1} ÷ 2 = ${pairs} possible pairs. ${both ? `Pairs of red balls: ${R} × ${R - 1} ÷ 2 = ${fav}` : `Red-blue pairs: ${R} × ${B} = ${fav}`}. Probability = ${fr(fav, pairs)}.` };
    }
    const ev = level === 'entry' ? r.pick(['red', 'green']) : r.pick(['notblue', 'redorgreen']);
    const fav = ev === 'red' ? R : ev === 'green' ? G : ev === 'notblue' ? T - B : R + G;
    const desc = ev === 'red' ? 'red' : ev === 'green' ? 'green' : ev === 'notblue' ? 'not blue' : 'red or green';
    return { q: `${intro} One ball is drawn at random. What is the probability that it is ${desc}?`, ...pOpts(r, fav, T, [[fav, T - fav > 0 ? T - fav : T + 1]]),
      ex: `${fav} of the ${T} balls are ${desc}, so the probability is ${fr(fav, T)}.` };
  }),
  F('cards', MS, (r) => {
    const ev = r.pick([
      ['a king', (/** @type {any} */ c) => c.k === 'K'], ['a face card (jack, queen or king)', (/** @type {any} */ c) => ['J', 'Q', 'K'].includes(c.k)],
      ['a heart or a king', (/** @type {any} */ c) => c.s === 'hearts' || c.k === 'K'], ['a black face card', (/** @type {any} */ c) => !c.red && ['J', 'Q', 'K'].includes(c.k)],
      ['an ace or a spade', (/** @type {any} */ c) => c.k === 'A' || c.s === 'spades'], ['a red queen', (/** @type {any} */ c) => c.red && c.k === 'Q'],
      ['a number card from 2 to 10', (/** @type {any} */ c) => /^\d+$/.test(c.k)], ['a red card', (/** @type {any} */ c) => c.red],
      ['a club', (/** @type {any} */ c) => c.s === 'clubs'], ['a jack or a queen', (/** @type {any} */ c) => c.k === 'J' || c.k === 'Q'],
      ['not a heart', (/** @type {any} */ c) => c.s !== 'hearts'], ['a black ace', (/** @type {any} */ c) => !c.red && c.k === 'A'],
      ['a diamond face card', (/** @type {any} */ c) => c.s === 'diamonds' && ['J', 'Q', 'K'].includes(c.k)], ['a king or a queen of hearts', (/** @type {any} */ c) => c.k === 'K' || (c.k === 'Q' && c.s === 'hearts')],
    ]);
    const desc = /** @type {string} */ (ev[0]), fav = CARDS.filter(/** @type {any} */ (ev[1])).length;
    return { q: `One card is drawn at random from a well-shuffled standard pack of 52. What is the probability that it is ${desc}?`, ...pOpts(r, fav, 52, [[fav + 1, 52], [fav, 13]]),
      ex: `${fav} of the 52 cards are ${desc}${/ or /.test(desc) ? ' (counting the card that is both only once)' : ''}, so the probability is ${fr(fav, 52)}.` };
  }),
  F('pick-number', EM, (r, level) => {
    const N = r.pick([20, 25, 30, 40, 50, 60, 100]);
    const v = level === 'entry' ? r.pick(['mult', 'square']) : r.pick(['prime', 'multor', 'square']);
    const a = r.int(3, 9), b = r.int(4, 11);
    const ev = v === 'mult' ? { d: `a multiple of ${a}`, t: (/** @type {number} */ x) => x % a === 0 }
      : v === 'square' ? { d: 'a perfect square', t: (/** @type {number} */ x) => isSquare(x) }
        : v === 'prime' ? { d: 'a prime number', t: isPrime }
          : { d: `a multiple of ${a} or of ${a === b ? b + 1 : b}`, t: (/** @type {number} */ x) => x % a === 0 || x % (a === b ? b + 1 : b) === 0 };
    const hits = Array.from({ length: N }, (_, i) => i + 1).filter(ev.t), n = hits.length;
    return { q: `A whole number from 1 to ${N} is picked at random. What is the probability that it is ${ev.d}?`, ...pOpts(r, n, N),
      ex: `${n} of the ${N} numbers qualify${n <= 15 ? ': ' + hits.join(', ') : ''}. Probability = ${fr(n, N)}.` };
  }),
  F('independent', MS, (r) => until(() => {
    const P = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [2, 5], [3, 5], [4, 5], [1, 6], [5, 6]];
    const [a1, a2] = r.pick(P), [b1, b2] = r.pick(P);
    const [X, Y] = two(r), d = a2 * b2;
    const ev = r.pick(['both', 'atleast', 'exactly']);
    const n = ev === 'both' ? a1 * b1 : ev === 'atleast' ? d - (a2 - a1) * (b2 - b1) : a1 * (b2 - b1) + b1 * (a2 - a1);
    const wrong = [[a1 * b1, d], [d - (a2 - a1) * (b2 - b1), d], [a1 * (b2 - b1) + b1 * (a2 - a1), d], [a1 * b2 + b1 * a2, d]].filter(w => w[0] * d !== n * d);
    const q = ev === 'both' ? `What is the probability that both of them solve it?` : ev === 'atleast' ? `What is the probability that the puzzle gets solved?` : `What is the probability that exactly one of them solves it?`;
    const ex = ev === 'both' ? `Independent events multiply: ${a1}/${a2} × ${b1}/${b2} = ${frac(n, d)}.`
      : ev === 'atleast' ? `It stays unsolved only if both fail: ${frac(a2 - a1, a2)} × ${frac(b2 - b1, b2)} = ${frac((a2 - a1) * (b2 - b1), d)}. So P(solved) = 1 − ${frac((a2 - a1) * (b2 - b1), d)} = ${frac(n, d)}.`
        : `P(${X} only) + P(${Y} only) = ${a1}/${a2} × ${frac(b2 - b1, b2)} + ${frac(a2 - a1, a2)} × ${b1}/${b2} = ${frac(n, d)}.`;
    if (n <= 0 || n > d) return null;
    return { q: `The probability that ${X} solves a puzzle is ${a1}/${a2}, and that ${Y} solves it is ${b1}/${b2}. They try independently. ${q}`,
      ...pOpts(r, n, d, wrong.filter(w => w[0] <= w[1])), ex };
  })),
  F('committee', S, (r) => {
    const m = r.int(3, 7), w = r.int(2, 6), T = m + w, pairs = choose2(T);
    const ev = r.pick(['mixed', 'women', 'atleast']);
    const n = ev === 'mixed' ? m * w : ev === 'women' ? choose2(w) : pairs - choose2(m);
    const desc = ev === 'mixed' ? 'one man and one woman' : ev === 'women' ? 'two women' : 'at least one woman';
    return { q: `Two people are chosen at random from a group of ${m} men and ${w} women to attend a training. What is the probability that they are ${desc}?`,
      ...pOpts(r, n, pairs, [[w, T], [m * w, T * T]]),
      ex: `Possible pairs: ${T} × ${T - 1} ÷ 2 = ${pairs}. ${ev === 'mixed' ? `Man-woman pairs: ${m} × ${w} = ${n}` : ev === 'women' ? `Pairs of women: ${w} × ${w - 1} ÷ 2 = ${n}` : `Pairs with no woman: ${m} × ${m - 1} ÷ 2 = ${choose2(m)}, so ${pairs} − ${choose2(m)} = ${n} have at least one`}. Probability = ${fr(n, pairs)}.` };
  }),
];

/* ======================================================= mensuration */
const sq = (/** @type {string} */ u) => (/** @type {number} */ n) => num(n) + ' ' + u + '²';
const cu = (/** @type {string} */ u) => (/** @type {number} */ n) => num(n) + ' ' + u + '³';
const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]];
const mensuration = [
  F('rectangle', EM, (r) => {
    const l = r.int(5, 40), w = r.int(3, l - 1), v = r.pick(['area', 'perim', 'breadth']);
    if (v === 'area') return { q: `A rectangular office floor is ${l} m long and ${w} m wide. What is its area?`,
      ...options(r, l * w, [2 * (l + w), l * w + l, (l + w) * 2 + 10], sq('m'), { min: 1 }), ex: `Area = length × breadth = ${l} × ${w} = ${l * w} m².` };
    if (v === 'perim') return { q: `A rectangular plot has a perimeter of ${2 * (l + w)} m and a length of ${l} m. What is its area?`,
      ...options(r, l * w, [l * (l + w), l * (2 * (l + w) - l), l * w + w], sq('m'), { min: 1 }),
      ex: `Length + breadth = ${2 * (l + w)} ÷ 2 = ${l + w}, so the breadth is ${w} m. Area = ${l} × ${w} = ${l * w} m².` };
    return { q: `A rectangular hall has an area of ${l * w} m² and a length of ${l} m. What is its breadth?`,
      ...options(r, w, [l * w - l, w + 2, round2(l * w / 2 - l)], unit('m'), { min: 1 }), ex: `Breadth = area ÷ length = ${l * w} ÷ ${l} = ${w} m.` };
  }),
  F('circle', ALL, (r, level) => {
    const k = r.int(1, 10), R = 7 * k, area = 22 * 7 * k * k, circ = 44 * k;
    const v = level === 'senior' ? 'fromcirc' : r.pick(['area', 'circ']);
    if (v === 'area') return { q: `What is the area of ${r.pick(['a circle', 'a round table top', 'a circular rug', 'a circular badge'])} of radius ${R} cm? (Take π = 22/7.)`,
      ...options(r, area, [circ, area * 2, 22 * 7 * k * 2], sq('cm'), { min: 1 }), ex: `Area = πr² = 22/7 × ${R} × ${R} = ${num(area)} cm².` };
    if (v === 'circ') return { q: `A circular running track has a radius of ${R} m. How far is one lap? (Take π = 22/7.)`,
      ...options(r, circ, [circ / 2, area, circ + 22], unit('m'), { min: 1 }), ex: `Circumference = 2πr = 2 × 22/7 × ${R} = ${circ} m.` };
    return { q: `The circumference of a circular garden is ${circ} m. What is its area? (Take π = 22/7.)`,
      ...options(r, area, [circ * R, area / 2, 22 * 7 * (k + 1) * (k + 1)], sq('m'), { min: 1 }),
      ex: `2πr = ${circ}, so r = ${circ} × 7 ÷ 44 = ${R} m. Area = 22/7 × ${R}² = ${num(area)} m².` };
  }),
  F('triangle', EM, (r) => {
    const [a, b, c] = r.pick(TRIPLES), k = r.int(1, 4), A = a * k, B = b * k, Cc = c * k;
    const v = r.pick(['hyp', 'area', 'base-height']);
    if (v === 'hyp') return { q: `A ladder reaches ${B} m up a wall, and its foot is ${A} m from the wall. How long is the ladder?`,
      ...options(r, Cc, [A + B, Cc + k, B + 1], unit('m'), { min: 1 }), ex: `By Pythagoras, length = √(${A}² + ${B}²) = √${A * A + B * B} = ${Cc} m.` };
    if (v === 'area') return { q: `A right-angled triangle has sides of ${A} cm, ${B} cm and ${Cc} cm. What is its area?`,
      ...options(r, A * B / 2, [A * B, A * Cc / 2, A + B + Cc], sq('cm'), { min: 1 }), ex: `The two shorter sides are at right angles, so area = ½ × ${A} × ${B} = ${num(A * B / 2)} cm².` };
    const base = r.int(4, 30), h = 2 * r.int(2, 15);
    return { q: `A triangle has a base of ${base} cm and a height of ${h} cm. What is its area?`,
      ...options(r, base * h / 2, [base * h, base + h, base * h / 4], sq('cm'), { min: 1 }), ex: `Area = ½ × base × height = ½ × ${base} × ${h} = ${base * h / 2} cm².` };
  }),
  F('cuboid', EM, (r) => {
    const l = r.int(3, 20), w = r.int(2, 15), h = r.int(2, 12), v = r.pick(['vol', 'tsa', 'cube']);
    if (v === 'vol') return { q: `A storage box is ${l} cm long, ${w} cm wide and ${h} cm high. What is its volume?`,
      ...options(r, l * w * h, [2 * (l * w + w * h + h * l), l * w + h, l * w * h / 2], cu('cm'), { min: 1 }), ex: `Volume = ${l} × ${w} × ${h} = ${num(l * w * h)} cm³.` };
    if (v === 'tsa') return { q: `What is the total surface area of a cuboid ${l} cm × ${w} cm × ${h} cm?`,
      ...options(r, 2 * (l * w + w * h + h * l), [l * w * h, l * w + w * h + h * l, 2 * (l * w + w * h)], sq('cm'), { min: 1 }),
      ex: `Total surface area = 2(lw + wh + hl) = 2(${l * w} + ${w * h} + ${h * l}) = ${2 * (l * w + w * h + h * l)} cm².` };
    const a = r.int(2, 12);
    return { q: `The total surface area of a cube is ${6 * a * a} cm². What is its volume?`,
      ...options(r, a * a * a, [a * a, 6 * a * a * a, (a + 1) * (a + 1) * (a + 1)], cu('cm'), { min: 1 }),
      ex: `Each of the 6 faces is ${6 * a * a} ÷ 6 = ${a * a} cm², so the side is ${a} cm and the volume is ${a}³ = ${a * a * a} cm³.` };
  }),
  F('cost', MS, (r) => {
    const l = r.int(6, 30), w = r.int(4, l), h = r.int(3, 5), rate = r.pick([20, 25, 40, 50, 75, 120, 150]), v = r.pick(['floor', 'fence', 'walls']);
    if (v === 'floor') return { q: `What is the cost of tiling a ${l} m × ${w} m floor at ₹${rate} per m²?`,
      ...options(r, l * w * rate, [2 * (l + w) * rate, l * w * rate / 2, (l * w + 10) * rate], money, { min: 1 }), ex: `Area = ${l} × ${w} = ${l * w} m², so the cost = ${l * w} × ₹${rate} = ${money(l * w * rate)}.` };
    if (v === 'fence') return { q: `What is the cost of fencing a rectangular plot ${l} m long and ${w} m wide at ₹${rate} per metre?`,
      ...options(r, 2 * (l + w) * rate, [l * w * rate, (l + w) * rate, 2 * (l + w) * rate + rate * 4], money, { min: 1 }), ex: `Perimeter = 2(${l} + ${w}) = ${2 * (l + w)} m, so the cost = ${2 * (l + w)} × ₹${rate} = ${money(2 * (l + w) * rate)}.` };
    const A = 2 * h * (l + w);
    return { q: `A room is ${l} m long, ${w} m wide and ${h} m high. What is the cost of painting its four walls at ₹${rate} per m²?`,
      ...options(r, A * rate, [l * w * rate, (A + l * w) * rate, h * (l + w) * rate], money, { min: 1 }),
      ex: `Area of four walls = 2 × height × (length + breadth) = 2 × ${h} × ${l + w} = ${A} m². Cost = ${A} × ₹${rate} = ${money(A * rate)}.` };
  }),
  F('path', MS, (r) => {
    const L = r.int(12, 60), W = r.int(8, L), w = r.int(1, 4), out = r.chance(0.6);
    if (out) {
      const ans = (L + 2 * w) * (W + 2 * w) - L * W;
      return { q: `A rectangular garden ${L} m long and ${W} m wide has a path ${w} m wide all round it on the outside. What is the area of the path?`,
        ...options(r, ans, [(L + w) * (W + w) - L * W, 2 * w * (L + W), ans + 4 * w], sq('m'), { min: 1 }),
        ex: `With the path, the plot is ${L + 2 * w} m × ${W + 2 * w} m = ${(L + 2 * w) * (W + 2 * w)} m². Path = ${(L + 2 * w) * (W + 2 * w)} − ${L * W} = ${ans} m².` };
    }
    const ans = L * W - (L - 2 * w) * (W - 2 * w);
    return { q: `A rectangular lawn ${L} m long and ${W} m wide has a path ${w} m wide running all round it on the inside. What is the area of the path?`,
      ...options(r, ans, [2 * w * (L + W), L * W - (L - w) * (W - w), ans + 4 * w * w], sq('m'), { min: 1 }),
      ex: `Inside the path the lawn is ${L - 2 * w} m × ${W - 2 * w} m = ${(L - 2 * w) * (W - 2 * w)} m². Path = ${L * W} − ${(L - 2 * w) * (W - 2 * w)} = ${ans} m².` };
  }),
  F('cylinder', MS, (r) => {
    const k = r.int(1, 3), R = 7 * k, h = r.int(5, 30), vol = 22 * 7 * k * k * h, csa = 44 * k * h;
    if (r.chance(0.5)) return { q: `A cylindrical water tank has a radius of ${R} cm and a height of ${h} cm. How many litres does it hold? (Take π = 22/7; 1 litre = 1,000 cm³.)`,
      ...options(r, vol / 1000, [vol / 100, csa / 1000, round2(vol / 1000 * 2)], litres, { min: 0.01 }),
      ex: `Volume = πr²h = 22/7 × ${R}² × ${h} = ${num(vol)} cm³ = ${num(vol / 1000)} litres.` };
    return { q: `What is the curved surface area of a cylinder of radius ${R} cm and height ${h} cm? (Take π = 22/7.)`,
      ...options(r, csa, [csa / 2, vol, csa + 2 * 22 * 7 * k * k], sq('cm'), { min: 1 }),
      ex: `Curved surface area = 2πrh = 2 × 22/7 × ${R} × ${h} = ${num(csa)} cm².` };
  }),
  F('scale', S, (r) => {
    if (r.chance(0.4)) {
      const p = r.pick([10, 20, 25, 30, 40, 50]), q = r.pick([10, 20, 25, 30, 40]), ch = round2(p - q - p * q / 100);
      const show = (/** @type {number} */ x) => x === 0 ? 'No change' : x > 0 ? `${pct(x)} increase` : `${pct(-x)} decrease`;
      return { q: `The length of a rectangle is increased by ${p}% and its breadth is decreased by ${q}%. What happens to its area?`,
        ...options(r, ch, [p - q, -(p * q / 100), round2(p - q + p * q / 100)], show, { step: 2.5 }),
        ex: `Area changes by ×${num(1 + p / 100)} × ${num(1 - q / 100)} = ×${num((1 + p / 100) * (1 - q / 100))}: ${p} − ${q} − ${p} × ${q} ÷ 100 = ${minus(ch)}%, a ${show(ch).toLowerCase()}.` };
    }
    const v = r.pick(['square', 'circle', 'cube']), p = r.pick(v === 'cube' ? [10, 20, 50, 100] : [10, 20, 25, 30, 40, 50]);
    const f = 1 + p / 100, ans = round2((v === 'cube' ? f * f * f : f * f) * 100 - 100);
    const what = v === 'square' ? `The side of a square is increased by ${p}%. By what percentage does its area increase?`
      : v === 'circle' ? `The radius of a circle is increased by ${p}%. By what percentage does its area increase?`
        : `Each edge of a cube is increased by ${p}%. By what percentage does its volume increase?`;
    return { q: what, ...options(r, ans, [v === 'cube' ? 3 * p : 2 * p, p, round2(ans / 2)], pct, { min: 1, step: 5 }),
      ex: `Lengths grow by ×${num(f)}, so ${v === 'cube' ? `volume grows by ×${num(f)}³ = ×${num(f * f * f)}` : `area grows by ×${num(f)}² = ×${num(f * f)}`}: an increase of ${pct(ans)}.` };
  }),
];

/* ========================================================== simplify */
const simplify = [
  F('bodmas', EM, (r, level) => until(() => {
    const a = r.int(2, 40), b = r.int(2, 12), c = r.int(2, 12), e = r.int(2, 9), d = e * r.int(2, 12);
    if (level === 'entry' || r.chance(0.5)) {
      const ans = a + b * c - d / e;
      const ltr = round2(((a + b) * c - d) / e);
      return { q: `What is ${a} + ${b} × ${c} − ${d} ÷ ${e}?`, ...options(r, ans, [ltr, (a + b) * c - d / e, a + b * c - d], num),
        ex: `Multiply and divide first: ${b} × ${c} = ${b * c} and ${d} ÷ ${e} = ${d / e}. Then ${a} + ${b * c} − ${d / e} = ${ans}.` };
    }
    const ans = a * (b + c) - (e * e) / 1;
    return { q: `What is ${a} × (${b} + ${c}) − ${e}²?`, ...options(r, ans, [a * b + c - e * e, a * (b + c) - 2 * e, (a * (b + c) - e) * e], num),
      ex: `Brackets first: ${b} + ${c} = ${b + c}; then ${a} × ${b + c} = ${a * (b + c)}; ${e}² = ${e * e}. So ${a * (b + c)} − ${e * e} = ${ans}.` };
  })),
  F('fraction-percent', EM, (r) => {
    const F8 = [[12.5, 1, 8], [25, 1, 4], [37.5, 3, 8], [62.5, 5, 8], [87.5, 7, 8], [20, 1, 5], [40, 2, 5], [75, 3, 4], [60, 3, 5]];
    const [P, n, d] = r.pick(F8);
    if (r.chance(0.6)) {
      const N = d * r.int(10, 150), ans = N * n / d;
      return { q: `Without a calculator: what is ${num(P)}% of ${num(N)}?`, ...options(r, ans, [N * P / 10, ans + N / d, N - ans], num, { min: 1 }),
        ex: `${num(P)}% = ${n}/${d}, so ${num(N)} × ${n}/${d} = ${num(ans)}.` };
    }
    return { q: `What is ${n}/${d} written as a percentage?`, ...options(r, P, [n * 10 + d, round2(d / n * 10), P + 12.5], pct, { min: 1, max: 100 }),
      ex: `${n} ÷ ${d} = ${num(n / d)}, and × 100 gives ${pct(P)}.` };
  }),
  F('roots', EM, (r, level) => {
    const v = level === 'entry' ? r.pick(['sqrt', 'square']) : r.pick(['sqrt', 'product', 'cube']);
    if (v === 'sqrt') { const k = r.int(11, 35); return { q: `What is the square root of ${num(k * k)}?`, ...options(r, k, [k + 1, k - 1, k + 2], num, { min: 1 }), ex: `${k} × ${k} = ${num(k * k)}, so √${num(k * k)} = ${k}.` }; }
    if (v === 'square') { const k = 5 + 10 * r.int(1, 9); return { q: `What is ${k}²?`, ...options(r, k * k, [k * k - 25, k * k + 25, (k - 5) * (k + 5) + 100], num, { min: 1 }),
      ex: `For a number ending in 5: (${(k - 5) / 10} × ${(k + 5) / 10}) followed by 25 = ${num(k * k)}.` }; }
    if (v === 'cube') { const k = r.int(2, 15); return { q: `What is the cube root of ${num(k * k * k)}?`, ...options(r, k, [k + 1, k - 1, k * 2], num, { min: 1 }), ex: `${k} × ${k} × ${k} = ${num(k * k * k)}.` }; }
    const s = r.pick([2, 3, 5, 6, 7]), m = r.int(2, 6), n = r.int(2, 6), a = s * m * m, b = s * n * n;
    return { q: `What is √${a} × √${b}?`, ...options(r, s * m * n, [m * n, s * m * n * 2, s * (m + n)], num, { min: 1 }),
      ex: `√${a} × √${b} = √(${a} × ${b}) = √${a * b} = ${s * m * n}.` };
  }),
  F('decimals', EM, (r) => {
    if (r.chance(0.5)) {
      const x = r.int(11, 99), y = r.int(2, 9), ans = round2(x * y / 100);
      return { q: `What is ${num(x / 10)} × ${num(y / 10)}?`, ...options(r, ans, [ans * 10, round2(ans / 10), round2(ans + 0.1)], num, { min: 0.01 }),
        ex: `${x} × ${y} = ${x * y}; there are two decimal places in all, so ${num(ans)}.` };
    }
    const q = r.int(2, 9), ans = r.int(2, 20), x = round2(ans * q / 100);
    return { q: `What is ${num(x)} ÷ ${num(q / 100)}?`, ...options(r, ans, [ans * 10, round2(ans / 10), ans + 1], num, { min: 0.01 }),
      ex: `Multiply both by 100: ${num(x * 100)} ÷ ${q} = ${ans}.` };
  }),
  F('missing', MS, (r) => until(() => {
    const p = r.pick([10, 12, 15, 20, 25, 30, 40, 60, 75]), N = 20 * r.int(10, 100), m = r.int(3, 25);
    const rhs = p * N / 100;
    if (!Number.isInteger(rhs) || rhs % m) return null;
    const ans = rhs / m;
    return { q: `Find the missing number: ? × ${m} = ${p}% of ${num(N)}`, ...options(r, ans, [rhs, ans + m, round2(N / m)], num, { min: 1 }),
      ex: `${p}% of ${num(N)} = ${num(rhs)}. So ? = ${num(rhs)} ÷ ${m} = ${num(ans)}.` };
  })),
  F('approximate', MS, (r) => until(() => {
    const A = r.int(20, 90), B = r.int(10, 40), Cd = r.pick([4, 5, 8, 10, 12, 15, 20, 25]);
    if ((A * B) % Cd) return null;
    const ans = A * B / Cd;
    const j = () => round2(r.int(1, 19) / 100 * (r.chance(0.5) ? 1 : -1));
    const a1 = round2(A + j()), b1 = round2(B + j()), c1 = round2(Cd + j());
    const exact = a1 * b1 / c1;
    if (Math.abs(exact - ans) / ans > 0.04) return null;
    const wrong = [Math.round(ans * 0.75), Math.round(ans * 1.3), Math.round(ans * 1.6), Math.round(ans * 0.5)];
    return { q: `Which is closest to ${num(a1)} × ${num(b1)} ÷ ${num(c1)}?`, ...options(r, ans, r.shuffle(wrong), num),
      ex: `Round to friendly numbers: ${A} × ${B} ÷ ${Cd} = ${num(ans)}. (The exact value is about ${num(exact)}.)` };
  })),
  F('compare', MS, (r) => until(() => {
    const pool = [[1, 2], [2, 3], [3, 4], [3, 5], [4, 7], [5, 8], [5, 9], [7, 10], [7, 12], [5, 6], [4, 9], [3, 8], [2, 5], [6, 11], [8, 13], [9, 14]];
    const fs = r.shuffle(pool).slice(0, 4), vals = fs.map(([a, b]) => a / b);
    if (new Set(vals).size < 4) return null;
    const big = r.chance(0.5), pickV = big ? Math.max(...vals) : Math.min(...vals), ans = fs[vals.indexOf(pickV)];
    return { q: `Which of these fractions is the ${big ? 'largest' : 'smallest'}?`, ...options(r, `${ans[0]}/${ans[1]}`, fs.filter(f => f !== ans).map(f => `${f[0]}/${f[1]}`), String),
      ex: `As decimals: ${fs.map(([a, b]) => `${a}/${b} ≈ ${(a / b).toFixed(3)}`).join(', ')}. The ${big ? 'largest' : 'smallest'} is ${ans[0]}/${ans[1]}.` };
  }), false),
  F('powers', S, (r) => until(() => {
    const b = r.pick([2, 3, 5]), x = r.int(2, 9), y = r.int(2, 9), z = r.int(2, 12), e = x + y - z;
    if (e < 0 || e > (b === 2 ? 10 : b === 3 ? 6 : 4)) return null;
    const ans = Math.pow(b, e);
    return { q: `What is ${b}^${x} × ${b}^${y} ÷ ${b}^${z}?`, ...options(r, ans, [Math.pow(b, e + 1), e > 0 ? Math.pow(b, e - 1) : b * b, b * e], num, { min: 1 }),
      ex: `Add the powers when multiplying and subtract when dividing: ${b}^(${x} + ${y} − ${z}) = ${b}^${e} = ${num(ans)}.` };
  })),
];

const FORMATS = {
  percent, profit, ratio: ratioF, average, interest, timework, speed, numbers, ages, data, mixture, probability, mensuration, simplify,
};

module.exports = { TOPICS, FORMATS };
