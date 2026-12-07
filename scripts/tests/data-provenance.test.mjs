// Fees, admission/employment rates and salaries: say how sure we are, and offer
// a correction path. Regression for 2026-12: these numbers were shown as bare
// facts (e.g. "55%" admission) with no year, no source and no way to report them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { provenanceKind, verifiedMonth } from "../../src/lib/data-provenance.ts";
import { correctionMailto } from "../../src/lib/contact.ts";

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("a figure is official only with a source page", () => {
  assert.equal(provenanceKind({}), "estimate");
  assert.equal(provenanceKind({ year: "2026-2027" }), "estimate");
  assert.equal(provenanceKind({ sourceUrl: "https://www.aust.edu.lb/fees" }), "official");
});

test("last-checked month is readable in Arabic, and missing dates say nothing", () => {
  assert.equal(verifiedMonth("2026-12-05T10:00:00Z"), "كانون الأول 2026");
  assert.equal(verifiedMonth("2026-06-14", "en"), "June 2026");
  assert.equal(verifiedMonth(null), null);
  assert.equal(verifiedMonth("not a date"), null);
});

test("the correction link names the entity, the field and the page", () => {
  const href = decodeURIComponent(correctionMailto("AUST", "الرسوم", "/universities/10"));
  assert.match(href, /^mailto:/);
  assert.match(href, /AUST/);
  assert.match(href, /الرسوم/);
  assert.match(href, /\/universities\/10/);
});

test("university page labels its fees and rates and offers a report link", () => {
  const src = read("src/app/universities/[id]/UniversityDetailClient.tsx");
  assert.match(src, /uni-figures-note/);
  assert.match(src, /prov\.uni\.rates_estimate/);
  assert.match(src, /correctionMailto/);
  const i18n = read("src/lib/i18n.tsx");
  assert.match(i18n, /'prov\.uni\.rates_estimate':\s+'نسبتا القبول والتوظيف تقديرات/);
});

test("salary blocks say they are approximate and offer a report link", () => {
  for (const f of ["src/app/careers/[slug]/page.tsx", "src/app/vocational/[id]/VocationalTrackClient.tsx"]) {
    const src = read(f);
    assert.match(src, /salary-note/, f);
    assert.match(src, /correctionMailto/, f);
  }
});

test("the last-updated badge never invents a date", () => {
  const src = read("src/components/LastUpdated.tsx");
  assert.doesNotMatch(src, /new Date\('20\d\d-/);
  assert.match(src, /if \(!date\) return null/);
  assert.match(read("src/app/universities/[id]/layout.tsx"), /lastVerifiedAt/);
});
