# Masarak — progress log (Masarak_Claude_Code.md brief)

One log for the whole brief. A later session continues from **Next step**.
Branch: `dev/masarak-audit-2026-12` (not deployed). Production data changes wait
for approval in `supabase/fixes/`.

Status words: **تأكّد** (confirmed and fixed here) · **مُصلح مسبقاً** (already fixed
before this session) · **يحتاج مصدراً** (needs an official source) · **تعذّر اختباره**
(could not be tested here).

## Batch 1 — facts that can change a student's decision

### 1. University identity — تأكّد، أُصلح (2026-12-07)
- **Cause, proven:** `/universities/[id]` took the title, breadcrumb, JSON-LD and
  share preview from the database (`fetchUniversityById`) but the page body from
  the static `src/app/universities/data.ts`, which had its own numbering (23 rows:
  10 = LIU, 14 = Imam Ouzai). The database has 40 rows: 10 = AUST, 14 = AUT, 9 = LIU, 24 = IAU.
  The same static ids fed the sitemap, the map pins, the search index and the fallback.
- **Fix:** the body is loaded server-side from the same record as the title;
  `data.ts` is now generated from the database (`npm run sync:universities`) and
  keeps database ids; map pins are keyed by short code, not id; missing fees show
  "غير متوفرة" instead of crashing. Old links keep working: every directory,
  majors, compare and saved-item link already used database ids.
- Fixed in passing: number formatting differed server/client (hydration error).
- **Checked all 40 Lebanese records** against their official sites (page title).
  6 links did not open; the correct address was found and opened for each →
  `supabase/fixes/2026-12-07_university_official_urls.sql` (**waiting for approval**):
  UPA → ua.edu.lb, HFU → usf.edu.lb, MUC → mub.edu.lb, GLOBAL → gu.edu.lb,
  SAL → usal.edu.lb, ISAE → cnam-liban.fr. LAU and MU answer behind Cloudflare (reachable).
- Tests: `scripts/tests/university-identity.test.mjs` (6): unique ids, reordering
  does not change a link, body and title from the same record, regression 10/14,
  map and majors links, offline copy = live database.
- Try it: `npm run dev` → /universities/10 (AUST everywhere), /universities/14 (AUT), /universities/9 (LIU).

### 2. Vocational after grade 9 — تأكّد، أُصلح جزئياً (2026-12-07)
- Pages said LT = 3 years after grade 9 and BT = 2 years. ETF (2021) gives BT =
  3 years after the Brevet or BP; ETF 2024 brief: TS after BT or general Bac, LT after TS.
- **Fix:** `src/lib/vocational-pathways.ts` holds the ladder as fields (current
  certificate, target, specialty, duration or null, conditions, source + year,
  status). The track page shows a «مسار الشهادة» box with source and who confirms
  (DGVTE / the institute). List cards and the header take the duration from it.
  Offline copy corrected; live table fix in `supabase/fixes/2026-12-07_vocational_durations.sql` (**waiting for approval**).
- Tests: `scripts/tests/vocational-pathways.test.mjs` (5): grade 9, BT holder, TS holder, no refusal/promise wording, old durations gone.
- **يحتاج مصدراً:** TS and LT durations; current-year conditions per specialty from
  DGVTE; whether `lt-elec` / `lt-mec` (described as entry-level installation
  courses) are really LT or a BP/CAP-level programme.

### 3. Scholarship counts and status — مُصلح مسبقاً جزئياً، وأُكمل (2026-12-07)
- **Where the numbers came from:** home and register count active rows that are
  open today; the directory defaults to "undergrad" + "hide closed"; login said
  "60+" and the school page "+60" as fixed text. Live today: 87 records, 24 open,
  18 match the default filter. Last-day handling (Beirut calendar day, open all
  day) was already fixed before this session (**مُصلح مسبقاً**).
- **Fix:** one definition in `src/lib/deadline.ts` → `opportunityStatus()`:
  upcoming / open / closed / unannounced. An empty or unreadable date is now
  "الموعد غير معلن" (before: counted as open, and the badge said "closed").
  The directory shows the three numbers separately (matching · open today · total).
  Login shows the live open-today count; the school page no longer gives a number.
