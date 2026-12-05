# «دربي»: the daily questions, rebuilt on the Lebanese curriculum

Replaces the current daily quiz. Today every student gets the same questions in
a fixed rotation (`masarak-app/app/quiz.tsx`: `all[(dayKey * DAILY + k) % all.length]`),
whatever their class, some of them in English, with no sense of progress.
Schema: `supabase/migrations/20261205_curriculum_path.sql`.

## What the student sees

1. **Onboarding (30 s):** class and stream (EB7 … S3-SG/SV/SE/LH), the language
   they study sciences in (Arabic / French / English), daily goal (10 / 20 / 30 XP).
2. **The path:** one subject at a time, units in the order of the official book,
   each unit = 5 lessons, the last one a checkpoint. A lesson is about 3 minutes
   and 8 questions. Lessons unlock in order; a test-out checkpoint lets a strong
   student skip a unit.
3. **Every day:** one new lesson + one review lesson built from SM-2 due items
   (`quiz_user_history`). Finishing either keeps the streak.
4. **Hearts:** 5 a day. A wrong answer costs one and shows the explanation at
   once. At 0 the student can only do review lessons, each of which gives one
   heart back. Never a paywall.
5. **Stars per lesson (0–3):** by accuracy. Re-doing a lesson for 3 stars is the
   cheapest way to revise.
6. **Weekly league:** 30 students of the same track, ranked by XP. Top 7 move up a
   tier, bottom 5 move down (برونزي → فضي → ذهبي → ياقوتي → ألماسي).
7. **Exam mode (EB9 and S3 only):** countdown to the official exam, and mock
   tests in the format of past papers, timed, from June backwards.

## Question types

`mcq`, `true_false`, `fill_blank` (number or word), `order_steps` (put solution
steps in order), `match_pairs`. The first two exist today; the other three need
new renderers in the app.

## Content: how a lesson gets its questions

The tree comes first and is entered by hand from the official CRDP books
(`official_ref`), never generated. Questions are generated per lesson, never live:

1. **Generate** (Claude, offline script): 15 candidates per lesson from the unit
   title, the lesson's skills and the track's language. `review_status='generated'`.
2. **Auto-check:** a second call solves each question without the key; any
   disagreement, ambiguous option or out-of-syllabus content is dropped.
   `auto_checked`.
3. **Teacher review** in admin: approve, edit or reject. Only `approved`
   questions are served. Pay a teacher per subject per track.
4. **Live feedback:** the existing `flagged_count` and per-question accuracy
   send bad questions back to review.

## Rollout

Pilot one track and one subject end to end before widening: **EB9 math**
(Brevet, one exam, the largest cohort). Then S3-SG math and physics, then the
other subjects of EB9. The 597 legacy questions stay as `legacy` and are mapped
to lessons only where a teacher confirms the match.

## Open questions for the owner

- Which teachers write or review content, and at what cost per lesson?
- Is the new CRDP curriculum (rolling out from 2024) the reference, or the
  current books schools still use? Units must follow what students are taught
  this year.
- French and English science versions: both from day one, or start with one?
