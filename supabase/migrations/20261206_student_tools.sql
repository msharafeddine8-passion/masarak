-- 20261206_student_tools.sql — student tools review (feat/student-tools)
--
-- Adds an explicit list of campuses to `universities` so a university with
-- several campuses (e.g. BAU: Beirut, Debbieh, Tripoli, Bekaa) is no longer
-- shown under a single city. Idempotent: safe to run more than once. The app
-- works before this runs: it falls back to the free-text `campus` column.
--
-- Only BAU is filled, because only BAU's campuses were verified on the
-- university's own site (2026-12-05):
--   https://www.bau.edu.lb/Tripoli-Campus  (Tripoli campus page; the site menu
--   lists the Beirut, Debbieh, Tripoli and Bekaa campuses)

alter table public.universities
  add column if not exists campuses text[];

comment on column public.universities.campuses is
  'Verified campus list (Arabic). NULL = not verified yet; the UI then shows the free-text campus column.';

update public.universities
   set campuses = array['بيروت', 'الدبية', 'طرابلس', 'البقاع'],
       campus   = 'بيروت — الدبية — طرابلس — البقاع'
 where short = 'BAU'
   and (campuses is distinct from array['بيروت', 'الدبية', 'طرابلس', 'البقاع']
        or campus is distinct from 'بيروت — الدبية — طرابلس — البقاع');
