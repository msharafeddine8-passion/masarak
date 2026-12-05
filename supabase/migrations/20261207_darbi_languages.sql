-- «دربي» in the language each subject is taught in.
-- Lebanese schools teach math and sciences in French or English and the
-- humanities in Arabic, so a lesson needs its title in all three languages and
-- quiz_questions.language ('ar' | 'fr' | 'en') picks the version a student sees.
-- Units already carry title_fr / title_en (20261205_curriculum_path.sql).

alter table public.curriculum_lessons add column if not exists title_fr text;
alter table public.curriculum_lessons add column if not exists title_en text;

-- Serving a lesson filters by lesson, language and review status.
create index if not exists quiz_questions_lesson_lang_idx
  on public.quiz_questions (lesson_id, language)
  where status = 'active' and review_status = 'approved';

-- French questions are new to the bank: every existing row is 'ar' or 'en', so
-- an old check on language may not allow 'fr'. Replace any such check.
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.quiz_questions'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%language%'
  loop
    execute format('alter table public.quiz_questions drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.quiz_questions
  add constraint quiz_questions_language_check check (language in ('ar', 'fr', 'en')) not valid;
