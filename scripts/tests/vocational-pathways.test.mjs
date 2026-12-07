// Vocational certificates: grade 9, BT holder and TS holder.
// Regression for 2026-12: the pages said "LT, 3 years after grade 9" and
// "BT, 2 years after grade 9". The ETF reference gives BT = 3 years after the
// Brevet, TS after BT or the general Bac, LT after TS.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  nextOptions, stepForLevel, durationLabel, PATH_STEPS,
} from "../../src/lib/vocational-pathways.ts";

const targets = (cert) => nextOptions(cert).map((o) => o.step.target);
const REFUSAL = /غير مؤهل|مرفوض|لا يمكنك|ممنوع|مقبول حتماً|قبول مضمون/;

test("grade 9 student: BT is open, LT is not offered after grade 9", () => {
  assert.deepEqual(targets("EB9"), ["BT"]);
  const bt = stepForLevel("BT");
  assert.equal(bt.durationYears, 3);
  assert.match(durationLabel(bt), /3 سنوات/);
});

test("BT holder: can go for TS", () => {
  assert.deepEqual(targets("BT"), ["TS"]);
});

test("TS holder: can go for LT", () => {
  assert.deepEqual(targets("TS"), ["LT"]);
  assert.deepEqual(stepForLevel("LT").from, ["TS"]);
});

test("missing facts are shown as 'needs confirmation', never as a refusal or a promise", () => {
  for (const s of PATH_STEPS) {
    assert.ok(s.sources.length > 0, `${s.target} has no source`);
    if (s.durationYears === null) assert.match(durationLabel(s), /تحتاج تأكيداً/);
  }
  for (const c of ["EB9", "BP", "BT", "BAC", "TS", "LT"]) {
    for (const o of nextOptions(c)) assert.doesNotMatch(o.note, REFUSAL);
  }
  // A certificate with no known next step gives an empty list, not an error.
  assert.deepEqual(nextOptions("LT"), []);
});

test("the offline track list no longer says LT or BT come after grade 9 with the old durations", () => {
  const data = readFileSync(new URL("../../src/app/vocational/data.ts", import.meta.url), "utf8");
  assert.doesNotMatch(data, /level:"LT"[^\n]*بعد ص9|duration:"3 سنوات \(بعد ص9\)", level:"LT"/);
  assert.doesNotMatch(data, /duration:"2 سنوات[^"]*",\s*level:"BT"/);
});
