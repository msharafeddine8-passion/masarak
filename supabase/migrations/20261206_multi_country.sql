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
