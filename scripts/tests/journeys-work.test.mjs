// Journeys after school (batch 2, part 2): vocational, university, graduate.
// Real offline tracks and institutes; synthetic openings and scholarships only
// (nothing is added to the public directory).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  interestForSector, tracksAt, institutesForSector, openingsFor, openingMatches, scheduleOf, weekFit,
  totalHours, creditEnquiry, gradFunding, PROJECT_IDEAS, JOB_STEPS, vocationalQuestions,
} from "../../src/lib/journeys-work.ts";
import { STAGES, INTERESTS } from "../../src/lib/journeys.ts";
import { nextOptions } from "../../src/lib/vocational-pathways.ts";
import { TRACKS, INSTITUTES } from "../../src/app/vocational/data.ts";

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const opening = (o) => ({ id: 1, title: "", company: "X", sector: "", region: "بيروت", duration: "", remote: false, open: true, ...o });

test("vocational: a BT holder in IT sees TS next, the TS IT track, and institutes near them", () => {
  const next = nextOptions("BT").map((o) => o.step.target);
  assert.deepEqual(next, ["TS"]);
  assert.deepEqual(tracksAt(TRACKS, "TS", "تكنولوجيا المعلومات").map((t) => t.id), ["ts-it"]);
  assert.equal(interestForSector("تكنولوجيا المعلومات"), "computer");
  const near = institutesForSector(INSTITUTES, "north", "تكنولوجيا المعلومات");
  assert.equal(near[0].proximity, "near");
  // The Tripoli institute lists CNC/building, not IT: it is shown, but marked "ask".
  const tripoli = near.find((n) => /طرابلس/.test(n.inst.name));
  if (tripoli) assert.equal(tripoli.teaches, false);
});

test("vocational: LT is reached from TS, and the licence level counts as LT", () => {
  assert.deepEqual(nextOptions("TS").map((o) => o.step.target), ["LT"]);
  assert.ok(tracksAt(TRACKS, "LT", "كهرباء").some((t) => t.id === "lt-elec"));
});

test("vocational questions ask instead of stating fees, hours or pay", () => {
  const c = vocationalQuestions("continue").map((q) => q.ar).join(" ");
  const w = vocationalQuestions("work").map((q) => q.ar).join(" ");
  assert.match(c, /الرسوم/);
  assert.match(w, /المعاش/);
  assert.match(w, /ساعات/);
});

test("openings: closed rows never listed; field matched in title and requirements; remote first", () => {
  const rows = [
    opening({ id: 1, title: "Junior Data Scientist", sector: "تكنولوجيا", remote: true }),
    opening({ id: 2, title: "متدرّب أبحاث", sector: "مراكز أبحاث", region: "بيروت" }),
    opening({ id: 3, title: "Web developer", sector: "تكنولوجيا", open: false }),
    opening({ id: 4, title: "مساعد", sector: "", requirements: ["خبرة بالبرمجة"], region: "طرابلس" }),
  ];
  const it = openingsFor(rows, "computer", "north").map((o) => o.id);
  assert.deepEqual(it, [1, 4]);
  assert.equal(openingMatches(rows[1], "computer"), false);
  assert.equal(openingMatches(rows[1], null), true);
});

test("regression: a UN volunteering call on an 'online platform' is not a computing opening", () => {
  // Live row 133: "التطوع مع منظمات أممية ضمن منصة UNV الإلكترونية".
  const unv = opening({ title: "UN Online Volunteer", sector: "عمل إنساني", requirements: ["18+", "مهارة محددة"], description: "التطوع مع منظمات أممية ضمن منصة UNV الإلكترونية، مرن وعن بُعد بالكامل." });
  assert.equal(openingMatches(unv, "computer"), false);
  assert.equal(openingMatches(opening({ title: "Volunteer", description: "submit it online" }), "computer"), false);
  assert.equal(openingMatches(opening({ title: "IT support intern" }), "computer"), true);
  assert.equal(openingMatches(opening({ title: "Junior Data Scientist" }), "computer"), true);
});

