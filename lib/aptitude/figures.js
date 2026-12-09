// @ts-check
// Non-verbal reasoning formats: figures described here, drawn by the page
// (aitest/figures.js). See lib/aptitude/core.js for the format contract.
//
// A figure is { k, n, r, f, d, m, x }:
//   k  shape: 'arrow' | 'poly' | 'star' | 'flag' | 'L' | 'clock' | 'half'
//   n  sides of a poly (3-8) or points of a star (4-8); 0 otherwise
//   r  rotation in degrees, clockwise (arrow, flag, L, half; the hand of a clock);
//      always 0 for poly and star, which are drawn upright
//   f  1 when the shape is shaded (arrow, poly, star, flag, L); always 0 for clock and half
//   d  dots in a row under the shape (0-8)
//   m  small square in a corner: -1 none, 0 top left, 1 top right, 2 bottom right, 3 bottom left
//   x  1 when the shape is mirrored left to right (only flag and L, which have no mirror symmetry)
//
// Question layouts (q.fig):
//   { seq: [4 figures], opts }          which comes next (a row ending in "?")
//   { opts }                            odd one out: the four options are the figures
//   { grid: [8 figures], opts }         3 x 3 matrix read row by row, the last cell missing
//   { pair: [A, B, C], opts }           A is to B as C is to ?
//   { given, line, opts }               the mirror image of `given`; line 'vertical' (mirror
//                                       to the right) or 'horizontal' (water below)
// opts is always four figures, exactly one right, no two alike.
'use strict';
const C = require('./core');

const { ALL, MID_UP } = C;
const SENIOR = ['senior'];

const TOPICS = [
  { key: 'figseries', name: 'Figure series', d: 'Which figure comes next',
    tip: 'Figure series: change one feature at a time - rotation, number of sides, dots, shading, position - and track each across the series.' },
  { key: 'figodd', name: 'Odd figure out', d: 'Mirror images and broken rules',
    tip: 'Odd figure out: a rotation keeps a shape the same way round; a mirror image flips it. Then check counts: sides, points and dots.' },
  { key: 'figmatrix', name: 'Figure matrices', d: 'Complete the 3 × 3 grid',
    tip: 'Matrices: read across each row, then down each column; a feature either stays fixed, changes by a steady step, or appears once in every row.' },
  { key: 'figanalogy', name: 'Figure analogies', d: 'A is to B as C is to ?',
    tip: 'Figure analogies: list every change from the first figure to the second (turn, flip, shading, dots, sides), then make exactly those changes to the third.' },
  { key: 'mirror', name: 'Mirror images', d: 'Mirror and water images',
    tip: 'Mirror images: in a mirror beside the figure left and right swap; in water below it top and bottom swap. Nothing is turned.' },
];

