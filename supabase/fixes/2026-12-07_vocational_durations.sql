-- Vocational certificate durations (review 2026-12-07).
-- Reference: ETF national qualifications framework for Lebanon (2021, 2024):
-- BT = 3 years after the Brevet or the BP; TS after BT or the general Bac;
-- LT after TS. Durations of TS and LT were not found in a recent public source,
-- so they say "needs confirmation" instead of a number. The pages now also show
-- these facts from src/lib/vocational-pathways.ts with their source.
-- Production data: run only after approval. Safe to run twice.
update public.vocational_programs set duration = '3 سنوات (بعد الشهادة المتوسطة)'
  where level = 'BT';
update public.vocational_programs set duration = 'بعد BT أو الثانوية العامة — المدة تحتاج تأكيداً'
  where level = 'TS';
update public.vocational_programs set duration = 'بعد TS — المدة تحتاج تأكيداً'
  where level = 'LT';
update public.vocational_programs set name = 'إجازة فنية (LT) — كهرباء' where id = 'lt-elec' and name = 'لافته كهرباء عامة';
update public.vocational_programs set name = 'إجازة فنية (LT) — ميكانيك السيارات' where id = 'lt-mec' and name = 'لافته ميكانيك السيارات';

select id, level, name, duration from public.vocational_programs order by level, id;
