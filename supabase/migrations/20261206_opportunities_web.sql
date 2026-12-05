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
