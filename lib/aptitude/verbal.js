// @ts-check
// Verbal reasoning formats. All content comes from lib/verbal-bank.js, where
// every item was checked by hand; the code here only chooses, shuffles and
// words the questions. See lib/aptitude/core.js for the format contract.
'use strict';
const C = require('./core');
const VB = require('../verbal-bank');

const { ALL, MID_UP } = C;

const TOPICS = [
  { key: 'comprehension', name: 'Reading comprehension', d: 'True, false or cannot say; main idea; words in context',
    tip: 'Reading: answer from the passage alone. "Cannot say" is right whenever the passage neither confirms nor contradicts the statement.' },
  { key: 'synonyms', name: 'Synonyms', d: 'Words closest in meaning',
    tip: 'Vocabulary: read widely at work (reports, news) and note words you would not use yourself, with a synonym beside each.' },
  { key: 'antonyms', name: 'Antonyms', d: 'Words opposite in meaning',
    tip: 'Vocabulary: for each new word, learn one synonym and one opposite together.' },
  { key: 'wordanalogy', name: 'Word analogies', d: 'Find the shared relationship',
    tip: 'Word analogies: say the link between the first pair as a sentence ("a pen is used to write"), then test each option in the same sentence.' },
  { key: 'oddword', name: 'Odd word out', d: 'The word or pair that does not belong',
    tip: 'Odd word out: name the group the most words share (fruits, metals, days) before looking for the exception.' },
  { key: 'completion', name: 'Sentence completion', d: 'The word or words that fit the blanks',
    tip: 'Sentence completion: look for signal words ("although", "because", "so") that tell you whether the blank agrees with or contrasts the rest of the sentence.' },
  { key: 'spelling', name: 'Spelling', d: 'Correct and incorrect spellings',
    tip: 'Spelling: keep a list of the words you get wrong and learn them in families (double letters: accommodate, committee, embarrass).' },
  { key: 'errorspot', name: 'Spotting errors', d: 'Grammar: find the part with the error',
    tip: 'Grammar: check subject and verb agreement first, then tense, then prepositions ("senior to", "prefer to", "discuss" with no "about").' },
  { key: 'parajumble', name: 'Sentence order', d: 'Arrange sentences into a logical paragraph',
    tip: 'Sentence order: find the opening sentence (it introduces, and needs nothing before it), then follow linking words such as "then", "however" and "as a result".' },
  { key: 'idioms', name: 'Idioms and phrases', d: 'What common idioms mean',
    tip: 'Idioms: learn them in context; note each new idiom with a sentence you might say at work.' },
];

const TFCS = ['True', 'False', 'Cannot say'];
const quote = (/** @type {string} */ s) => `"${s}"`;

/** A passage question that is not true / false / cannot say. */
const passageQ = (/** @type {string} */ text, /** @type {string} */ question) => `Read the passage, then answer the question.\n\n${text}\n\nQuestion: ${question}`;

/**
 * Options from a right answer and wrong ones, all shown as they are.
 * @param {C.R} r @param {string} ans @param {string[]} wrong
 */
const choose = (r, ans, wrong) => C.options(r, ans, r.shuffle(wrong), String);

/** @type {Record<string, Array<{ id: string, levels: string[], gen: (r: C.R, level: string) => any, none?: boolean }>>} */
const FORMATS = {};

