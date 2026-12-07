// Student journeys (batch 2). Uses the real offline university and vocational
// lists, and small synthetic school lists — nothing is added to the directory.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STAGES, stageById, areaOf, proximity, programmeOptions, budgetFit, calculatorLink,
  secondaryOptions, instituteOptions, monthlyTravel, visitQuestions, deadlinesFor,
  encodeState, decodeState, APPLICATION_DOCUMENTS,
} from "../../src/lib/journeys.ts";
import { UNIVERSITIES } from "../../src/app/universities/data.ts";
import { INSTITUTES } from "../../src/app/vocational/data.ts";

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");

test("every stage offers today's actions, and every action goes to a page that exists", () => {
  assert.deepEqual(STAGES.map((s) => s.id), ["grade9", "secondary", "vocational", "university", "graduate"]);
  for (const s of STAGES) {
    assert.ok(s.actions.length >= 2, s.id);
    for (const a of s.actions) {
      const path = a.href.split("?")[0].replace(/^\//, "");
      const page = path ? `src/app/${path}/page.tsx` : "src/app/page.tsx";
      assert.doesNotThrow(() => read(page), `${s.id} → ${a.href} has no page`);
    }
  }
  assert.equal(stageById("nope"), null);
});

test("regions in the data map to the right governorate", () => {
  assert.equal(areaOf("الشمال (طرابلس)"), "north");
  assert.equal(areaOf("طرابلس"), "north");
  assert.equal(areaOf("الشمال (الكورة)"), "north");
  assert.equal(areaOf("عكار"), "north");
  assert.equal(areaOf("حلات"), "mount");
  assert.equal(areaOf("فرن الشباك، بيروت"), "beirut");
  assert.equal(areaOf("زهراني، الجنوب"), "south");
  assert.equal(areaOf("فروع متعددة"), "everywhere");
  assert.equal(proximity("north", "فروع متعددة"), "maybe");
});

test("Tripoli student, computer science, near home, $5,000 a year", () => {
  const opts = programmeOptions(UNIVERSITIES, "north", "computer", 5000);
  assert.ok(opts.length >= 3);
  const near = opts.filter((o) => o.proximity === "near").map((o) => o.uni.short);
  // Tripoli universities that list a computing programme come first.
  for (const s of near) assert.ok(opts.findIndex((o) => o.uni.short === s) < opts.findIndex((o) => o.proximity !== "near") || opts.every((o) => o.proximity === "near"));
  assert.ok(near.includes("UT") && near.includes("UJ"), `near: ${near}`);
  const ut = opts.find((o) => o.uni.short === "UT");
  assert.equal(ut.fit, "within"); // $2,000–4,500
  const uj = opts.find((o) => o.uni.short === "UJ");
  assert.equal(uj.fit, "maybe");  // $2,500–5,500
  // A university with no fee figure is kept, marked unknown — never shown as free.
  const eiu = opts.find((o) => o.uni.short === "EIU");
  if (eiu) assert.equal(eiu.fit, "unknown");
  // Every option really lists a computing programme.
  for (const o of opts) assert.match(o.programme, /حاسوب|كمبيوتر|معلومات|معلوماتية/);
});

test("budget fit never treats missing fees as within budget", () => {
  assert.equal(budgetFit({ tuitionMin: null, tuitionMax: null }, 5000), "unknown");
  assert.equal(budgetFit({ tuitionMin: 0, tuitionMax: 500 }, 1000), "within");
  assert.equal(budgetFit({ tuitionMin: 6000, tuitionMax: 9000 }, 5000), "over");
  assert.equal(budgetFit({ tuitionMin: 2000, tuitionMax: 4000 }, null), "unknown");
});

test("calculator link: same university with and without a scholarship", () => {
  assert.equal(calculatorLink("UT"), "/tools/cost-calculator?uni=UT");
  assert.equal(calculatorLink("UT", 50), "/tools/cost-calculator?uni=UT&scholarship=50");
  const calc = read("src/app/tools/cost-calculator/page.tsx");
  assert.match(calc, /q\.get\("uni"\)/);
  assert.match(calc, /q\.get\("scholarship"\)/);
});

test("admission and scholarship dates stay separate; a missing one stays missing", () => {
  const [a, s] = deadlinesFor({ date: "2027-05-01", source: "https://x" }, null);
  assert.equal(a.label, "admission");
  assert.equal(a.date, "2027-05-01");
  assert.equal(s.label, "scholarship");
  assert.equal(s.date, null);
  assert.ok(APPLICATION_DOCUMENTS.length >= 4);
});

test("grade 9: general schools only on the school side, nearest institute with the interest first", () => {
  const schools = [
    { id: 1, name: "A", region: "بيروت", type: "خاصة" },
    { id: 2, name: "B", region: "الشمال طرابلس", type: "رسمية" },
    { id: 3, name: "C", region: "الشمال", type: "مهنية" },
  ];
  assert.deepEqual(secondaryOptions(schools, "north").map((s) => s.id), [2, 1]);
  const inst = instituteOptions(INSTITUTES, "north", "trades");
  assert.match(inst[0].region, /الشمال/);
  const south = instituteOptions(INSTITUTES, "south", "computer");
  assert.match(south[0].name, /النبطية/); // teaches حاسوب, in the South
});

test("grade 9 card: travel per month and visit questions that ask instead of guessing", () => {
  assert.equal(monthlyTravel(3), 66);
  assert.equal(monthlyTravel(0), null);
  assert.equal(monthlyTravel(Number("abc")), null);
  const q = visitQuestions("institute").map((x) => x.ar).join(" ");
  assert.match(q, /المشغل/);
  assert.match(q, /لغة التدريس/);
  assert.match(q, /TS/);
});

test("Back and shared links restore the same comparison", () => {
  const q = encodeState({ area: "north", interest: "computer", budget: 5000, pick: "UT,UJ", empty: "" });
  assert.equal(q, "area=north&interest=computer&budget=5000&pick=UT%2CUJ");
  assert.deepEqual(decodeState("?" + q), { area: "north", interest: "computer", budget: "5000", pick: "UT,UJ" });
  for (const f of ["src/app/start/grade-9/page.tsx", "src/app/start/secondary/page.tsx"]) {
    const src = read(f);
    assert.match(src, /decodeState\(window\.location\.search\)/, f);
    assert.match(src, /history\.replaceState/, f);
  }
});

test("entry on the home page, and grade 9 can be chosen in onboarding", () => {
  assert.match(read("src/app/page.tsx"), /stage-entry/);
  assert.match(read("src/app/onboarding/page.tsx"), /onb\.grade\.g9/);
  assert.match(read("src/app/onboarding/wizard/page.tsx"), /grade_9/);
});

test("regression: a scholarship is tied to a university by its full name, not a short code", async () => {
  const { scholarshipFor } = await import("../../src/lib/journeys.ts");
  const list = [
    { org: "University of Twente", name: "منحة جامعة توينتي UTS للماجستير", deadline: "1 أبريل 2027" },
    { org: "جامعة الجنان", name: "منحة التفوّق", deadline: "2027-06-30" },
  ];
  assert.equal(scholarshipFor({ name: "جامعة طرابلس لبنان", short: "UT" }, list), null);
  assert.equal(scholarshipFor({ name: "جامعة الجنان", short: "UJ" }, list)?.deadline, "2027-06-30");
});

test("regression: the grade 9 card takes subjects from the chosen institute, not from the interest", async () => {
  const { instituteTeaches } = await import("../../src/lib/journeys.ts");
  const tripoli = INSTITUTES.find((i) => /طرابلس/.test(i.name));
  assert.equal(instituteTeaches(tripoli, "computer"), false); // CNC, hydraulics, building
  assert.equal(instituteTeaches(tripoli, "trades"), true);
  assert.equal(instituteTeaches(tripoli, null), true);
  const src = read("src/app/start/grade-9/page.tsx");
  assert.match(src, /instituteTeaches\(inst/);
  assert.doesNotMatch(src, /b=\{btTracks\.length \?/);
});
