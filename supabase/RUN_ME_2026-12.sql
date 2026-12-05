-- Masarak, December 2026: every pending change in the order it must run.
-- Paste the whole file into Supabase > SQL Editor > Run. Safe to run twice.
-- The last block (PILOT) serves the Grade 9 math questions before a teacher reviews them; it is commented out.

-- ===================== supabase/migrations/20261202_delete_my_account.sql
-- In-app account deletion (Apple guideline 5.1.1(v), Google Play account
-- deletion policy). The mobile app calls `rpc('delete_my_account')`.
--
-- Runs as the function owner so it can remove the auth.users row; it only
-- ever acts on the caller (auth.uid()). The user's own rows are removed first
-- so a table whose foreign key has no ON DELETE CASCADE cannot block it.
-- Each table is guarded with to_regclass so a missing table is skipped.

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;

  if to_regclass('public.saved_items') is not null then
    execute 'delete from public.saved_items where user_id = $1' using uid;
  end if;
  if to_regclass('public.push_tokens') is not null then
    execute 'delete from public.push_tokens where user_id = $1' using uid;
  end if;
  if to_regclass('public.student_cards') is not null then
    execute 'delete from public.student_cards where user_id = $1' using uid;
  end if;
  if to_regclass('public.analytics_events') is not null then
    execute 'delete from public.analytics_events where user_id = $1' using uid;
  end if;
  if to_regclass('public.student_profiles') is not null then
    execute 'delete from public.student_profiles where user_id = $1' using uid;
  end if;
  if to_regclass('public.profiles') is not null then
    execute 'delete from public.profiles where id = $1' using uid;
  end if;

  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ===================== supabase/migrations/20261205_opportunity_sources.sql
-- Daily opportunity refresh (scripts/refresh/refresh-opportunities.mjs).
-- Internships had no link, so a student had no real way to apply. Both tables
-- also get where a row came from and when it was last checked, so the app can
-- say "تم التحقق اليوم" and stale seed rows can be told apart from verified ones.

alter table public.internships  add column if not exists url text;
alter table public.internships  add column if not exists source text;           -- 'seed' | 'auto' | 'admin'
alter table public.internships  add column if not exists last_verified_at timestamptz;
alter table public.scholarships add column if not exists source text;
alter table public.scholarships add column if not exists last_verified_at timestamptz;

update public.internships  set source = 'seed' where source is null;
update public.scholarships set source = 'seed' where source is null;

create index if not exists internships_active_idx  on public.internships  (active);
create index if not exists scholarships_active_idx on public.scholarships (active);

-- ===================== supabase/migrations/20261205_curriculum_path.sql
-- «دربي»: a Duolingo-style learning path on the Lebanese curriculum.
-- Design: docs/CURRICULUM_PATH.md. Builds on the existing quiz_* engine:
-- quiz_questions stays the question bank, quiz_user_history keeps SM-2 review,
-- quiz_gamification keeps XP and streak. New here: the curriculum tree
-- (track > unit > lesson), per-lesson progress, hearts and weekly leagues.

-- 1. Tracks: one per class and stream of the Lebanese system.
create table if not exists public.curriculum_tracks (
  code          text primary key,          -- 'EB9', 'S1', 'S2-SCI', 'S3-SG', 'S3-SV', 'S3-SE', 'S3-LH'
  country       text not null default 'LB',
  title_ar      text not null,             -- 'الصف التاسع (البريفيه)'
  exam          text,                      -- 'brevet' | 'bac' | null
  exam_date     date,                      -- set only once the Ministry announces it
  sort          int  not null default 0
);
alter table public.curriculum_tracks add column if not exists exam_date date;

-- 2. Units: one chapter of one subject in one track, in book order.
create table if not exists public.curriculum_units (
  id            bigint generated always as identity primary key,
  track_code    text not null references public.curriculum_tracks(code) on delete cascade,
  subject       text not null,             -- matches quiz_questions.subject: 'math', 'physics', ...
  sort          int  not null,
  title_ar      text not null,
  title_fr      text,                      -- schools teach sciences in French or English
  title_en      text,
  official_ref  text,                      -- CRDP book + chapter this unit follows
  exam_weight   int,                       -- share of the official exam, when known
  status        text not null default 'draft' check (status in ('draft','review','live')),
  unique (track_code, subject, sort)
);

-- 3. Lessons: 5 short lessons per unit (about 3 minutes, 8 questions each).
create table if not exists public.curriculum_lessons (
  id            bigint generated always as identity primary key,
  unit_id       bigint not null references public.curriculum_units(id) on delete cascade,
  sort          int  not null,
  title_ar      text not null,
  kind          text not null default 'learn' check (kind in ('learn','practice','checkpoint','exam')),
  skill_codes   text[] not null default '{}',
  unique (unit_id, sort)
);

-- 4. Questions belong to a lesson and say which language they are written in.
alter table public.quiz_questions add column if not exists lesson_id bigint references public.curriculum_lessons(id) on delete set null;
alter table public.quiz_questions add column if not exists track_code text references public.curriculum_tracks(code);
alter table public.quiz_questions add column if not exists review_status text not null default 'legacy'
  check (review_status in ('legacy','generated','auto_checked','approved','rejected'));
create index if not exists quiz_questions_lesson_idx on public.quiz_questions (lesson_id) where status = 'active';

-- 5. The student's track and the language they study sciences in.
alter table public.student_profiles add column if not exists track_code text references public.curriculum_tracks(code);
alter table public.student_profiles add column if not exists science_lang text check (science_lang in ('ar','fr','en'));
alter table public.student_profiles add column if not exists daily_goal_xp int not null default 30;

-- 6. Progress per lesson (crowns/stars like Duolingo: 0-3).
create table if not exists public.user_lesson_progress (
  user_id       uuid not null references auth.users(id) on delete cascade,
  lesson_id     bigint not null references public.curriculum_lessons(id) on delete cascade,
  stars         smallint not null default 0 check (stars between 0 and 3),
  best_accuracy numeric(4,3),
  attempts      int not null default 0,
  completed_at  timestamptz,
  updated_at    timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

-- 7. Hearts: 5 per day, a wrong answer costs one, a review lesson refills one.
alter table public.quiz_gamification add column if not exists hearts smallint not null default 5;
alter table public.quiz_gamification add column if not exists hearts_refill_at timestamptz;

-- 8. Weekly leagues: 30 students of the same track per group.
create table if not exists public.league_weeks (
  user_id       uuid not null references auth.users(id) on delete cascade,
  week_start    date not null,
  track_code    text references public.curriculum_tracks(code),
  tier          smallint not null default 1,      -- 1 برونزي … 5 ألماسي
  group_no      int not null default 0,
  xp            int not null default 0,
  primary key (user_id, week_start)
);
create index if not exists league_weeks_group_idx on public.league_weeks (week_start, tier, group_no, xp desc);

-- RLS: the tree is public; progress and leagues belong to the student.
alter table public.curriculum_tracks    enable row level security;
alter table public.curriculum_units     enable row level security;
alter table public.curriculum_lessons   enable row level security;
alter table public.user_lesson_progress enable row level security;
alter table public.league_weeks         enable row level security;

drop policy if exists "tracks readable"  on public.curriculum_tracks;
create policy "tracks readable"  on public.curriculum_tracks  for select using (true);
drop policy if exists "units readable"   on public.curriculum_units;
create policy "units readable"   on public.curriculum_units   for select using (status = 'live');
drop policy if exists "lessons readable" on public.curriculum_lessons;
create policy "lessons readable" on public.curriculum_lessons for select using (
  exists (select 1 from public.curriculum_units u where u.id = unit_id and u.status = 'live'));

drop policy if exists "own progress" on public.user_lesson_progress;
create policy "own progress" on public.user_lesson_progress for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- League rows: everyone in a group can see the group's table; writes go
-- through the submit route (service role), never from the client.
drop policy if exists "league readable" on public.league_weeks;
create policy "league readable" on public.league_weeks for select using (auth.role() = 'authenticated');

-- 9. The Lebanese tracks (names only; units are added per subject after review).
insert into public.curriculum_tracks (code, title_ar, exam, sort) values
  ('EB7',    'الصف السابع',                          null,     7),
  ('EB8',    'الصف الثامن',                          null,     8),
  ('EB9',    'الصف التاسع (الشهادة المتوسطة)',       'brevet', 9),
  ('S1',     'الأول ثانوي',                          null,    10),
  ('S2-SCI', 'الثاني ثانوي علمي',                    null,    11),
  ('S2-HUM', 'الثاني ثانوي إنسانيات',                null,    12),
  ('S3-SG',  'الثالث ثانوي علوم عامة',               'bac',   13),
  ('S3-SV',  'الثالث ثانوي علوم الحياة',             'bac',   14),
  ('S3-SE',  'الثالث ثانوي اجتماع واقتصاد',          'bac',   15),
  ('S3-LH',  'الثالث ثانوي آداب وإنسانيات',          'bac',   16)
on conflict (code) do nothing;

-- ===================== supabase/migrations/20261206_multi_country.sql
-- Groundwork for the Arab-world launch, without breaking anything Lebanese.
-- Everything here is additive: old columns (salary_lb_*, bac_*, governorate,
-- the two university tables) keep working while code moves to the new shape.
-- Order of countries after Lebanon: Jordan, then Saudi Arabia + UAE, Egypt,
-- the Maghreb (docs/masarak-review-2026-12.html).

-- 1. Which country a student is in, and a generic admin region.
alter table public.student_profiles add column if not exists country_code text default 'LB';
alter table public.student_profiles add column if not exists admin_region text;   -- محافظة / governorate / منطقة / emirate

-- 2. School-leaving qualifications per country (replaces bac_section/bac_grade over time).
create table if not exists public.curricula (
  code          text primary key,           -- 'LB-BAC', 'JO-TAWJIHI', ...
  country_code  text not null,
  name_ar       text not null,
  name_en       text not null,
  scale_max     numeric not null,           -- 20 for the Lebanese Bac, 100 for Tawjihi …
  pass_mark     numeric,
  streams       jsonb not null default '[]' -- [{"code":"SG","name_ar":"علوم عامة"}, ...]
);

insert into public.curricula (code, country_code, name_ar, name_en, scale_max, pass_mark, streams) values
  ('LB-BREVET', 'LB', 'الشهادة المتوسطة (البريفيه)', 'Lebanese Brevet', 20, 10, '[]'),
  ('LB-BAC',    'LB', 'الشهادة الثانوية العامة اللبنانية', 'Lebanese Baccalaureate', 20, 10,
   '[{"code":"SG","name_ar":"علوم عامة"},{"code":"SV","name_ar":"علوم الحياة"},{"code":"SE","name_ar":"اجتماع واقتصاد"},{"code":"LH","name_ar":"آداب وإنسانيات"}]'),
  ('JO-TAWJIHI','JO', 'شهادة الدراسة الثانوية العامة (التوجيهي)', 'Jordanian Tawjihi', 100, 50, '[]'),
  ('EG-THANAWEYA','EG','الثانوية العامة المصرية', 'Egyptian Thanaweya Amma', 100, 50, '[]'),
  ('SA-SECONDARY','SA','شهادة الثانوية العامة السعودية', 'Saudi Secondary Certificate', 100, 60, '[]'),
  ('AE-SECONDARY','AE','شهادة الثانوية العامة الإماراتية', 'UAE Secondary Certificate', 100, 60, '[]'),
  ('IB',        'XX', 'البكالوريا الدولية', 'International Baccalaureate', 45, 24, '[]'),
  ('FR-BAC',    'XX', 'البكالوريا الفرنسية', 'French Baccalauréat', 20, 10, '[]'),
  ('US-HS',     'XX', 'الشهادة الأميركية (High School)', 'US High School Diploma', 4, null, '[]')
on conflict (code) do nothing;
-- Pass marks for JO/EG/SA/AE are placeholders to confirm with each ministry
-- before launch in that country; nothing reads them yet.

create table if not exists public.student_qualifications (
  user_id        uuid not null references auth.users(id) on delete cascade,
  curriculum_code text not null references public.curricula(code),
  stream         text,
  grade          numeric,                    -- on the curriculum's own scale
  year           int,
  is_expected    boolean not null default true,   -- predicted vs final result
  updated_at     timestamptz not null default now(),
  primary key (user_id, curriculum_code)
);
alter table public.curricula enable row level security;
alter table public.student_qualifications enable row level security;
drop policy if exists "curricula readable" on public.curricula;
create policy "curricula readable" on public.curricula for select using (true);
drop policy if exists "own qualifications" on public.student_qualifications;
create policy "own qualifications" on public.student_qualifications for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Salaries and demand per market instead of *_lb / *_gulf columns.
create table if not exists public.major_market_data (
  major_id       bigint not null,
  market         text not null,              -- 'LB', 'JO', 'SA', 'AE', 'EG', or 'GULF' for the old regional figure
  salary_min_usd int,
  salary_max_usd int,
  demand_ar      text,
  source         text,
  verified_at    date,
  primary key (major_id, market)
);
alter table public.major_market_data enable row level security;
drop policy if exists "market readable" on public.major_market_data;
create policy "market readable" on public.major_market_data for select using (true);

insert into public.major_market_data (major_id, market, salary_min_usd, salary_max_usd, demand_ar, source)
select id, 'LB', salary_lb_min, salary_lb_max, demand_lb, 'majors.salary_lb_* (legacy)' from public.majors
where salary_lb_min is not null or demand_lb is not null
on conflict do nothing;
insert into public.major_market_data (major_id, market, salary_min_usd, salary_max_usd, demand_ar, source)
select id, 'GULF', salary_gulf_min, salary_gulf_max, demand_gulf, 'majors.salary_gulf_* (legacy)' from public.majors
where salary_gulf_min is not null or demand_gulf is not null
on conflict do nothing;

-- 4. One list of universities across countries, for new code to read.
create or replace view public.universities_all as
select
  'lb-' || u.id::text          as uid,
  u.id                         as source_id,
  'universities'::text         as source_table,
  coalesce(u.country_code,'LB') as country_code,
  u.name                       as name_ar,
  null::text                   as name_en,
  coalesce(u.campus_city, u.region) as city_ar,
  u.type                       as type,
  u.url                        as website,
  u.logo_url,
  u.tuition_min, u.tuition_max,
  'USD'::text                  as tuition_currency,
  u.slug,
  u.last_verified_at
from public.universities u
where coalesce(u.is_active, true)
union all
select
  'gl-' || g.id::text, g.id, 'universities_global', g.country_code,
  g.name_ar, g.name_en, g.city_ar, g.type, g.website, g.logo_url,
  g.tuition_min, g.tuition_max, g.tuition_currency, g.slug, g.last_verified_at
from public.universities_global g
where g.country_code <> 'LB';
grant select on public.universities_all to anon, authenticated;

-- ===================== supabase/migrations/20261206_opportunities_web.sql
-- Study level for scholarships, used by the «جامعي / دراسات عليا / الكل» filter on
-- /scholarships and /study-abroad/scholarships.
--   'undergrad' = for school leavers / bachelor's students
--   'grad'      = master's / PhD / postgraduate only
--   'any'       = both
-- Leave it NULL when unsure: the app then infers the level from the name,
-- description and tag (ماجستير / دكتوراه / Master / PhD / graduate → grad).
-- Idempotent; the app keeps working before this runs.

alter table public.scholarships        add column if not exists level text;
alter table public.scholarships_global add column if not exists level text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'scholarships_level_check') then
    alter table public.scholarships
      add constraint scholarships_level_check check (level is null or level in ('undergrad', 'grad', 'any'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'scholarships_global_level_check') then
    alter table public.scholarships_global
      add constraint scholarships_global_level_check check (level is null or level in ('undergrad', 'grad', 'any'));
  end if;
end $$;

create index if not exists scholarships_level_idx on public.scholarships (level);

-- ===================== supabase/migrations/20261206_student_tools.sql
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

-- ===================== supabase/migrations/20261206_verified_data.sql
-- Verified admissions deadlines (Fall 2027 intake) and currently open scholarships.
-- Every value below was read on the institution's / provider's own official page on 2026-12-05.
-- Sources and the list of what could NOT be verified: supabase/seed/VERIFIED_DATA_SOURCES.md
-- Idempotent: safe to re-run.

-- 1. Columns ---------------------------------------------------------------
-- application_deadline_fall, application_open_date (text) and last_verified_at (timestamptz)
-- already exist (20260611_content_depth.sql). Only the two new ones are added here.
alter table public.universities add column if not exists admissions_url  text;
alter table public.universities add column if not exists deadline_source text;

-- 2. Universities: Fall 2027 undergraduate deadlines -----------------------
-- Where several rounds exist, application_deadline_fall holds the last regular
-- round that is still open; earlier rounds are listed in the sources file.

-- AUB: Regular Freshman Admissions to Fall 2027-28
update public.universities set
  application_deadline_fall = '20 ديسمبر 2026',
  application_open_date     = '1 نوفمبر 2026',
  admissions_url  = 'https://www.aub.edu.lb/admissions/Sophomore-freshmen/Pages/Apply-Freshmen.aspx',
  deadline_source = 'https://www.aub.edu.lb/admissions/Pages/Deadlines.aspx',
  last_verified_at = now()
where id = 1;

-- LAU: Phase II admission for fall 2027
update public.universities set
  application_deadline_fall = '15 يناير 2027',
  admissions_url  = 'https://www.lau.edu.lb/apply/freshman.php',
  deadline_source = 'https://www.lau.edu.lb/apply/deadlines.php',
  last_verified_at = now()
where id = 2;

-- USJ: 2027-2028 admission file (early 19 Oct–17 Dec 2026, regular 1 Feb–18 Jun 2027, late until 20 Aug 2027)
update public.universities set
  application_deadline_fall = '18 يونيو 2027',
  application_open_date     = '19 أكتوبر 2026',
  admissions_url  = 'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
  deadline_source = 'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
  last_verified_at = now()
where id = 4;

-- Balamand: "For Regular Admission to the Fall Semester 2027-2028, the deadline is End of July, 2027"
update public.universities set
  application_deadline_fall = 'نهاية يوليو 2027',
  admissions_url  = 'https://www.balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx',
  deadline_source = 'https://www.balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx',
  last_verified_at = now()
where id = 6;

-- USEK: online application for Fall 2027-2028 open until Aug 13 (academic calendar)
update public.universities set
  application_deadline_fall = '13 أغسطس 2027',
  application_open_date     = '2 نوفمبر 2026',
  admissions_url  = 'https://www.usek.edu.lb/admission',
  deadline_source = 'https://academiccalendar.usek.edu.lb/',
  last_verified_at = now()
where id = 7;

-- NDU: application window December 7, 2026 to July 20, 2027 (Regular III)
update public.universities set
  application_deadline_fall = '20 يوليو 2027',
  application_open_date     = '7 ديسمبر 2026',
  admissions_url  = 'https://www.ndu.edu.lb/admissions/overview',
  deadline_source = 'https://www.ndu.edu.lb/admissions/important-dates',
  last_verified_at = now()
where id = 8;

-- Antonine University: Fall Semester 2027, last regular session July 9, 2027 (late sessions to 7 Sep 2027)
update public.universities set
  application_deadline_fall = '9 يوليو 2027',
  admissions_url  = 'https://www.ua.edu.lb/en/undergraduate/application',
  deadline_source = 'https://ua.edu.lb/en/office-of-orientation-and-admissions/important-dates',
  last_verified_at = now()
where id = 15;

-- ESA: BBA "Regular application deadline: Friday, May 28, 2027"
update public.universities set
  application_deadline_fall = '28 مايو 2027',
  admissions_url  = 'https://www.esa.edu.lb/english/bachelor-in-business-administration',
  deadline_source = 'https://www.esa.edu.lb/english/bachelor-in-business-administration',
  last_verified_at = now()
where id = 19;

-- LGU: applications accepted all year (early admission for Fall 2027 closes March 31, 2027)
update public.universities set
  application_deadline_fall = 'تقديم مفتوح حتى اكتمال المقاعد',
  admissions_url  = 'https://www.lgu.edu.lb/admissions/undergraduate-studies',
  deadline_source = 'https://www.lgu.edu.lb/admissions/undergraduate-studies',
  last_verified_at = now()
where id = 29;

-- Admissions pages only (no Fall 2027 deadline published yet). Deadline left untouched.
update public.universities u set admissions_url = v.url
from (values
  (5,  'https://www.bau.edu.lb/Admissions/TransferStudents'),
  (9,  'https://liu.edu.lb/cms26/public/page.php?slug=freshman'),
  (10, 'https://s1.aust.edu.lb/UndergraduateApp/UndergradInstructions.aspx?Lang=En'),
  (11, 'https://www.haigazian.edu.lb/admissions/undergraduate-admissions/admissions-information/'),
  (13, 'https://www.rhu.edu.lb/prospective-students/before-applying'),
  (14, 'https://www.aut.edu/admissions-copy/'),
  (16, 'https://www.jinan.edu.lb/pages/en/undergraduate'),
  (17, 'https://www.mubs.edu.lb/en/admission/apply.aspx'),
  (20, 'https://meu.edu.lb/application-procedure/'),
  (21, 'https://web.aou.edu.lb/admission/Pages/default.aspx'),
  (22, 'https://aul.edu.lb/admissions.php'),
  (23, 'https://usf.edu.lb/landing/admission-et-inscription'),
  (25, 'https://auce.edu.lb/apply_now'),
  (26, 'https://mub.edu.lb/apply-online/'),
  (27, 'https://ulf.edu.lb/pages/admissions.php'),
  (28, 'https://wordpress.lcu.edu.lb/lcu-apply-now/'),
  (30, 'https://new.ut.edu.lb/admission/'),
  (31, 'http://www.biu.edu.lb/pages/admission/applications.php'),
  (32, 'https://www.gu.edu.lb/admissions'),
  (33, 'https://www.cityu.edu.lb/en/admissions'),
  (34, 'https://pu.edu.lb/registrar-calendar'),
  (35, 'https://usal.edu.lb/?p=6413'),
  (37, 'https://aku.edu.lb/admissions'),
  (39, 'https://app.eiu.edu.lb/'),
  (40, 'https://www.iu.edu.lb/newIUwebsite/public/admissions.php')
) as v(id, url)
where u.id = v.id and u.admissions_url is null;

-- 3. Scholarships open on 2026-12-05 with a deadline after 2026-12-10 -------
-- Several rows share one official page (LAU, AUS, USJ), so the duplicate guard is (url, name).
insert into public.scholarships
  (name, org, amount, deadline, type, fields, region, min_gpa, description, url,
   emoji, tag, tag_color, active, country_code, country_scope, is_featured)
select v.name, v.org, v.amount, v.deadline, v.type, v.fields, 'all', v.min_gpa, v.description, v.url,
       v.emoji, v.tag, v.tag_color, true, 'LB', '{LB}', false
from (values
  ('منحة الجدارة من LAU (خريف 2027)', 'LAU', 'تغطية 100% من الأقساط', '31 يناير 2027', 'merit',
   array['جميع التخصصات'], null::numeric,
   'للطلاب اللبنانيين في صفّهم الثانوي الأخير (بكالوريا لبنانية أو فرنسية أو IB). تتطلب طلبًا إلكترونيًا منفصلًا، وتُقيَّم على التفوق الأكاديمي والقيادة والنشاطات ونتيجة SAT.',
   'https://lau.edu.lb/merit', '🎓', 'جدارة', 'bg-blue-100 text-blue-700'),
  ('منحة SAT من LAU (خريف 2027)', 'LAU', '50% من الأقساط', '15 يناير 2027', 'merit',
   array['جميع التخصصات'], null,
   'تُمنح تلقائيًا للطلاب المقبولين الجدد الحاصلين على 1400 وما فوق في SAT، ويجب الحفاظ على معدل تراكمي 3.50 من 4.',
   'https://lau.edu.lb/merit', '📝', 'SAT', 'bg-blue-100 text-blue-700'),
  ('المساعدة المالية من LAU للطلاب الجدد (خريف 2027)', 'LAU', 'غير محدد', '30 أبريل 2027', 'need',
   array['جميع التخصصات'], null,
   'طلب المساعدة المالية المبنية على الحاجة للطلاب الجدد في خريف 2027، وفُتح باب التقديم في 1 أكتوبر 2026.',
   'https://www.lau.edu.lb/apply/deadlines.php', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('المنحة الرياضية من LAU (خريف 2027)', 'LAU', 'غير محدد', '30 مايو 2027', 'merit',
   array['جميع التخصصات'], null,
   'منحة للرياضيين المتقدمين إلى LAU لفصل خريف 2027.',
   'https://www.lau.edu.lb/apply/deadlines.php', '🏅', 'رياضة', 'bg-orange-100 text-orange-700'),
  ('منحة Magis L من USJ (2027-2028)', 'USJ', 'تخفيض على الأقساط لأول ثلاث سنوات', '8 فبراير 2027', 'merit',
   array['جميع تخصصات الإجازة'], null,
   'منحة أكاديمية غير اجتماعية لطلاب السنة الأولى. 8 فبراير 2027 للاختصاصات بلا مباراة دخول و22 فبراير 2027 للاختصاصات بمباراة (القبول المبكر)، ومهل لاحقة في 16 يونيو و30 أغسطس 2027.',
   'https://usj.edu.lb/en/aide/magis', '🏛️', 'جدارة', 'bg-blue-100 text-blue-700'),
  ('الملف الاجتماعي للطالب في USJ (2027-2028)', 'USJ', 'غير محدد', '16 يناير 2027', 'need',
   array['جميع التخصصات'], null,
   'مساعدة حسب الحاجة عبر الدائرة الاجتماعية. آخر مهلة لتقديم الملف للقبول المبكر 16 يناير 2027، ثم 16 يونيو و30 أغسطس 2027.',
   'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة جامعة خليفة للطلاب الدوليين (خريف 2027)', 'Khalifa University', 'حتى تغطية كاملة للأقساط', '1 فبراير 2027', 'merit',
   array['الهندسة','العلوم','الطب'], null,
   'منحة على أربع فئات (100% أو 75% أو 50% أو 25% من الأقساط مع الكتب) تُقيَّم تلقائيًا عند القبول في أبوظبي. يجب أن يكون المتقدم قد تخرج من الثانوية خلال آخر سنتين، مع IELTS 6.0 أو TOEFL 79.',
   'https://www.ku.ac.ae/undergraduate-scholarships', '🇦🇪', 'الخليج', 'bg-purple-100 text-purple-700'),
  ('منحة الرئيس من الجامعة الأمريكية في الشارقة', 'AUS', 'تغطية كاملة للأقساط مع سكن وراتب شهري', '1 أبريل 2027', 'merit',
   array['جميع التخصصات'], 98,
   'تغطي 100% من الأقساط ورسوم المختبرات مع راتب شهري وسكن جامعي وتذاكر سفر وتأمين صحي. للطلاب من خارج الإمارات: 98% في الصفوف 10 و11 و12، وSAT 1400، وIELTS 7.0. تتطلب مقالًا وفيديو وتوصيتين.',
   'https://www.aus.edu/admissions/financial-grants-and-scholarships', '🌟', 'تغطية كاملة', 'bg-green-100 text-green-700'),
  ('المنحة المالية من AUS للطلاب المقبولين الجدد', 'AUS', 'غير محدد', '10 يونيو 2027', 'need',
   array['جميع التخصصات'], null,
   'منحة حسب الحاجة والأداء الأكاديمي للطلاب الجدد الحاصلين على رسالة قبول من AUS لخريف 2027، وقد تشمل جزءًا من رسوم السكن.',
   'https://www.aus.edu/admissions/financial-grants-and-scholarships', '🤝', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة التميّز من الجامعة الأمريكية بالقاهرة (فئة التنوع الدولي)', 'AUC', 'حتى 30% من الأقساط', '1 يونيو 2027', 'merit',
   array['جميع التخصصات'], null,
   'للمتقدمين إلى AUC كطلاب دوليين. القبول المبكر حتى 1 فبراير 2027 والقبول العادي حتى 1 يونيو 2027.',
   'https://www.aucegypt.edu/admissions/scholarships/excellence-program', '🇪🇬', 'دولي', 'bg-purple-100 text-purple-700'),
  ('منحة International Scholar من جامعة تورنتو', 'University of Toronto', 'غير محدد', '15 يناير 2027', 'merit',
   array['الآداب والعلوم','الهندسة'], null,
   'يُنظر تلقائيًا في الطلاب الدوليين المقبولين في الآداب والعلوم والهندسة وحرمَي UTM وUTSC. آخر مهلة للتقديم إلى الجامعة 15 يناير 2027.',
   'https://future.utoronto.ca/media/1081/download', '🇨🇦', 'دولي', 'bg-purple-100 text-purple-700'),
  ('المساعدة المالية من جامعة ييل للطلاب الدوليين', 'Yale University', 'تغطية 100% من الحاجة المالية', '15 فبراير 2027', 'need',
   array['جميع التخصصات'], null,
   'تغطي ييل كامل الحاجة المالية المثبتة دون قروض بغض النظر عن الجنسية، والقبول لا يأخذ الوضع المادي بالاعتبار. آخر مهلة لطلب المساعدة للقرار العادي 15 فبراير 2027.',
   'https://finaid.yale.edu/apply/prospective', '🇺🇸', 'حسب الحاجة', 'bg-green-100 text-green-700'),
  ('منحة KAIST للطلاب الدوليين', 'KAIST', 'إعفاء كامل من الأقساط مع راتب شهري', '14 يناير 2027', 'merit',
   array['العلوم','الهندسة'], null,
   'إعفاء من الأقساط لثمانية فصول مع 350,000 وون شهريًا وتأمين صحي، وتُمنح تلقائيًا للطلاب الدوليين المقبولين. التقديم من 10 نوفمبر 2026 حتى 14 يناير 2027 للدخول في أغسطس 2027.',
   'https://admission.kaist.ac.kr/intl-undergraduate/support/scholarships/kaist', '🇰🇷', 'دولي', 'bg-purple-100 text-purple-700'),
  ('منحة Émile Boutmy للبكالوريوس من Sciences Po', 'Sciences Po', 'إعفاء كامل أو 9,500 يورو من الأقساط', '13 يناير 2027', 'mixed',
   array['العلوم الاجتماعية','العلوم الإنسانية'], null,
   'للطلاب من مدارس ثانوية خارج أوروبا وأسر لا تدفع الضرائب في الاتحاد الأوروبي. يجب طلبها ضمن طلب القبول نفسه ولا يمكن إضافتها لاحقًا.',
   'https://www.sciencespo.fr/students/en/fees-funding/bursaries-financial-aid/emile-boutmy-scholarship/', '🇫🇷', 'أوروبا', 'bg-purple-100 text-purple-700'),
  ('منح جامعة Duke Kunshan ومساعداتها المالية', 'Duke Kunshan University', 'حتى تغطية كاملة للأقساط', '4 يناير 2027', 'mixed',
   array['جميع التخصصات'], null,
   'يُنظر في منح الجدارة تلقائيًا، ويجب اختيار طلب المساعدة المالية عند التقديم للقبول العادي لخريف 2027 (آخر مهلة 4 يناير 2027).',
   'https://admissions.dukekunshan.edu.cn/en/how-to-apply/', '🇨🇳', 'دولي', 'bg-purple-100 text-purple-700')
) as v(name, org, amount, deadline, type, fields, min_gpa, description, url, emoji, tag, tag_color)
where not exists (
  select 1 from public.scholarships s where s.url = v.url and s.name = v.name
);

-- 4. Provenance (columns added by 20261205_opportunity_sources.sql; skip if absent)
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'scholarships' and column_name = 'source')
     and exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'scholarships' and column_name = 'last_verified_at')
  then
    execute $q$
      update public.scholarships set source = 'verified', last_verified_at = now()
      where url in (
        'https://lau.edu.lb/merit',
        'https://lau.edu.lb/merit',
        'https://www.lau.edu.lb/apply/deadlines.php',
        'https://www.lau.edu.lb/apply/deadlines.php',
        'https://usj.edu.lb/en/aide/magis',
        'https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf',
        'https://www.ku.ac.ae/undergraduate-scholarships',
        'https://www.aus.edu/admissions/financial-grants-and-scholarships',
        'https://www.aus.edu/admissions/financial-grants-and-scholarships',
        'https://www.aucegypt.edu/admissions/scholarships/excellence-program',
        'https://future.utoronto.ca/media/1081/download',
        'https://finaid.yale.edu/apply/prospective',
        'https://admission.kaist.ac.kr/intl-undergraduate/support/scholarships/kaist',
        'https://www.sciencespo.fr/students/en/fees-funding/bursaries-financial-aid/emile-boutmy-scholarship/',
        'https://admissions.dukekunshan.edu.cn/en/how-to-apply/'
      )
    $q$;
  end if;