- Tests: `scripts/tests/opportunity-status.test.mjs` (10): before / on (late
  evening) / after the deadline day in Beirut, empty → unannounced, rolling,
  switched off, upcoming, Arabic digits, no hardcoded 60+, three counts shown.
- **يحتاج مصدراً / حقلاً:** `opens_at` (opening date) and the funder's timezone are
  not stored, so "upcoming" cannot be shown yet and a foreign funder may close a
  few hours off Beirut time. Needs two columns + the daily refresh filling them.
- Already on the detail page: official link or "الرابط الرسمي غير متوفر بعد".
  Eligibility, coverage and remaining cost are free text per row — **يحتاج مصدراً**
  row by row (not changed here).

### 4. Fees, admission, employment, salaries — تأكّد، أُصلح العرض (2026-12-07)
- **Found:** 35/40 universities show admission % and employment % with no source
  column at all; fees are a range with no year or source; salaries (careers,
  vocational) have no source. The "آخر تحديث" badge showed **1 April 2026 for
  every university**: a fixed fallback, because the table has no `updated_at`.
- **Fix:** under the university numbers: fees are a yearly estimate + the real
  last-review month (`last_verified_at`); admission/employment rates are labelled
  Masarak estimates, not university figures; link to the official/admissions page;
  "بلّغ عن معلومة خاطئة" opens a prefilled mail (entity, field, page) to support,
  where an editor checks and edits in the admin dashboard (nothing automatic).
  Same note + report link on career and vocational salaries. The badge now uses
  `last_verified_at` and shows nothing when there is no date.
- Helpers: `src/lib/data-provenance.ts`, `correctionMailto` in `src/lib/contact.ts`.
- Tests: `scripts/tests/data-provenance.test.mjs` (6).
- **يحتاج مصدراً:** official fees per university for 2026-2027 with source URL and
  year (fields `fees_source_url`, `fees_year` to add); admission and employment
  rates only where the university publishes them; salaries from a named survey.
- Noticed: AUT admissions link is `aut.edu/admissions-copy/` — it opens and its
  title is the admissions page, but the address looks like a draft copy. To confirm.

## Batch 2 — student journeys (2026-12-07)

### 1. Entry "بأي مرحلة إنت؟" → "شو بدك تعمل اليوم؟" — تأكّد، أُضيف
- **Found:** the home page only offered direct browsing; nothing started from the
  student's stage. Onboarding had no grade 9 option.