/* ------------------------------------------------------- comprehension */
FORMATS.comprehension = [
  { id: 'tfcs', levels: ALL, gen: r => {
    const p = r.pick(VB.PASSAGES), [stmt, ans, why] = r.pick(p.s);
    return { q: `Read the passage, then decide whether the statement is true, false, or cannot be determined from the passage alone.\n\n${p.text}\n\nStatement: ${stmt}`,
      ...C.fixed(TFCS, ans), ex: `${ans}. ${why}${ans === 'Cannot say' ? ' Use only what the passage states, not outside knowledge.' : ''}` };
  } },
  { id: 'supported', levels: ALL, gen: r => {
    const p = r.pick(VB.PASSAGES.filter(x => x.s.filter(s => s[1] !== 'True').length >= 3));
    const [ans, , why] = r.pick(p.s.filter(s => s[1] === 'True'));
    const wrong = r.shuffle(p.s.filter(s => s[1] !== 'True')).slice(0, 3);
    return { q: passageQ(p.text, 'Which of these statements is supported by the passage?'), ...choose(r, ans, wrong.map(w => w[0])),
      ex: `${quote(ans)} is supported: ${why} Each of the others is either contradicted by the passage or not covered by it.` };
  } },
  { id: 'contradicted', levels: MID_UP, gen: r => {
    const p = r.pick(VB.PASSAGES.filter(x => x.s.filter(s => s[1] !== 'False').length >= 3));
    const [ans, , why] = r.pick(p.s.filter(s => s[1] === 'False'));
    const wrong = r.shuffle(p.s.filter(s => s[1] !== 'False')).slice(0, 3);
    return { q: passageQ(p.text, 'Which of these statements does the passage contradict?'), ...choose(r, ans, wrong.map(w => w[0])),
      ex: `${quote(ans)} is contradicted: ${why} Of the others, ${wrong.filter(w => w[1] === 'True').length} ${wrong.filter(w => w[1] === 'True').length === 1 ? 'is' : 'are'} supported and ${wrong.filter(w => w[1] === 'Cannot say').length} cannot be decided from the passage; neither is a contradiction.` };
  } },
  { id: 'main-idea', levels: ALL, gen: r => {
    const p = r.pick(VB.PASSAGES.filter(x => x.main));
    const [ans, wrong, why] = /** @type {[string, string[], string]} */ (p.main);
    return { q: passageQ(p.text, 'Which of these best describes what the passage is about?'), ...choose(r, ans, wrong), ex: `${ans}. ${why}` };
  } },
  { id: 'word-in-context', levels: MID_UP, gen: r => {
    const p = r.pick(VB.PASSAGES.filter(x => x.wic && x.wic.length));
    const [word, ans, wrong, why] = r.pick(/** @type {any[]} */ (p.wic));
    return { q: passageQ(p.text, `As it is used in the passage, what does the word ${quote(word)} mean?`), ...choose(r, ans, wrong),
      ex: `Here ${quote(word)} means "${ans}". ${why}` };
  } },
];

/* ------------------------------------------------------ synonyms, antonyms */
FORMATS.synonyms = [
  { id: 'closest', levels: ALL, gen: r => {
    const [w, syn, , others] = r.pick(VB.WORDS);
    return { q: `Which word is closest in meaning to ${quote(w.toUpperCase())}?`, ...choose(r, syn, others), ex: `${quote(w)} means ${syn.toLowerCase()}.` };
  } },
  { id: 'reverse', levels: ALL, gen: r => {
    const [w, syn, , others] = r.pick(VB.WORDS);
    return { q: `Which of these words means the same as ${quote(syn.toLowerCase())}?`, ...choose(r, w, others), ex: `${quote(w)} means ${syn.toLowerCase()}.` };
  } },
  { id: 'pair', levels: MID_UP, gen: r => {
    const [w, syn, ant, others] = r.pick(VB.WORDS);
    const [o1, o2] = r.shuffle(others);
    return { q: 'Which pair of words are synonyms (similar in meaning)?', ...choose(r, `${w} – ${syn}`, [`${w} – ${ant}`, `${w} – ${o1}`, `${syn} – ${o2}`]),
      ex: `${quote(w)} and ${quote(syn)} mean the same; ${quote(ant)} is the opposite of ${quote(w)}, and the other words are unrelated.` };
  } },
];
FORMATS.antonyms = [
  { id: 'opposite', levels: ALL, gen: r => {
    const [w, syn, ant, others] = r.pick(VB.WORDS);
    return { q: `Which word is most nearly OPPOSITE in meaning to ${quote(w.toUpperCase())}?`, ...choose(r, ant, others),
      ex: `${quote(w)} means ${syn.toLowerCase()}; its opposite is ${ant.toLowerCase()}.` };
  } },
  { id: 'reverse', levels: ALL, gen: r => {
    const [w, syn, ant, others] = r.pick(VB.WORDS);
    return { q: `Which of these words is the opposite of ${quote(ant.toLowerCase())}?`, ...choose(r, w, others),
      ex: `${quote(w)} means ${syn.toLowerCase()}, the opposite of ${ant.toLowerCase()}.` };
  } },
  { id: 'pair', levels: MID_UP, gen: r => {
    const [w, syn, ant, others] = r.pick(VB.WORDS);
    const [o1, o2] = r.shuffle(others);
    return { q: 'Which pair of words are antonyms (opposite in meaning)?', ...choose(r, `${w} – ${ant}`, [`${w} – ${syn}`, `${w} – ${o1}`, `${ant} – ${o2}`]),
      ex: `${quote(w)} means ${syn.toLowerCase()}, the opposite of ${quote(ant)}. ${quote(syn)} is a synonym, not an opposite, and the other words are unrelated.` };
  } },
];