test("university: a full-time internship does not fit a 10-hour semester week, but fits the summer", () => {
  assert.equal(scheduleOf("3 إلى 6 أشهر بدوام كامل"), "full");
  assert.equal(scheduleOf("مرن"), "flexible");
  assert.equal(scheduleOf("3-6 أشهر"), "unknown");
  assert.equal(weekFit("full", 10, "semester"), "summer");
  assert.equal(weekFit("full", 10, "summer"), "fits");
  assert.equal(weekFit("flexible", 10, "semester"), "fits");
  assert.equal(weekFit("unknown", 40, "summer"), "ask");
});

test("university: hours add up, and nonsense input gives no number", () => {
  assert.equal(totalHours(10, 8), 80);
  assert.equal(totalHours(40, 12), 480);
  assert.equal(totalHours(0, 8), null);
  assert.equal(totalHours(Number("x"), 8), null);
});

test("credit enquiry asks the faculty, with the internship, the period and the hours", () => {
  const m = creditEnquiry({ major: "كمبيوتر وبرمجة", university: "جامعة طرابلس", company: "Kaggle", title: "Junior Data Scientist", weeks: 8, hoursPerWeek: 10, term: "semester" });
  assert.match(m.subject, /احتساب/);
  assert.match(m.body, /Kaggle/);
  assert.match(m.body, /8 أسابيع، 10 ساعة بالأسبوع \(حوالي 80 ساعة\)/);
  assert.match(m.body, /credits/);
  assert.match(m.body, /الحد الأدنى من الساعات/);
  // It asks; it never claims the internship counts.
  assert.doesNotMatch(m.body, /بينحسب\b(?!.*\?)|مضمون|أكيد/);
  const noPick = creditEnquiry({ major: "هندسة", weeks: 4, hoursPerWeek: 40, term: "summer" });
  assert.match(noPick.body, /تدريب عملي/);
  assert.match(noPick.body, /خلال الصيف/);
});

test("every field has a project idea for when no internship fits", () => {
  for (const i of INTERESTS) assert.ok(PROJECT_IDEAS[i.id]?.length >= 1, i.id);
});

test("graduate funding: open, graduate-level scholarships only; the field's own first", () => {
  const rows = [
    { id: 1, name: "منحة ماجستير بالهندسة", open: true, grad: true },
    { id: 2, name: "منحة دكتوراه بالحاسوب", open: true, grad: true },
    { id: 3, name: "منحة ماجستير", open: false, grad: true },
    { id: 4, name: "منحة بكالوريوس بالحاسوب", open: true, grad: false },
  ];
  assert.deepEqual(gradFunding(rows, "computer").map((s) => s.id), [2, 1]);
});

test("first-job steps and stage actions go to pages that exist", () => {
  for (const s of JOB_STEPS) assert.doesNotThrow(() => read(`src/app${s.href}/page.tsx`), s.href);
  for (const f of ["vocational", "university", "graduate"]) {
    assert.doesNotThrow(() => read(`src/app/start/${f}/page.tsx`));
  }
  const byId = Object.fromEntries(STAGES.map((s) => [s.id, s.actions[0].href]));
  assert.equal(byId.vocational, "/start/vocational");
  assert.equal(byId.university, "/start/university");
  assert.equal(byId.graduate, "/start/graduate");
});

test("each journey keeps its choices in the link and can be saved, shared and printed", () => {
  for (const f of ["vocational", "university", "graduate"]) {
    const src = read(`src/app/start/${f}/page.tsx`);
    assert.match(src, /restoreState\(SAVED, decodeState/, f);
    assert.match(src, /history\.replaceState/, f);
    assert.match(src, /<PlanActions/, f);
  }
  const actions = read("src/app/start/PlanActions.tsx");
  assert.match(actions, /window\.print\(\)/);
  assert.match(actions, /navigator\.share/);
});

test("journeys never list a closed opening or a scholarship without a known graduate level", () => {
  const g = read("src/app/start/graduate/page.tsx");
  assert.match(g, /lv\.known && \(lv\.level === "grad"/);
  for (const f of ["vocational", "university", "graduate"]) assert.match(read(`src/app/start/${f}/page.tsx`), /isOpenItem\(/, f);
});
