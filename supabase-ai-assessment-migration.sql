-- ============================================================
-- AI skills assessment (/aitest) results, for Admin → AI assessments.
-- Run this ONCE in Supabase → SQL Editor → New query → Run, after
-- supabase-quiz-migration.sql. Safe to re-run (idempotent).
--
-- Results are written by the server (/api/quiz, "grade" mode) with the
-- service key, after it has scored the answers itself. So:
--   - details holds the breakdown the admin console shows (sections,
--     written-task score, band, the AI headline and focus areas);
--   - each assessment is saved at most once (its token id, details->>'jti'),
--     so nobody can see the answers and then grade the same test again;
--   - employees can no longer insert 'ai-assessment' rows themselves, which
--     would let a score be typed in. Every other quiz row works as before.
-- ============================================================

alter table public.quiz_results add column if not exists details jsonb;

create unique index if not exists quiz_results_assessment_once
  on public.quiz_results ((details->>'jti'))
  where details ? 'jti';

create index if not exists quiz_results_ai_idx
  on public.quiz_results (created_at desc)
  where category = 'ai-assessment';

drop policy if exists "quiz_insert_own" on public.quiz_results;
create policy "quiz_insert_own" on public.quiz_results
  for insert to authenticated
  with check (auth.uid() = user_id and category is distinct from 'ai-assessment');
