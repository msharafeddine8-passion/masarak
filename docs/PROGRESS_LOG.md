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

### 3. Scholarships counts — not started
### 4. Fees, admission, employment, salaries — not started

## Tests
`npm test` (node --test, no extra dependency) · `npx tsc --noEmit -p .`
Last run 2026-12-07: 11 pass, 0 fail; tsc clean.

## Next step
Batch 1 item 3: trace the scholarship numbers on the home page (60+) vs the
directory (25) vs filtered results; one status definition (upcoming / open /
closed / date not announced) with the funder's timezone and last-day behaviour.
