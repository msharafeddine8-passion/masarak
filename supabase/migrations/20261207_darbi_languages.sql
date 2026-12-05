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
