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
