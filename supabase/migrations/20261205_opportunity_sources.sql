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
