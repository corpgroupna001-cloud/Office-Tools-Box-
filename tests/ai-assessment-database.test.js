// supabase-ai-assessment-migration.sql on PGlite: AI assessment results are
// written by the server only, and each assessment is saved at most once.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, as, makeUser, pglite } = require('./fixtures/load-db');

const skip = pglite() ? false : 'WS_SKIP_DB_TESTS=1: database tests skipped on purpose';
const RLS = /row-level security/;

let db, A;
const q = async (uid, sql, params) => (await as(db, uid, () => db.query(sql, params))).rows;

test.before(async () => {
  if (skip) return;
  db = await freshDb();
  A = await makeUser(db, { email: 'anil@nova.test', name: 'Anil', company: 'Nova Sportsmart Private Limited' });
});

test('employees still save ordinary quiz results, but cannot write an AI assessment score', { skip }, async () => {
  await q(A, `insert into quiz_results (user_id, category, score, total, accuracy) values ($1, 'shortcuts', 8, 10, 80)`, [A]);
  await assert.rejects(
    q(A, `insert into quiz_results (user_id, category, score, total, accuracy) values ($1, 'ai-assessment', 30, 30, 100)`, [A]),
    RLS, 'a typed-in AI score is refused');
});

test('the server saves an assessment once; the same token cannot be graded twice', { skip }, async () => {
  const row = `insert into quiz_results (user_id, category, score, total, accuracy, details) values ($1, 'ai-assessment', 12, 20, 64, $2)`;
  await db.query(row, [A, JSON.stringify({ jti: 'tok-1', sections: [] })]);
  await assert.rejects(db.query(row, [A, JSON.stringify({ jti: 'tok-1', sections: [] })]), /duplicate key|unique/);
  await db.query(row, [A, JSON.stringify({ jti: 'tok-2', sections: [] })]);
  const n = (await db.query(`select count(*)::int as n from quiz_results where category = 'ai-assessment'`)).rows[0].n;
  assert.equal(n, 2);
});