/* -------------------------------------------------------- word analogies */
FORMATS.wordanalogy = [
  { id: 'complete', levels: ALL, gen: r => {
    const [a, b, c, ans, wrong, why] = r.pick(VB.ANALOGIES);
    return { q: `${a} is to ${b} as ${c} is to …?`, ...choose(r, ans, wrong), ex: `The link: ${why}.` };
  } },
  { id: 'same-pair', levels: MID_UP, gen: r => {
    const [a, b, c, ans, wrong, why] = r.pick(VB.ANALOGIES);
    return { q: `Which pair has the same relationship as ${a} : ${b}?`, ...choose(r, `${c} : ${ans}`, wrong.map(w => `${c} : ${w}`)),
      ex: `The link: ${why}. So the pair is ${c} : ${ans}.` };
  } },
  { id: 'first-term', levels: MID_UP, gen: r => {
    const row = r.pick(VB.ANALOGIES), [a, b, c, d, , why] = row;
    const used = new Set([a, b, c, d, ...row[4]].map(x => x.toLowerCase()));
    const pool = VB.ANALOGIES.filter(x => x !== row).map(x => x[0]).filter(x => !used.has(x.toLowerCase()));
    return { q: `Which word completes the analogy?  ___ is to ${b} as ${c} is to ${d}.`, ...choose(r, a, [...new Set(r.shuffle(pool))].slice(0, 3)),
      ex: `The link: ${why}.` };
  } },
];

/* ------------------------------------------------------------ odd word out */
FORMATS.oddword = [
  { id: 'word', levels: ALL, gen: r => {
    const [words, odd, why] = r.pick(VB.ODD_WORDS);
    const shown = r.shuffle(words);
    return { q: `Which word does not belong with the others: ${shown.join(', ')}?`, ...choose(r, odd, shown.filter(w => w !== odd)), ex: `${odd}: ${why}.` };
  } },
  { id: 'pair', levels: MID_UP, gen: r => {
    const [pairs, odd, why] = r.pick(VB.ODD_PAIRS);
    return { q: 'Three of these pairs share the same relationship. Which pair is different?', ...choose(r, odd, pairs.filter(p => p !== odd)), ex: `${odd}: ${why}.` };
  } },
  { id: 'belongs', levels: ALL, gen: r => {
    const [three, ans, wrong, why] = r.pick(VB.GROUPS);
    return { q: `Which word belongs with ${C.list(three)}?`, ...choose(r, ans, wrong), ex: `${ans}: ${why}, like ${C.list(three)}.` };
  } },
];

/* ---------------------------------------------------- sentence completion */
FORMATS.completion = [
  { id: 'single', levels: ALL, gen: r => {
    const [s, ans, wrong, why] = r.pick(VB.SENTENCES);
    return { q: `Choose the word that best completes the sentence.\n\n${s}`, ...choose(r, ans, wrong), ex: `${quote(s.replace('___', ans))} ${why}` };
  } },
  { id: 'double', levels: MID_UP, gen: r => {
    const [s, ans, wrong, why] = r.pick(VB.SENTENCES2);
    const show = (/** @type {string[]} */ p) => p.join(' … ');
    let k = 0;
    return { q: `Choose the pair of words that best completes the sentence.\n\n${s}`, ...choose(r, show(ans), wrong.map(show)),
      ex: `${quote(s.replace(/___/g, () => ans[k++]))} ${why}` };
  } },
];

/* ---------------------------------------------------------------- spelling */
FORMATS.spelling = [
  { id: 'correct', levels: ALL, gen: r => {
    const [w, bad] = r.pick(VB.SPELLING);
    return { q: 'Which word is spelt correctly?', ...choose(r, w, bad), ex: `The correct spelling is ${quote(w)}.` };
  } },
  { id: 'misspelt', levels: ALL, gen: r => {
    const [rows, [w, bad]] = [r.shuffle(VB.SPELLING), r.pick(VB.SPELLING)];
    const wrong = r.pick(bad);
    const good = rows.filter(x => x[0] !== w).slice(0, 3).map(x => x[0]);
    return { q: 'Which word is spelt incorrectly?', ...choose(r, wrong, good), ex: `${quote(wrong)} should be spelt ${quote(w)}. The other three are correct.` };
  } },
];