- **Fix:** `/start` (stage → today's actions, stage kept in URL + localStorage);
  a stage strip on the home page, first thing on mobile, inside the hero on
  desktop. Direct browsing links stay. Grade 9 added to both onboarding screens
  (the wizard skips the branch question for grade 9).
- Helpers: `src/lib/journeys.ts` (pure, tested).

### 2. Grade 9 — secondary school vs institute — تأكّد، أُضيف
- `/start/grade-9`: area + interest → one school (DB schools, general only) and one
  institute (nearest, teaching the interest first) → card with: path, subjects,
  workshop time, teaching language, school day, fees, travel per month (student
  types the daily fare), what comes next, who to ask, visit questions.
  Every unknown fact reads "اسأل بالزيارة" — nothing is invented.
- Save / share (state in the URL) / print; "بلّغ عن معلومة خاطئة".
- **Bug found and fixed:** the card showed computing subjects for the Tripoli
  institute (CNC, hydraulics, building) because subjects came from the interest.
  Now subjects come from the institute; if it does not list the interest, an amber
  note says to ask. A fee of $0 with no max now reads "مسجّلة عنّا $0 — اسأل عن
  رسوم التسجيل" instead of looking free. Regression test added.

### 3. Secondary — branch vs applying — تأكّد، أُضيف
- `/start/secondary`: two tabs. **Branch:** SG/SV/SE/LH with subject focus, and a
  note that each university decides which branch it accepts. **Applying:** area,
  interest, budget → universities that list the programme, near first, budget fit
  (within / maybe / over / unknown — missing fees never count as "within") → pick
  two → plan: calculator links without and with 50% scholarship (calculator now
  reads `?uni=&scholarship=&transport=`), admission date and scholarship date kept
  separate (missing = "مش معلن عنّا" + the admission page), documents list,
  save / share, link to the application tracker.
- Tripoli + computer science + $5,000: UT (within) and UJ (maybe) near home. Tested.
- Back from a university page restores `?pick=UT,UJ` and the plan. Checked in browser.
- **Bug found and fixed:** "UT" matched the Twente "UTS" master's scholarship
  (1 April 2027). Scholarships now match the university's full name only.
  Regression test added.

### 4. Vocational — certificate → continue or work — تأكّد، أُضيف
- `/start/vocational`: certificate (BP / BT / Bac / TS) + specialty + area, then
  two tabs. **Continue:** next certificate from the ladder in
  `vocational-pathways.ts` (duration or "needs confirming", conditions, source),
  the tracks at that level in the same specialty, nearby institutes (one not
  listing the specialty is marked "ask"), questions for the institute; TS/BT
  holders are pointed to the equivalence tool and the admissions office instead
  of the unsourced `uniEquiv` text. **Work:** open openings in the field, the
  salary as a Masarak estimate + report link, CV → letter → tracker → interview,
  questions for an employer. Save / share / print.

### 5. University — internship that fits my week + course credit — تأكّد، أُضيف
- `/start/university`: field, area, semester or summer, hours a week, weeks.
  Open internships in the field with a fit label read from the duration text
  (full time does not fit a 10-hour semester week; "flexible" fits; unclear →
  ask). Hours add up (10 × 8 ≈ 80) with a note that each faculty sets its
  minimum. A project idea per field when nothing fits. A ready message to the
  internship coordinator asking about credits, minimum hours, papers and the
  registration date — copy or open in email. "Add to my tracker" writes to the
  existing application tracker. Back from the tracker restores `?pick=`.
  Checked in the browser (desktop + 375 px).
- **Bug found and fixed:** the UN volunteering call was listed under computing
  because its description says "منصة UNV الإلكترونية" (online platform) and the
  computing words include "إلكترون". Openings now match on sector, title and
  requirements only; "IT" only as a capitalised word. Regression test added.

### 6. Graduate — first job, or graduate studies + funding — تأكّد، أُضيف
- `/start/graduate`: **First job:** open entry-level jobs in the field (none in
  the database today — the page says so and links to /jobs) and four steps to
  tick (CV, letter, tracker, interview), kept in the link. **Graduate studies:**
  graduate scholarships open today, only when their text says graduate level,
  the field's own first (computing today: MBZUAI, KAUST, EPFL, UvA, AUB
  Mastercard, Erasmus Mundus); funding routes to ask about; documents list.
- Shared: `src/lib/journeys-work.ts` (pure), `src/app/start/PlanActions.tsx`
  (save / share / print; a link like `?mode=study` wins over saved choices).
  Stage actions on `/start` now lead to the three journeys.
- Tests: `scripts/tests/journeys-work.test.mjs` (13).
- Data today: 4 open internships, 0 open jobs. The journeys work with that and
  say so; more openings come from the daily refresh.
- Also: `tsconfig` allows `.ts` import extensions (the pure helpers import each
  other and run in node tests); offline university copy re-synced after the
  official-link fix (the identity test caught it).

### Found, not fixed yet (for later batches)
- `/schools/compare` links `/schools/{static id}` → `/schools/1` is 404.
- Wizard track id `lh` is labelled "علوم اقتصادية واجتماعية" (LH is literature).
- Vocational `uniEquiv` text states admission rules with no source — **يحتاج مصدراً**.
- Lebanese University computer science is missing from the programme data.
- University admission deadlines are empty for most rows — **يحتاج مصدراً**.

## Tests
`npm test` (node --test, no extra dependency) · `npx tsc --noEmit -p .`
Last run 2026-12-07: 52 pass, 0 fail; tsc clean.

## Production data fixes — applied 2026-12-07 (run by Mohamad in the SQL editor)
- `supabase/fixes/2026-12-07_university_official_urls.sql` — 6 official links
  (UPA, HFU, MUC, GLOBAL, SAL, ISAE). Checked through REST: all 6 updated.
- `supabase/fixes/2026-12-07_vocational_durations.sql` — BT 3 years after grade 9;
  TS and LT durations marked "needs confirming"; LT names fixed ("إجازة فنية (LT)").
  Checked through REST.

## Next step
Batch 2 is done. Next: batch 3 (teacher, counsellor, admin, parents), then
batch 4 (tools and UX). The "found, not fixed yet" list above goes with them.