end $$;

-- ===================== supabase/seed/darbi_eb9_math.sql
-- «دربي» — first real content: EB9 (الشهادة المتوسطة) mathematics.
-- Runs after supabase/migrations/20261205_curriculum_path.sql. Idempotent:
-- units/lessons use ON CONFLICT on their unique keys, questions skip a stem_hash already present.
--
-- Source of the unit list (all 11 units confirmed, status 'live'):
--   CRDP, «توزيع المناهج / Détails du contenu» 2025-2026, mathematics, EB9 pages
--   (French p. 32-35, English p. 94-96):
--     https://crdp.org/sites/default/files/inline-files/14-Math_2025-2026_.pdf
--   CRDP, lessons required for the 2025-2026 official Brevet exam (EB9 math):
--     https://www.crdp.org/sites/default/files/inline-files/07-mathematics_G9_2025-2026.pdf
--   Units follow CRDP's official teaching order ("Ordre des chapitres"), which is
--   not the book's chapter numbering; the book chapter is kept in official_ref.
--   Chapters 3, 7, 8 of the national book are not in the 2025-2026 EB9 programme.
--
-- Question types (quiz_questions.question_type) and how the answer is stored in options (jsonb):
--   mcq          options = ["…","…","…","…"], correct_index = the right one
--   true_false   options = ["صح","خطأ"], correct_index 0 (true) or 1 (false)
--   fill_blank   options = {"type":"fill_blank","answer":"5","accept":["5","٥",…]}, correct_index = 0
--                numeric answers list Latin and Arabic-Indic digits, "." and "," decimals, "-" and "−".
--   order_steps  options = {"type":"order_steps","steps":[…in the CORRECT order…]}, correct_index = 0
--                (the app shuffles the steps)
--   match_pairs  options = {"type":"match_pairs","pairs":[["left","right"],…]} (3–4 pairs), correct_index = 0
--
-- review_status = 'auto_checked': every question was re-solved independently without the
-- key and checked by scripts/check-darbi-seed.mjs. Not 'approved' yet: a teacher reviews.
-- Counts: mcq 205, true_false 65, fill_blank 82, order_steps 41, match_pairs 17; total 410.