/* ---------------------------------------------------------- spotting errors */
const PARTS = ['(A)', '(B)', '(C)', '(D)'];
const sentence = (/** @type {string[]} */ parts) => parts.join(' ');
const fixedSentence = (/** @type {any[]} */ e) => sentence(e[0].map((/** @type {string} */ p, /** @type {number} */ i) => (i === e[1] ? e[2] : p)));
FORMATS.errorspot = [
  { id: 'part', levels: ALL, gen: r => {
    const e = r.pick(VB.ERRORS), [parts, at, fix, rule] = e;
    const options = [...parts.map((p, i) => `${PARTS[i]} ${p}`), 'No error'];
    return { q: `Read the sentence and find the part that contains an error. If there is no error, choose "No error".\n\n${parts.map((p, i) => `${PARTS[i]} ${p}`).join(' ')}`,
      options, correct: at,
      ex: at === 4 ? rule : `Part ${'ABCD'[at]} is wrong: it should be ${quote(fix)}. ${rule}` };
  } },
  { id: 'correct-sentence', levels: MID_UP, gen: r => {
    const errs = r.shuffle(VB.ERRORS.filter(e => e[1] < 4));
    const right = r.chance(0.5) ? r.pick(VB.ERRORS.filter(e => e[1] === 4)) : errs.pop();
    const ans = right[1] === 4 ? sentence(right[0]) : fixedSentence(right);
    const wrong = errs.filter(e => e !== right).slice(0, 3);
    return { q: 'Which of these sentences is grammatically correct?', ...choose(r, ans, wrong.map(e => sentence(e[0]))),
      ex: `${quote(ans)} is correct. The others each have an error: ${wrong.map(e => `${quote(e[0][e[1]])} should be ${quote(e[2])}`).join('; ')}.` };
  } },
];

/* ------------------------------------------------------------ sentence order */
const PQRS = ['P', 'Q', 'R', 'S'];
/** The sentences under shuffled labels; order[i] is the label of the i-th sentence in the right order. */
function jumble(/** @type {C.R} */ r) {
  const [sents, why] = r.pick(VB.JUMBLES);
  const labels = r.shuffle(PQRS);
  const order = labels.slice();                // order[i] labels sents[i]
  const shown = PQRS.map(l => `${l}. ${sents[labels.indexOf(l)]}`).join('\n');
  return { sents, why, order, shown };
}
FORMATS.parajumble = [
  { id: 'order', levels: ALL, gen: r => {
    const { why, order, shown } = jumble(r);
    const ans = order.join('');
    const swap = (/** @type {number} */ i, /** @type {number} */ j) => { const o = order.slice(); [o[i], o[j]] = [o[j], o[i]]; return o.join(''); };
    const wrong = r.shuffle([swap(0, 1), swap(1, 2), swap(2, 3), swap(0, 3), swap(1, 3)]);
    return { q: `Arrange the sentences P, Q, R and S into the most logical order.\n\n${shown}`, ...choose(r, ans, wrong), ex: `The order is ${ans}: ${why}.` };
  } },
  { id: 'first', levels: ALL, gen: r => {
    const { why, order, shown } = jumble(r);
    return { q: `The sentences below make a paragraph when put in the right order. Which sentence comes first?\n\n${shown}`, ...C.fixed(PQRS, order[0]),
      ex: `The full order is ${order.join('')} (${why}), so ${order[0]} comes first.` };
  } },
  { id: 'last', levels: MID_UP, gen: r => {
    const { why, order, shown } = jumble(r);
    return { q: `The sentences below make a paragraph when put in the right order. Which sentence comes last?\n\n${shown}`, ...C.fixed(PQRS, order[3]),
      ex: `The full order is ${order.join('')} (${why}), so ${order[3]} comes last.` };
  } },
];

/* ------------------------------------------------------------------ idioms */
FORMATS.idioms = [
  { id: 'meaning', levels: ALL, gen: r => {
    const [idiom, meaning, wrong] = r.pick(VB.IDIOMS);
    return { q: `What does the idiom ${quote(idiom.toLowerCase())} mean?`, ...choose(r, meaning, wrong), ex: `${quote(idiom)} means ${meaning.toLowerCase()}.` };
  } },
  { id: 'which-idiom', levels: ALL, gen: r => {
    const [idiom, meaning] = r.pick(VB.IDIOMS);
    const others = r.shuffle(VB.IDIOMS.filter(x => x[0] !== idiom)).slice(0, 3).map(x => x[0]);
    return { q: `Which idiom means ${quote(meaning.toLowerCase())}?`, ...choose(r, idiom, others), ex: `${quote(idiom)} means ${meaning.toLowerCase()}.` };
  } },
];

module.exports = { TOPICS, FORMATS };
