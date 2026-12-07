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

## Tests
`npm test` (node --test, no extra dependency) · `npx tsc --noEmit -p .`
Last run 2026-12-07: 27 pass, 0 fail; tsc clean.

## Waiting for approval (production data)
- `supabase/fixes/2026-12-07_university_official_urls.sql` — 6 broken official links.
- `supabase/fixes/2026-12-07_vocational_durations.sql` — BT/TS/LT durations, LT names
  (until then the live page still says "لافته كهرباء عامة").

## Next step
Batch 2: student journeys — "بأي مرحلة إنت؟" entry, one path per stage
(grade 9, secondary, BT/TS, university, graduate), each step linking the facts
fixed in batch 1.