-- 1. Units (track EB9, subject math), in CRDP teaching order.
insert into public.curriculum_units (track_code, subject, sort, title_ar, title_fr, title_en, official_ref, status)
select 'EB9', 'math', v.sort, v.title_ar, v.title_fr, v.title_en, v.official_ref, 'live'
from (values
  (1, 'الأعداد الحقيقية', 'Les nombres réels', 'Real numbers', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 9 «Les nombres réels» (ص 100)؛ ترتيب التدريس الرسمي 2025-2026: 1؛ 15 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (2, 'العبارات الجبرية', 'Expressions algébriques', 'Algebraic expressions', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 11 «Expressions algébriques» (ص 122)؛ ترتيب التدريس الرسمي 2025-2026: 2؛ 16 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (3, 'المستقيمات والدوائر', 'Droites et cercles', 'Lines and circles', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 1 «Droites et cercles» (ص 12)؛ ترتيب التدريس الرسمي 2025-2026: 3؛ 20 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (4, 'التناسب والمعلم', 'Proportionnalité et repère', 'Proportion', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 2 «Proportionnalité et repère» (ص 24)؛ ترتيب التدريس الرسمي 2025-2026: 4؛ 8 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (5, 'المستقيمات في معلم', 'Droites dans un repère', 'Lines and coordinate system', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 4 «Droites dans un repère» (ص 44)؛ ترتيب التدريس الرسمي 2025-2026: 5؛ 10 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (6, 'خاصّة طاليس', 'Propriété de Thalès', 'Thales property', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 5 «Propriété de Thalès» (ص 56)؛ ترتيب التدريس الرسمي 2025-2026: 6؛ 6 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (7, 'الهندسة التحليلية', 'Géométrie analytique', 'Analytic geometry', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 13 «Géométrie analytique» (ص 146)؛ ترتيب التدريس الرسمي 2025-2026: 7؛ 10 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026'),
  (8, 'العلاقات المثلثية', 'Relations trigonométriques', 'Trigonometric relations', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 12 «Relations trigonométriques» (ص 134)؛ ترتيب التدريس الرسمي 2025-2026: 8؛ 10 حصة؛ ضمن دروس الامتحان الرسمي 2025-2026 (القسم I فقط)'),
  (9, 'نظام معادلتين من الدرجة الأولى بمجهولين', 'Système d''équations', 'Systems of equations', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 6 «Système d''équations» (ص 68)؛ ترتيب التدريس الرسمي 2025-2026: 9؛ 10 حصة؛ خارج لائحة دروس الامتحان الرسمي 2025-2026'),
  (10, 'الانسحاب والمتّجهات', 'Translations et vecteurs', 'Translation and vectors', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 10 «Translations et vecteurs» (ص 112)؛ ترتيب التدريس الرسمي 2025-2026: 10؛ 10 حصة؛ خارج لائحة دروس الامتحان الرسمي 2025-2026'),
  (11, 'الإحصاء', 'Relevés statistiques', 'Statistical surveys', 'CRDP – الكتاب الوطني للرياضيات، الصف التاسع: الفصل 14 «Relevés statistiques» (ص 156)؛ ترتيب التدريس الرسمي 2025-2026: 11؛ 10 حصة؛ خارج لائحة دروس الامتحان الرسمي 2025-2026')
) as v(sort, title_ar, title_fr, title_en, official_ref)
on conflict (track_code, subject, sort) do nothing;

-- 2. Lessons: 5 per unit, the 5th is the unit checkpoint.
insert into public.curriculum_lessons (unit_id, sort, title_ar, kind, skill_codes)
select u.id, v.lsort, v.title_ar, v.kind, v.skills
from (values
  (1, 1, 'أنواع الأعداد: الطبيعية، الصحيحة، العشرية، النسبية وغير النسبية', 'learn', array['MATH.EB9.REAL.TYPES']::text[]),
  (1, 2, 'الجذور التربيعية وقواعد الحساب', 'learn', array['MATH.EB9.REAL.SQRT_RULES']::text[]),
  (1, 3, 'إزالة الجذر من المقام والعمليات على الأعداد الحقيقية', 'practice', array['MATH.EB9.REAL.RATIONALIZE', 'MATH.EB9.REAL.OPERATIONS']::text[]),
  (1, 4, 'المقارنة والتمثيل على محور، والقوى والكتابة العلمية', 'practice', array['MATH.EB9.REAL.COMPARE_AXIS', 'MATH.EB9.REAL.POWERS']::text[]),
  (1, 5, 'اختبار الوحدة: الأعداد الحقيقية', 'checkpoint', array['MATH.EB9.REAL.TYPES', 'MATH.EB9.REAL.SQRT_RULES', 'MATH.EB9.REAL.RATIONALIZE']::text[]),
  (2, 1, 'كثيرات الحدود: المصطلحات والاختصار والترتيب', 'learn', array['MATH.EB9.ALG.POLY_TERMS']::text[]),
  (2, 2, 'العمليات على كثيرات الحدود: النشر والمتطابقات والتحليل', 'learn', array['MATH.EB9.ALG.EXPAND', 'MATH.EB9.ALG.FACTOR']::text[]),
  (2, 3, 'القيمة العددية وجذور كثيرة الحدود ومعادلة الجداء', 'practice', array['MATH.EB9.ALG.ROOTS', 'MATH.EB9.ALG.PRODUCT_EQ']::text[]),
  (2, 4, 'العبارات الكسرية والمعادلات', 'practice', array['MATH.EB9.ALG.RATIONAL_EXPR']::text[]),
  (2, 5, 'اختبار الوحدة: العبارات الجبرية', 'checkpoint', array['MATH.EB9.ALG.EXPAND', 'MATH.EB9.ALG.FACTOR', 'MATH.EB9.ALG.PRODUCT_EQ']::text[]),
  (3, 1, 'الأوضاع النسبية لمستقيم ودائرة', 'learn', array['MATH.EB9.CIRCLE.LINE_POSITION']::text[]),
  (3, 2, 'المماس للدائرة في نقطة منها', 'learn', array['MATH.EB9.CIRCLE.TANGENT_AT_POINT']::text[]),
  (3, 3, 'المماسان المرسومان من نقطة خارج الدائرة', 'practice', array['MATH.EB9.CIRCLE.TWO_TANGENTS']::text[]),
  (3, 4, 'مسائل على المستقيمات والدوائر', 'practice', array['MATH.EB9.CIRCLE.PROBLEMS']::text[]),
  (3, 5, 'اختبار الوحدة: المستقيمات والدوائر', 'checkpoint', array['MATH.EB9.CIRCLE.LINE_POSITION', 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'MATH.EB9.CIRCLE.TWO_TANGENTS']::text[]),
  (4, 1, 'التناسب والجدول', 'learn', array['MATH.EB9.PROP.TABLE']::text[]),
  (4, 2, 'التناسب والعلاقة الجبرية: الدالة الخطية', 'learn', array['MATH.EB9.PROP.LINEAR_FUNCTION']::text[]),
  (4, 3, 'التناسب والتمثيل البياني', 'practice', array['MATH.EB9.PROP.GRAPH']::text[]),
  (4, 4, 'تطبيقات التناسب: النسب المئوية والمقياس والسرعة', 'practice', array['MATH.EB9.PROP.APPLICATIONS']::text[]),
  (4, 5, 'اختبار الوحدة: التناسب والمعلم', 'checkpoint', array['MATH.EB9.PROP.TABLE', 'MATH.EB9.PROP.LINEAR_FUNCTION', 'MATH.EB9.PROP.GRAPH']::text[]),
  (5, 1, 'معادلة مستقيم: الميل والترتيب عند الأصل', 'learn', array['MATH.EB9.LINES.EQUATION']::text[]),
  (5, 2, 'نقاط مستقيم ونقاط تقاطعه مع المحورين', 'learn', array['MATH.EB9.LINES.POINTS']::text[]),
  (5, 3, 'المستقيمات المتوازية', 'practice', array['MATH.EB9.LINES.PARALLEL']::text[]),
  (5, 4, 'المستقيمات المتعامدة', 'practice', array['MATH.EB9.LINES.PERPENDICULAR']::text[]),
  (5, 5, 'اختبار الوحدة: المستقيمات في معلم', 'checkpoint', array['MATH.EB9.LINES.EQUATION', 'MATH.EB9.LINES.PARALLEL', 'MATH.EB9.LINES.PERPENDICULAR']::text[]),
  (6, 1, 'خاصّة طاليس في المثلث', 'learn', array['MATH.EB9.THALES.DIRECT']::text[]),
  (6, 2, 'حساب الأطوال وتشكيل «الفراشة»', 'learn', array['MATH.EB9.THALES.LENGTHS']::text[]),
  (6, 3, 'خاصّة طاليس العكسية', 'practice', array['MATH.EB9.THALES.CONVERSE']::text[]),
  (6, 4, 'خصائص أخرى لطاليس وتطبيقات', 'practice', array['MATH.EB9.THALES.OTHER_PROPERTIES']::text[]),
  (6, 5, 'اختبار الوحدة: خاصّة طاليس', 'checkpoint', array['MATH.EB9.THALES.DIRECT', 'MATH.EB9.THALES.CONVERSE']::text[]),
  (7, 1, 'ميل مستقيم يمرّ بنقطتين', 'learn', array['MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS']::text[]),
  (7, 2, 'معادلة مستقيم يمرّ بنقطة وميله معلوم', 'learn', array['MATH.EB9.ANALYTIC.POINT_SLOPE']::text[]),
  (7, 3, 'طول قطعة في معلم متعامد ومتجانس', 'practice', array['MATH.EB9.ANALYTIC.DISTANCE']::text[]),
  (7, 4, 'تطبيقات: المنتصف وطبيعة المثلث', 'practice', array['MATH.EB9.ANALYTIC.APPLICATIONS']::text[]),
  (7, 5, 'اختبار الوحدة: الهندسة التحليلية', 'checkpoint', array['MATH.EB9.ANALYTIC.POINT_SLOPE', 'MATH.EB9.ANALYTIC.DISTANCE']::text[]),
  (8, 1, 'الجيب وجيب التمام والظلّ لزاوية حادّة', 'learn', array['MATH.EB9.TRIG.DEFINITIONS']::text[]),
  (8, 2, 'حساب الأطوال والزوايا', 'learn', array['MATH.EB9.TRIG.SOLVE_TRIANGLE']::text[]),
  (8, 3, 'خصائص الجيب وجيب التمام والظلّ', 'practice', array['MATH.EB9.TRIG.IDENTITIES']::text[]),
  (8, 4, 'الظلّ وميل المستقيم، وتطبيقات', 'practice', array['MATH.EB9.TRIG.TANGENT_SLOPE']::text[]),
  (8, 5, 'اختبار الوحدة: العلاقات المثلثية', 'checkpoint', array['MATH.EB9.TRIG.DEFINITIONS', 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'MATH.EB9.TRIG.IDENTITIES']::text[]),
  (9, 1, 'معادلة من الدرجة الأولى بمجهولين', 'learn', array['MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS']::text[]),
  (9, 2, 'حلّ نظام بطريقة التعويض', 'learn', array['MATH.EB9.SYSTEMS.SUBSTITUTION']::text[]),
  (9, 3, 'حلّ نظام بطريقة الجمع (الحذف)', 'practice', array['MATH.EB9.SYSTEMS.ELIMINATION']::text[]),
  (9, 4, 'الحلّ البياني ومسائل', 'practice', array['MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS']::text[]),
  (9, 5, 'اختبار الوحدة: نظام معادلتين', 'checkpoint', array['MATH.EB9.SYSTEMS.SUBSTITUTION', 'MATH.EB9.SYSTEMS.ELIMINATION', 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS']::text[]),
  (10, 1, 'المتّجه والانسحاب', 'learn', array['MATH.EB9.VECTORS.TRANSLATION']::text[]),
  (10, 2, 'مجموع متّجهين وعلاقة شال', 'learn', array['MATH.EB9.VECTORS.SUM']::text[]),
  (10, 3, 'المتّجهات في معلم', 'practice', array['MATH.EB9.VECTORS.COORDINATES']::text[]),
  (10, 4, 'تطبيقات على المتّجهات', 'practice', array['MATH.EB9.VECTORS.APPLICATIONS']::text[]),
  (10, 5, 'اختبار الوحدة: الانسحاب والمتّجهات', 'checkpoint', array['MATH.EB9.VECTORS.SUM', 'MATH.EB9.VECTORS.COORDINATES']::text[]),
  (11, 1, 'العرض العددي للبيانات: التكرار والتكرار النسبي', 'learn', array['MATH.EB9.STATS.FREQUENCY_TABLE']::text[]),
  (11, 2, 'التكرارات المتجمّعة', 'learn', array['MATH.EB9.STATS.CUMULATIVE']::text[]),
  (11, 3, 'التمثيل البياني: المخطّط الدائري', 'practice', array['MATH.EB9.STATS.GRAPHS']::text[]),
  (11, 4, 'الوسط الحسابي', 'practice', array['MATH.EB9.STATS.MEAN']::text[]),
  (11, 5, 'اختبار الوحدة: الإحصاء', 'checkpoint', array['MATH.EB9.STATS.CUMULATIVE', 'MATH.EB9.STATS.GRAPHS', 'MATH.EB9.STATS.MEAN']::text[])
) as v(usort, lsort, title_ar, kind, skills)
join public.curriculum_units u on u.track_code = 'EB9' and u.subject = 'math' and u.sort = v.usort
on conflict (unit_id, sort) do nothing;

-- 3. Questions, linked to their lesson by (unit sort, lesson sort).
insert into public.quiz_questions
  (subject, language, difficulty, grade_level, skill_code, cognitive_skill, question_type,
   stem, stem_hash, options, correct_index, explanation, tags,
   status, track_code, review_status, lesson_id)
select 'math', 'ar', v.difficulty, 'EB9', v.skill_code, v.cognitive_skill, v.question_type,
       v.stem, encode(sha256(convert_to(v.stem, 'UTF8')), 'hex'), v.options::jsonb, v.correct_index, v.explanation,
       array(select jsonb_array_elements_text(v.tags::jsonb)),
       'active', 'EB9', 'auto_checked', l.id
from (values
  (1, 1, 'mcq', 1, 'MATH.EB9.REAL.TYPES', 'recall', 'أيّ من الأعداد التالية عدد غير نسبي (أصمّ)؟', '["√2","√9","0.25","7/3"]', 0, '√9 = 3 و 0.25 = 1/4 و 7/3 كلها أعداد نسبية (تُكتب على شكل كسر). أمّا √2 فلا يمكن كتابته على شكل كسر، فهو غير نسبي.', '["darbi","eb9","math","real","mcq"]'),
  (1, 1, 'mcq', 1, 'MATH.EB9.REAL.TYPES', 'recall', 'العدد −5 ينتمي إلى:', '["ℕ وليس إلى ℤ","ℤ وليس إلى ℕ","ℕ و ℤ معًا","ℝ وليس إلى ℚ"]', 1, '−5 عدد صحيح سالب، فهو في ℤ، لكنّه ليس عددًا طبيعيًا لأنّ الأعداد الطبيعية موجبة أو معدومة.', '["darbi","eb9","math","real","mcq"]'),
  (1, 1, 'mcq', 1, 'MATH.EB9.REAL.TYPES', 'recall', 'العدد 3/4 هو:', '["عدد طبيعي","عدد غير نسبي","عدد عشري (ينتمي إلى 𝔻)","عدد صحيح"]', 2, '3/4 = 0.75، وله عدد منتهٍ من الأرقام بعد الفاصلة، فهو عدد عشري (وهو أيضًا نسبي).', '["darbi","eb9","math","real","mcq"]'),
  (1, 1, 'mcq', 1, 'MATH.EB9.REAL.TYPES', 'recall', 'أيّ كتابة صحيحة لتسلسل مجموعات الأعداد؟', '["ℝ ⊂ ℚ ⊂ 𝔻 ⊂ ℤ ⊂ ℕ","ℕ ⊂ ℚ ⊂ ℤ ⊂ 𝔻 ⊂ ℝ","ℤ ⊂ ℕ ⊂ ℚ ⊂ 𝔻 ⊂ ℝ","ℕ ⊂ ℤ ⊂ 𝔻 ⊂ ℚ ⊂ ℝ"]', 3, 'كل عدد طبيعي صحيح، وكل صحيح عشري، وكل عشري نسبي، وكل نسبي حقيقي.', '["darbi","eb9","math","real","mcq"]'),
  (1, 1, 'mcq', 2, 'MATH.EB9.REAL.TYPES', 'understanding', 'العدد 1/3 هو:', '["نسبي وليس عشريًا","صحيح","عشري","غير نسبي"]', 0, '1/3 = 0.333… والأرقام بعد الفاصلة لا تنتهي، فهو ليس عشريًا، لكنّه كسر فهو نسبي.', '["darbi","eb9","math","real","mcq"]'),
  (1, 1, 'true_false', 1, 'MATH.EB9.REAL.TYPES', 'recall', 'π عدد نسبي لأنّ π = 22/7.', '["صح","خطأ"]', 1, '22/7 مجرّد قيمة مقرّبة لـ π. العدد π غير نسبي ولا يساوي أيّ كسر.', '["darbi","eb9","math","real","true_false"]'),
  (1, 1, 'fill_blank', 1, 'MATH.EB9.REAL.TYPES', 'recall', '√49 = …', '{"type":"fill_blank","answer":"7","accept":["7","٧"]}', 0, '7 × 7 = 49 و 7 موجب، إذًا √49 = 7.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 1, 'fill_blank', 2, 'MATH.EB9.REAL.TYPES', 'application', 'اكتب العدد 0.125 على شكل كسر بسطه 1: ‏0.125 = 1/…', '{"type":"fill_blank","answer":"8","accept":["8","٨"]}', 0, '0.125 = 125/1000، وباختصار الكسر على 125 نحصل على 1/8.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 1, 'order_steps', 2, 'MATH.EB9.REAL.TYPES', 'application', 'رتّب خطوات إثبات أنّ العدد √2 × √8 عدد طبيعي.', '{"type":"order_steps","steps":["√2 × √8 = √(2 × 8)","= √16","= 4","إذًا العدد ينتمي إلى ℕ"]}', 0, 'نستعمل القاعدة √a × √b = √(a × b) ثمّ نحسب الجذر: √16 = 4 وهو عدد طبيعي.', '["darbi","eb9","math","real","order_steps"]'),
  (1, 1, 'match_pairs', 1, 'MATH.EB9.REAL.TYPES', 'understanding', 'صِل كلّ عدد بأصغر مجموعة ينتمي إليها.', '{"type":"match_pairs","pairs":[["7","ℕ"],["−3","ℤ"],["2.5","𝔻"],["2/3","ℚ"]]}', 0, '7 طبيعي، −3 صحيح سالب، 2.5 = 5/2 عشري، و2/3 = 0.666… نسبي غير عشري.', '["darbi","eb9","math","real","match_pairs"]'),
  (1, 2, 'mcq', 1, 'MATH.EB9.REAL.SQRT_RULES', 'recall', 'لكلّ عددين موجبين a و b، العبارة √(a × b) تساوي:', '["√a + √b","√a × √b","a × √b","√a − √b"]', 1, 'قاعدة الجذر التربيعي للجداء: √(a × b) = √a × √b عندما a ≥ 0 و b ≥ 0.', '["darbi","eb9","math","real","mcq"]'),
  (1, 2, 'mcq', 1, 'MATH.EB9.REAL.SQRT_RULES', 'application', '√50 =', '["10√5","2√5","5√2","25√2"]', 2, '50 = 25 × 2، إذًا √50 = √25 × √2 = 5√2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 2, 'mcq', 2, 'MATH.EB9.REAL.SQRT_RULES', 'application', '√12 + √27 =', '["√39","6√3","5√6","5√3"]', 3, '√12 = √(4 × 3) = 2√3 و √27 = √(9 × 3) = 3√3، والمجموع 2√3 + 3√3 = 5√3. لا يجوز جمع ما تحت الجذرين.', '["darbi","eb9","math","real","mcq"]'),
  (1, 2, 'mcq', 2, 'MATH.EB9.REAL.SQRT_RULES', 'application', '(√3)² + √(3²) =', '["6","9","3","2√3"]', 0, '(√3)² = 3 و √(3²) = √9 = 3، والمجموع 6.', '["darbi","eb9","math","real","mcq"]'),
  (1, 2, 'mcq', 2, 'MATH.EB9.REAL.SQRT_RULES', 'understanding', '√(16 + 9) =', '["7","5","25","√7"]', 1, 'نحسب أوّلًا ما تحت الجذر: 16 + 9 = 25، ثمّ √25 = 5. الخطأ الشائع هو √16 + √9 = 7.', '["darbi","eb9","math","real","mcq"]'),
  (1, 2, 'true_false', 1, 'MATH.EB9.REAL.SQRT_RULES', 'understanding', 'لكلّ عددين موجبين a و b: √(a + b) = √a + √b.', '["صح","خطأ"]', 1, 'خطأ. مثال مضاد: √(9 + 16) = √25 = 5 بينما √9 + √16 = 3 + 4 = 7.', '["darbi","eb9","math","real","true_false"]'),
  (1, 2, 'true_false', 2, 'MATH.EB9.REAL.SQRT_RULES', 'understanding', '√(5²) = 5 و √((−5)²) = 5.', '["صح","خطأ"]', 0, '(−5)² = 25 و √25 = 5. الجذر التربيعي دائمًا عدد موجب.', '["darbi","eb9","math","real","true_false"]'),
  (1, 2, 'fill_blank', 1, 'MATH.EB9.REAL.SQRT_RULES', 'application', 'أكمل: √72 = …√2', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, '72 = 36 × 2، إذًا √72 = √36 × √2 = 6√2.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 2, 'fill_blank', 2, 'MATH.EB9.REAL.SQRT_RULES', 'application', '√2 × √18 = …', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, '√2 × √18 = √36 = 6.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 2, 'order_steps', 2, 'MATH.EB9.REAL.SQRT_RULES', 'application', 'رتّب خطوات تبسيط العبارة √75 − √12.', '{"type":"order_steps","steps":["نبسّط الجذرين: √75 = 5√3 و √12 = 2√3","√75 − √12 = 5√3 − 2√3","= (5 − 2)√3","= 3√3"]}', 0, 'نكتب كل جذر على شكل a√3 ثمّ نطرح المعاملات: 5 − 2 = 3.', '["darbi","eb9","math","real","order_steps"]'),
  (1, 3, 'mcq', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', '6/√3 =', '["6√3","√3/2","2√3","3√2"]', 2, 'نضرب البسط والمقام بـ √3: ‏6√3/3 = 2√3.', '["darbi","eb9","math","real","mcq"]'),
  (1, 3, 'mcq', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', '1/(√5 − 2) =', '["√5 − 2","(√5 + 2)/3","−√5 − 2","√5 + 2"]', 3, 'نضرب بالمرافق √5 + 2: المقام يصبح (√5)² − 2² = 5 − 4 = 1، فيبقى √5 + 2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 3, 'mcq', 2, 'MATH.EB9.REAL.RATIONALIZE', 'recall', 'مرافق العبارة 3 + √2 هو:', '["3 − √2","3 + √2","√2","3√2"]', 0, 'مرافق a + √b هو a − √b، وجداؤهما a² − b عدد بلا جذر.', '["darbi","eb9","math","real","mcq"]'),
  (1, 3, 'mcq', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', '(√7 − 1)(√7 + 1) =', '["48","6","8","6√7"]', 1, 'متطابقة (a − b)(a + b) = a² − b²: ‏(√7)² − 1² = 7 − 1 = 6.', '["darbi","eb9","math","real","mcq"]'),
  (1, 3, 'mcq', 3, 'MATH.EB9.REAL.RATIONALIZE', 'application', '(2 + √3)² =', '["5 + 4√3","7","7 + 4√3","7 + 2√3"]', 2, '(a + b)² = a² + 2ab + b² = 4 + 4√3 + 3 = 7 + 4√3.', '["darbi","eb9","math","real","mcq"]'),
  (1, 3, 'true_false', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', 'العدد (√3 − 1)(√3 + 1) عدد طبيعي.', '["صح","خطأ"]', 0, '(√3 − 1)(√3 + 1) = 3 − 1 = 2، وهو عدد طبيعي.', '["darbi","eb9","math","real","true_false"]'),
  (1, 3, 'fill_blank', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', 'اكتب 10/√5 على شكل a√5. ‏a = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, '10/√5 = 10√5/5 = 2√5، إذًا a = 2.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 3, 'fill_blank', 3, 'MATH.EB9.REAL.RATIONALIZE', 'application', 'A = (√2 + 1)² − 2√2. احسب A.', '{"type":"fill_blank","answer":"3","accept":["3","٣"]}', 0, '(√2 + 1)² = 2 + 2√2 + 1 = 3 + 2√2، وبطرح 2√2 يبقى A = 3.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 3, 'order_steps', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', 'رتّب خطوات إزالة الجذر من مقام 4/(√3 + 1).', '{"type":"order_steps","steps":["نضرب البسط والمقام بالمرافق √3 − 1","= 4(√3 − 1) / ((√3 + 1)(√3 − 1))","= 4(√3 − 1) / (3 − 1)","= 2(√3 − 1) = 2√3 − 2"]}', 0, 'الضرب بالمرافق يجعل المقام (√3)² − 1² = 2، ثمّ نختصر 4/2 = 2.', '["darbi","eb9","math","real","order_steps"]'),
  (1, 3, 'match_pairs', 2, 'MATH.EB9.REAL.RATIONALIZE', 'application', 'صِل كلّ جذر بكتابته المبسّطة.', '{"type":"match_pairs","pairs":[["√8","2√2"],["√18","3√2"],["√32","4√2"],["√50","5√2"]]}', 0, '8 = 4 × 2، ‏18 = 9 × 2، ‏32 = 16 × 2، ‏50 = 25 × 2، ونخرج جذر المربّع الكامل.', '["darbi","eb9","math","real","match_pairs"]'),
  (1, 4, 'mcq', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'analysis', 'أيّ مقارنة صحيحة؟', '["√12 > √18","2√3 > 3√2","2√3 = 3√2","2√3 < 3√2"]', 3, '2√3 = √12 و 3√2 = √18، و 12 < 18 إذًا 2√3 < 3√2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 4, 'mcq', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'recall', 'القيمة المقرّبة لـ √2 إلى الجزء من عشرة هي:', '["1.4","1.2","2.0","1.5"]', 0, '√2 ≈ 1.414…، فالقيمة المقرّبة إلى 0.1 هي 1.4.', '["darbi","eb9","math","real","mcq"]'),
  (1, 4, 'mcq', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'understanding', 'العدد √10 محصور بين عددين صحيحين متتاليين هما:', '["2 و 3","3 و 4","4 و 5","5 و 6"]', 1, '9 < 10 < 16، إذًا √9 < √10 < √16 أي 3 < √10 < 4.', '["darbi","eb9","math","real","mcq"]'),
  (1, 4, 'mcq', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'application', 'الكتابة العلمية للعدد 0.00052 هي:', '["52 × 10⁻⁵","5.2 × 10⁻³","5.2 × 10⁻⁴","5.2 × 10⁴"]', 2, 'في الكتابة العلمية يكون العدد a × 10ⁿ مع 1 ≤ a < 10. ننقل الفاصلة 4 خانات إلى اليمين: 5.2 × 10⁻⁴. أمّا 52 × 10⁻⁵ فمساوٍ لكنّه ليس كتابة علمية.', '["darbi","eb9","math","real","mcq"]'),
  (1, 4, 'mcq', 3, 'MATH.EB9.REAL.COMPARE_AXIS', 'application', '(2 × 10³) × (3 × 10⁻⁵) =', '["6 × 10⁸","5 × 10⁻²","6 × 10⁻¹⁵","6 × 10⁻²"]', 3, 'نضرب الأعداد: 2 × 3 = 6، ونجمع الأسس: 3 + (−5) = −2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 4, 'true_false', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'understanding', 'على محور الأعداد، تقع النقطة التي فاصلتها √5 بين النقطتين اللتين فاصلتاهما 2 و 3.', '["صح","خطأ"]', 0, '4 < 5 < 9 إذًا 2 < √5 < 3 (√5 ≈ 2.24).', '["darbi","eb9","math","real","true_false"]'),
  (1, 4, 'true_false', 3, 'MATH.EB9.REAL.COMPARE_AXIS', 'analysis', 'العدد 1 − √2 موجب.', '["صح","خطأ"]', 1, '√2 ≈ 1.41 > 1، إذًا 1 − √2 ≈ −0.41 عدد سالب.', '["darbi","eb9","math","real","true_false"]'),
  (1, 4, 'fill_blank', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'application', '(−2)³ = …', '{"type":"fill_blank","answer":"-8","accept":["-8","−8","-٨","−٨"]}', 0, '(−2)³ = (−2) × (−2) × (−2) = −8. قوّة فرديّة لعدد سالب تكون سالبة.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 4, 'fill_blank', 3, 'MATH.EB9.REAL.COMPARE_AXIS', 'application', 'نكتب 10⁵ × 10⁻³ على شكل 10ⁿ. ما قيمة n؟', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, 'aᵐ × aⁿ = aᵐ⁺ⁿ، إذًا 5 + (−3) = 2.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 4, 'order_steps', 2, 'MATH.EB9.REAL.COMPARE_AXIS', 'analysis', 'رتّب الأعداد التالية تصاعديًا (من الأصغر إلى الأكبر).', '{"type":"order_steps","steps":["1.7","√3","7/4","2"]}', 0, '√3 ≈ 1.732 و 7/4 = 1.75، إذًا 1.7 < √3 < 7/4 < 2.', '["darbi","eb9","math","real","order_steps"]'),
  (1, 5, 'mcq', 2, 'MATH.EB9.REAL.TYPES', 'understanding', 'أيّ من الأعداد التالية نسبي؟', '["√(4/9)","√2/2","√6","π/2"]', 0, '√(4/9) = 2/3 عدد نسبي. أمّا الأعداد الأخرى فغير نسبية.', '["darbi","eb9","math","real","mcq"]'),
  (1, 5, 'mcq', 3, 'MATH.EB9.REAL.TYPES', 'application', 'A = √45 − 2√20 + √5 =', '["−√5","0","2√5","√5"]', 1, '√45 = 3√5 و 2√20 = 2 × 2√5 = 4√5، إذًا A = 3√5 − 4√5 + √5 = 0.', '["darbi","eb9","math","real","mcq"]'),
  (1, 5, 'mcq', 3, 'MATH.EB9.REAL.TYPES', 'application', '(√5 − √3)(√5 + √3) =', '["2√15","8","2","√2"]', 2, '(a − b)(a + b) = a² − b² = 5 − 3 = 2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 5, 'mcq', 2, 'MATH.EB9.REAL.TYPES', 'application', '3/(2√3) =', '["2√3","√3/3","3√3/2","√3/2"]', 3, 'نضرب البسط والمقام بـ √3: ‏3√3/(2 × 3) = 3√3/6 = √3/2.', '["darbi","eb9","math","real","mcq"]'),
  (1, 5, 'mcq', 3, 'MATH.EB9.REAL.TYPES', 'analysis', 'إذا كان a = 1 + √2، فإنّ a² − 2a =', '["1","2√2","−1","3"]', 0, 'a² = 1 + 2√2 + 2 = 3 + 2√2 و 2a = 2 + 2√2، إذًا a² − 2a = 1.', '["darbi","eb9","math","real","mcq"]'),
  (1, 5, 'true_false', 2, 'MATH.EB9.REAL.TYPES', 'analysis', 'مجموع عددين غير نسبيين هو دائمًا عدد غير نسبي.', '["صح","خطأ"]', 1, 'مثال مضاد: √2 + (−√2) = 0 وهو عدد نسبي.', '["darbi","eb9","math","real","true_false"]'),
  (1, 5, 'fill_blank', 2, 'MATH.EB9.REAL.TYPES', 'application', '√3 × √12 = …', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, '√3 × √12 = √36 = 6.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 5, 'fill_blank', 3, 'MATH.EB9.REAL.TYPES', 'application', 'B = (2√3)² − (√2)². احسب B.', '{"type":"fill_blank","answer":"10","accept":["10","١٠"]}', 0, '(2√3)² = 4 × 3 = 12 و (√2)² = 2، إذًا B = 12 − 2 = 10.', '["darbi","eb9","math","real","fill_blank"]'),
  (1, 5, 'order_steps', 3, 'MATH.EB9.REAL.TYPES', 'application', 'رتّب خطوات حساب (√2 + √8)².', '{"type":"order_steps","steps":["√8 = 2√2","√2 + √8 = 3√2","(3√2)² = 9 × 2","= 18"]}', 0, 'نبسّط √8 أوّلًا، ثمّ نجمع، ثمّ نربّع: (3√2)² = 9 × 2 = 18.', '["darbi","eb9","math","real","order_steps"]'),
  (1, 5, 'match_pairs', 2, 'MATH.EB9.REAL.TYPES', 'application', 'صِل كلّ عبارة بقيمتها.', '{"type":"match_pairs","pairs":[["(√5)²","5"],["√0.25","0.5"],["√(1/9)","1/3"],["√(10²)","10"]]}', 0, '(√5)² = 5، ‏0.5² = 0.25، ‏(1/3)² = 1/9، ‏√(10²) = 10.', '["darbi","eb9","math","real","match_pairs"]'),
  (2, 1, 'mcq', 1, 'MATH.EB9.ALG.POLY_TERMS', 'recall', 'درجة كثيرة الحدود P(x) = 3x⁴ − 2x + 7 هي:', '["1","4","3","7"]', 1, 'الدرجة هي أكبر أسّ للمتغيّر x بمعامل غير معدوم، وهو 4.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 1, 'mcq', 1, 'MATH.EB9.ALG.POLY_TERMS', 'recall', 'الحدّ الثابت في P(x) = 5x² − x − 8 هو:', '["8","−1","−8","5"]', 2, 'الحدّ الثابت هو الحدّ الذي لا يحتوي على x، مع إشارته: −8.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 1, 'mcq', 1, 'MATH.EB9.ALG.POLY_TERMS', 'recall', 'معامل x² في P(x) = 4x³ − x² + 2x هو:', '["2","1","4","−1"]', 3, 'الحدّ −x² يعني (−1) × x²، فالمعامل −1.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 1, 'mcq', 2, 'MATH.EB9.ALG.POLY_TERMS', 'application', 'الشكل المختصر والمرتّب للعبارة 3x − x² + 5 + 2x² − x هو:', '["x² + 2x + 5","3x² + 2x + 5","−x² + 2x + 5","x² + 4x + 5"]', 0, 'نجمع الحدود المتشابهة: −x² + 2x² = x² و 3x − x = 2x، ثمّ نرتّب تنازليًا.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 1, 'mcq', 2, 'MATH.EB9.ALG.POLY_TERMS', 'understanding', 'أيّ من العبارات التالية ليست كثيرة حدود بالمتغيّر x؟', '["3","1/x + 2","x² − √2","(x − 1)²"]', 1, 'في كثيرة الحدود تكون أسس x أعدادًا طبيعية. ‏1/x = x⁻¹ أسّه سالب.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 1, 'true_false', 1, 'MATH.EB9.ALG.POLY_TERMS', 'recall', 'كثيرة الحدود الثابتة 7 درجتها صفر.', '["صح","خطأ"]', 0, '7 = 7x⁰، فدرجتها 0.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 1, 'true_false', 2, 'MATH.EB9.ALG.POLY_TERMS', 'understanding', 'درجة (x² + 1)(x³ − 2) هي 6.', '["صح","خطأ"]', 1, 'عند ضرب كثيرتي حدود نجمع الدرجتين: 2 + 3 = 5، وليس 2 × 3.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 1, 'fill_blank', 1, 'MATH.EB9.ALG.POLY_TERMS', 'recall', 'درجة P(x) = 2x − 9 هي …', '{"type":"fill_blank","answer":"1","accept":["1","١"]}', 0, 'أكبر أسّ لـ x هو 1، فهي كثيرة حدود من الدرجة الأولى.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 1, 'fill_blank', 2, 'MATH.EB9.ALG.POLY_TERMS', 'application', 'P(x) = (x + 1)². بعد النشر والترتيب، معامل x هو …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, '(x + 1)² = x² + 2x + 1، فمعامل x هو 2.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 1, 'order_steps', 2, 'MATH.EB9.ALG.POLY_TERMS', 'application', 'رتّب خطوات اختصار وترتيب P(x) = x(x + 2) − 3(x − 1).', '{"type":"order_steps","steps":["ننشر الجداءين: x(x + 2) = x² + 2x و −3(x − 1) = −3x + 3","نكتب: P(x) = x² + 2x − 3x + 3","نجمع الحدّين المتشابهين: 2x − 3x = −x","P(x) = x² − x + 3"]}', 0, 'ننشر كل جداء على حدة ثمّ نجمع الحدود المتشابهة.', '["darbi","eb9","math","alg","order_steps"]'),
  (2, 2, 'mcq', 1, 'MATH.EB9.ALG.EXPAND', 'recall', '(a + b)² =', '["2a + 2b","a² + b²","a² + 2ab + b²","a² + ab + b²"]', 2, 'متطابقة شهيرة: مربّع مجموع = مربّع الأول + ضعف جداء الحدّين + مربّع الثاني.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 2, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', '(2x − 3)² =', '["4x² − 6x + 9","4x² − 9","2x² − 12x + 9","4x² − 12x + 9"]', 3, '(a − b)² = a² − 2ab + b² = (2x)² − 2(2x)(3) + 3² = 4x² − 12x + 9.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 2, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', '(x − 5)(x + 5) =', '["x² − 25","x² + 25","x² − 5","x² − 10x − 25"]', 0, '(a − b)(a + b) = a² − b² = x² − 25.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 2, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'تحليل x² − 49 إلى جداء عوامل:', '["(x − 7)²","(x − 7)(x + 7)","x(x − 49)","(x + 7)²"]', 1, 'x² − 49 = x² − 7² فرق مربّعين = (x − 7)(x + 7).', '["darbi","eb9","math","alg","mcq"]'),
  (2, 2, 'mcq', 3, 'MATH.EB9.ALG.EXPAND', 'analysis', 'تحليل 9x² + 12x + 4:', '["(3x − 2)²","(3x + 4)²","(3x + 2)²","(9x + 2)²"]', 2, '9x² = (3x)² و 4 = 2² و 12x = 2 × 3x × 2، إذًا العبارة مربّع مجموع (3x + 2)².', '["darbi","eb9","math","alg","mcq"]'),
  (2, 2, 'true_false', 2, 'MATH.EB9.ALG.EXPAND', 'understanding', '(x + 3)² = x² + 9', '["صح","خطأ"]', 1, '(x + 3)² = x² + 6x + 9. لا ننسى الحدّ الأوسط 2 × x × 3.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 2, 'fill_blank', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'أكمل: (x + 4)² = x² + …x + 16', '{"type":"fill_blank","answer":"8","accept":["8","٨"]}', 0, 'الحدّ الأوسط 2 × x × 4 = 8x.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 2, 'fill_blank', 3, 'MATH.EB9.ALG.EXPAND', 'application', 'أكمل التحليل: (x + 1)² − 9 = (x + 1 − 3)(x + 1 + 3) = (x − 2)(x + …)', '{"type":"fill_blank","answer":"4","accept":["4","٤"]}', 0, '(x + 1)² − 3² فرق مربّعين، والعامل الثاني x + 1 + 3 = x + 4.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 2, 'order_steps', 3, 'MATH.EB9.ALG.EXPAND', 'application', 'رتّب خطوات تحليل A = (x − 2)(2x + 1) − (x − 2)(x + 3).', '{"type":"order_steps","steps":["نلاحظ العامل المشترك (x − 2)","A = (x − 2)[(2x + 1) − (x + 3)]","A = (x − 2)(2x + 1 − x − 3)","A = (x − 2)(x − 2) = (x − 2)²"]}', 0, 'نخرج العامل المشترك ثمّ نبسّط ما داخل القوسين: 2x + 1 − x − 3 = x − 2.', '["darbi","eb9","math","alg","order_steps"]'),
  (2, 2, 'match_pairs', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'صِل كلّ جداء بنشره.', '{"type":"match_pairs","pairs":[["(x + 1)²","x² + 2x + 1"],["(x − 1)²","x² − 2x + 1"],["(x − 1)(x + 1)","x² − 1"],["x(x − 2)","x² − 2x"]]}', 0, 'نستعمل المتطابقات الشهيرة والتوزيع.', '["darbi","eb9","math","alg","match_pairs"]'),
  (2, 3, 'mcq', 1, 'MATH.EB9.ALG.ROOTS', 'application', 'إذا كان P(x) = x² − 3x + 2، فإنّ P(0) =', '["−3","0","1","2"]', 3, 'نعوّض x = 0: ‏0 − 0 + 2 = 2.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 3, 'mcq', 2, 'MATH.EB9.ALG.ROOTS', 'application', 'P(x) = 2x² − x. احسب P(−1).', '["3","−1","−3","1"]', 0, 'P(−1) = 2 × (−1)² − (−1) = 2 + 1 = 3.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 3, 'mcq', 2, 'MATH.EB9.ALG.ROOTS', 'recall', 'القول إنّ العدد a جذر لكثيرة الحدود P يعني:', '["a = 0","P(a) = 0","P(0) = a","P(a) = a"]', 1, 'الجذر هو القيمة التي تنعدم عندها كثيرة الحدود.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 3, 'mcq', 2, 'MATH.EB9.ALG.ROOTS', 'application', 'حلول المعادلة (x − 3)(2x + 1) = 0 هي:', '["3 و −2","3 و 1/2","3 و −1/2","−3 و 1/2"]', 2, 'جداء معدوم: x − 3 = 0 أي x = 3، أو 2x + 1 = 0 أي x = −1/2.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 3, 'mcq', 3, 'MATH.EB9.ALG.ROOTS', 'application', 'حلول المعادلة x² = 9 هي:', '["4.5","9 و −9","3 فقط","3 و −3"]', 3, 'x² − 9 = 0 أي (x − 3)(x + 3) = 0، إذًا x = 3 أو x = −3.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 3, 'true_false', 2, 'MATH.EB9.ALG.ROOTS', 'application', 'العدد 2 جذر لكثيرة الحدود P(x) = x² − 4.', '["صح","خطأ"]', 0, 'P(2) = 4 − 4 = 0.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 3, 'true_false', 3, 'MATH.EB9.ALG.ROOTS', 'analysis', 'للمعادلة x² + 4 = 0 حلّان في ℝ هما 2 و −2.', '["صح","خطأ"]', 1, 'x² + 4 ≥ 4 > 0 لكلّ x، فلا حلّ لها في ℝ. (2² + 4 = 8 ≠ 0)', '["darbi","eb9","math","alg","true_false"]'),
  (2, 3, 'fill_blank', 2, 'MATH.EB9.ALG.ROOTS', 'application', 'P(x) = x³ − 2x + 1. احسب P(2) = …', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, 'P(2) = 8 − 4 + 1 = 5.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 3, 'fill_blank', 3, 'MATH.EB9.ALG.ROOTS', 'application', 'الحلّ الموجب للمعادلة 4x² − 1 = 0 هو x = …', '{"type":"fill_blank","answer":"1/2","accept":["1/2","١/٢","0.5","0,5","٠٫٥"]}', 0, '(2x − 1)(2x + 1) = 0، إذًا x = 1/2 أو x = −1/2، والموجب 1/2.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 3, 'order_steps', 3, 'MATH.EB9.ALG.ROOTS', 'application', 'رتّب خطوات حلّ المعادلة x² − 5x = 0.', '{"type":"order_steps","steps":["نحلّل: x(x − 5) = 0","جداء معدوم: x = 0 أو x − 5 = 0","x = 0 أو x = 5","مجموعة الحلول {0 ; 5}"]}', 0, 'لا نقسم على x (فنخسر الحلّ 0)، بل نحلّل ونستعمل الجداء المعدوم.', '["darbi","eb9","math","alg","order_steps"]'),
  (2, 4, 'mcq', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'understanding', 'العبارة F(x) = 3/(x − 2) معرّفة لكلّ x يختلف عن:', '["2","−2","0","3"]', 0, 'يجب ألّا ينعدم المقام: x − 2 ≠ 0 أي x ≠ 2.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 4, 'mcq', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'understanding', 'العبارة E(x) = (x + 1)/((x − 1)(x + 3)) غير معرّفة عندما:', '["x = −1","x = 1 أو x = −3","x = 1 أو x = 3","x = −1 أو x = 3"]', 1, 'المقام ينعدم عندما x − 1 = 0 أو x + 3 = 0، أي x = 1 أو x = −3.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 4, 'mcq', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'application', 'اختصار (x² − 9)/(x + 3) حيث x ≠ −3 هو:', '["x² − 3","x − 9","x − 3","x + 3"]', 2, 'x² − 9 = (x − 3)(x + 3)، نختصر العامل (x + 3) فيبقى x − 3.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 4, 'mcq', 3, 'MATH.EB9.ALG.RATIONAL_EXPR', 'application', 'حلّ المعادلة (x − 4)/(x + 1) = 0 هو:', '["x = −1","x = 4 أو x = −1","لا حلّ","x = 4"]', 3, 'الكسر ينعدم عندما ينعدم بسطه ولا ينعدم مقامه: x = 4، و −1 قيمة ممنوعة.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 4, 'mcq', 3, 'MATH.EB9.ALG.RATIONAL_EXPR', 'analysis', 'حلّ المعادلة (x² − 1)/(x − 1) = 0 هو:', '["x = −1","x = 1 أو x = −1","x = 1","لا حلّ"]', 0, 'البسط ينعدم عند x = 1 أو x = −1، لكن x = 1 تجعل المقام معدومًا فهي مرفوضة.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 4, 'true_false', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'understanding', 'العبارة 5/(x² + 1) معرّفة لكلّ عدد حقيقي x.', '["صح","خطأ"]', 0, 'x² + 1 ≥ 1 فلا ينعدم المقام أبدًا.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 4, 'fill_blank', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'application', 'حلّ المعادلة 2/(x − 3) = 1 هو x = …', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, 'بشرط x ≠ 3: ‏2 = x − 3 أي x = 5.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 4, 'fill_blank', 3, 'MATH.EB9.ALG.RATIONAL_EXPR', 'application', 'أكمل: (x² − 4)/(x − 2) = x + … (مع x ≠ 2)', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, 'x² − 4 = (x − 2)(x + 2)، وبعد الاختصار يبقى x + 2.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 4, 'order_steps', 3, 'MATH.EB9.ALG.RATIONAL_EXPR', 'application', 'رتّب خطوات حلّ المعادلة (2x − 6)/(x + 1) = 0.', '{"type":"order_steps","steps":["أوّلًا شرط الوجود: x + 1 ≠ 0 أي x ≠ −1","الكسر معدوم يعني بسطه معدوم: 2x − 6 = 0","x = 3","3 ≠ −1 إذًا الحلّ مقبول: x = 3"]}', 0, 'نبدأ دائمًا بشرط الوجود، ثمّ نعدم البسط، ثمّ نتحقّق أنّ الحلّ ليس قيمة ممنوعة.', '["darbi","eb9","math","alg","order_steps"]'),
  (2, 4, 'match_pairs', 2, 'MATH.EB9.ALG.RATIONAL_EXPR', 'understanding', 'صِل كلّ عبارة بالقيمة الممنوعة لـ x.', '{"type":"match_pairs","pairs":[["1/(x − 5)","5"],["2/(x + 4)","−4"],["x/(2x − 1)","1/2"],["3/x","0"]]}', 0, 'القيمة الممنوعة هي التي تعدم المقام.', '["darbi","eb9","math","alg","match_pairs"]'),
  (2, 5, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'تحليل A = (x − 1)² − (x − 1)(x + 2):', '["(x − 1)(2x + 1)","−3(x − 1)","(x − 1)(x − 3)","3(x − 1)"]', 1, 'A = (x − 1)[(x − 1) − (x + 2)] = (x − 1)(−3) = −3(x − 1).', '["darbi","eb9","math","alg","mcq"]'),
  (2, 5, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'نشر (3x + 1)(x − 2):', '["3x² − 2","3x² − 7x − 2","3x² − 5x − 2","3x² − 5x + 2"]', 2, '3x × x − 3x × 2 + 1 × x − 1 × 2 = 3x² − 6x + x − 2 = 3x² − 5x − 2.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 5, 'mcq', 3, 'MATH.EB9.ALG.EXPAND', 'analysis', 'حلول المعادلة (2x − 1)² = 9 هي:', '["2 فقط","−2 و 1","5 و −4","2 و −1"]', 3, '2x − 1 = 3 أي x = 2، أو 2x − 1 = −3 أي x = −1.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 5, 'mcq', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'إذا كان P(x) = x² + x − 6 = (x + 3)(x − 2)، فجذور P هي:', '["−3 و 2","3 و −2","3 و 2","−6 و 1"]', 0, 'x + 3 = 0 أي x = −3، و x − 2 = 0 أي x = 2.', '["darbi","eb9","math","alg","mcq"]'),
  (2, 5, 'mcq', 3, 'MATH.EB9.ALG.EXPAND', 'application', 'اختصار E = (x + 2)/(x² − 4) حيث x ≠ 2 و x ≠ −2:', '["1/(x + 2)","1/(x − 2)","x − 2","1/(x² − 2)"]', 1, 'x² − 4 = (x − 2)(x + 2)، نختصر (x + 2) فيبقى 1/(x − 2).', '["darbi","eb9","math","alg","mcq"]'),
  (2, 5, 'true_false', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'x² − 6x + 9 = (x − 3)²', '["صح","خطأ"]', 0, '(x − 3)² = x² − 6x + 9.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 5, 'true_false', 3, 'MATH.EB9.ALG.EXPAND', 'analysis', 'المعادلة x(x − 1) = x تكافئ x − 1 = 1، ولها حلّ وحيد هو 2.', '["صح","خطأ"]', 1, 'القسمة على x تُضيّع الحلّ x = 0. الصحيح: x(x − 1) − x = 0 أي x(x − 2) = 0، فالحلّان 0 و 2.', '["darbi","eb9","math","alg","true_false"]'),
  (2, 5, 'fill_blank', 2, 'MATH.EB9.ALG.EXPAND', 'application', 'أكمل: (x − 3)(x + 3) = x² − …', '{"type":"fill_blank","answer":"9","accept":["9","٩"]}', 0, '(a − b)(a + b) = a² − b² = x² − 9.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 5, 'fill_blank', 3, 'MATH.EB9.ALG.EXPAND', 'analysis', 'P(x) = x² + mx + 4 والعدد 1 جذر لـ P. إذًا m = …', '{"type":"fill_blank","answer":"-5","accept":["-5","−5","-٥","−٥"]}', 0, 'P(1) = 0 تعني 1 + m + 4 = 0، أي m = −5.', '["darbi","eb9","math","alg","fill_blank"]'),
  (2, 5, 'order_steps', 3, 'MATH.EB9.ALG.EXPAND', 'application', 'رتّب خطوات حلّ المعادلة (x + 1)² − 4 = 0.', '{"type":"order_steps","steps":["نحلّل فرق مربّعين: (x + 1 − 2)(x + 1 + 2) = 0","(x − 1)(x + 3) = 0","x − 1 = 0 أو x + 3 = 0","x = 1 أو x = −3"]}', 0, '4 = 2²، فالعبارة فرق مربّعين، ثمّ نستعمل الجداء المعدوم.', '["darbi","eb9","math","alg","order_steps"]'),
  (3, 1, 'mcq', 1, 'MATH.EB9.CIRCLE.LINE_POSITION', 'recall', 'دائرة مركزها O ونصف قطرها r، و d بُعد O عن مستقيم (Δ). إذا كان d < r فإنّ (Δ):', '["لا يقطع الدائرة","مماس للدائرة","يقطع الدائرة في نقطتين","يمرّ حتمًا بالمركز"]', 2, 'عندما يكون بُعد المركز عن المستقيم أصغر من نصف القطر، يكون المستقيم قاطعًا للدائرة في نقطتين.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 1, 'mcq', 1, 'MATH.EB9.CIRCLE.LINE_POSITION', 'recall', 'دائرة مركزها O ونصف قطرها r. إذا كان بُعد O عن المستقيم (Δ) يساوي r فإنّ (Δ):', '["يقطع الدائرة في نقطتين","لا يقطع الدائرة","قطر للدائرة","مماس للدائرة"]', 3, 'd = r يعني نقطة مشتركة وحيدة: المستقيم مماس.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 1, 'mcq', 1, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'دائرة نصف قطرها 5 cm، وبُعد مركزها عن مستقيم 7 cm. المستقيم:', '["لا يقطع الدائرة","يقطع الدائرة في نقطتين","يمرّ بالمركز","مماس للدائرة"]', 0, '7 > 5 أي d > r، فلا نقاط مشتركة.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 1, 'mcq', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'دائرة قطرها 8 cm، وبُعد مركزها عن مستقيم 4 cm. المستقيم:', '["يمرّ بالمركز","مماس للدائرة","يقطع الدائرة في نقطتين","لا يقطع الدائرة"]', 1, 'نصف القطر = 8 ÷ 2 = 4 cm، إذًا d = r والمستقيم مماس. انتبه: نقارن بنصف القطر لا بالقطر.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 1, 'mcq', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'understanding', 'مستقيم يقطع دائرة نصف قطرها 6 cm في نقطتين. أيّ قيمة ممكنة لبُعد المركز عن المستقيم؟', '["7 cm","6 cm","4 cm","9 cm"]', 2, 'المستقيم قاطع يعني d < r = 6 cm، والقيمة الوحيدة الأصغر من 6 هي 4 cm.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 1, 'true_false', 1, 'MATH.EB9.CIRCLE.LINE_POSITION', 'recall', 'يمكن أن يشترك مستقيم ودائرة في ثلاث نقاط.', '["صح","خطأ"]', 1, 'مستقيم ودائرة يشتركان في نقطتين على الأكثر.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 1, 'fill_blank', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'recall', 'أكبر عدد ممكن من النقاط المشتركة بين مستقيم ودائرة هو …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, 'المستقيم القاطع يقطع الدائرة في نقطتين فقط.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 1, 'fill_blank', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'مستقيم مماس لدائرة مركزها O، وبُعد O عن المستقيم 4.5 cm. نصف قطر الدائرة = … cm', '{"type":"fill_blank","answer":"4.5","accept":["4.5","4,5","٤٫٥"]}', 0, 'المستقيم مماس يعني d = r، إذًا r = 4.5 cm.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 1, 'order_steps', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'دائرة (C) مركزها O ونصف قطرها 5، و H المسقط العمودي لـ O على المستقيم (Δ) حيث OH = 3. رتّب خطوات تحديد وضع (Δ) بالنسبة إلى (C).', '{"type":"order_steps","steps":["نعيّن H المسقط العمودي لـ O على (Δ)","بُعد O عن (Δ) هو d = OH = 3","نقارن: 3 < 5 أي d < r","إذًا (Δ) يقطع (C) في نقطتين"]}', 0, 'بُعد نقطة عن مستقيم هو طول العمود النازل منها عليه، ثمّ نقارنه بنصف القطر.', '["darbi","eb9","math","circle","order_steps"]'),
  (3, 1, 'match_pairs', 1, 'MATH.EB9.CIRCLE.LINE_POSITION', 'recall', 'صِل كلّ حالة بوضع المستقيم بالنسبة إلى الدائرة (d بُعد المركز عن المستقيم، r نصف القطر).', '{"type":"match_pairs","pairs":[["d < r","قاطع في نقطتين"],["d = r","مماس"],["d > r","لا نقاط مشتركة"]]}', 0, 'نقارن البُعد d بنصف القطر r.', '["darbi","eb9","math","circle","match_pairs"]'),
  (3, 2, 'mcq', 1, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'recall', 'المماس لدائرة مركزها O في نقطة A منها هو المستقيم:', '["المارّ بـ O و A","الموازي لـ (OA) والمارّ بـ A","العمودي على (OA) في O","العمودي على (OA) في A"]', 3, 'المماس في نقطة من الدائرة عمودي على نصف القطر في هذه النقطة.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 2, 'mcq', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'recall', '(T) مماس في A لدائرة مركزها O. قيس الزاوية بين (OA) و (T) هو:', '["90°","180°","45°","60°"]', 0, 'نصف القطر [OA] عمودي على المماس في نقطة التماس.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 2, 'mcq', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'application', 'دائرة مركزها O ونصف قطرها 3 cm، و (AM) مماس لها في A، و OM = 5 cm. طول AM:', '["√34 cm","4 cm","2 cm","8 cm"]', 1, 'المثلث OAM قائم في A: ‏AM² = OM² − OA² = 25 − 9 = 16، إذًا AM = 4 cm.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 2, 'mcq', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'application', 'دائرة مركزها O ونصف قطرها 6، والمماس في A يمرّ بالنقطة M حيث AM = 8. طول OM:', '["2√7","14","10","7"]', 2, 'المثلث OAM قائم في A: ‏OM² = 36 + 64 = 100، إذًا OM = 10.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 2, 'mcq', 3, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'analysis', '[AB] قطر في دائرة. المماسان للدائرة في A وفي B:', '["متقاطعان في المركز","متعامدان","منطبقان","متوازيان"]', 3, 'المماسان عموديان على المستقيم نفسه (AB)، فهما متوازيان.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 2, 'true_false', 1, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'recall', 'نصف القطر المرسوم إلى نقطة التماس عمودي على المماس.', '["صح","خطأ"]', 0, 'هذه هي الخاصّة الأساسية للمماس.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 2, 'true_false', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'understanding', 'من نقطة A على دائرة يمكن رسم مماسين مختلفين للدائرة.', '["صح","خطأ"]', 1, 'في نقطة من الدائرة يوجد مماس وحيد: العمودي على نصف القطر فيها.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 2, 'fill_blank', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'application', 'دائرة مركزها O ونصف قطرها 5 cm، و M نقطة على المماس في A بحيث AM = 12 cm. ‏OM = … cm', '{"type":"fill_blank","answer":"13","accept":["13","١٣"]}', 0, 'OM² = OA² + AM² = 25 + 144 = 169، إذًا OM = 13.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 2, 'fill_blank', 3, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'application', '(MA) مماس في A لدائرة مركزها O، حيث OM = 10 cm و AM = 8 cm. نصف القطر = … cm', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, 'OA² = OM² − AM² = 100 − 64 = 36، إذًا OA = 6.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 2, 'order_steps', 2, 'MATH.EB9.CIRCLE.TANGENT_AT_POINT', 'application', 'A نقطة على دائرة مركزها O، و OA = 3 و AM = 4 و OM = 5. رتّب خطوات إثبات أنّ (AM) مماس للدائرة.', '{"type":"order_steps","steps":["نحسب: OA² + AM² = 9 + 16 = 25 و OM² = 25","إذًا OA² + AM² = OM²","حسب عكس فيثاغورس المثلث OAM قائم في A","(AM) ⊥ (OA) في A والنقطة A على الدائرة، إذًا (AM) مماس"]}', 0, 'نثبت التعامد بعكس فيثاغورس، ثمّ نطبّق تعريف المماس.', '["darbi","eb9","math","circle","order_steps"]'),
  (3, 3, 'mcq', 1, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'recall', 'كم مماسًا يمكن رسمه لدائرة من نقطة M خارجها؟', '["2","0","1","عدد لا نهائي"]', 0, 'من نقطة خارج الدائرة نرسم مماسين اثنين بالضبط.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 3, 'mcq', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'recall', '(MA) و (MB) مماسان لدائرة مركزها O، حيث A و B نقطتا التماس. أيّ عبارة صحيحة؟', '["OA = MA","MA = MB","MA = OM","MA = 2MB"]', 1, 'المماسان المرسومان من نقطة خارجية متساويان في الطول.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 3, 'mcq', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'understanding', '(MA) و (MB) مماسان لدائرة مركزها O من النقطة M. المستقيم (OM) هو:', '["موازٍ لـ (AB)","مماس للدائرة","منصّف الزاوية AMB ومحور القطعة [AB]","عمودي على (MA)"]', 2, 'MA = MB و OA = OB، فكلّ من M و O على محور [AB]، و (OM) منصّف للزاوية AMB.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 3, 'mcq', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'application', '(MA) و (MB) مماسان لدائرة مركزها O، و ∠AMB = 60°. قيس ∠AMO:', '["120°","60°","90°","30°"]', 3, '(MO) منصّف الزاوية AMB، إذًا ∠AMO = 60° ÷ 2 = 30°.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 3, 'mcq', 3, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'analysis', '(MA) و (MB) مماسان لدائرة مركزها O، و ∠AOB = 130°. قيس ∠AMB:', '["50°","40°","130°","65°"]', 0, 'في الرباعي OAMB: ‏∠OAM = ∠OBM = 90°، ومجموع زوايا الرباعي 360°: ‏360 − 90 − 90 − 130 = 50°.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 3, 'true_false', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'understanding', 'إذا كان (MA) و (MB) مماسين لدائرة مركزها O، فإنّ في الرباعي OAMB زاويتين قائمتين.', '["صح","خطأ"]', 0, '∠OAM = ∠OBM = 90° لأنّ كلّ مماس عمودي على نصف القطر في نقطة التماس.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 3, 'fill_blank', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'recall', '(MA) و (MB) مماسان لدائرة، و MA = 7 cm. ‏MB = … cm', '{"type":"fill_blank","answer":"7","accept":["7","٧"]}', 0, 'المماسان من نقطة خارجية متساويان.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 3, 'fill_blank', 3, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'application', '(MA) و (MB) مماسان لدائرة مركزها O، و ∠AMB = 70°. ‏∠AOB = …°', '{"type":"fill_blank","answer":"110","accept":["110","١١٠"]}', 0, '360 − 90 − 90 − 70 = 110.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 3, 'order_steps', 3, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'application', '(MA) و (MB) مماسان لدائرة مركزها O، حيث OA = 5 و OM = 13. رتّب خطوات حساب محيط الرباعي OAMB.', '{"type":"order_steps","steps":["المثلث OAM قائم في A لأنّ (MA) مماس","MA² = OM² − OA² = 169 − 25 = 144","MA = 12 وكذلك MB = 12","المحيط = 5 + 12 + 12 + 5 = 34"]}', 0, 'نحسب طول المماس بفيثاغورس، ونستعمل تساوي المماسين، ثمّ نجمع الأضلاع.', '["darbi","eb9","math","circle","order_steps"]'),
  (3, 3, 'match_pairs', 2, 'MATH.EB9.CIRCLE.TWO_TANGENTS', 'application', '(MA) و (MB) مماسان لدائرة مركزها O، و ∠AMB = 40°. صِل كلّ زاوية بقيسها.', '{"type":"match_pairs","pairs":[["∠OAM","90°"],["∠AMO","20°"],["∠AOB","140°"],["∠AOM","70°"]]}', 0, '∠OAM = 90° (مماس)، ‏∠AMO = 40 ÷ 2 = 20°، ‏∠AOB = 360 − 180 − 40 = 140°، ‏∠AOM = 140 ÷ 2 = 70°.', '["darbi","eb9","math","circle","match_pairs"]'),
  (3, 4, 'mcq', 2, 'MATH.EB9.CIRCLE.PROBLEMS', 'understanding', 'دائرة مركزها O ونصف قطرها 4، و (d) مستقيم بُعده عن O يساوي x. متى يكون (d) قاطعًا للدائرة في نقطتين؟', '["x = 4","0 ≤ x < 4","x ≥ 4","x > 4"]', 1, 'قاطع في نقطتين يعني d < r أي x < 4 (والبُعد لا يكون سالبًا).', '["darbi","eb9","math","circle","mcq"]'),
  (3, 4, 'mcq', 2, 'MATH.EB9.CIRCLE.PROBLEMS', 'analysis', 'ABC مثلث قائم في A. الدائرة التي مركزها B ونصف قطرها BA:', '["مماسة للمستقيم (BC)","تقطع (AC) في نقطتين","مماسة للمستقيم (AC) في A","لا تقطع (AC)"]', 2, 'A على الدائرة و (AC) ⊥ (BA) في A، إذًا (AC) مماس للدائرة في A.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 4, 'mcq', 3, 'MATH.EB9.CIRCLE.PROBLEMS', 'application', 'دائرة مركزها O ونصف قطرها 5، و M نقطة حيث OM = 13. طول المماس [MA] المرسوم من M:', '["√194","8","18","12"]', 3, 'MA² = OM² − OA² = 169 − 25 = 144، إذًا MA = 12.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 4, 'mcq', 3, 'MATH.EB9.CIRCLE.PROBLEMS', 'application', '(MA) و (MB) مماسان لدائرة مركزها O ونصف قطرها 3، و MA = 4. محيط الرباعي OAMB:', '["14","7","12","20"]', 0, 'OA = OB = 3 و MA = MB = 4، والمحيط 3 + 4 + 4 + 3 = 14.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 4, 'mcq', 2, 'MATH.EB9.CIRCLE.PROBLEMS', 'application', 'دائرة قطرها [AB] = 10، و (d) مستقيم يبعد عن مركزها مسافة 5. المستقيم (d):', '["يقطع الدائرة في نقطتين","مماس للدائرة","يمرّ حتمًا بالنقطة A","لا يقطع الدائرة"]', 1, 'r = 10 ÷ 2 = 5 = d، إذًا (d) مماس.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 4, 'true_false', 3, 'MATH.EB9.CIRCLE.PROBLEMS', 'analysis', 'إذا كان المستقيم (d) عموديًا على نصف القطر [OA] في منتصفه، فإنّ (d) مماس للدائرة.', '["صح","خطأ"]', 1, 'بُعد O عن (d) يساوي r/2 < r، فالمستقيم قاطع لا مماس. المماس عمودي على [OA] في A نفسها.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 4, 'true_false', 2, 'MATH.EB9.CIRCLE.PROBLEMS', 'understanding', 'مستقيم بُعده عن مركز دائرة أكبر من قطرها لا يقطع الدائرة.', '["صح","خطأ"]', 0, 'القطر أكبر من نصف القطر، إذًا d > r ولا نقاط مشتركة.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 4, 'fill_blank', 3, 'MATH.EB9.CIRCLE.PROBLEMS', 'application', '(MA) مماس في A لدائرة مركزها O، حيث OA = 6 cm و OM = 10 cm. مساحة المثلث OAM = … cm²', '{"type":"fill_blank","answer":"24","accept":["24","٢٤"]}', 0, 'MA = √(100 − 36) = 8، والمثلث قائم في A: المساحة = 6 × 8 ÷ 2 = 24.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 4, 'fill_blank', 2, 'MATH.EB9.CIRCLE.PROBLEMS', 'application', 'مستقيم مماس لدائرة قطرها 9 cm. بُعد المركز عن المستقيم = … cm', '{"type":"fill_blank","answer":"4.5","accept":["4.5","4,5","٤٫٥"]}', 0, 'المماس يبعد عن المركز مسافة نصف القطر: 9 ÷ 2 = 4.5 cm.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 4, 'order_steps', 3, 'MATH.EB9.CIRCLE.PROBLEMS', 'analysis', 'رتّب خطوات إنشاء المماسين لدائرة مركزها O من نقطة M خارجها.', '{"type":"order_steps","steps":["نرسم القطعة [OM]","نعيّن I منتصف [OM]","نرسم الدائرة التي مركزها I وقطرها [OM] فتقطع الدائرة الأولى في A و B","نرسم المستقيمين (MA) و (MB)، وهما المماسان"]}', 0, 'النقطة A على الدائرة التي قطرها [OM]، إذًا ∠OAM = 90° و (MA) مماس.', '["darbi","eb9","math","circle","order_steps"]'),
  (3, 5, 'mcq', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'دائرة نصف قطرها 7 cm، وبُعد مركزها عن المستقيم (d) هو 7.5 cm. عدد النقاط المشتركة بينهما:', '["لا يمكن التحديد","2","0","1"]', 2, '7.5 > 7 أي d > r، فلا نقاط مشتركة.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 5, 'mcq', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', '(T) مماس في A لدائرة مركزها O، و M نقطة على (T) بحيث OA = 8 و AM = 15. طول OM:', '["23","7","√161","17"]', 3, 'المثلث OAM قائم في A: ‏OM² = 64 + 225 = 289، إذًا OM = 17.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 5, 'mcq', 3, 'MATH.EB9.CIRCLE.LINE_POSITION', 'analysis', '(MA) و (MB) مماسان لدائرة مركزها O، و ∠AMB = 90°. الرباعي OAMB هو:', '["مربّع","شبه منحرف","معيّن ليس مربّعًا","مستطيل ليس مربّعًا"]', 0, 'زواياه الأربع قائمة (90° و 90° و 90° و 360 − 270 = 90°)، وفيه ضلعان متتاليان متساويان OA = OB، فهو مربّع.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 5, 'mcq', 3, 'MATH.EB9.CIRCLE.LINE_POSITION', 'analysis', 'دائرة مركزها O ونصف قطرها r، و M نقطة حيث OM = 2r، و (MA) مماس للدائرة. قيس ∠AMO:', '["60°","30°","45°","90°"]', 1, 'المثلث OAM قائم في A والضلع المقابل OA يساوي نصف الوتر OM، إذًا ∠AMO = 30°.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 5, 'mcq', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'understanding', 'أيّ من المستقيمات التالية مماس لدائرة مركزها O ونصف قطرها 3؟', '["مستقيم يمرّ بـ O","مستقيم يبعد عن O مسافة 6","مستقيم يبعد عن O مسافة 3","مستقيم يبعد عن O مسافة 1.5"]', 2, 'المماس هو المستقيم الذي بُعده عن المركز يساوي نصف القطر.', '["darbi","eb9","math","circle","mcq"]'),
  (3, 5, 'true_false', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'analysis', 'إذا كانت A و B نقطتين على دائرة و MA = MB، فإنّ (MA) و (MB) مماسان للدائرة حتمًا.', '["صح","خطأ"]', 1, 'كلّ نقطة M على محور [AB] تحقّق MA = MB، ومنها المركز نفسه، دون أن يكون (MA) مماسًا.', '["darbi","eb9","math","circle","true_false"]'),
  (3, 5, 'fill_blank', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', '(MA) و (MB) مماسان لدائرة من النقطة M، و MA + MB = 18 cm. ‏MA = … cm', '{"type":"fill_blank","answer":"9","accept":["9","٩"]}', 0, 'MA = MB، إذًا MA = 18 ÷ 2 = 9.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 5, 'fill_blank', 3, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', '(T) مماس في A لدائرة مركزها O، و M على (T) بحيث AM = OA = 5√2. ‏OM = …', '{"type":"fill_blank","answer":"10","accept":["10","١٠"]}', 0, 'OM² = (5√2)² + (5√2)² = 50 + 50 = 100، إذًا OM = 10.', '["darbi","eb9","math","circle","fill_blank"]'),
  (3, 5, 'order_steps', 2, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', 'دائرة مركزها O ونصف قطرها 4، ومستقيم (d) يبعد عن O مسافة 6. رتّب خطوات تحديد الوضع النسبي.', '{"type":"order_steps","steps":["نعيّن H المسقط العمودي لـ O على (d)","OH = 6","نقارن: 6 > 4 أي d > r","إذًا (d) لا يقطع الدائرة"]}', 0, 'نحسب البُعد ثمّ نقارنه بنصف القطر.', '["darbi","eb9","math","circle","order_steps"]'),
  (3, 5, 'match_pairs', 3, 'MATH.EB9.CIRCLE.LINE_POSITION', 'application', '(MA) مماس في A لدائرة مركزها O ونصف قطرها r. صِل كلّ حالة بطول OM.', '{"type":"match_pairs","pairs":[["r = 3 و MA = 4","OM = 5"],["r = 5 و MA = 12","OM = 13"],["r = 6 و MA = 8","OM = 10"],["r = 8 و MA = 15","OM = 17"]]}', 0, 'المثلث OAM قائم في A، و OM² = r² + MA².', '["darbi","eb9","math","circle","match_pairs"]'),
  (4, 1, 'mcq', 1, 'MATH.EB9.PROP.TABLE', 'application', 'في جدول التناسب: x = 2، 5، 7 تقابلها y = 6، 15، 21. معامل التناسب k حيث y = kx هو:', '["2","4","1/3","3"]', 3, '6 ÷ 2 = 15 ÷ 5 = 21 ÷ 7 = 3.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 1, 'mcq', 1, 'MATH.EB9.PROP.TABLE', 'understanding', 'أيّ جدول يمثّل وضعية تناسب؟', '["x: 1، 2، 4 ← y: 3، 6، 12","x: 1، 2، 4 ← y: 3، 5، 9","x: 1، 2، 4 ← y: 2، 3، 5","x: 1، 2، 4 ← y: 4، 2، 1"]', 0, 'في الجدول الأول: 3 ÷ 1 = 6 ÷ 2 = 12 ÷ 4 = 3، النسبة ثابتة.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 1, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'application', 'x و y متناسبان، وعندما x = 4 يكون y = 10. قيمة y عندما x = 6:', '["14","15","24","12"]', 1, 'المعامل 10 ÷ 4 = 2.5، إذًا y = 2.5 × 6 = 15.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 1, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'application', 'ثمن 3 كيلوغرامات من التفّاح 150000 ليرة. ثمن 5 كيلوغرامات بالسعر نفسه:', '["300000 ليرة","200000 ليرة","250000 ليرة","450000 ليرة"]', 2, 'ثمن الكيلو 150000 ÷ 3 = 50000 ليرة، و 5 × 50000 = 250000 ليرة.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 1, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'application', 'الجدول x = 3، 6 تقابلها y = 4، a هو جدول تناسب. a =', '["9","4.5","7","8"]', 3, 'x تضاعف (من 3 إلى 6)، فـ y تتضاعف: a = 2 × 4 = 8.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 1, 'true_false', 1, 'MATH.EB9.PROP.TABLE', 'recall', 'في جدول تناسب، حاصل قسمة y على x ثابت (لـ x ≠ 0).', '["صح","خطأ"]', 0, 'هذا الحاصل هو معامل التناسب.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 1, 'true_false', 2, 'MATH.EB9.PROP.TABLE', 'understanding', 'عمر الإنسان وطوله مقداران متناسبان.', '["صح","خطأ"]', 1, 'الطول لا يتضاعف عندما يتضاعف العمر (مثلًا طول ابن 10 سنوات لا يساوي نصف طول ابن 20 سنة)، فلا تناسب.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 1, 'fill_blank', 1, 'MATH.EB9.PROP.TABLE', 'application', 'x و y متناسبان حيث y = 2.5x. إذا كان x = 4 فإنّ y = …', '{"type":"fill_blank","answer":"10","accept":["10","١٠"]}', 0, '2.5 × 4 = 10.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 1, 'fill_blank', 2, 'MATH.EB9.PROP.TABLE', 'application', 'أوجد الرابع المتناسب: 4/6 = 10/x. ‏x = …', '{"type":"fill_blank","answer":"15","accept":["15","١٥"]}', 0, 'الضرب التقاطعي: 4x = 60، إذًا x = 15.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 1, 'order_steps', 2, 'MATH.EB9.PROP.TABLE', 'application', 'رتّب خطوات إيجاد x بحيث 3/x = 9/12.', '{"type":"order_steps","steps":["نطبّق الضرب التقاطعي: 9 × x = 3 × 12","9x = 36","x = 36 ÷ 9","x = 4"]}', 0, 'في تساوي كسرين، جداء الطرفين يساوي جداء الوسطين.', '["darbi","eb9","math","prop","order_steps"]'),
  (4, 2, 'mcq', 1, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'recall', 'أيّ علاقة تعبّر عن تناسب بين x و y؟', '["y = 4x","y = x²","y = 4x + 1","y = 4/x"]', 0, 'وضعية التناسب تُكتب y = kx (دالة خطية).', '["darbi","eb9","math","prop","mcq"]'),
  (4, 2, 'mcq', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'application', 'f دالة خطية بحيث f(3) = 12. عبارة f(x) هي:', '["x + 9","4x","12x","3x"]', 1, 'f(x) = ax، و a = 12 ÷ 3 = 4.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 2, 'mcq', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'understanding', 'سيّارة تسير بسرعة ثابتة 80 km/h. المسافة d (بالكيلومتر) بدلالة الزمن t (بالساعة):', '["d = 80 + t","t = 80d","d = 80t","d = t/80"]', 2, 'المسافة = السرعة × الزمن، وهي متناسبة مع الزمن.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 2, 'mcq', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'application', 'f(x) = −2x. ‏f(−3) =', '["−5","1","−6","6"]', 3, 'f(−3) = −2 × (−3) = 6.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 2, 'mcq', 3, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'analysis', 'f دالة خطية و f(2) = 5. ‏f(6) =', '["15","9","30","12"]', 0, '6 = 3 × 2، والدالة الخطية تحافظ على الضرب: f(6) = 3 × f(2) = 15.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 2, 'true_false', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'understanding', 'الدالة g(x) = 3x − 2 دالة خطية.', '["صح","خطأ"]', 1, 'الدالة الخطية من الشكل ax فقط. ‏3x − 2 دالة تآلفية (g(0) = −2 ≠ 0).', '["darbi","eb9","math","prop","true_false"]'),
  (4, 2, 'fill_blank', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'application', 'y = 0.2x. إذا كان y = 7 فإنّ x = …', '{"type":"fill_blank","answer":"35","accept":["35","٣٥"]}', 0, 'x = 7 ÷ 0.2 = 35.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 2, 'fill_blank', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'recall', 'محيط مربّع P بدلالة طول ضلعه c هو P = …c', '{"type":"fill_blank","answer":"4","accept":["4","٤"]}', 0, 'P = 4c، وهي علاقة تناسب معاملها 4.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 2, 'order_steps', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'application', 'f دالة خطية و f(5) = 20. رتّب خطوات حساب f(8).', '{"type":"order_steps","steps":["f(x) = ax","a = f(5) ÷ 5 = 20 ÷ 5","a = 4، أي f(x) = 4x","f(8) = 4 × 8 = 32"]}', 0, 'نوجد المعامل أوّلًا ثمّ نعوّض.', '["darbi","eb9","math","prop","order_steps"]'),
  (4, 2, 'match_pairs', 2, 'MATH.EB9.PROP.LINEAR_FUNCTION', 'understanding', 'صِل كلّ وضعية بالعلاقة التي تعبّر عنها.', '{"type":"match_pairs","pairs":[["ثمن n قلمًا بسعر 2000 ليرة للقلم","y = 2000n"],["محيط دائرة نصف قطرها r","P = 2πr"],["المسافة المقطوعة بسرعة 60 km/h خلال t ساعة","d = 60t"],["محيط مربّع طول ضلعه c","P = 4c"]]}', 0, 'كلّها وضعيات تناسب من الشكل y = kx.', '["darbi","eb9","math","prop","match_pairs"]'),
  (4, 3, 'mcq', 1, 'MATH.EB9.PROP.GRAPH', 'recall', 'التمثيل البياني لوضعية تناسب في معلم هو:', '["مستقيم لا يمرّ بنقطة الأصل","مستقيم يمرّ بنقطة الأصل","نصف دائرة","منحنٍ"]', 1, 'تمثيل الدالة الخطية y = ax مستقيم يمرّ بالأصل O.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 3, 'mcq', 2, 'MATH.EB9.PROP.GRAPH', 'application', 'أيّ نقطة تقع على التمثيل البياني لـ y = 3x؟', '["(6 ; 2)","(1 ; 4)","(2 ; 6)","(−2 ; 6)"]', 2, '3 × 2 = 6، إذًا (2 ; 6) تحقّق المعادلة.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 3, 'mcq', 2, 'MATH.EB9.PROP.GRAPH', 'application', 'مستقيم يمرّ بالأصل O وبالنقطة A(2 ; 5). معادلته:', '["y = 2x + 1","y = 5x","y = 0.4x","y = 2.5x"]', 3, 'المعامل a = 5 ÷ 2 = 2.5.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 3, 'mcq', 2, 'MATH.EB9.PROP.GRAPH', 'understanding', 'تمثيل الدالة f(x) = −x هو:', '["المستقيم المارّ بالأصل وبالنقطة (1 ; −1)","مستقيم لا يمرّ بالأصل","مستقيم أفقي","المستقيم المارّ بالأصل وبالنقطة (1 ; 1)"]', 0, 'f(1) = −1 و f(0) = 0.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 3, 'mcq', 3, 'MATH.EB9.PROP.GRAPH', 'analysis', 'في معلم، المستقيم (D) يمثّل وضعية تناسب ويمرّ بالنقطة B(−4 ; 2). قيمة y على (D) عندما x = 6:', '["12","−3","3","−2"]', 1, 'المعامل a = 2 ÷ (−4) = −0.5، إذًا y = −0.5 × 6 = −3.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 3, 'true_false', 1, 'MATH.EB9.PROP.GRAPH', 'recall', 'النقطة O(0 ; 0) تقع على التمثيل البياني لأيّ دالة خطية.', '["صح","خطأ"]', 0, 'f(0) = a × 0 = 0 لكلّ دالة خطية.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 3, 'true_false', 2, 'MATH.EB9.PROP.GRAPH', 'application', 'النقطة (−1 ; 3) تقع على تمثيل y = −3x.', '["صح","خطأ"]', 0, '−3 × (−1) = 3.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 3, 'fill_blank', 2, 'MATH.EB9.PROP.GRAPH', 'application', 'النقطة M(4 ; y) تقع على تمثيل y = 1.5x. ‏y = …', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, '1.5 × 4 = 6.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 3, 'fill_blank', 3, 'MATH.EB9.PROP.GRAPH', 'application', 'مستقيم يمثّل دالة خطية ويمرّ بالنقطة (3 ; −6). معامل التناسب = …', '{"type":"fill_blank","answer":"-2","accept":["-2","−2","-٢","−٢"]}', 0, 'a = −6 ÷ 3 = −2.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 3, 'order_steps', 2, 'MATH.EB9.PROP.GRAPH', 'application', 'رتّب خطوات رسم تمثيل الدالة y = 2x.', '{"type":"order_steps","steps":["نختار قيمة: x = 1","نحسب: y = 2 × 1 = 2","نعيّن النقطة A(1 ; 2) في المعلم","نرسم المستقيم (OA)، لأنّ تمثيل الدالة الخطية يمرّ بالأصل O"]}', 0, 'يكفي نقطتان لرسم مستقيم: الأصل ونقطة أخرى.', '["darbi","eb9","math","prop","order_steps"]'),
  (4, 4, 'mcq', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'سعر سلعة 400000 ليرة وعليها حسم 15%. قيمة الحسم:', '["6000 ليرة","15000 ليرة","60000 ليرة","340000 ليرة"]', 2, '15% من 400000 = 0.15 × 400000 = 60000 ليرة.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 4, 'mcq', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'خريطة مقياسها 1/50000. مسافة 4 cm على الخريطة تمثّل في الواقع:', '["200 m","0.2 km","20 km","2 km"]', 3, '4 × 50000 = 200000 cm = 2000 m = 2 km.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 4, 'mcq', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'قطع عدّاء 9 km في 45 دقيقة. سرعته المتوسطة:', '["12 km/h","0.2 km/h","15 km/h","9 km/h"]', 0, '45 دقيقة = 0.75 h، والسرعة 9 ÷ 0.75 = 12 km/h.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 4, 'mcq', 3, 'MATH.EB9.PROP.APPLICATIONS', 'understanding', 'زيادة سعر بنسبة 20% تعني ضرب السعر بـ:', '["0.8","1.2","20","0.2"]', 1, 'السعر الجديد = السعر + 20% منه = 1 × السعر + 0.2 × السعر = 1.2 × السعر.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 4, 'mcq', 3, 'MATH.EB9.PROP.APPLICATIONS', 'analysis', 'بعد حسم 25% أصبح سعر قميص 600000 ليرة. السعر الأصلي:', '["625000 ليرة","750000 ليرة","800000 ليرة","450000 ليرة"]', 2, 'بعد الحسم يبقى 75% من السعر: 0.75 × السعر = 600000، إذًا السعر = 800000 ليرة.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 4, 'true_false', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'العدد 12 يمثّل 25% من العدد 48.', '["صح","خطأ"]', 0, '12 ÷ 48 = 0.25 = 25%.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 4, 'fill_blank', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'خريطة مقياسها 1/200000. مسافة حقيقية 10 km تُمثَّل على الخريطة بـ … cm', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, '10 km = 1000000 cm، و 1000000 ÷ 200000 = 5 cm.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 4, 'fill_blank', 3, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'خزّان يمتلئ بمعدّل 12 لترًا في الدقيقة. لملء 300 لتر نحتاج إلى … دقيقة', '{"type":"fill_blank","answer":"25","accept":["25","٢٥"]}', 0, '300 ÷ 12 = 25 دقيقة.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 4, 'order_steps', 2, 'MATH.EB9.PROP.APPLICATIONS', 'application', 'رتّب خطوات حساب 35% من 80.', '{"type":"order_steps","steps":["نكتب 35% = 35/100","(35/100) × 80","= 2800/100","= 28"]}', 0, 'النسبة المئوية كسر مقامه 100، نضربه بالعدد.', '["darbi","eb9","math","prop","order_steps"]'),
  (4, 4, 'match_pairs', 2, 'MATH.EB9.PROP.APPLICATIONS', 'recall', 'صِل كلّ نسبة مئوية بكتابتها العشرية.', '{"type":"match_pairs","pairs":[["50%","0.5"],["5%","0.05"],["150%","1.5"],["12.5%","0.125"]]}', 0, 'نقسم على 100: ننقل الفاصلة خانتين إلى اليسار.', '["darbi","eb9","math","prop","match_pairs"]'),
  (4, 5, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'application', 'f دالة خطية وتمثيلها يمرّ بالنقطة A(−2 ; 8). عبارة f(x):', '["x + 10","4x","−x/4","−4x"]', 3, 'a = 8 ÷ (−2) = −4.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 5, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'application', 'جدول تناسب: x = 1.5، 4 تقابلها y = 6، b. ‏b =', '["16","12","8.5","24"]', 0, 'المعامل 6 ÷ 1.5 = 4، إذًا b = 4 × 4 = 16.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 5, 'mcq', 3, 'MATH.EB9.PROP.TABLE', 'analysis', 'سعر سلعة مع ضريبة 11% هو 222000 ليرة. سعرها قبل الضريبة:', '["197580 ليرة","200000 ليرة","211000 ليرة","246420 ليرة"]', 1, 'السعر مع الضريبة = 1.11 × السعر الأصلي، إذًا السعر الأصلي = 222000 ÷ 1.11 = 200000 ليرة. (طرح 11% من 222000 خطأ شائع.)', '["darbi","eb9","math","prop","mcq"]'),
  (4, 5, 'mcq', 3, 'MATH.EB9.PROP.TABLE', 'understanding', 'المستقيمان الممثّلان لـ y = 2x و y = −0.5x:', '["لا يتقاطعان","متوازيان","يتقاطعان في نقطة الأصل","يتقاطعان في النقطة (1 ; 2)"]', 2, 'كلاهما يمثّل دالة خطية فيمرّان بالأصل، وميلاهما مختلفان فلا يتطابقان.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 5, 'mcq', 2, 'MATH.EB9.PROP.TABLE', 'understanding', 'أيّ وضعية ليست وضعية تناسب؟', '["المسافة بدلالة الزمن بسرعة ثابتة","ثمن ربطات الخبز بدلالة عددها (بالسعر نفسه)","محيط مربّع بدلالة طول ضلعه","مساحة مربّع بدلالة طول ضلعه"]', 3, 'المساحة = c² ليست من الشكل kc: إذا ضاعفنا الضلع تتضاعف المساحة أربع مرّات.', '["darbi","eb9","math","prop","mcq"]'),
  (4, 5, 'true_false', 2, 'MATH.EB9.PROP.TABLE', 'understanding', 'إذا كان y متناسبًا مع x بمعامل 4، فإنّ x متناسب مع y بمعامل 1/4.', '["صح","خطأ"]', 0, 'y = 4x تكافئ x = y/4 = (1/4)y.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 5, 'true_false', 3, 'MATH.EB9.PROP.TABLE', 'understanding', 'تمثيل الدالة y = 3x + 0 لا يمرّ بالأصل.', '["صح","خطأ"]', 1, 'y = 3x + 0 = 3x دالة خطية، وتمثيلها يمرّ بالأصل.', '["darbi","eb9","math","prop","true_false"]'),
  (4, 5, 'fill_blank', 2, 'MATH.EB9.PROP.TABLE', 'application', 'x و y متناسبان: x = 12 يقابله y = 9. عندما x = 20 يكون y = …', '{"type":"fill_blank","answer":"15","accept":["15","١٥"]}', 0, 'المعامل 9 ÷ 12 = 0.75، و 0.75 × 20 = 15.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 5, 'fill_blank', 3, 'MATH.EB9.PROP.TABLE', 'application', 'ارتفع سعر كيلو اللحم من 800000 إلى 1000000 ليرة. نسبة الزيادة = …%', '{"type":"fill_blank","answer":"25","accept":["25","٢٥"]}', 0, 'الزيادة 200000، و 200000 ÷ 800000 = 0.25 = 25%.', '["darbi","eb9","math","prop","fill_blank"]'),
  (4, 5, 'order_steps', 3, 'MATH.EB9.PROP.TABLE', 'application', 'سيّارة تستهلك 7 لترات لكلّ 100 km. رتّب خطوات حساب استهلاكها لمسافة 350 km.', '{"type":"order_steps","steps":["الاستهلاك متناسب مع المسافة، فالمعامل = 7 ÷ 100 = 0.07 لتر لكلّ km","نضرب بالمسافة: 0.07 × 350","= 24.5","الاستهلاك لـ 350 km هو 24.5 لترًا"]}', 0, 'نحسب استهلاك الكيلومتر الواحد ثمّ نضربه بالمسافة.', '["darbi","eb9","math","prop","order_steps"]'),
  (5, 1, 'mcq', 1, 'MATH.EB9.LINES.EQUATION', 'recall', 'ميل المستقيم الذي معادلته y = 3x − 2 هو:', '["3","−3","−2","2"]', 0, 'في المعادلة y = ax + b يكون a هو الميل، وهنا a = 3.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 1, 'mcq', 1, 'MATH.EB9.LINES.EQUATION', 'application', 'المستقيم y = −x + 4 يقطع محور التراتيب في النقطة:', '["(4 ; 0)","(0 ; 4)","(−1 ; 0)","(0 ; −1)"]', 1, 'على محور التراتيب x = 0، فيكون y = 4.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 1, 'mcq', 2, 'MATH.EB9.LINES.EQUATION', 'understanding', 'معادلة المستقيم الموازي لمحور الفواصل والمارّ بالنقطة A(2 ; −3):', '["x = −3","y = 2","y = −3","x = 2"]', 2, 'المستقيم الموازي لمحور الفواصل كلّ نقاطه لها الترتيب نفسه، وهو ترتيب A: ‏−3.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 1, 'true_false', 1, 'MATH.EB9.LINES.EQUATION', 'recall', 'المستقيم الذي معادلته x = 5 موازٍ لمحور التراتيب.', '["صح","خطأ"]', 0, 'كلّ نقاطه فاصلتها 5، فهو مستقيم عمودي (موازٍ لمحور التراتيب).', '["darbi","eb9","math","lines","true_false"]'),
  (5, 1, 'fill_blank', 2, 'MATH.EB9.LINES.EQUATION', 'application', 'النقطة A(2 ; k) تقع على المستقيم y = 4x − 1. ‏k = …', '{"type":"fill_blank","answer":"7","accept":["7","٧"]}', 0, 'k = 4 × 2 − 1 = 7.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 1, 'order_steps', 2, 'MATH.EB9.LINES.EQUATION', 'application', 'رتّب خطوات التحقّق من أنّ النقطة B(3 ; 5) تقع على المستقيم y = 2x − 1.', '{"type":"order_steps","steps":["نعوّض x = 3 في المعادلة","y = 2 × 3 − 1","y = 5 وهو ترتيب B","إذًا B تقع على المستقيم"]}', 0, 'النقطة تقع على المستقيم إذا حقّقت إحداثياتها معادلته.', '["darbi","eb9","math","lines","order_steps"]'),
  (5, 2, 'mcq', 2, 'MATH.EB9.LINES.POINTS', 'application', 'أيّ نقطة تقع على المستقيم y = −2x + 3؟', '["(0 ; −3)","(2 ; 1)","(1 ; −1)","(1 ; 1)"]', 3, '−2 × 1 + 3 = 1، إذًا (1 ; 1) على المستقيم.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 2, 'mcq', 2, 'MATH.EB9.LINES.POINTS', 'application', 'المستقيم y = 2x − 6 يقطع محور الفواصل في النقطة:', '["(3 ; 0)","(0 ; −6)","(−3 ; 0)","(6 ; 0)"]', 0, 'على محور الفواصل y = 0: ‏2x − 6 = 0 أي x = 3.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 2, 'mcq', 3, 'MATH.EB9.LINES.POINTS', 'application', 'المستقيم (d) يمرّ بالنقطتين A(0 ; 1) و B(2 ; 5). معادلته:', '["y = 2x + 5","y = 2x + 1","y = 3x + 1","y = 0.5x + 1"]', 1, 'الترتيب عند الأصل b = 1 (النقطة A)، والميل (5 − 1) ÷ (2 − 0) = 2.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 2, 'true_false', 2, 'MATH.EB9.LINES.POINTS', 'understanding', 'المستقيم y = 4 يمرّ بالنقطة (−7 ; 4).', '["صح","خطأ"]', 0, 'كلّ نقطة ترتيبها 4 تقع على المستقيم y = 4 مهما كانت فاصلتها.', '["darbi","eb9","math","lines","true_false"]'),
  (5, 2, 'fill_blank', 1, 'MATH.EB9.LINES.POINTS', 'application', 'ترتيب نقطة تقاطع المستقيم y = 5x − 7 مع محور التراتيب هو …', '{"type":"fill_blank","answer":"-7","accept":["-7","−7","-٧","−٧"]}', 0, 'عند x = 0 يكون y = −7.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 2, 'fill_blank', 3, 'MATH.EB9.LINES.POINTS', 'application', 'المستقيم y = ax + 2 يمرّ بالنقطة (3 ; 8). ‏a = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, '8 = 3a + 2، إذًا 3a = 6 و a = 2.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 3, 'mcq', 1, 'MATH.EB9.LINES.PARALLEL', 'recall', 'المستقيمان y = ax + b و y = a''x + b'' متوازيان إذا كان:', '["a × a'' = −1","a + a'' = 0","a = a''","b = b''"]', 2, 'مستقيمان متوازيان لهما الميل نفسه.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 3, 'mcq', 2, 'MATH.EB9.LINES.PARALLEL', 'application', 'أيّ مستقيم يوازي المستقيم y = −3x + 1؟', '["y = −x + 1","y = 3x + 1","y = x/3 + 1","y = −3x + 7"]', 3, 'المستقيم الموازي له الميل نفسه −3.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 3, 'mcq', 2, 'MATH.EB9.LINES.PARALLEL', 'application', 'معادلة المستقيم الموازي لـ y = 2x − 5 والمارّ بالنقطة A(1 ; 4):', '["y = 2x + 2","y = 2x + 4","y = −0.5x + 4.5","y = 4x"]', 0, 'الميل 2، و 4 = 2 × 1 + b أي b = 2.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 3, 'true_false', 2, 'MATH.EB9.LINES.PARALLEL', 'understanding', 'المستقيمان y = 5x + 1 و y = 5x − 3 متقاطعان.', '["صح","خطأ"]', 1, 'لهما الميل نفسه 5 وترتيبان مختلفان عند الأصل، فهما متوازيان غير متقاطعين.', '["darbi","eb9","math","lines","true_false"]'),
  (5, 3, 'fill_blank', 2, 'MATH.EB9.LINES.PARALLEL', 'application', 'المستقيم (d): y = mx + 3 يوازي (d''): y = −4x. ‏m = …', '{"type":"fill_blank","answer":"-4","accept":["-4","−4","-٤","−٤"]}', 0, 'التوازي يعني تساوي الميلين: m = −4.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 3, 'order_steps', 3, 'MATH.EB9.LINES.PARALLEL', 'application', 'رتّب خطوات إيجاد معادلة المستقيم (D) الموازي لـ (d): y = 3x − 1 والمارّ بـ B(2 ; 1).', '{"type":"order_steps","steps":["(D) يوازي (d) فلهما الميل نفسه: a = 3","معادلة (D) من الشكل y = 3x + b","B تقع على (D): ‏1 = 3 × 2 + b","b = −5، إذًا (D): y = 3x − 5"]}', 0, 'نأخذ الميل من المستقيم الموازي، ثمّ نوجد b بالتعويض بإحداثيات النقطة.', '["darbi","eb9","math","lines","order_steps"]'),
  (5, 4, 'mcq', 1, 'MATH.EB9.LINES.PERPENDICULAR', 'recall', 'المستقيمان y = ax + b و y = a''x + b'' متعامدان إذا كان:', '["a + a'' = 0","a × a'' = −1","a × a'' = 1","a = a''"]', 1, 'شرط التعامد في معلم متعامد ومتجانس: جداء الميلين يساوي −1.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 4, 'mcq', 2, 'MATH.EB9.LINES.PERPENDICULAR', 'application', 'ميل المستقيم العمودي على المستقيم y = 4x + 1 هو:', '["−4","1/4","−1/4","4"]', 2, '4 × a'' = −1 أي a'' = −1/4.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 4, 'mcq', 3, 'MATH.EB9.LINES.PERPENDICULAR', 'analysis', 'أيّ مستقيمين متعامدان؟', '["y = 2x و y = −2x","y = x/2 و y = 2x","y = 3x و y = 3x + 1","y = (2/3)x و y = −(3/2)x + 1"]', 3, '(2/3) × (−3/2) = −1.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 4, 'true_false', 2, 'MATH.EB9.LINES.PERPENDICULAR', 'application', 'المستقيمان y = −x + 2 و y = x − 5 متعامدان.', '["صح","خطأ"]', 0, '(−1) × 1 = −1.', '["darbi","eb9","math","lines","true_false"]'),
  (5, 4, 'fill_blank', 3, 'MATH.EB9.LINES.PERPENDICULAR', 'application', 'المستقيم (d): y = mx عمودي على (d''): y = 0.5x + 3. ‏m = …', '{"type":"fill_blank","answer":"-2","accept":["-2","−2","-٢","−٢"]}', 0, '0.5 × m = −1، إذًا m = −2.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 4, 'match_pairs', 2, 'MATH.EB9.LINES.PERPENDICULAR', 'application', 'صِل كلّ ميل بميل المستقيم العمودي عليه.', '{"type":"match_pairs","pairs":[["2","−1/2"],["−3","1/3"],["1/4","−4"],["1","−1"]]}', 0, 'ميل العمودي هو مقلوب الميل مع تغيير الإشارة، لأنّ جداءهما −1.', '["darbi","eb9","math","lines","match_pairs"]'),
  (5, 5, 'mcq', 2, 'MATH.EB9.LINES.EQUATION', 'application', 'المستقيمان (d): y = 2x + 1 و (d''): y = 2x − 4:', '["متوازيان","منطبقان","متعامدان","متقاطعان في (0 ; 1)"]', 0, 'لهما الميل نفسه 2 وترتيبان مختلفان عند الأصل.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 5, 'mcq', 3, 'MATH.EB9.LINES.EQUATION', 'application', 'معادلة المستقيم العمودي على y = −2x + 3 والمارّ بالأصل:', '["y = −2x","y = 0.5x","y = −0.5x","y = 2x"]', 1, 'الميل a يحقّق −2 × a = −1 أي a = 0.5، والمستقيم يمرّ بالأصل فـ b = 0.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 5, 'mcq', 3, 'MATH.EB9.LINES.EQUATION', 'analysis', 'معادلة المستقيم المارّ بالنقطتين A(1 ; 3) و B(3 ; −1):', '["y = −2x + 3","y = −0.5x + 3.5","y = −2x + 5","y = 2x + 1"]', 2, 'الميل (−1 − 3) ÷ (3 − 1) = −2، و 3 = −2 × 1 + b أي b = 5.', '["darbi","eb9","math","lines","mcq"]'),
  (5, 5, 'true_false', 3, 'MATH.EB9.LINES.EQUATION', 'understanding', 'المستقيم y = 3 والمستقيم x = −2 متعامدان.', '["صح","خطأ"]', 0, 'الأول موازٍ لمحور الفواصل والثاني موازٍ لمحور التراتيب، والمحوران متعامدان.', '["darbi","eb9","math","lines","true_false"]'),
  (5, 5, 'fill_blank', 2, 'MATH.EB9.LINES.EQUATION', 'application', 'المستقيمان y = 3x − 1 و y = x + 5 يتقاطعان في نقطة فاصلتها …', '{"type":"fill_blank","answer":"3","accept":["3","٣"]}', 0, '3x − 1 = x + 5 أي 2x = 6 و x = 3.', '["darbi","eb9","math","lines","fill_blank"]'),
  (5, 5, 'order_steps', 3, 'MATH.EB9.LINES.EQUATION', 'analysis', 'A(0 ; 1) و B(2 ; 5) و C(4 ; −1). رتّب خطوات إثبات أنّ المثلث ABC قائم في A.', '{"type":"order_steps","steps":["ميل (AB) = (5 − 1) ÷ (2 − 0) = 2، وميل (AC) = (−1 − 1) ÷ (4 − 0) = −1/2","نضرب الميلين: 2 × (−1/2)","الجداء يساوي −1","إذًا (AB) ⊥ (AC) والمثلث ABC قائم في A"]}', 0, 'نحسب الميلين ونتحقّق أنّ جداءهما −1.', '["darbi","eb9","math","lines","order_steps"]'),
  (6, 1, 'mcq', 1, 'MATH.EB9.THALES.DIRECT', 'recall', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC). حسب خاصّة طاليس:', '["AM/MB = AN/AC = MN/BC","AM/AB = AC/AN = MN/BC","AB/AM = AN/AC = BC/MN","AM/AB = AN/AC = MN/BC"]', 3, 'النسب الثلاث بين أضلاع المثلث الصغير AMN وأضلاع المثلث الكبير ABC متساوية.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 1, 'mcq', 2, 'MATH.EB9.THALES.DIRECT', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 3 و AB = 9 و AC = 12. ‏AN =', '["4","6","8","36"]', 0, 'AM/AB = AN/AC أي 3/9 = AN/12، إذًا AN = 12 × 3 ÷ 9 = 4.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 1, 'mcq', 2, 'MATH.EB9.THALES.DIRECT', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM/AB = 2/5 و BC = 10. ‏MN =', '["5","4","25","6"]', 1, 'MN/BC = AM/AB = 2/5، إذًا MN = 10 × 2 ÷ 5 = 4.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 1, 'true_false', 1, 'MATH.EB9.THALES.DIRECT', 'recall', 'لتطبيق خاصّة طاليس في المثلث ABC (مع M ∈ [AB] و N ∈ [AC]) يجب أن يكون (MN) // (BC).', '["صح","خطأ"]', 0, 'التوازي شرط أساسي في خاصّة طاليس المباشرة.', '["darbi","eb9","math","thales","true_false"]'),
  (6, 1, 'fill_blank', 2, 'MATH.EB9.THALES.DIRECT', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 4 و AB = 10 و MN = 6. ‏BC = …', '{"type":"fill_blank","answer":"15","accept":["15","١٥"]}', 0, 'MN/BC = AM/AB أي 6/BC = 4/10، إذًا BC = 6 × 10 ÷ 4 = 15.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 1, 'order_steps', 2, 'MATH.EB9.THALES.DIRECT', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 2 و AB = 6 و AC = 9. رتّب خطوات حساب AN.', '{"type":"order_steps","steps":["M ∈ [AB] و N ∈ [AC] و (MN) // (BC)","حسب خاصّة طاليس: AM/AB = AN/AC","2/6 = AN/9","AN = 9 × 2 ÷ 6 = 3"]}', 0, 'نذكر المعطيات ثمّ الخاصّة ثمّ نعوّض ونحسب.', '["darbi","eb9","math","thales","order_steps"]'),
  (6, 2, 'mcq', 2, 'MATH.EB9.THALES.LENGTHS', 'recall', 'المستقيمان (AB) و (CD) يتقاطعان في O، حيث O بين A و B وبين C و D، و (AC) // (BD). حسب خاصّة طاليس:', '["OB/OA = OC/OD = AC/BD","OA/OB = OD/OC = AC/BD","OA/OB = OC/OD = AC/BD","OA/OD = OC/OB = AC/BD"]', 2, 'المثلثان OAC و OBD: نقسم ضلعَي الأول على الضلعين المقابلين لهما في الثاني بالترتيب نفسه.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 2, 'mcq', 2, 'MATH.EB9.THALES.LENGTHS', 'application', '(AB) و (CD) يتقاطعان في O، و (AC) // (BD)، حيث OA = 2 و OB = 5 و AC = 3. ‏BD =', '["10","1.2","6","7.5"]', 3, 'OA/OB = AC/BD أي 2/5 = 3/BD، إذًا BD = 3 × 5 ÷ 2 = 7.5.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 2, 'mcq', 3, 'MATH.EB9.THALES.LENGTHS', 'application', '(AB) و (CD) يتقاطعان في O، و (AC) // (BD)، حيث OA = 3 و OC = 4 و OD = 6. ‏OB =', '["4.5","5","8","2"]', 0, 'OA/OB = OC/OD أي 3/OB = 4/6، إذًا OB = 3 × 6 ÷ 4 = 4.5.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 2, 'true_false', 2, 'MATH.EB9.THALES.LENGTHS', 'analysis', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، و AM = 2 و MB = 4. إذًا MN/BC = 1/2.', '["صح","خطأ"]', 1, 'AB = AM + MB = 6، فالنسبة AM/AB = 2/6 = 1/3، إذًا MN/BC = 1/3. الخطأ هو استعمال MB بدل AB.', '["darbi","eb9","math","thales","true_false"]'),
  (6, 2, 'fill_blank', 2, 'MATH.EB9.THALES.LENGTHS', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 5 و MB = 10 و AN = 4. ‏AC = …', '{"type":"fill_blank","answer":"12","accept":["12","١٢"]}', 0, 'AB = 15 و AM/AB = 1/3، إذًا AC = 3 × AN = 12.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 2, 'fill_blank', 3, 'MATH.EB9.THALES.LENGTHS', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 3 و AB = 7.5 و BC = 10. ‏MN = …', '{"type":"fill_blank","answer":"4","accept":["4","٤"]}', 0, 'MN = BC × AM/AB = 10 × 3 ÷ 7.5 = 4.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 3, 'mcq', 1, 'MATH.EB9.THALES.CONVERSE', 'recall', 'تُستعمل خاصّة طاليس العكسية لإثبات أنّ مستقيمين:', '["متقاطعان","متوازيان","متساويان في الطول","متعامدان"]', 1, 'العكسية تنطلق من تساوي النسب لتستنتج التوازي.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 3, 'mcq', 2, 'MATH.EB9.THALES.CONVERSE', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC]، حيث AM = 2 و AB = 5 و AN = 3 و AC = 7.5. إذًا:', '["(MN) ⊥ (BC)","لا يمكن الاستنتاج","(MN) // (BC)","(MN) لا يوازي (BC)"]', 2, 'AM/AB = 2/5 = 0.4 و AN/AC = 3/7.5 = 0.4، والنقاط بالترتيب نفسه، إذًا (MN) // (BC) حسب العكسية.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 3, 'mcq', 3, 'MATH.EB9.THALES.CONVERSE', 'analysis', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC]، حيث AM = 3 و AB = 8 و AN = 4 و AC = 10. إذًا:', '["M منتصف [AB]","(MN) ⊥ (BC)","(MN) // (BC)","(MN) لا يوازي (BC)"]', 3, 'AM/AB = 3/8 = 0.375 و AN/AC = 4/10 = 0.4. النسبتان مختلفتان، فلو كان (MN) // (BC) لتساوتا حسب طاليس.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 3, 'true_false', 2, 'MATH.EB9.THALES.CONVERSE', 'recall', 'إذا كانت A و M و B على استقامة واحدة، و A و N و C على استقامة واحدة وبالترتيب نفسه، و AM/AB = AN/AC، فإنّ (MN) // (BC).', '["صح","خطأ"]', 0, 'هذا نصّ خاصّة طاليس العكسية.', '["darbi","eb9","math","thales","true_false"]'),
  (6, 3, 'fill_blank', 3, 'MATH.EB9.THALES.CONVERSE', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC]، حيث AM = 4 و AB = 10 و AC = 15. ليكون (MN) // (BC) يجب أن يكون AN = …', '{"type":"fill_blank","answer":"6","accept":["6","٦"]}', 0, 'نحتاج AN/AC = AM/AB = 0.4، إذًا AN = 0.4 × 15 = 6.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 3, 'order_steps', 3, 'MATH.EB9.THALES.CONVERSE', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC]، حيث AM = 2 و AB = 6 و AN = 3 و AC = 9. رتّب خطوات إثبات أنّ (MN) // (BC).', '{"type":"order_steps","steps":["نحسب النسبتين: AM/AB = 2/6 = 1/3 و AN/AC = 3/9 = 1/3","النسبتان متساويتان: AM/AB = AN/AC","النسبتان متساويتان، والنقاط A و M و B ثمّ A و N و C على استقامة واحدة وبالترتيب نفسه","حسب خاصّة طاليس العكسية: (MN) // (BC)"]}', 0, 'نحسب النسبتين، نقارنهما، نتحقّق من الترتيب، ثمّ نطبّق العكسية.', '["darbi","eb9","math","thales","order_steps"]'),
  (6, 4, 'mcq', 2, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'understanding', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC). أيّ مساواة صحيحة أيضًا؟', '["AM/MB = AN/NC","AM/NC = AN/MB","AM/MB = MN/BC","AB/MB = MN/BC"]', 0, 'المستقيمات المتوازية تقسم القاطعين إلى قطع متناسبة: AM/MB = AN/NC.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 4, 'mcq', 2, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'application', 'في المثلث ABC: ‏M منتصف [AB] و N ∈ [AC] و (MN) // (BC). إذًا:', '["AN = AC","N منتصف [AC] و MN = BC/2","MN = 2BC","N منتصف [AC] و MN = BC"]', 1, 'AM/AB = 1/2، فحسب طاليس AN/AC = MN/BC = 1/2 (وهي حالة خاصّة: مبرهنة المنتصفين).', '["darbi","eb9","math","thales","mcq"]'),
  (6, 4, 'mcq', 3, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'application', 'ثلاثة مستقيمات متوازية تقطع قاطعين. على القاطع الأول تحدّد قطعتين طولاهما 2 و 3، وعلى الثاني طول القطعة الأولى 4. طول القطعة الثانية:', '["1.5","8/3","6","5"]', 2, 'القطع المتناظرة متناسبة: 2/3 = 4/x، إذًا x = 6.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 4, 'true_false', 3, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC). إذا كان AM = MB فإنّ AN = NC.', '["صح","خطأ"]', 0, 'AM/MB = AN/NC = 1.', '["darbi","eb9","math","thales","true_false"]'),
  (6, 4, 'fill_blank', 2, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 6 و MB = 3 و AN = 8. ‏NC = …', '{"type":"fill_blank","answer":"4","accept":["4","٤"]}', 0, 'AM/MB = AN/NC أي 6/3 = 8/NC، إذًا NC = 4.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 4, 'match_pairs', 2, 'MATH.EB9.THALES.OTHER_PROPERTIES', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = 2 و AB = 6 و BC = 9 و AC = 15. صِل كلّ طول بقيمته.', '{"type":"match_pairs","pairs":[["AN","5"],["MN","3"],["MB","4"],["NC","10"]]}', 0, 'النسبة AM/AB = 1/3: ‏AN = 15/3 = 5، ‏MN = 9/3 = 3، ‏MB = 6 − 2 = 4، ‏NC = 15 − 5 = 10.', '["darbi","eb9","math","thales","match_pairs"]'),
  (6, 5, 'mcq', 2, 'MATH.EB9.THALES.DIRECT', 'application', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM/AB = 3/4 و BC = 12. ‏MN =', '["8","16","4","9"]', 3, 'MN = 12 × 3/4 = 9.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 5, 'mcq', 3, 'MATH.EB9.THALES.DIRECT', 'application', 'E على امتداد [BA] من جهة A، و F على امتداد [CA] من جهة A، و (EF) // (BC)، حيث AE = 2 و AB = 6 و BC = 9. ‏EF =', '["3","27","4.5","6"]', 0, 'تشكيل الفراشة: AE/AB = EF/BC أي 2/6 = EF/9، إذًا EF = 3.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 5, 'mcq', 3, 'MATH.EB9.THALES.DIRECT', 'analysis', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC]، حيث AM = 6 و AB = 10 و AN = 9 و AC = 15. أيّ عبارة صحيحة؟', '["(MN) // (BC) و MN = 0.4 BC","(MN) // (BC) و MN = 0.6 BC","(MN) لا يوازي (BC)","MN = BC"]', 1, 'AM/AB = AN/AC = 0.6، إذًا (MN) // (BC) حسب العكسية، ثمّ MN/BC = 0.6 حسب طاليس.', '["darbi","eb9","math","thales","mcq"]'),
  (6, 5, 'true_false', 2, 'MATH.EB9.THALES.DIRECT', 'understanding', 'في المثلث ABC، إذا كانت M على امتداد [BA] من جهة A و N على امتداد [CA] من جهة A (تشكيل «الفراشة») و (MN) // (BC)، فإنّ AM/AB = AN/AC = MN/BC.', '["صح","خطأ"]', 0, 'سواء كانت النقطتان M و N على الضلعين أو على امتداديهما، تبقى النسب متساوية ما دام التوازي محقّقًا.', '["darbi","eb9","math","thales","true_false"]'),
  (6, 5, 'fill_blank', 3, 'MATH.EB9.THALES.DIRECT', 'analysis', 'في المثلث ABC: ‏M ∈ [AB] و N ∈ [AC] و (MN) // (BC)، حيث AM = x و AB = x + 4 و AN = 3 و AC = 9. ‏x = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, 'x/(x + 4) = 3/9 = 1/3، إذًا 3x = x + 4 و x = 2.', '["darbi","eb9","math","thales","fill_blank"]'),
  (6, 5, 'order_steps', 3, 'MATH.EB9.THALES.DIRECT', 'application', '(AB) و (CD) يتقاطعان في O، و (AC) // (BD)، حيث OA = 4 و OB = 6 و OC = 5. رتّب خطوات حساب OD.', '{"type":"order_steps","steps":["(AC) // (BD)، والنقاط A و O و B ثمّ C و O و D على استقامة واحدة","حسب خاصّة طاليس: OA/OB = OC/OD","4/6 = 5/OD","OD = 6 × 5 ÷ 4 = 7.5"]}', 0, 'المعطيات، ثمّ الخاصّة، ثمّ التعويض والحساب.', '["darbi","eb9","math","thales","order_steps"]'),
  (7, 1, 'mcq', 1, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'recall', 'ميل المستقيم المارّ بالنقطتين A(x_A ; y_A) و B(x_B ; y_B) حيث x_A ≠ x_B:', '["(y_B − y_A) × (x_B − x_A)","(x_B − x_A) ÷ (y_B − y_A)","(y_B − y_A) ÷ (x_B − x_A)","(y_B + y_A) ÷ (x_B + x_A)"]', 2, 'الميل = فرق الترتيبين ÷ فرق الفاصلتين.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 1, 'mcq', 2, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'application', 'ميل المستقيم (AB) حيث A(1 ; 2) و B(3 ; 8):', '["6","1/3","2","3"]', 3, '(8 − 2) ÷ (3 − 1) = 6 ÷ 2 = 3.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 1, 'mcq', 2, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'application', 'ميل المستقيم المارّ بالنقطتين C(−2 ; 5) و D(2 ; −3):', '["−2","−8","−0.5","2"]', 0, '(−3 − 5) ÷ (2 − (−2)) = −8 ÷ 4 = −2.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 1, 'true_false', 2, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'understanding', 'المستقيم المارّ بالنقطتين A(2 ; 3) و B(2 ; 7) موازٍ لمحور التراتيب وليس له ميل.', '["صح","خطأ"]', 0, 'للنقطتين الفاصلة نفسها، فالمستقيم x = 2 عمودي والقسمة على x_B − x_A = 0 مستحيلة.', '["darbi","eb9","math","analytic","true_false"]'),
  (7, 1, 'fill_blank', 2, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'application', 'ميل المستقيم المارّ بالنقطتين E(0 ; −1) و F(4 ; 1) = …', '{"type":"fill_blank","answer":"0.5","accept":["0.5","0,5","٠٫٥","1/2","١/٢"]}', 0, '(1 − (−1)) ÷ (4 − 0) = 2 ÷ 4 = 0.5.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 1, 'order_steps', 2, 'MATH.EB9.ANALYTIC.SLOPE_TWO_POINTS', 'application', 'رتّب خطوات حساب ميل المستقيم (AB) حيث A(−1 ; 4) و B(2 ; −2).', '{"type":"order_steps","steps":["a = (y_B − y_A) ÷ (x_B − x_A)","a = (−2 − 4) ÷ (2 − (−1))","a = −6 ÷ 3","a = −2"]}', 0, 'نكتب القاعدة ثمّ نعوّض وننتبه للإشارات.', '["darbi","eb9","math","analytic","order_steps"]'),
  (7, 2, 'mcq', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'معادلة المستقيم المارّ بالنقطة A(2 ; 1) وميله 3:', '["y = x/3 + 1/3","y = 3x − 5","y = 3x + 1","y = 3x − 2"]', 1, 'y = 3x + b و 1 = 3 × 2 + b، إذًا b = −5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 2, 'mcq', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'معادلة المستقيم المارّ بالنقطة B(0 ; −4) وميله −1/2:', '["y = 2x − 4","y = −0.5x + 4","y = −0.5x − 4","y = −4x − 0.5"]', 2, 'B على محور التراتيب، فالترتيب عند الأصل b = −4، والميل −0.5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 2, 'mcq', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'معادلة المستقيم (AB) حيث A(1 ; 1) و B(3 ; 5):', '["y = 2x + 1","y = 4x − 3","y = 0.5x + 0.5","y = 2x − 1"]', 3, 'الميل (5 − 1) ÷ (3 − 1) = 2، و 1 = 2 × 1 + b أي b = −1.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 2, 'true_false', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'understanding', 'المستقيم المارّ بالنقطة (1 ; 2) وميله 0 معادلته y = 2.', '["صح","خطأ"]', 0, 'الميل 0 يعني مستقيمًا أفقيًا، وكلّ نقاطه لها ترتيب A وهو 2.', '["darbi","eb9","math","analytic","true_false"]'),
  (7, 2, 'fill_blank', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'المستقيم المارّ بالنقطة A(−1 ; 3) وميله 2 معادلته y = 2x + b. ‏b = …', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, '3 = 2 × (−1) + b، إذًا b = 5.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 2, 'fill_blank', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'المستقيم (AB) حيث A(2 ; 0) و B(0 ; 6) معادلته y = ax + 6. ‏a = …', '{"type":"fill_blank","answer":"-3","accept":["-3","−3","-٣","−٣"]}', 0, 'a = (6 − 0) ÷ (0 − 2) = −3.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 3, 'mcq', 1, 'MATH.EB9.ANALYTIC.DISTANCE', 'recall', 'في معلم متعامد ومتجانس، طول القطعة [AB] هو:', '["√((x_B − x_A)² + (y_B − y_A)²)","√((x_B + x_A)² + (y_B + y_A)²)","(x_B − x_A)² + (y_B − y_A)²","(x_B − x_A) + (y_B − y_A)"]', 0, 'القاعدة ناتجة عن خاصّة فيثاغورس في المثلث القائم الذي ضلعاه فرق الفاصلتين وفرق الترتيبين.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 3, 'mcq', 2, 'MATH.EB9.ANALYTIC.DISTANCE', 'application', 'A(1 ; 2) و B(4 ; 6). ‏AB =', '["7","5","25","√7"]', 1, 'AB = √(3² + 4²) = √25 = 5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 3, 'mcq', 2, 'MATH.EB9.ANALYTIC.DISTANCE', 'application', 'C(−2 ; 1) و D(3 ; 1). ‏CD =', '["1","√5","5","6"]', 2, 'الترتيبان متساويان، إذًا CD = |3 − (−2)| = 5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 3, 'true_false', 2, 'MATH.EB9.ANALYTIC.DISTANCE', 'application', 'A(0 ; 0) و B(1 ; 1)، إذًا AB = 2.', '["صح","خطأ"]', 1, 'AB = √(1² + 1²) = √2 وليس 2.', '["darbi","eb9","math","analytic","true_false"]'),
  (7, 3, 'fill_blank', 2, 'MATH.EB9.ANALYTIC.DISTANCE', 'application', 'E(−1 ; −2) و F(5 ; 6). ‏EF = …', '{"type":"fill_blank","answer":"10","accept":["10","١٠"]}', 0, 'EF = √(6² + 8²) = √100 = 10.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 3, 'order_steps', 3, 'MATH.EB9.ANALYTIC.DISTANCE', 'application', 'رتّب خطوات حساب AB حيث A(2 ; −1) و B(5 ; 3).', '{"type":"order_steps","steps":["نحسب الفرقين: x_B − x_A = 3 و y_B − y_A = 4","AB² = 3² + 4²","AB² = 25","AB = 5"]}', 0, 'نحسب الفرقين، نربّع ونجمع، ثمّ نأخذ الجذر.', '["darbi","eb9","math","analytic","order_steps"]'),
  (7, 4, 'mcq', 2, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'application', 'A(0 ; 0) و B(4 ; 0) و C(0 ; 3). طول [BC]:', '["7","25","1","5"]', 3, 'BC = √((0 − 4)² + (3 − 0)²) = √(16 + 9) = 5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 4, 'mcq', 3, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'analysis', 'A(1 ; 1) و B(5 ; 1) و C(3 ; 5). المثلث ABC:', '["متساوي الساقين رأسه C","قائم في C","متساوي الأضلاع","قائم ومتساوي الساقين"]', 0, 'AC = √(4 + 16) = √20 و BC = √(4 + 16) = √20 و AB = 4. ‏AC = BC، و AC² + BC² = 40 ≠ 16 فهو غير قائم في C.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 4, 'mcq', 2, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'application', 'إحداثيات منتصف القطعة [AB] حيث A(2 ; −4) و B(6 ; 2):', '["(8 ; −2)","(4 ; −1)","(2 ; 3)","(4 ; 1)"]', 1, 'المنتصف ((2 + 6)/2 ; (−4 + 2)/2) = (4 ; −1).', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 4, 'true_false', 3, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'application', 'النقطة M(3 ; 4) تقع على الدائرة التي مركزها الأصل O ونصف قطرها 5.', '["صح","خطأ"]', 0, 'OM = √(9 + 16) = 5 = نصف القطر.', '["darbi","eb9","math","analytic","true_false"]'),
  (7, 4, 'fill_blank', 3, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'application', 'A(1 ; 2) و B(7 ; 2) و C(4 ; 6). محيط المثلث ABC = …', '{"type":"fill_blank","answer":"16","accept":["16","١٦"]}', 0, 'AB = 6 و AC = √(9 + 16) = 5 و BC = √(9 + 16) = 5، والمحيط 16.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 4, 'match_pairs', 2, 'MATH.EB9.ANALYTIC.APPLICATIONS', 'application', 'صِل كلّ نقطتين بالمسافة بينهما.', '{"type":"match_pairs","pairs":[["A(0 ; 0) و B(3 ; 4)","5"],["C(1 ; 1) و D(7 ; 9)","10"],["E(2 ; 3) و F(2 ; −4)","7"],["G(−1 ; 0) و H(11 ; 5)","13"]]}', 0, '√(3² + 4²) = 5، ‏√(6² + 8²) = 10، ‏|3 − (−4)| = 7، ‏√(12² + 5²) = 13.', '["darbi","eb9","math","analytic","match_pairs"]'),
  (7, 5, 'mcq', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'معادلة المستقيم المارّ بالنقطة A(3 ; −2) والموازي للمستقيم y = −x + 7:', '["y = x − 5","y = −x + 5","y = −x + 1","y = −x − 2"]', 2, 'الميل −1، و −2 = −3 + b أي b = 1.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 5, 'mcq', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'analysis', 'A(−1 ; 2) و B(3 ; 4). معادلة محور القطعة [AB]:', '["y = −2x + 3","y = 0.5x + 2.5","y = 2x + 1","y = −2x + 5"]', 3, 'المنتصف (1 ; 3)، وميل (AB) = 2 ÷ 4 = 0.5، فميل المحور −2، و 3 = −2 + b أي b = 5.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 5, 'mcq', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'analysis', 'A(0 ; 2) و B(4 ; 0) و C(6 ; 4). المثلث ABC:', '["قائم في B ومتساوي الساقين","متساوي الأضلاع","قائم في A","مختلف الأضلاع"]', 0, 'AB² = 16 + 4 = 20 و BC² = 4 + 16 = 20 و AC² = 36 + 4 = 40 = AB² + BC²، إذًا قائم في B و AB = BC.', '["darbi","eb9","math","analytic","mcq"]'),
  (7, 5, 'true_false', 2, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'المستقيمان (AB) و (CD) متوازيان حيث A(0 ; 0) و B(2 ; 4) و C(1 ; 0) و D(3 ; 4).', '["صح","خطأ"]', 0, 'ميل (AB) = 4 ÷ 2 = 2 وميل (CD) = 4 ÷ 2 = 2.', '["darbi","eb9","math","analytic","true_false"]'),
  (7, 5, 'fill_blank', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'analysis', 'A(1 ; k) و B(4 ; 5) و AB = 5 مع k < 5. ‏k = …', '{"type":"fill_blank","answer":"1","accept":["1","١"]}', 0, '3² + (5 − k)² = 25 أي (5 − k)² = 16، و k < 5 فـ 5 − k = 4 أي k = 1.', '["darbi","eb9","math","analytic","fill_blank"]'),
  (7, 5, 'order_steps', 3, 'MATH.EB9.ANALYTIC.POINT_SLOPE', 'application', 'رتّب خطوات إيجاد معادلة المستقيم المارّ بالنقطة A(1 ; 2) والعمودي على y = 2x + 3.', '{"type":"order_steps","steps":["الميل المطلوب a يحقّق a × 2 = −1","a = −1/2","y = −x/2 + b ويمرّ بـ A: ‏2 = −1/2 + b","b = 5/2، فالمعادلة y = −x/2 + 5/2"]}', 0, 'نوجد الميل من شرط التعامد، ثمّ b بالتعويض.', '["darbi","eb9","math","analytic","order_steps"]'),
  (8, 1, 'mcq', 1, 'MATH.EB9.TRIG.DEFINITIONS', 'recall', 'في المثلث ABC القائم في A، ‏sin B =', '["AC/AB","AC/BC","AB/BC","BC/AC"]', 1, 'جيب الزاوية = الضلع المقابل ÷ الوتر. المقابل لـ B هو AC والوتر BC.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 1, 'mcq', 1, 'MATH.EB9.TRIG.DEFINITIONS', 'recall', 'في المثلث ABC القائم في A، ‏cos B =', '["BC/AB","AB/AC","AB/BC","AC/BC"]', 2, 'جيب التمام = الضلع المجاور ÷ الوتر. المجاور لـ B هو AB.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 1, 'mcq', 1, 'MATH.EB9.TRIG.DEFINITIONS', 'recall', 'في المثلث ABC القائم في A، ‏tan B =', '["AC/BC","BC/AB","AB/AC","AC/AB"]', 3, 'الظلّ = المقابل ÷ المجاور = AC/AB.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 1, 'true_false', 1, 'MATH.EB9.TRIG.DEFINITIONS', 'understanding', 'جيب تمام زاوية حادّة عدد محصور بين 0 و 1.', '["صح","خطأ"]', 0, 'الضلع المجاور أصغر من الوتر، فالنسبة بين 0 و 1.', '["darbi","eb9","math","trig","true_false"]'),
  (8, 1, 'fill_blank', 2, 'MATH.EB9.TRIG.DEFINITIONS', 'application', 'ABC قائم في A، حيث AB = 3 و AC = 4 و BC = 5. ‏sin B = …', '{"type":"fill_blank","answer":"0.8","accept":["0.8","0,8","٠٫٨","4/5","٤/٥"]}', 0, 'sin B = AC/BC = 4/5 = 0.8.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 1, 'order_steps', 2, 'MATH.EB9.TRIG.DEFINITIONS', 'application', 'ABC قائم في A، حيث AB = 6 و BC = 10. رتّب خطوات حساب tan C.', '{"type":"order_steps","steps":["AC² = BC² − AB²","AC² = 100 − 36 = 64","AC = 8","tan C = AB ÷ AC = 6 ÷ 8 = 0.75"]}', 0, 'نوجد الضلع الناقص بفيثاغورس، ثمّ tan C = المقابل لـ C ÷ المجاور لها.', '["darbi","eb9","math","trig","order_steps"]'),
  (8, 2, 'mcq', 2, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'application', 'ABC قائم في A، حيث BC = 10 و ∠B = 30°. ‏AC =', '["5","5√3","10√3","20"]', 0, 'AC = BC × sin 30° = 10 × 0.5 = 5.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 2, 'mcq', 2, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'application', 'ABC قائم في A، حيث AB = 8 و ∠B = 60°. ‏BC =', '["4","16","4√3","8√3"]', 1, 'cos 60° = AB/BC أي 0.5 = 8/BC، إذًا BC = 16.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 2, 'mcq', 3, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'application', 'ABC قائم في A، حيث AB = 5 و AC = 5. قيس ∠B:', '["60°","30°","45°","90°"]', 2, 'tan B = AC/AB = 1، إذًا ∠B = 45°.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 2, 'true_false', 2, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'recall', 'إذا كان sin x = 0.5 حيث x زاوية حادّة، فإنّ x = 30°.', '["صح","خطأ"]', 0, 'sin 30° = 1/2.', '["darbi","eb9","math","trig","true_false"]'),
  (8, 2, 'fill_blank', 2, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'application', 'ABC قائم في A، حيث ∠C = 60° و AC = 7. ‏BC = …', '{"type":"fill_blank","answer":"14","accept":["14","١٤"]}', 0, 'cos C = AC/BC أي 0.5 = 7/BC، إذًا BC = 14.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 2, 'fill_blank', 3, 'MATH.EB9.TRIG.SOLVE_TRIANGLE', 'application', 'ABC قائم في A، حيث AB = 4√3 و ∠B = 30°. ‏AC = …', '{"type":"fill_blank","answer":"4","accept":["4","٤"]}', 0, 'tan 30° = AC/AB أي √3/3 = AC/(4√3)، إذًا AC = 4√3 × √3/3 = 4.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 3, 'mcq', 1, 'MATH.EB9.TRIG.IDENTITIES', 'recall', 'لكلّ زاوية حادّة x: ‏sin² x + cos² x =', '["tan x","0","2","1"]', 3, 'من فيثاغورس: (AC/BC)² + (AB/BC)² = (AC² + AB²)/BC² = 1.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 3, 'mcq', 2, 'MATH.EB9.TRIG.IDENTITIES', 'recall', 'لكلّ زاوية حادّة x: ‏tan x =', '["sin x ÷ cos x","cos x ÷ sin x","sin x × cos x","1 − sin x"]', 0, '(المقابل/الوتر) ÷ (المجاور/الوتر) = المقابل/المجاور = tan x.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 3, 'mcq', 2, 'MATH.EB9.TRIG.IDENTITIES', 'application', 'إذا كان cos x = 0.6 حيث x حادّة، فإنّ sin x =', '["0.4","0.8","0.36","0.64"]', 1, 'sin² x = 1 − 0.36 = 0.64، و sin x > 0 إذًا sin x = 0.8.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 3, 'true_false', 2, 'MATH.EB9.TRIG.IDENTITIES', 'understanding', 'sin 40° = cos 50°', '["صح","خطأ"]', 0, '40° + 50° = 90°، وجيب زاوية يساوي جيب تمام متمّمتها.', '["darbi","eb9","math","trig","true_false"]'),
  (8, 3, 'fill_blank', 3, 'MATH.EB9.TRIG.IDENTITIES', 'application', 'x زاوية حادّة و sin x = 3/5. ‏tan x = …', '{"type":"fill_blank","answer":"0.75","accept":["0.75","0,75","٠٫٧٥","3/4","٣/٤"]}', 0, 'cos x = √(1 − 9/25) = 4/5، و tan x = (3/5) ÷ (4/5) = 3/4.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 3, 'order_steps', 3, 'MATH.EB9.TRIG.IDENTITIES', 'application', 'x زاوية حادّة و cos x = 5/13. رتّب خطوات حساب tan x.', '{"type":"order_steps","steps":["sin² x = 1 − cos² x = 1 − 25/169","sin² x = 144/169","sin x = 12/13 (لأنّ x حادّة)","tan x = sin x ÷ cos x = 12/5"]}', 0, 'نستعمل sin² x + cos² x = 1 ثمّ tan x = sin x ÷ cos x.', '["darbi","eb9","math","trig","order_steps"]'),
  (8, 4, 'mcq', 2, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'application', 'المستقيم y = x يصنع مع محور الفواصل زاوية حادّة قيسها:', '["30°","90°","45°","60°"]', 2, 'الميل 1 = tan 45°.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 4, 'mcq', 2, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'application', 'مستقيم يمرّ بالأصل ويصنع مع الاتجاه الموجب لمحور الفواصل زاوية 60° (ميله موجب). معادلته:', '["y = 0.5x","y = (√3/3)x","y = 60x","y = √3x"]', 3, 'الميل = tan 60° = √3.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 4, 'mcq', 3, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'application', 'سلّم طوله 5 m مستند إلى حائط عمودي، ويصنع مع الأرض زاوية 60°. ارتفاع أعلى السلّم عن الأرض:', '["(5√3)/2 m ≈ 4.33 m","2.5 m","10 m","5√3 m"]', 0, 'الارتفاع = 5 × sin 60° = 5 × √3/2 ≈ 4.33 m.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 4, 'true_false', 3, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'understanding', 'إذا صنع مستقيم ميله موجب زاوية حادّة α مع الاتجاه الموجب لمحور الفواصل، فإنّ ميله يساوي tan α.', '["صح","خطأ"]', 0, 'الميل = (فرق الترتيبين) ÷ (فرق الفاصلتين) = المقابل ÷ المجاور = tan α.', '["darbi","eb9","math","trig","true_false"]'),
  (8, 4, 'fill_blank', 2, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'application', 'مستقيم يصنع زاوية 45° مع الاتجاه الموجب لمحور الفواصل وميله موجب. ميله = …', '{"type":"fill_blank","answer":"1","accept":["1","١"]}', 0, 'tan 45° = 1.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 4, 'match_pairs', 1, 'MATH.EB9.TRIG.TANGENT_SLOPE', 'recall', 'صِل كلّ نسبة مثلثية بقيمتها.', '{"type":"match_pairs","pairs":[["sin 30°","1/2"],["cos 30°","√3/2"],["tan 45°","1"],["tan 60°","√3"]]}', 0, 'القيم الخاصّة للزوايا 30° و 45° و 60°.', '["darbi","eb9","math","trig","match_pairs"]'),
  (8, 5, 'mcq', 2, 'MATH.EB9.TRIG.DEFINITIONS', 'application', 'ABC قائم في A، حيث BC = 13 و AB = 5. ‏cos B =', '["13/5","5/13","12/13","5/12"]', 1, 'cos B = المجاور ÷ الوتر = AB/BC = 5/13.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 5, 'mcq', 3, 'MATH.EB9.TRIG.DEFINITIONS', 'analysis', 'ABC قائم في A، حيث sin B = 0.6 و BC = 15. ‏AB =', '["9","25","12","6"]', 2, 'AC = 15 × 0.6 = 9، ثمّ AB = √(225 − 81) = √144 = 12.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 5, 'mcq', 3, 'MATH.EB9.TRIG.DEFINITIONS', 'application', 'x زاوية حادّة و tan x = 1. ‏sin x =', '["1/2","√3/2","1","√2/2"]', 3, 'tan x = 1 تعني x = 45°، و sin 45° = √2/2.', '["darbi","eb9","math","trig","mcq"]'),
  (8, 5, 'true_false', 3, 'MATH.EB9.TRIG.DEFINITIONS', 'understanding', 'كلّما زاد قيس زاوية حادّة زاد جيب تمامها.', '["صح","خطأ"]', 1, 'جيب التمام يتناقص: cos 0° = 1 و cos 60° = 0.5 و cos 90° = 0.', '["darbi","eb9","math","trig","true_false"]'),
  (8, 5, 'fill_blank', 2, 'MATH.EB9.TRIG.DEFINITIONS', 'recall', 'cos² 25° + sin² 25° = …', '{"type":"fill_blank","answer":"1","accept":["1","١"]}', 0, 'sin² x + cos² x = 1 لكلّ زاوية.', '["darbi","eb9","math","trig","fill_blank"]'),
  (8, 5, 'order_steps', 3, 'MATH.EB9.TRIG.DEFINITIONS', 'application', 'شخص يقف على بُعد 20 m من قاعدة شجرة ويرى قمّتها بزاوية 30° (نهمل ارتفاع عينيه). رتّب خطوات حساب ارتفاع الشجرة h.', '{"type":"order_steps","steps":["المثلث المتكوّن قائم عند قاعدة الشجرة","tan 30° = h ÷ 20","h = 20 × tan 30° = 20 × √3/3","h = (20√3)/3 ≈ 11.5 m"]}', 0, 'الارتفاع هو الضلع المقابل للزاوية و 20 m هو المجاور، فنستعمل الظلّ.', '["darbi","eb9","math","trig","order_steps"]'),
  (9, 1, 'mcq', 1, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'application', 'أيّ زوج حلّ للمعادلة 2x + y = 7؟', '["(3 ; 1)","(2 ; 2)","(0 ; 5)","(1 ; 3)"]', 0, '2 × 3 + 1 = 7.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 1, 'mcq', 2, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'understanding', 'كم حلًّا للمعادلة x + y = 10 حيث x و y عددان حقيقيان؟', '["لا حلّ","عدد لا نهائي من الحلول","حلّ واحد","حلّان"]', 1, 'لكلّ قيمة لـ x نجد y = 10 − x، فالحلول لا تنتهي (نقاط مستقيم).', '["darbi","eb9","math","systems","mcq"]'),
  (9, 1, 'mcq', 2, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'application', 'حلول المعادلة 3x − y = 2 تُمثَّل بيانيًا بالمستقيم:', '["y = −3x + 2","y = (x + 2)/3","y = 3x − 2","y = 3x + 2"]', 2, '3x − y = 2 تكافئ y = 3x − 2.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 1, 'true_false', 1, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'application', 'الزوج (2 ; −1) حلّ للمعادلة x − 2y = 4.', '["صح","خطأ"]', 0, '2 − 2 × (−1) = 2 + 2 = 4.', '["darbi","eb9","math","systems","true_false"]'),
  (9, 1, 'fill_blank', 2, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'application', 'الزوج (4 ; y) حلّ للمعادلة 2x − 3y = 2. ‏y = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, '8 − 3y = 2 أي 3y = 6 و y = 2.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 1, 'order_steps', 2, 'MATH.EB9.SYSTEMS.LINEAR_EQ_2VARS', 'application', 'رتّب خطوات كتابة y بدلالة x في المعادلة 4x − 2y = 6.', '{"type":"order_steps","steps":["−2y = 6 − 4x","y = (6 − 4x) ÷ (−2)","y = −3 + 2x","y = 2x − 3"]}', 0, 'نعزل الحدّ الذي فيه y ثمّ نقسم على معامله.', '["darbi","eb9","math","systems","order_steps"]'),
  (9, 2, 'mcq', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'حلّ النظام { y = 2x ؛ x + y = 9 }:', '["(4.5 ; 4.5)","(6 ; 3)","(2 ; 7)","(3 ; 6)"]', 3, 'نعوّض: x + 2x = 9 أي x = 3، ثمّ y = 6.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 2, 'mcq', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'حلّ النظام { x = y + 1 ؛ 2x + y = 11 }:', '["(4 ; 3)","(5 ; 1)","(4 ; 2)","(3 ; 4)"]', 0, '2(y + 1) + y = 11 أي 3y = 9 و y = 3، ثمّ x = 4.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 2, 'mcq', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'حلّ النظام { 3x − y = 5 ؛ x + 2y = 4 }:', '["(2 ; −1)","(2 ; 1)","(1 ; 2)","(3 ; 4)"]', 1, 'y = 3x − 5، نعوّض: x + 6x − 10 = 4 أي x = 2، ثمّ y = 1. (الزوج (3 ; 4) يحقّق الأولى فقط.)', '["darbi","eb9","math","systems","mcq"]'),
  (9, 2, 'true_false', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'recall', 'في طريقة التعويض نستخرج أحد المجهولين من إحدى المعادلتين ونعوّضه في الأخرى.', '["صح","خطأ"]', 0, 'هذا مبدأ طريقة التعويض.', '["darbi","eb9","math","systems","true_false"]'),
  (9, 2, 'fill_blank', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'في النظام { y = x + 2 ؛ 3x + y = 10 }، ‏x = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, '3x + x + 2 = 10 أي 4x = 8 و x = 2.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 2, 'fill_blank', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'في النظام { x − y = 1 ؛ 2x + 3y = 12 }، ‏y = …', '{"type":"fill_blank","answer":"2","accept":["2","٢"]}', 0, 'x = y + 1، نعوّض: 2y + 2 + 3y = 12 أي y = 2.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 3, 'mcq', 2, 'MATH.EB9.SYSTEMS.ELIMINATION', 'application', 'حلّ النظام { x + y = 8 ؛ x − y = 2 }:', '["(3 ; 5)","(6 ; 2)","(5 ; 3)","(4 ; 4)"]', 2, 'بالجمع: 2x = 10 أي x = 5، ثمّ y = 3.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 3, 'mcq', 2, 'MATH.EB9.SYSTEMS.ELIMINATION', 'understanding', 'لحذف y من النظام { 2x + 3y = 7 ؛ 4x − y = 7 }:', '["نجمع المعادلتين مباشرة","نضرب المعادلة الثانية بـ 2 ثمّ نجمع المعادلتين","نضرب المعادلة الأولى بـ 4 ثمّ نجمع المعادلتين","نضرب المعادلة الثانية بـ 3 ثمّ نجمع المعادلتين"]', 3, 'بعد الضرب بـ 3 تصبح الثانية 12x − 3y = 21، فيتلاشى y عند الجمع مع 3y.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 3, 'mcq', 3, 'MATH.EB9.SYSTEMS.ELIMINATION', 'application', 'حلّ النظام { 2x + 3y = 7 ؛ 4x − y = 7 }:', '["(2 ; 1)","(3.5 ; 0)","(1 ; 2)","(2 ; −1)"]', 0, '2x + 3y = 7 و 12x − 3y = 21، بالجمع: 14x = 28 أي x = 2، ثمّ y = 1.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 3, 'true_false', 3, 'MATH.EB9.SYSTEMS.ELIMINATION', 'analysis', 'للنظام { x + y = 3 ؛ 2x + 2y = 6 } حلّ وحيد.', '["صح","خطأ"]', 1, 'المعادلة الثانية هي الأولى مضروبة بـ 2، فالمستقيمان منطبقان وللنظام عدد لا نهائي من الحلول.', '["darbi","eb9","math","systems","true_false"]'),
  (9, 3, 'fill_blank', 2, 'MATH.EB9.SYSTEMS.ELIMINATION', 'application', 'في النظام { 3x + y = 11 ؛ 3x − y = 7 }، ‏x = …', '{"type":"fill_blank","answer":"3","accept":["3","٣"]}', 0, 'بالجمع: 6x = 18 أي x = 3.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 3, 'order_steps', 3, 'MATH.EB9.SYSTEMS.ELIMINATION', 'application', 'رتّب خطوات حلّ النظام { x + 2y = 5 ؛ 3x − 2y = 7 }.', '{"type":"order_steps","steps":["نجمع المعادلتين فيُحذف y: ‏4x = 12","x = 3","نعوّض في الأولى: 3 + 2y = 5","y = 1، والحلّ (3 ; 1)"]}', 0, 'المعاملان 2y و −2y متعاكسان، فالجمع يحذف y مباشرة.', '["darbi","eb9","math","systems","order_steps"]'),
  (9, 4, 'mcq', 2, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'recall', 'الحلّ البياني لنظام معادلتين من الدرجة الأولى بمجهولين هو:', '["ميلا المستقيمين","إحداثيات نقطة تقاطع المستقيمين","نقطة تقاطع أحد المستقيمين مع محور الفواصل","نقطة الأصل"]', 1, 'كلّ معادلة يمثّلها مستقيم، والحلّ المشترك هو النقطة المشتركة.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 4, 'mcq', 2, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'understanding', 'إذا كان المستقيمان الممثّلان لنظام متوازيين وغير منطبقين، فإنّ النظام:', '["له عدد لا نهائي من الحلول","له حلّان","ليس له حلّ","له حلّ وحيد"]', 2, 'لا توجد نقطة مشتركة بين مستقيمين متوازيين غير منطبقين.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 4, 'mcq', 3, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'application', 'ثمن دفترين و 3 أقلام 70000 ليرة، وثمن دفتر وقلم 30000 ليرة. ثمن الدفتر:', '["10000 ليرة","15000 ليرة","25000 ليرة","20000 ليرة"]', 3, '2d + 3q = 70000 و d + q = 30000. نعوّض q = 30000 − d: ‏2d + 90000 − 3d = 70000 أي d = 20000.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 4, 'true_false', 2, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'application', 'عددان مجموعهما 20 والفرق بينهما 4، هما 12 و 8.', '["صح","خطأ"]', 0, '12 + 8 = 20 و 12 − 8 = 4.', '["darbi","eb9","math","systems","true_false"]'),
  (9, 4, 'fill_blank', 3, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'application', 'في صفّ من 30 تلميذًا، عدد البنات يزيد 6 على عدد الصبيان. عدد البنات = …', '{"type":"fill_blank","answer":"18","accept":["18","١٨"]}', 0, 'g + b = 30 و g − b = 6، بالجمع: 2g = 36 أي g = 18.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 4, 'match_pairs', 2, 'MATH.EB9.SYSTEMS.GRAPHIC_PROBLEMS', 'application', 'صِل كلّ نظام بحلّه.', '{"type":"match_pairs","pairs":[["{ x + y = 5 ؛ x − y = 1 }","(3 ; 2)"],["{ x + y = 5 ؛ x − y = 3 }","(4 ; 1)"],["{ x + y = 5 ؛ x − y = −1 }","(2 ; 3)"],["{ x + y = 5 ؛ x − y = 5 }","(5 ; 0)"]]}', 0, 'بالجمع 2x = 5 + الطرف الثاني للمعادلة الثانية، ثمّ y = 5 − x.', '["darbi","eb9","math","systems","match_pairs"]'),
  (9, 5, 'mcq', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'حلّ النظام { 2x − y = 4 ؛ x + y = 5 }:', '["(3 ; 2)","(2 ; 3)","(2 ; 0)","(4 ; 1)"]', 0, 'بالجمع: 3x = 9 أي x = 3، ثمّ y = 2.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 5, 'mcq', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'حلّ النظام { x/2 + y = 4 ؛ x − y = 2 }:', '["(6 ; 1)","(4 ; 2)","(4 ; 3)","(2 ; 4)"]', 1, 'x = y + 2، نعوّض: (y + 2)/2 + y = 4 أي y + 2 + 2y = 8 و y = 2، ثمّ x = 4.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 5, 'mcq', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'analysis', 'النظام { 2x + y = 3 ؛ 4x + 2y = 5 }:', '["له حلّ وحيد هو (0 ; 3)","له عدد لا نهائي من الحلول","ليس له حلّ","له حلّ وحيد هو (1 ; 1)"]', 2, 'بضرب الأولى بـ 2: 4x + 2y = 6 ≠ 5، فالمستقيمان متوازيان غير منطبقين.', '["darbi","eb9","math","systems","mcq"]'),
  (9, 5, 'true_false', 2, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'understanding', 'المستقيمان y = −x + 4 و y = x يتقاطعان في (2 ; 2)، إذًا (2 ; 2) حلّ للنظام { x + y = 4 ؛ y = x }.', '["صح","خطأ"]', 0, '2 + 2 = 4 و 2 = 2، ونقطة التقاطع هي الحلّ.', '["darbi","eb9","math","systems","true_false"]'),
  (9, 5, 'fill_blank', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'عمر الأب ثلاثة أضعاف عمر ابنه، ومجموع عمريهما 48 سنة. عمر الابن = … سنة', '{"type":"fill_blank","answer":"12","accept":["12","١٢"]}', 0, 'p = 3s و p + s = 48، إذًا 4s = 48 و s = 12.', '["darbi","eb9","math","systems","fill_blank"]'),
  (9, 5, 'order_steps', 3, 'MATH.EB9.SYSTEMS.SUBSTITUTION', 'application', 'عددان مجموعهما 25 والفرق بينهما 7. رتّب خطوات إيجادهما.', '{"type":"order_steps","steps":["نسمّي العددين x و y: ‏x + y = 25 و x − y = 7","نجمع المعادلتين: 2x = 32","x = 16","y = 25 − 16 = 9"]}', 0, 'نترجم النصّ إلى نظام ثمّ نحلّه بالجمع.', '["darbi","eb9","math","systems","order_steps"]'),
  (10, 1, 'mcq', 1, 'MATH.EB9.VECTORS.TRANSLATION', 'recall', 'يتحدّد المتّجه AB⃗ بـ:', '["نقطة بدايته فقط","المنحى فقط","الطول فقط","المنحى (الحامل) والاتجاه والطول"]', 3, 'المتّجه له منحى (مستقيم حامل أو موازٍ له) واتجاه (من A إلى B) وطول AB.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 1, 'mcq', 2, 'MATH.EB9.VECTORS.TRANSLATION', 'recall', 'صورة النقطة M بالانسحاب الذي متّجهه AB⃗ هي النقطة M'' بحيث:', '["MM''⃗ = AB⃗","M''M⃗ = AB⃗","MM'' = AB فقط (تساوي الطولين)","M منتصف [AM'']"]', 0, 'الانسحاب الذي متّجهه AB⃗ ينقل كلّ نقطة M إلى M'' حيث MM''⃗ = AB⃗.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 1, 'mcq', 2, 'MATH.EB9.VECTORS.TRANSLATION', 'understanding', 'A و B و C نقاط ليست على استقامة واحدة. إذا كان AB⃗ = DC⃗ فإنّ الرباعي ABCD:', '["معيّن حتمًا","متوازي أضلاع","شبه منحرف ليس متوازي أضلاع","مربّع حتمًا"]', 1, 'AB⃗ = DC⃗ يعني (AB) // (DC) و AB = DC بالاتجاه نفسه، فالرباعي متوازي أضلاع.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 1, 'true_false', 2, 'MATH.EB9.VECTORS.TRANSLATION', 'understanding', 'لأيّ نقطتين مختلفتين A و B: ‏AB⃗ = BA⃗.', '["صح","خطأ"]', 1, 'المتّجهان لهما الطول والمنحى نفساهما لكنّ اتجاهيهما متعاكسان: BA⃗ = −AB⃗.', '["darbi","eb9","math","vectors","true_false"]'),
  (10, 1, 'fill_blank', 1, 'MATH.EB9.VECTORS.TRANSLATION', 'recall', 'إذا كان AB = 7 cm فإنّ طول المتّجه AB⃗ يساوي … cm', '{"type":"fill_blank","answer":"7","accept":["7","٧"]}', 0, 'طول المتّجه AB⃗ هو طول القطعة [AB].', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 1, 'order_steps', 2, 'MATH.EB9.VECTORS.TRANSLATION', 'application', 'ABCD متوازي أضلاع و AB = 5 cm. رتّب خطوات إثبات أنّ DC = 5 cm باستعمال الانسحاب الذي متّجهه BC⃗.', '{"type":"order_steps","steps":["ABCD متوازي أضلاع، إذًا AD⃗ = BC⃗","فالانسحاب الذي متّجهه BC⃗ ينقل A إلى D و B إلى C","إذًا صورة القطعة [AB] بهذا الانسحاب هي [DC]","الانسحاب يحافظ على الأطوال، إذًا DC = AB = 5 cm"]}', 0, 'من AD⃗ = BC⃗ تنتقل A إلى D، ومن تعريف الانسحاب تنتقل B إلى C؛ فصورة [AB] هي [DC]، والانسحاب يحافظ على الأطوال.', '["darbi","eb9","math","vectors","order_steps"]'),
  (10, 2, 'mcq', 1, 'MATH.EB9.VECTORS.SUM', 'recall', 'حسب علاقة شال: AB⃗ + BC⃗ =', '["CA⃗","0⃗","AC⃗","BC⃗"]', 2, 'نهاية المتّجه الأول هي بداية الثاني، فالمجموع من A إلى C.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 2, 'mcq', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'AB⃗ + BA⃗ =', '["2BA⃗","2AB⃗","AB⃗","0⃗"]', 3, 'AB⃗ + BA⃗ = AA⃗ = 0⃗ (المتّجه المعدوم).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 2, 'mcq', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'ABCD متوازي أضلاع. ‏AB⃗ + AD⃗ =', '["AC⃗","CA⃗","DB⃗","BD⃗"]', 0, 'قاعدة متوازي الأضلاع: AD⃗ = BC⃗، إذًا AB⃗ + AD⃗ = AB⃗ + BC⃗ = AC⃗.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 2, 'true_false', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'AB⃗ + CA⃗ = CB⃗', '["صح","خطأ"]', 0, 'AB⃗ + CA⃗ = CA⃗ + AB⃗ = CB⃗ حسب علاقة شال.', '["darbi","eb9","math","vectors","true_false"]'),
  (10, 2, 'fill_blank', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'أكمل بحرف: MN⃗ + NP⃗ + PQ⃗ = M…⃗', '{"type":"fill_blank","answer":"Q","accept":["Q","q"]}', 0, 'علاقة شال مرّتين: MN⃗ + NP⃗ = MP⃗، ثمّ MP⃗ + PQ⃗ = MQ⃗.', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 2, 'fill_blank', 3, 'MATH.EB9.VECTORS.SUM', 'application', 'AB = 3 و BC = 4 و (AB) ⊥ (BC). طول المتّجه AB⃗ + BC⃗ يساوي …', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, 'AB⃗ + BC⃗ = AC⃗، والمثلث ABC قائم في B: ‏AC = √(9 + 16) = 5.', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 3, 'mcq', 1, 'MATH.EB9.VECTORS.COORDINATES', 'recall', 'إحداثيات المتّجه AB⃗ حيث A(x_A ; y_A) و B(x_B ; y_B):', '["(x_A − x_B ; y_A − y_B)","(x_B − x_A ; y_B − y_A)","(x_A + x_B ; y_A + y_B)","((x_A + x_B)/2 ; (y_A + y_B)/2)"]', 1, 'إحداثيات المتّجه = إحداثيات النهاية − إحداثيات البداية.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 3, 'mcq', 2, 'MATH.EB9.VECTORS.COORDINATES', 'application', 'A(1 ; 3) و B(4 ; −1). إحداثيات AB⃗:', '["(3 ; 4)","(5 ; 2)","(3 ; −4)","(−3 ; 4)"]', 2, '(4 − 1 ; −1 − 3) = (3 ; −4).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 3, 'mcq', 2, 'MATH.EB9.VECTORS.COORDINATES', 'application', 'u⃗(2 ; −1) و v⃗(−3 ; 5). إحداثيات u⃗ + v⃗:', '["(−1 ; −4)","(5 ; −6)","(−6 ; −5)","(−1 ; 4)"]', 3, 'نجمع الإحداثيات: (2 − 3 ; −1 + 5) = (−1 ; 4).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 3, 'true_false', 2, 'MATH.EB9.VECTORS.COORDINATES', 'application', 'طول المتّجه u⃗(3 ; 4) يساوي 5.', '["صح","خطأ"]', 0, '√(3² + 4²) = 5.', '["darbi","eb9","math","vectors","true_false"]'),
  (10, 3, 'fill_blank', 2, 'MATH.EB9.VECTORS.COORDINATES', 'application', 'A(2 ; 5) و AB⃗(3 ; −2). فاصلة B = …', '{"type":"fill_blank","answer":"5","accept":["5","٥"]}', 0, 'x_B − 2 = 3، إذًا x_B = 5.', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 3, 'order_steps', 3, 'MATH.EB9.VECTORS.COORDINATES', 'application', 'رتّب خطوات إيجاد صورة النقطة M(1 ; 2) بالانسحاب الذي متّجهه u⃗(3 ; −1).', '{"type":"order_steps","steps":["M''(x ; y) صورة M تعني MM''⃗ = u⃗","(x − 1 ; y − 2) = (3 ; −1)","x − 1 = 3 و y − 2 = −1","x = 4 و y = 1، أي M''(4 ; 1)"]}', 0, 'نكتب تساوي المتّجهين ثمّ نساوي الإحداثيات.', '["darbi","eb9","math","vectors","order_steps"]'),
  (10, 4, 'mcq', 2, 'MATH.EB9.VECTORS.APPLICATIONS', 'application', 'A(0 ; 0) و B(3 ; 1) و C(5 ; 4). إحداثيات D التي تجعل ABCD متوازي أضلاع:', '["(2 ; 3)","(−2 ; −3)","(8 ; 5)","(2 ; −3)"]', 0, 'AB⃗ = DC⃗: ‏(3 ; 1) = (5 − x ; 4 − y)، إذًا x = 2 و y = 3.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 4, 'mcq', 3, 'MATH.EB9.VECTORS.APPLICATIONS', 'application', 'صورة النقطة A(−2 ; 1) بالانسحاب الذي متّجهه u⃗(4 ; −3):', '["(−2 ; −2)","(2 ; −2)","(2 ; 4)","(−6 ; 4)"]', 1, '(−2 + 4 ; 1 − 3) = (2 ; −2).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 4, 'mcq', 2, 'MATH.EB9.VECTORS.APPLICATIONS', 'understanding', 'I منتصف [AB]. أيّ مساواة صحيحة؟', '["AI⃗ = BI⃗","IA⃗ = IB⃗","AI⃗ = IB⃗","AB⃗ = 2BI⃗"]', 2, 'المتّجهان AI⃗ و IB⃗ لهما الطول نفسه والاتجاه نفسه (من A نحو B).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 4, 'true_false', 3, 'MATH.EB9.VECTORS.APPLICATIONS', 'analysis', 'إذا كان AB⃗ = CD⃗ فإنّ للقطعتين [AD] و [BC] المنتصف نفسه.', '["صح","خطأ"]', 0, 'AB⃗ = CD⃗ يعني أنّ ABDC متوازي أضلاع (أو نقاطه على استقامة)، وقطراه [AD] و [BC] لهما المنتصف نفسه.', '["darbi","eb9","math","vectors","true_false"]'),
  (10, 4, 'fill_blank', 3, 'MATH.EB9.VECTORS.APPLICATIONS', 'application', 'u⃗(6 ; 8). طول u⃗ = …', '{"type":"fill_blank","answer":"10","accept":["10","١٠"]}', 0, '√(36 + 64) = √100 = 10.', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 4, 'match_pairs', 2, 'MATH.EB9.VECTORS.APPLICATIONS', 'application', 'صِل كلّ مجموع متّجهين بنتيجته.', '{"type":"match_pairs","pairs":[["AB⃗ + BC⃗","AC⃗"],["CA⃗ + AB⃗","CB⃗"],["BA⃗ + AC⃗","BC⃗"],["AC⃗ + CA⃗","0⃗"]]}', 0, 'علاقة شال: نهاية الأوّل = بداية الثاني.', '["darbi","eb9","math","vectors","match_pairs"]'),
  (10, 5, 'mcq', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'A(2 ; −1) و B(−1 ; 3). طول المتّجه AB⃗:', '["√5","7","25","5"]', 3, 'AB⃗(−3 ; 4)، وطوله √(9 + 16) = 5.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 5, 'mcq', 3, 'MATH.EB9.VECTORS.SUM', 'analysis', 'ABCD متوازي أضلاع مركزه O. ‏AO⃗ + OD⃗ − AB⃗ =', '["BD⃗","AC⃗","0⃗","DB⃗"]', 0, 'AO⃗ + OD⃗ = AD⃗، و AD⃗ − AB⃗ = AD⃗ + BA⃗ = BA⃗ + AD⃗ = BD⃗.', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 5, 'mcq', 2, 'MATH.EB9.VECTORS.SUM', 'application', 'u⃗(1 ; 2) و v⃗(3 ; −2). إحداثيات u⃗ + v⃗:', '["(3 ; −4)","(4 ; 0)","(4 ; 4)","(−2 ; 4)"]', 1, '(1 + 3 ; 2 − 2) = (4 ; 0).', '["darbi","eb9","math","vectors","mcq"]'),
  (10, 5, 'true_false', 2, 'MATH.EB9.VECTORS.SUM', 'recall', 'الانسحاب يحافظ على الأطوال.', '["صح","خطأ"]', 0, 'صورة قطعة بالانسحاب قطعة لها الطول نفسه.', '["darbi","eb9","math","vectors","true_false"]'),
  (10, 5, 'fill_blank', 3, 'MATH.EB9.VECTORS.SUM', 'application', 'A(1 ; 1) و B(4 ; 5) و C(0 ; 7)، و D نقطة بحيث AB⃗ = CD⃗. ترتيب D = …', '{"type":"fill_blank","answer":"11","accept":["11","١١"]}', 0, 'AB⃗(3 ; 4)، و D = (0 + 3 ; 7 + 4) = (3 ; 11).', '["darbi","eb9","math","vectors","fill_blank"]'),
  (10, 5, 'order_steps', 3, 'MATH.EB9.VECTORS.SUM', 'application', 'A(1 ; 1) و B(4 ; 2) و C(5 ; 5). رتّب خطوات إيجاد D(x ; y) بحيث يكون ABCD متوازي أضلاع.', '{"type":"order_steps","steps":["ABCD متوازي أضلاع يعني AB⃗ = DC⃗","AB⃗(3 ; 1) و DC⃗(5 − x ; 5 − y)","5 − x = 3 و 5 − y = 1","x = 2 و y = 4، أي D(2 ; 4)"]}', 0, 'نترجم متوازي الأضلاع إلى تساوي متّجهين، ثمّ نساوي الإحداثيات.', '["darbi","eb9","math","vectors","order_steps"]'),
  (11, 1, 'mcq', 1, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'recall', 'علامات 5 تلاميذ: 12، 15، 12، 18، 13. تكرار العلامة 12:', '["1","5","2","12"]', 2, 'العلامة 12 ظهرت مرّتين.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 1, 'mcq', 2, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'application', 'في سلسلة من 24 قيمة، تكرار إحدى القيم 6. تكرارها النسبي:', '["4","0.6","6%","0.25 (أي 25%)"]', 3, 'التكرار النسبي = التكرار ÷ المجموع = 6 ÷ 24 = 0.25.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 1, 'mcq', 2, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'recall', 'مجموع التكرارات النسبية لكلّ قيم سلسلة إحصائية يساوي:', '["1 (أي 100%)","عدد القيم","0","10"]', 0, 'مجموع (التكرار ÷ المجموع) لكلّ القيم = المجموع ÷ المجموع = 1.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 1, 'true_false', 1, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'application', 'مدى السلسلة 3، 7، 9، 15 يساوي 12.', '["صح","خطأ"]', 0, 'المدى = أكبر قيمة − أصغر قيمة = 15 − 3 = 12.', '["darbi","eb9","math","stats","true_false"]'),
  (11, 1, 'fill_blank', 2, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'application', 'في صفّ من 30 تلميذًا، 9 يفضّلون الرياضيات. نسبتهم = …%', '{"type":"fill_blank","answer":"30","accept":["30","٣٠"]}', 0, '9 ÷ 30 = 0.3 = 30%.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 1, 'order_steps', 2, 'MATH.EB9.STATS.FREQUENCY_TABLE', 'application', 'في سلسلة من 40 قيمة، ظهرت القيمة 5 ثماني مرّات. رتّب خطوات حساب تكرارها النسبي بالنسبة المئوية.', '{"type":"order_steps","steps":["تكرار القيمة 5 هو 8","نقسم على مجموع التكرارات: 8 ÷ 40","= 0.2","التكرار النسبي = 20%"]}', 0, 'التكرار النسبي = التكرار ÷ المجموع، ثمّ نضرب بـ 100 للنسبة المئوية.', '["darbi","eb9","math","stats","order_steps"]'),
  (11, 2, 'mcq', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'العلامات 8، 10، 12، 14، 16 تكراراتها 3، 5، 7، 4، 1. التكرار المتجمّع الصاعد للعلامة 12:', '["7","15","8","12"]', 1, '3 + 5 + 7 = 15 (عدد التلاميذ الذين علامتهم 12 أو أقلّ).', '["darbi","eb9","math","stats","mcq"]'),
  (11, 2, 'mcq', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'العلامات 8، 10، 12، 14، 16 تكراراتها 3، 5، 7، 4، 1. عدد التلاميذ الذين علامتهم أقلّ من أو تساوي 10:', '["15","3","8","5"]', 2, '3 + 5 = 8.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 2, 'mcq', 3, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'العلامات 8، 10، 12، 14، 16 تكراراتها 3، 5، 7، 4، 1. عدد التلاميذ الذين علامتهم 12 أو أكثر:', '["5","15","7","12"]', 3, '7 + 4 + 1 = 12 (أو 20 − 8).', '["darbi","eb9","math","stats","mcq"]'),
  (11, 2, 'true_false', 2, 'MATH.EB9.STATS.CUMULATIVE', 'understanding', 'التكرار المتجمّع الصاعد لأكبر قيمة يساوي مجموع التكرارات.', '["صح","خطأ"]', 0, 'عند آخر قيمة نكون قد جمعنا كلّ التكرارات.', '["darbi","eb9","math","stats","true_false"]'),
  (11, 2, 'fill_blank', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'العلامات 8، 10، 12، 14، 16 تكراراتها 3، 5، 7، 4، 1. التكرار المتجمّع الصاعد للعلامة 14 = …', '{"type":"fill_blank","answer":"19","accept":["19","١٩"]}', 0, '3 + 5 + 7 + 4 = 19.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 2, 'fill_blank', 3, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'العلامات 8، 10، 12، 14، 16 تكراراتها 3، 5، 7، 4، 1. النسبة المئوية للتلاميذ الذين علامتهم أقلّ من 12 = …%', '{"type":"fill_blank","answer":"40","accept":["40","٤٠"]}', 0, 'علاماتهم 8 أو 10: ‏3 + 5 = 8 من 20، أي 8 ÷ 20 = 40%.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 3, 'mcq', 2, 'MATH.EB9.STATS.GRAPHS', 'application', 'في مخطّط دائري، قيمة تكرارها النسبي 25% يقابلها قطاع زاويته:', '["90°","25°","45°","100°"]', 0, '0.25 × 360° = 90°.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 3, 'mcq', 2, 'MATH.EB9.STATS.GRAPHS', 'application', 'في سلسلة من 40 تلميذًا، 10 منهم يمارسون السباحة. زاوية قطاع السباحة في المخطّط الدائري:', '["40°","90°","10°","36°"]', 1, '(10 ÷ 40) × 360° = 90°.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 3, 'mcq', 3, 'MATH.EB9.STATS.GRAPHS', 'application', 'قطاع زاويته 72° في مخطّط دائري يمثّل نسبة:', '["25%","72%","20%","7.2%"]', 2, '72 ÷ 360 = 0.2 = 20%.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 3, 'true_false', 2, 'MATH.EB9.STATS.GRAPHS', 'recall', 'مجموع زوايا القطاعات في مخطّط دائري يساوي 360°.', '["صح","خطأ"]', 0, 'القطاعات تملأ الدائرة كلّها.', '["darbi","eb9","math","stats","true_false"]'),
  (11, 3, 'fill_blank', 3, 'MATH.EB9.STATS.GRAPHS', 'application', 'في استطلاع شمل 60 شخصًا، زاوية قطاع «كرة السلّة» 120°. عدد من اختاروا كرة السلّة = …', '{"type":"fill_blank","answer":"20","accept":["20","٢٠"]}', 0, '(120 ÷ 360) × 60 = 20.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 3, 'order_steps', 2, 'MATH.EB9.STATS.GRAPHS', 'application', 'في سلسلة من 45 قيمة، تكرار إحدى القيم 15. رتّب خطوات رسم قطاعها في المخطّط الدائري.', '{"type":"order_steps","steps":["مجموع التكرارات N = 45","التكرار النسبي = 15 ÷ 45 = 1/3","الزاوية = (1/3) × 360° = 120°","نرسم بالمنقلة قطاعًا زاويته 120°"]}', 0, 'زاوية القطاع = التكرار النسبي × 360°.', '["darbi","eb9","math","stats","order_steps"]'),
  (11, 4, 'mcq', 1, 'MATH.EB9.STATS.MEAN', 'application', 'الوسط الحسابي للأعداد 4، 8، 9 هو:', '["21","6","8","7"]', 3, '(4 + 8 + 9) ÷ 3 = 21 ÷ 3 = 7.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 4, 'mcq', 2, 'MATH.EB9.STATS.MEAN', 'application', 'علامات: 10 (مرّتين) و 14 (3 مرّات) و 16 (مرّة واحدة). الوسط الحسابي:', '["13","12.5","15","14"]', 0, '(10 × 2 + 14 × 3 + 16 × 1) ÷ 6 = (20 + 42 + 16) ÷ 6 = 78 ÷ 6 = 13.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 4, 'mcq', 3, 'MATH.EB9.STATS.MEAN', 'analysis', 'معدّل 4 علامات هو 12. ما العلامة الخامسة التي تجعل المعدّل 13؟', '["16","17","14","13"]', 1, 'مجموع الأربع 48، والمطلوب مجموع 5 × 13 = 65، إذًا العلامة 65 − 48 = 17.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 4, 'true_false', 2, 'MATH.EB9.STATS.MEAN', 'understanding', 'إذا أضفنا 2 إلى كلّ قيم سلسلة، يزداد وسطها الحسابي بـ 2.', '["صح","خطأ"]', 0, 'المجموع يزداد 2n، وبالقسمة على n يزداد الوسط 2.', '["darbi","eb9","math","stats","true_false"]'),
  (11, 4, 'fill_blank', 2, 'MATH.EB9.STATS.MEAN', 'application', 'الوسط الحسابي للأعداد 5، 7، 9، 11، 13 = …', '{"type":"fill_blank","answer":"9","accept":["9","٩"]}', 0, '(5 + 7 + 9 + 11 + 13) ÷ 5 = 45 ÷ 5 = 9.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 4, 'match_pairs', 2, 'MATH.EB9.STATS.MEAN', 'application', 'صِل كلّ سلسلة بوسطها الحسابي.', '{"type":"match_pairs","pairs":[["2، 4، 6","4"],["1، 2، 3، 6","3"],["10، 20","15"],["5، 5، 5، 9","6"]]}', 0, '12 ÷ 3 = 4، ‏12 ÷ 4 = 3، ‏30 ÷ 2 = 15، ‏24 ÷ 4 = 6.', '["darbi","eb9","math","stats","match_pairs"]'),
  (11, 5, 'mcq', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. التكرار النسبي للقيمة 3:', '["0.3","3","0.15","0.2"]', 2, '3 ÷ 20 = 0.15.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 5, 'mcq', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. التكرار المتجمّع الصاعد للقيمة 2:', '["11","5","10","15"]', 3, '4 + 6 + 5 = 15.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 5, 'mcq', 3, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. زاوية قطاع القيمة 1 في مخطّط دائري:', '["108°","6°","120°","60°"]', 0, '(6 ÷ 20) × 360° = 108°.', '["darbi","eb9","math","stats","mcq"]'),
  (11, 5, 'true_false', 3, 'MATH.EB9.STATS.CUMULATIVE', 'analysis', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. نصف التلاميذ لديهم أخَوان أو أكثر.', '["صح","خطأ"]', 0, '5 + 3 + 2 = 10، وهو نصف 20.', '["darbi","eb9","math","stats","true_false"]'),
  (11, 5, 'fill_blank', 2, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. النسبة المئوية للتلاميذ الذين ليس لديهم إخوة = …%', '{"type":"fill_blank","answer":"20","accept":["20","٢٠"]}', 0, '4 ÷ 20 = 0.2 = 20%.', '["darbi","eb9","math","stats","fill_blank"]'),
  (11, 5, 'order_steps', 3, 'MATH.EB9.STATS.CUMULATIVE', 'application', 'عدد الإخوة لدى 20 تلميذًا: القيم 0، 1، 2، 3، 4 تكراراتها 4، 6، 5، 3، 2. رتّب خطوات حساب الوسط الحسابي.', '{"type":"order_steps","steps":["نضرب كلّ قيمة بتكرارها: 0×4، 1×6، 2×5، 3×3، 4×2","نجمع الجداءات: 0 + 6 + 10 + 9 + 8 = 33","نقسم على مجموع التكرارات 20","الوسط الحسابي = 1.65"]}', 0, 'الوسط المرجّح = مجموع (القيمة × التكرار) ÷ مجموع التكرارات = 33 ÷ 20 = 1.65.', '["darbi","eb9","math","stats","order_steps"]')
) as v(usort, lsort, question_type, difficulty, skill_code, cognitive_skill, stem, options, correct_index, explanation, tags)
join public.curriculum_units u on u.track_code = 'EB9' and u.subject = 'math' and u.sort = v.usort
join public.curriculum_lessons l on l.unit_id = u.id and l.sort = v.lsort
-- stem_hash = sha256 hex of the stem, as the legacy rows; skip a stem already in the bank.
where not exists (select 1 from public.quiz_questions q
                  where q.stem_hash = encode(sha256(convert_to(v.stem, 'UTF8')), 'hex'));

-- PILOT: uncomment to serve before teacher review
-- update public.quiz_questions set review_status = 'approved'
--  where track_code = 'EB9' and subject = 'math' and review_status = 'auto_checked'
--    and 'darbi' = any(tags);