/* --------------------------------------------------------------- figures */
const ROT = ['arrow', 'flag', 'L', 'clock', 'half'];
const SHADE = ['arrow', 'poly', 'star', 'flag', 'L'];
const SIDED = ['poly', 'star'];
const CHIRAL = ['flag', 'L'];
const NAME = { arrow: 'arrow', poly: 'polygon', star: 'star', flag: 'flag', L: 'L-shape', clock: 'clock hand', half: 'half-shaded circle' };
const POLY = { 3: 'triangle', 4: 'square', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon' };
const CORNER = ['top left', 'top right', 'bottom right', 'bottom left'];

const norm = (/** @type {number} */ r) => ((r % 360) + 360) % 360;
/** @typedef {{ k: string, n: number, r: number, f: number, d: number, m: number, x: number }} Fig */
/** A full figure with defaults. @param {Partial<Fig> & { k: string }} o @returns {Fig} */
const fig = o => ({ n: 0, r: 0, f: 0, d: 0, m: -1, x: 0, ...o });
/** Two figures look the same exactly when their keys are equal. */
const fkey = (/** @type {any} */ f) => [f.k, f.n || 0, norm(f.r || 0), f.f ? 1 : 0, f.d || 0, f.m == null ? -1 : f.m, f.x ? 1 : 0].join('|');
/** A figure the page can draw and that follows the rules above. */
function valid(/** @type {Fig} */ f) {
  if (f.d < 0 || f.d > 8 || f.m < -1 || f.m > 3) return false;
  if (f.k === 'poly' && (f.n < 3 || f.n > 8)) return false;
  if (f.k === 'star' && (f.n < 4 || f.n > 8)) return false;
  if (!SIDED.includes(f.k) && f.n !== 0) return false;
  if (!ROT.includes(f.k) && norm(f.r) !== 0) return false;
  if (!SHADE.includes(f.k) && f.f) return false;
  if (!CHIRAL.includes(f.k) && f.x) return false;
  return true;
}
const describe = (/** @type {Fig} */ f) => f.k === 'poly' ? POLY[f.n] : f.k === 'star' ? `${f.n}-pointed star` : NAME[f.k];
/** "a hexagon", "an L-shape", "an arrow" */
const aShape = (/** @type {Fig} */ f) => (/^([aeiou]|L-)/i.test(describe(f)) ? 'an ' : 'a ') + describe(f);

/** A random base figure of kind k. @param {C.R} r @param {string} k @param {{ rot?: number }} [o] */
function base(r, k, o = {}) {
  return fig({
    k,
    n: k === 'poly' ? r.int(3, 6) : k === 'star' ? r.int(4, 6) : 0,
    r: ROT.includes(k) ? (o.rot || 45) * r.int(0, 360 / (o.rot || 45) - 1) : 0,
    f: SHADE.includes(k) ? r.int(0, 1) : 0,
  });
}

/**
 * The question: the answer among three wrong figures, shuffled. Throws when
 * fewer than three distinct valid wrong figures are offered.
 * @param {C.R} r @param {Fig} ans @param {Fig[]} wrong
 */
function figOptions(r, ans, wrong) {
  const seen = new Set([fkey(ans)]), out = [];
  for (const w of wrong) {
    if (out.length === 3) break;
    if (!valid(w)) continue;
    const k = fkey(w); if (seen.has(k)) continue;
    seen.add(k); out.push(w);
  }
  if (out.length < 3 || !valid(ans)) throw new Error('not enough figures');
  const opts = r.shuffle([ans, ...out]);
  return { options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: opts.indexOf(ans), opts };
}
const letter = (/** @type {number} */ i) => 'ABCD'[i];
const sentence = (/** @type {string[]} */ xs) => C.list(xs);

/* ---------------------------------------------------- rule inference */
// The generators check their own answers with these: the answer must be the
// only option that continues every feature by the simplest rule the shown
// figures support. (The tests check again with an independent copy.)
const FEATURES = ['k', 'n', 'r', 'f', 'd', 'm', 'x'];
const MOD = { r: 360, m: 4 };
/** @param {string} feat @param {any} a @param {any} b */
const diff = (feat, a, b) => MOD[feat] ? (((b - a) % MOD[feat]) + MOD[feat]) % MOD[feat] : b - a;
/** @param {string} feat @param {any} a @param {number} s */
const step = (feat, a, s) => MOD[feat] ? (a === -1 ? -1 : ((a + s) % MOD[feat] + MOD[feat]) % MOD[feat]) : a + s;
const same = (/** @type {any} */ a, /** @type {any} */ b) => a === b;

/** The next value after four: constant, alternating, or a steady step. */
function nextValue(/** @type {string} */ feat, /** @type {any[]} */ v) {
  if (v.every(x => same(x, v[0]))) return v[0];
  if (same(v[0], v[2]) && same(v[1], v[3])) return v[2];
  if (typeof v[0] === 'number' && !(feat === 'm' && v.includes(-1))) {
    const d = diff(feat, v[0], v[1]);
    if (v.every((x, i) => !i || diff(feat, v[i - 1], x) === d)) return step(feat, v[3], d);
  }
  throw new Error('no rule for ' + feat);
}
function nextInSeries(/** @type {Fig[]} */ seq) {
  /** @type {any} */ const out = {};
  for (const f of FEATURES) out[f] = nextValue(f, seq.map(s => /** @type {any} */ (s)[f]));
  return /** @type {Fig} */ (out);
}

/** The missing value of a 3 x 3 grid (8 cells shown) by every rule that fits; they must agree. */
function gridValue(/** @type {string} */ feat, /** @type {any[]} */ g) {
  const at = (/** @type {number} */ i, /** @type {number} */ j) => g[i * 3 + j];
  const preds = [];
  // the same down each column
  if ([0, 1, 2].every(j => same(at(0, j), at(1, j))) && same(at(2, 0), at(0, 0)) && same(at(2, 1), at(0, 1))) preds.push(at(0, 2));
  // the same along each row
  if ([0, 1].every(i => same(at(i, 0), at(i, 1)) && same(at(i, 1), at(i, 2))) && same(at(2, 0), at(2, 1))) preds.push(at(2, 0));
  // each row holds the same three different values
  const set0 = [at(0, 0), at(0, 1), at(0, 2)], set1 = [at(1, 0), at(1, 1), at(1, 2)];
  const distinct3 = (/** @type {any[]} */ s) => new Set(s).size === 3;
  if (distinct3(set0) && distinct3(set1) && set1.every(v => set0.includes(v)) && !same(at(2, 0), at(2, 1)) && set0.includes(at(2, 0)) && set0.includes(at(2, 1)))
    preds.push(set0.find(v => !same(v, at(2, 0)) && !same(v, at(2, 1))));
  if (typeof g[0] === 'number' && !(feat === 'm' && g.includes(-1))) {
    // a steady step along the rows, the same in every row
    const s = diff(feat, at(0, 0), at(0, 1));
    if ([0, 1].every(i => diff(feat, at(i, 0), at(i, 1)) === s && diff(feat, at(i, 1), at(i, 2)) === s) && diff(feat, at(2, 0), at(2, 1)) === s) preds.push(step(feat, at(2, 1), s));
    // a steady step down the columns, the same in every column
    const t = diff(feat, at(0, 0), at(1, 0));
    if ([0, 1].every(j => diff(feat, at(0, j), at(1, j)) === t && diff(feat, at(1, j), at(2, j)) === t) && diff(feat, at(0, 2), at(1, 2)) === t) preds.push(step(feat, at(1, 2), t));
  }
  if (!preds.length) throw new Error('no grid rule for ' + feat);
  if (preds.some(p => !same(p, preds[0]))) throw new Error('rules disagree for ' + feat);
  return preds[0];
}
function gridAnswer(/** @type {Fig[]} */ g) {
  /** @type {any} */ const out = {};
  // The shape as a whole (kind, sides, angle, mirroring) first: rows of three
  // different shapes are a rule of their own. Failing that, feature by feature
  // (an angle that turns by a steady step, say).
  const shape = (/** @type {Fig} */ c) => [c.k, c.n, norm(c.r), c.x].join('|');
  let whole = null;
  try { whole = gridValue('shape', g.map(shape)); } catch { whole = null; }
  if (whole) {
    const c = g.find(x => shape(x) === whole);
    Object.assign(out, { k: c.k, n: c.n, r: norm(c.r), x: c.x });
  } else for (const f of ['k', 'n', 'r', 'x']) out[f] = gridValue(f, g.map(c => /** @type {any} */ (c)[f]));
  for (const f of ['f', 'd', 'm']) out[f] = gridValue(f, g.map(c => /** @type {any} */ (c)[f]));
  return /** @type {Fig} */ (out);
}

/** The change from A to B, made to C. */
function applyChange(/** @type {Fig} */ A, /** @type {Fig} */ B, /** @type {Fig} */ Cf) {
  const flip = A.x !== B.x;
  const turn = norm(B.r - (flip ? -A.r : A.r));
  return fig({
    k: Cf.k, n: Cf.n + (B.n - A.n), r: norm((flip ? -Cf.r : Cf.r) + turn), x: flip ? 1 - Cf.x : Cf.x,
    f: A.f !== B.f ? 1 - Cf.f : Cf.f, d: Cf.d + (B.d - A.d), m: Cf.m < 0 ? Cf.m : (Cf.m + diff('m', A.m, B.m)) % 4,
  });
}

/** Self-check: exactly one option is the expected figure, and it is the marked one. */
function check(/** @type {Fig} */ expect, /** @type {{ opts: Fig[], correct: number }} */ o) {
  const k = fkey(expect);
  if (fkey(o.opts[o.correct]) !== k || o.opts.filter(f => fkey(f) === k).length !== 1) throw new Error('answer check failed');
}

/* ------------------------------------------------------- figure series */
/**
 * @param {C.R} r
 * @param {string} level
 */
function series(r, level) {
  const count = level === 'entry' ? 1 : level === 'mid' ? 2 : 3;
  const k = r.pick(['arrow', 'poly', 'star', 'flag', 'L', 'clock', 'half']);
  const kinds = ['arrow', 'poly', 'star', 'flag', 'L', 'clock', 'half'];
  /** @type {string[]} */ const feats = [];
  if (ROT.includes(k)) feats.push('rot');
  if (SIDED.includes(k)) feats.push('sides');
  if (SHADE.includes(k)) feats.push('fill');
  feats.push('dots', 'marker');
  if (level !== 'entry') feats.push('alt');
  // Usually the shape itself changes (rotation or sides); otherwise it may
  // alternate with a second shape, but never both.
  /** @type {string[]} */ const lead = feats.filter(f => f === 'rot' || f === 'sides');
  const rest = feats.filter(f => !lead.includes(f) && f !== 'alt');
  const use = new Set(lead.length && r.chance(0.7)
    ? lead.concat(r.shuffle(rest)).slice(0, count)
    : r.shuffle(rest.concat(feats.includes('alt') ? ['alt'] : [])).slice(0, count));
  const neg = level === 'senior' && r.chance(0.4) ? -1 : 1;
  const rstep = (k === 'clock' ? r.pick([30, 60, 90]) : r.pick([45, 90, 135])) * neg;
  const b = base(r, k, { rot: k === 'clock' ? 30 : 45 });
  const n0 = k === 'poly' ? r.int(3, 4) : k === 'star' ? 4 : 0;
  const dUp = !(level === 'senior' && r.chance(0.35));
  const d0 = dUp ? r.int(0, 2) : r.int(5, 7), dFixed = r.int(0, 3);
  const m0 = r.int(0, 3), mstep = level === 'senior' && r.chance(0.4) ? -1 : 1, mFixed = r.chance(0.5) ? -1 : r.int(0, 3);
  const f0 = r.int(0, 1);
  const other = fig({ ...base(r, r.pick(kinds.filter(x => x !== k)), { rot: 90 }) });
  const at = (/** @type {number} */ i) => {
    const alt = use.has('alt') && i % 2 === 1;
    const main = fig({
      k, n: use.has('sides') ? n0 + i : (SIDED.includes(k) ? b.n : 0),
      r: use.has('rot') ? norm(b.r + i * rstep) : b.r,
      f: SHADE.includes(k) ? (use.has('fill') ? (f0 + i) % 2 : b.f) : 0,
    });
    const shape = alt ? { k: other.k, n: other.n, r: other.r, f: SHADE.includes(other.k) ? (use.has('fill') ? (f0 + i) % 2 : other.f) : 0, x: 0 } : main;
    return fig({ ...shape, d: use.has('dots') ? d0 + (dUp ? i : -i) : dFixed, m: use.has('marker') ? ((m0 + mstep * i) % 4 + 4) % 4 : mFixed });
  };
  const seq = [0, 1, 2, 3].map(at), ans = at(4);
  /** @type {Fig[]} */ const wrong = [];
  const vary = (/** @type {Partial<Fig>} */ o) => wrong.push(fig({ ...ans, ...o }));
  if (use.has('rot')) { vary({ r: norm(ans.r + rstep) }); vary({ r: norm(ans.r + 180) }); vary({ r: norm(ans.r - 2 * rstep) }); }
  if (use.has('sides')) { vary({ n: ans.n + 1 }); vary({ n: ans.n - 1 }); }
  if (use.has('dots')) { vary({ d: ans.d + 1 }); vary({ d: ans.d - 1 }); }
  if (use.has('fill')) vary({ f: 1 - ans.f });
  if (use.has('marker')) { vary({ m: (ans.m + 2) % 4 }); vary({ m: (ans.m + 1) % 4 }); }
  if (use.has('alt')) vary({ k: seq[3].k, n: seq[3].n, r: seq[3].r, f: seq[3].f });
  const shuffled = r.shuffle(wrong);
  shuffled.push(seq[3]);
  if (SHADE.includes(ans.k) && !use.has('fill')) shuffled.push(fig({ ...ans, f: 1 - ans.f }));
  if (!use.has('dots')) shuffled.push(fig({ ...ans, d: ans.d + 1 }));
  if (!use.has('marker')) shuffled.push(fig({ ...ans, m: ans.m === -1 ? 0 : -1 }));
  const o = figOptions(r, ans, shuffled);
  check(nextInSeries(seq), o);
  const why = [];
  if (use.has('rot')) why.push(`the ${NAME[k]} turns ${Math.abs(rstep)}° ${rstep > 0 ? 'clockwise' : 'anticlockwise'} each step`);
  if (use.has('sides')) why.push(k === 'poly' ? `the shape gains one side each step (${POLY[n0]} to ${POLY[n0 + 3]}, so next ${C.an(POLY[n0 + 4])})` : `the star gains one point each step (so next a ${n0 + 4}-pointed star)`);
  if (use.has('alt')) why.push(`the shape alternates between ${aShape(seq[0])} and ${aShape(seq[1])}`);
  if (use.has('dots')) why.push(dUp ? 'one dot is added each step' : 'one dot is taken away each step');
  if (use.has('fill')) why.push('the shading switches on and off');
  if (use.has('marker')) why.push(`the small square moves one corner ${mstep > 0 ? 'clockwise' : 'anticlockwise'} each step`);
  return { q: 'Which figure comes next in the series?', options: o.options, correct: o.correct, fig: { seq, opts: o.opts },
    ex: `In this series ${sentence(why)}. Only figure ${letter(o.correct)} continues every change.` };
}

/* ----------------------------------------------------- odd figure out */
const DIAG = { 45: 1, 135: 2, 225: 3, 315: 0 };

/* ------------------------------------------------------------ matrices */
/** Latin squares of order 3: rows hold each value once; L1 and L2 never repeat a pair. */
const L1 = (/** @type {number} */ i, /** @type {number} */ j) => (i + j) % 3;
const L2 = (/** @type {number} */ i, /** @type {number} */ j) => (2 * i + j) % 3;

/** @param {C.R} r @param {(i: number, j: number) => Fig} cell @param {(ans: Fig) => Fig[]} wrongs @param {string} why */
function matrix(r, cell, wrongs, why) {
  const cells = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cells.push(cell(i, j));
  const grid = cells.slice(0, 8), ans = cells[8];
  const o = figOptions(r, ans, wrongs(ans).concat(r.shuffle(grid.filter(g => fkey(g) !== fkey(ans)))));
  check(gridAnswer(grid), o);
  return { q: 'Which figure completes the grid? Read across the rows and down the columns.', options: o.options, correct: o.correct,
    fig: { grid, opts: o.opts }, ex: `${why} Only figure ${letter(o.correct)} fits.` };
}

/* ----------------------------------------------------------- analogies */
/** @typedef {{ name: string, ok: (f: Fig) => boolean, apply: (f: Fig) => Fig, alts?: (f: Fig) => Fig[] }} Op */
/** @param {number} a @returns {Op} */
const turnOp = a => ({ name: `turns ${Math.abs(a)}° ${a > 0 ? 'clockwise' : 'anticlockwise'}`, ok: f => ROT.includes(f.k),
  apply: f => fig({ ...f, r: norm(f.r + a) }), alts: f => [fig({ ...f, r: norm(f.r - a) }), fig({ ...f, r: norm(f.r + 2 * a) })] });
/** @type {Op} */
const flipOp = { name: 'is flipped left to right (a mirror image)', ok: f => CHIRAL.includes(f.k),
  apply: f => fig({ ...f, r: norm(-f.r), x: 1 - f.x }), alts: f => [fig({ ...f, r: norm(f.r + 180) }), fig({ ...f, r: norm(180 - f.r), x: 1 - f.x })] };
/** @type {Op} */
const shadeOp = { name: 'switches its shading', ok: f => SHADE.includes(f.k), apply: f => fig({ ...f, f: 1 - f.f }) };
/** @param {number} k @returns {Op} */
const dotOp = k => ({ name: k > 0 ? `gains ${k === 1 ? 'a dot' : k + ' dots'}` : `loses ${k === -1 ? 'a dot' : -k + ' dots'}`, ok: f => f.d + k >= 0 && f.d + k <= 6,
  apply: f => fig({ ...f, d: f.d + k }), alts: f => [fig({ ...f, d: f.d + k + (k > 0 ? 1 : -1) }), fig({ ...f, d: f.d - k })] });
/** @type {Op} */
const sideOp = { name: 'gains one side (or point)', ok: f => SIDED.includes(f.k) && f.n < 8, apply: f => fig({ ...f, n: f.n + 1 }), alts: f => [fig({ ...f, n: f.n - 1 }), fig({ ...f, n: f.n + 2 })] };
/** @type {Op} */
const markOp = { name: 'moves its small square one corner clockwise', ok: f => f.m >= 0, apply: f => fig({ ...f, m: (f.m + 1) % 4 }), alts: f => [fig({ ...f, m: (f.m + 3) % 4 }), fig({ ...f, m: (f.m + 2) % 4 })] };

/**
 * @param {C.R} r
 * @param {Op[]} ops
 * @param {string[]} kindsA  kinds A may be
 * @param {string[]} kindsC  kinds C may be
 * @param {{ marker?: boolean, dots?: boolean }} [o]
 */
function analogy(r, ops, kindsA, kindsC, o = {}) {
  const make = (/** @type {string[]} */ kinds) => {
    const f = base(r, r.pick(kinds), { rot: 45 });
    f.d = o.dots ? r.int(1, 3) : 0;
    f.m = o.marker ? r.int(0, 3) : -1;
    if (CHIRAL.includes(f.k)) f.x = r.int(0, 1);
    return f;
  };
  const A = make(kindsA);
  let Cf = make(kindsC);
  for (let t = 0; t < 20 && fkey(Cf) === fkey(A); t++) Cf = make(kindsC);
  if (!ops.every(op => op.ok(A) && op.ok(Cf))) throw new Error('retry');
  const run = (/** @type {Fig} */ f, /** @type {Op[]} */ list) => list.reduce((acc, op) => op.apply(acc), f);
  const B = run(A, ops), ans = run(Cf, ops);
  /** @type {Fig[]} */ const wrong = [];
  ops.forEach((op, i) => {
    const partial = run(Cf, ops.filter((_, k) => k !== i));   // this change left out
    if (ops.length > 1) wrong.push(partial);
    if (op.alts) wrong.push(...op.alts(partial));                // this change made wrongly
  });
  const extra = [Cf];
  if (SHADE.includes(ans.k) && !ops.includes(shadeOp)) extra.push(fig({ ...ans, f: 1 - ans.f }));
  if (ROT.includes(ans.k)) extra.push(fig({ ...ans, r: norm(ans.r + 90) }), fig({ ...ans, r: norm(ans.r + 180) }));
  extra.push(fig({ ...ans, d: ans.d + 1 }), fig({ ...ans, d: ans.d - 1 }));
  if (SIDED.includes(ans.k)) extra.push(fig({ ...ans, n: ans.n + 1 }), fig({ ...ans, n: ans.n - 1 }));
  extra.push(A, B);
  const opt = figOptions(r, ans, r.shuffle(wrong).concat(extra));
  check(applyChange(A, B, Cf), opt);
  return { q: 'The first figure is changed into the second. Make the same change to the third: which figure do you get?', options: opt.options, correct: opt.correct,
    fig: { pair: [A, B, Cf], opts: opt.opts }, ex: `From the first figure to the second, the shape ${sentence(ops.map(x => x.name))}. Making the same change to the third gives figure ${letter(opt.correct)}.` };
}

/* --------------------------------------------------------------- mirrors */
const VM = [1, 0, 3, 2], HM = [3, 2, 1, 0];
const vMirror = (/** @type {Fig} */ f) => fig({ ...f, r: norm(-f.r), x: CHIRAL.includes(f.k) ? 1 - f.x : 0, m: f.m < 0 ? -1 : VM[f.m] });
const hMirror = (/** @type {Fig} */ f) => fig({ ...f, r: norm(180 - f.r), x: CHIRAL.includes(f.k) ? 1 - f.x : 0, m: f.m < 0 ? -1 : HM[f.m] });
const turn180 = (/** @type {Fig} */ f) => fig({ ...f, r: norm(f.r + 180), m: f.m < 0 ? -1 : (f.m + 2) % 4 });
/** @param {C.R} r @param {Fig} given @param {'vertical' | 'horizontal'} line */
function mirrorQ(r, given, line) {
  const ans = line === 'vertical' ? vMirror(given) : hMirror(given);
  const other = line === 'vertical' ? hMirror(given) : vMirror(given);
  const o = figOptions(r, ans, [given, other, turn180(given), fig({ ...ans, r: norm(ans.r + 90) })]);
  check(ans, o);
  const where = line === 'vertical' ? 'a mirror held to the right of it' : 'water below it';
  return { q: line === 'vertical' ? 'Which figure is the mirror image of the given figure, in a mirror held to its right?' : 'Which figure is the water image of the given figure (its reflection in water below it)?',
    options: o.options, correct: o.correct, fig: { given, line, opts: o.opts },
    ex: `In ${where}, ${line === 'vertical' ? 'left and right swap but top and bottom stay' : 'top and bottom swap but left and right stay'}. Figure ${letter(o.correct)} is that reflection; ${line === 'vertical' ? 'the water image' : 'the mirror image'} and a half turn are different figures.` };
}

/* ------------------------------------------------------------- formats */
/** @type {Record<string, Array<{ id: string, levels: string[], gen: (r: C.R, level: string) => any, none?: boolean }>>} */
const FORMATS = {
  figseries: [
    { id: 'next', levels: ALL, gen: series },
    { id: 'clock-hand', levels: ALL, gen: (r, level) => {
      const s0 = 30 * r.int(0, 11), st = r.pick(level === 'entry' ? [90, 30] : [60, 90, 150]) * (level === 'senior' && r.chance(0.5) ? -1 : 1);
      const growing = level !== 'entry';
      const d0 = r.int(0, 2), mm = level === 'senior' ? r.int(0, 3) : -1;
      const at = (/** @type {number} */ i) => fig({ k: 'clock', r: norm(s0 + i * st), d: growing ? d0 + i : 0, m: mm < 0 ? -1 : (mm + i) % 4 });
      const seq = [0, 1, 2, 3].map(at), ans = at(4);
      const o = figOptions(r, ans, r.shuffle([fig({ ...ans, r: norm(ans.r + st) }), fig({ ...ans, r: norm(ans.r + 180) }), fig({ ...ans, r: norm(ans.r - st) }), fig({ ...ans, d: ans.d + 1 }), fig({ ...ans, m: mm < 0 ? 0 : (ans.m + 1) % 4 }), fig({ ...ans, r: norm(ans.r + 30) })]));
      check(nextInSeries(seq), o);
      const why = [`the hand moves ${Math.abs(st)}° ${st > 0 ? 'clockwise' : 'anticlockwise'} (${Math.abs(st) / 30} hour mark${Math.abs(st) === 30 ? '' : 's'}) each step`];
      if (growing) why.push('one dot is added each step');
      if (mm >= 0) why.push('the small square moves one corner clockwise');
      return { q: 'Which figure comes next in the series?', options: o.options, correct: o.correct, fig: { seq, opts: o.opts },
        ex: `In this series ${sentence(why)}. Only figure ${letter(o.correct)} continues every change.` };
    } },
    { id: 'star-points', levels: MID_UP, gen: (r, level) => {
      const kind = r.pick(['star', 'poly']), n0 = kind === 'star' ? 4 : r.int(3, 4);
      const fill = r.chance(0.5), dd = level === 'senior';
      const at = (/** @type {number} */ i) => fig({ k: kind, n: n0 + i, f: fill ? i % 2 : 0, d: dd ? 4 - i : 0 });
      const seq = [0, 1, 2, 3].map(at), ans = at(4);
      const o = figOptions(r, ans, r.shuffle([fig({ ...ans, n: ans.n + 1 }), fig({ ...ans, n: ans.n - 1 }), fig({ ...ans, f: 1 - ans.f }), fig({ ...ans, d: ans.d + 1 }), fig({ ...ans, k: kind === 'star' ? 'poly' : 'star' })]));
      check(nextInSeries(seq), o);
      const why = [kind === 'star' ? 'the star gains one point each step' : 'the shape gains one side each step'];
      if (fill) why.push('the shading switches on and off');
      if (dd) why.push('one dot is taken away each step');
      return { q: 'Which figure comes next in the series?', options: o.options, correct: o.correct, fig: { seq, opts: o.opts },
        ex: `In this series ${sentence(why)}. Only figure ${letter(o.correct)} continues every change.` };
    } },
  ],

  figodd: [
    { id: 'mirror', levels: ALL, gen: (r, level) => {
      const k = r.pick(CHIRAL);
      const angles = r.shuffle(level === 'entry' ? [0, 90, 180, 270] : [0, 45, 90, 135, 180, 225, 270, 315]).slice(0, 4);
      const d = level === 'senior' ? r.int(1, 3) : 0, f = r.int(0, 1), x0 = r.int(0, 1);
      const odd = r.int(0, 3);
      const opts = angles.map((a, i) => fig({ k, r: a, f, d, x: i === odd ? 1 - x0 : x0 }));
      return { q: 'Three of these figures are the same shape turned to different angles. Which figure is different?',
        options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: odd, fig: { opts },
        ex: `Figure ${letter(odd)} is a mirror image of the others: turning a shape can never flip it over, so no rotation of the others matches it.` };
    } },
    { id: 'count', levels: MID_UP, gen: r => {
      const k = r.pick(SIDED);
      const ns = r.shuffle(k === 'poly' ? [3, 4, 5, 6, 7] : [4, 5, 6, 7]).slice(0, 4);
      const odd = r.int(0, 3), f = r.int(0, 1);
      const opts = ns.map((n, i) => fig({ k, n, f, d: i === odd ? (n === 7 || r.chance(0.5) ? n - 1 : n + 1) : n }));
      const unit = k === 'poly' ? 'sides' : 'points';
      return { q: 'Three of these figures follow the same rule. Which figure does not?', options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: odd, fig: { opts },
        ex: `In three figures the number of dots equals the number of ${unit}. Figure ${letter(odd)} has ${opts[odd].n} ${unit} but ${opts[odd].d} dots.` };
    } },
    { id: 'pointing', levels: MID_UP, gen: r => {
      const angles = r.shuffle([45, 135, 225, 315]);
      const odd = r.int(0, 3), f = r.int(0, 1);
      const opts = angles.map((a, i) => {
        const right = DIAG[a];
        return fig({ k: 'arrow', r: a, f, m: i === odd ? (right + r.pick([1, 2, 3])) % 4 : right });
      });
      return { q: 'Three of these figures follow the same rule. Which figure does not?', options: ['Figure A', 'Figure B', 'Figure C', 'Figure D'], correct: odd, fig: { opts },
        ex: `In three figures the small square sits in the corner the arrow points to. In figure ${letter(odd)} the arrow points to the ${CORNER[DIAG[angles[odd]]]} corner but the square is in the ${CORNER[opts[odd].m]}.` };
    } },
  ],

  figmatrix: [
    { id: 'progress', levels: ALL, gen: (r, level) => {
      const k = r.pick(SIDED), n0 = k === 'poly' ? r.int(3, 5) : r.int(4, 5), d0 = r.int(1, 2), f = r.int(0, 1);
      const rows = level !== 'entry', mark = level === 'senior';
      const why = [`across each row the ${k === 'poly' ? 'shape gains a side' : 'star gains a point'}`];
      if (rows) why.push('down each column one dot is added');
      if (mark) why.push('the small square moves one corner clockwise at each step along a row or down a column');
      return matrix(r, (i, j) => fig({ k, n: n0 + j, f, d: rows ? d0 + i : d0, m: mark ? (i + j) % 4 : -1 }),
        ans => [fig({ ...ans, n: ans.n - 1 }), fig({ ...ans, d: ans.d - 1 }), fig({ ...ans, n: ans.n + 1 }), fig({ ...ans, f: 1 - ans.f }), fig({ ...ans, m: mark ? (ans.m + 1) % 4 : 0 })],
        `In this grid ${sentence(why)}.`);
    } },
    { id: 'latin', levels: MID_UP, gen: (r, level) => {
      const shade = level === 'senior';
      const pool = shade ? [fig({ k: 'poly', n: r.int(3, 4) }), fig({ k: 'star', n: 5 }), fig({ k: 'poly', n: 6 }), fig({ k: 'star', n: 7 })]
        : [fig({ k: 'poly', n: r.int(3, 4) }), fig({ k: 'star', n: 5 }), fig({ k: 'poly', n: 6 }), r.chance(0.5) ? fig({ k: 'half', r: 90 * r.int(0, 3) }) : fig({ k: 'clock', r: 30 * r.int(1, 2) })];
      const shapes = r.shuffle(pool).slice(0, 3);
      const dots = r.shuffle([1, 2, 3]);
      const fills = r.shuffle([0, 1, r.int(0, 1)]);
      return matrix(r, (i, j) => {
        const s = shapes[L1(i, j)];
        return fig({ ...s, d: dots[L2(i, j)], f: shade && SHADE.includes(s.k) ? fills[j] : 0 });
      }, ans => [...shapes.map(s => fig({ ...s, d: ans.d, f: SHADE.includes(s.k) ? ans.f : 0 })), ...dots.map(d => fig({ ...ans, d }))],
      `Each row contains each of the three shapes once and each number of dots (1, 2 and 3) once${shade ? '; shading depends on the column' : ''}. The bottom row is missing ${aShape(shapes[L1(2, 2)])} with ${dots[L2(2, 2)]} dot${dots[L2(2, 2)] > 1 ? 's' : ''}.`);
    } },
    { id: 'rotate', levels: MID_UP, gen: (r, level) => {
      const k = r.pick(['arrow', 'half', 'clock', ...CHIRAL]);
      const a = k === 'clock' ? r.pick([30, 60, 90]) : r.pick([45, 90]), b = level === 'senior' ? r.pick([45, 90, 180]) * (r.chance(0.5) ? 1 : -1) : 0;
      const r0 = (k === 'clock' ? 30 : 45) * r.int(0, 7), f = SHADE.includes(k) ? r.int(0, 1) : 0;
      const cols = r.shuffle([0, 1, 2]);
      const why = [`across each row the ${NAME[k]} turns ${a}° clockwise`];
      if (b) why.push(`each row starts ${Math.abs(b)}° ${b > 0 ? 'clockwise' : 'anticlockwise'} of the row above`);
      else why.push('every row starts at the same angle');
      why.push(`the number of dots depends on the column (${cols.map(c => c + 1).join(', ')})`);
      return matrix(r, (i, j) => fig({ k, r: norm(r0 + a * j + b * i), f, d: cols[j] + 1 }),
        ans => [fig({ ...ans, r: norm(ans.r + a) }), fig({ ...ans, r: norm(ans.r - a) }), fig({ ...ans, r: norm(ans.r + 180) }), fig({ ...ans, d: ans.d + 1 })],
        `In this grid ${sentence(why)}.`);
    } },
  ],

  figanalogy: [
    { id: 'turn', levels: ALL, gen: (r, level) => {
      const a = level === 'entry' ? r.pick([90, 180]) : level === 'mid' ? r.pick([90, -90, 180]) : r.pick([45, -45, 135, -135, 90, -90]);
      return analogy(r, [turnOp(a)], ROT, ROT, { dots: level !== 'entry' });
    } },
    { id: 'change', levels: ALL, gen: (r, level) => {
      const pool = [shadeOp, dotOp(r.pick([1, 2])), sideOp];
      const ops = r.shuffle(pool).slice(0, level === 'entry' ? 1 : 2);
      const kinds = ops.includes(sideOp) ? SIDED : SHADE;
      return analogy(r, ops, kinds, kinds, { dots: true });
    } },
    { id: 'flip', levels: MID_UP, gen: (r, level) => {
      const ops = level === 'senior' ? [flipOp, r.pick([shadeOp, dotOp(1), markOp])] : [flipOp];
      return analogy(r, ops, CHIRAL, CHIRAL, { marker: ops.includes(markOp), dots: true });
    } },
    { id: 'two-step', levels: SENIOR, gen: r => {
      const ops = [turnOp(r.pick([90, -90, 180])), r.pick([shadeOp, dotOp(r.pick([1, -1])), markOp])];
      const kinds = ops[1] === shadeOp ? ROT.filter(k => SHADE.includes(k)) : ROT;
      return analogy(r, ops, kinds, kinds, { marker: ops.includes(markOp), dots: true });
    } },
  ],

  mirror: [
    { id: 'vertical', levels: ALL, gen: (r, level) => {
      const k = r.pick(CHIRAL);
      return mirrorQ(r, fig({ k, r: (level === 'entry' ? 90 : 45) * r.int(0, level === 'entry' ? 3 : 7), f: r.int(0, 1), x: r.int(0, 1), m: level === 'entry' ? -1 : r.int(-1, 3) }), 'vertical');
    } },
    { id: 'water', levels: MID_UP, gen: r => {
      const k = r.pick(CHIRAL);
      return mirrorQ(r, fig({ k, r: 45 * r.int(0, 7), f: r.int(0, 1), x: r.int(0, 1), m: r.int(-1, 3) }), 'horizontal');
    } },
    { id: 'clock', levels: ALL, gen: (r, level) => {
      const h = r.pick([1, 2, 4, 5, 7, 8, 10, 11]);
      return mirrorQ(r, fig({ k: 'clock', r: 30 * h, m: level === 'senior' ? r.int(0, 3) : -1 }), level === 'senior' && r.chance(0.5) ? 'horizontal' : 'vertical');
    } },
  ],
};

module.exports = { TOPICS, FORMATS, fkey, _internal: { fig, valid, nextInSeries, gridAnswer, applyChange, vMirror, hMirror } };
