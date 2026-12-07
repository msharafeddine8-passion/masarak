// One status definition for scholarships, internships and jobs.
// Synthetic opportunities only — nothing here touches the public directory.
// Regression for 2026-12: an empty deadline was counted as "open", and the
// directory showed "closed" for items whose date was simply not announced.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { opportunityStatus, isOpenItem } from "../../src/lib/deadline.ts";

// Beirut is UTC+2 in winter. 2027-03-31 deadline.
const at = (iso) => new Date(iso);
const item = { active: true, deadline: "2027-03-31" };

test("day before the deadline: open", () => {
  assert.equal(opportunityStatus(item, at("2027-03-30T12:00:00Z")), "open");
});

test("on the deadline day: open all day in Beirut, including late evening", () => {
  assert.equal(opportunityStatus(item, at("2027-03-31T00:30:00+03:00")), "open");
  assert.equal(opportunityStatus(item, at("2027-03-31T23:30:00+03:00")), "open");
});

test("day after the deadline: closed, even just after midnight Beirut", () => {
  // 22:30 UTC on the 31st is already 1 April in Beirut (UTC+3 in summer time).
  assert.equal(opportunityStatus(item, at("2027-03-31T22:30:00Z")), "closed");
  assert.equal(opportunityStatus(item, at("2027-04-01T12:00:00Z")), "closed");
});

test("no date or unreadable date: unannounced, never counted as open", () => {
  for (const deadline of [null, "", "—", "-", "قريباً xyz"]) {
    const s = opportunityStatus({ active: true, deadline }, at("2027-01-01T12:00:00Z"));
    assert.equal(s, "unannounced", `deadline=${JSON.stringify(deadline)}`);
    assert.equal(isOpenItem({ active: true, deadline }, at("2027-01-01T12:00:00Z")), false);
  }
});

test("open all year: open", () => {
  assert.equal(opportunityStatus({ active: true, deadline: "مفتوح طوال السنة" }), "open");
});

test("switched off by an editor: closed whatever the date", () => {
  assert.equal(opportunityStatus({ active: false, deadline: "2099-01-01" }), "closed");
});

test("opening date in the future: upcoming", () => {
  const s = opportunityStatus({ active: true, deadline: "2027-06-30", opens_at: "2027-05-01" }, at("2027-04-01T12:00:00Z"));
  assert.equal(s, "upcoming");
});

test("Arabic month names with Arabic-Indic digits are read", () => {
  assert.equal(opportunityStatus({ active: true, deadline: "٣١ آذار ٢٠٢٧" }, at("2027-03-31T20:00:00Z")), "open");
});

test("no page hardcodes a scholarship count such as 60+", () => {
  for (const f of ["src/app/auth/login/page.tsx", "src/app/schools/[country]/[school]/page.tsx"]) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, />\s*60\+\s*</, f);
    assert.doesNotMatch(src, /\+60 منحة/, f);
  }
});

test("the directory shows total, open today and matching separately", () => {
  const src = readFileSync(new URL("../../src/app/scholarships/page.tsx", import.meta.url), "utf8");
  assert.match(src, /opp\.count\.open_today/);
  assert.match(src, /opp\.count\.total/);
  assert.match(src, /opp\.unannounced/);
});
