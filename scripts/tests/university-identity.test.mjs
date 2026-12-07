// University identity: a link /universities/{id} must always name the same
// university, in the title, the body, the official link, the map and the majors.
// Regression for the 2026-12 bug: /universities/10 had AUST in the title and LIU
// in the content (two lists with different numbering).
//
// Run: node --test scripts/tests/
// The live checks need NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY (or .env.local);
// without them they are skipped and say so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

function loadStatic() {
  return read("src/app/universities/data.ts")
    .split("\n")
    .filter((l) => l.startsWith("  {"))
    .map((l) => JSON.parse(l.trim().replace(/,$/, "")));
}

function env(name) {
  if (process.env[name]) return process.env[name];
  const f = new URL("../../.env.local", import.meta.url);
  if (!existsSync(f)) return null;
  const m = readFileSync(f, "utf8").match(new RegExp(`^${name}=(.*)$`, "m"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : null;
}

async function loadLive() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) return null;
  const r = await fetch(`${url}/rest/v1/universities?select=id,short,name,url&is_active=eq.true&order=id`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  return r.ok ? r.json() : null;
}

const resolve = (list, id) => list.filter((u) => u.id === id);

test("every id in the offline copy names exactly one university", () => {
  const list = loadStatic();
  assert.ok(list.length >= 30, `only ${list.length} universities in data.ts`);
  for (const u of list) assert.equal(resolve(list, u.id).length, 1, `id ${u.id} is duplicated`);
  const shorts = list.map((u) => u.short);
  assert.equal(new Set(shorts).size, shorts.length, "two universities share a short code");
});

test("reordering the list does not change what a link opens", () => {
  const list = loadStatic();
  const shuffled = [...list].reverse().sort(() => 0.5 - ((list.length * 7) % 3) / 3);
  for (const u of list) {
    assert.equal(resolve(shuffled, u.id)[0].short, u.short, `id ${u.id} changed after reordering`);
  }
  // No code may pick a university by its position in the array.
  for (const f of [
    "src/app/universities/[id]/page.tsx",
    "src/lib/entities.ts",
    "src/app/sitemap.ts",
    "src/lib/search-index.ts",
    "src/app/universities/map/page.tsx",
  ]) {
    assert.doesNotMatch(read(f), /UNIVERSITIES\s*\[\s*\d/, `${f} reads UNIVERSITIES by position`);
  }
});

test("the detail page body comes from the same record as its title", () => {
  const page = read("src/app/universities/[id]/page.tsx");
  const layout = read("src/app/universities/[id]/layout.tsx");
  assert.match(layout, /fetchUniversityById\(id\)/);
  assert.match(page, /fetchUniversityById\(id\)/, "page.tsx must load the body by the same id as the title");
});

test("regression: /universities/10 is AUST and /14 is AUT", () => {
  const list = loadStatic();
  assert.equal(resolve(list, 10)[0].short, "AUST");
  assert.equal(resolve(list, 14)[0].short, "AUT");
  assert.match(resolve(list, 10)[0].url, /aust\.edu\.lb/);
  assert.match(resolve(list, 14)[0].url, /aut\.edu/);
  assert.equal(resolve(list, 9)[0].short, "LIU");
  assert.equal(resolve(list, 24)[0].short, "IAU");
});

test("map pins and majors links point at existing universities", () => {
  const list = loadStatic();
  const byShort = new Map(list.map((u) => [u.short, u]));
  const map = read("src/app/universities/map/page.tsx");
  const pins = [...map.matchAll(/^\s+([A-Za-z]+):\s+\[/gm)].map((m) => m[1]);
  assert.ok(pins.length > 10);
  for (const s of pins) assert.ok(byShort.has(s), `map pin ${s} has no university`);

  const majors = read("src/app/majors/data.ts");
  const block = majors.slice(majors.indexOf("UNI_IDS"), majors.indexOf("};", majors.indexOf("UNI_IDS")));
  const alias = { UL: "LU", ALBA: "UOB" }; // UL = Lebanese University; ALBA is part of Balamand
  for (const [, code, id] of block.matchAll(/([A-Za-z]+):\s*(\d+)/g)) {
    const u = resolve(list, Number(id))[0];
    assert.ok(u, `UNI_IDS.${code} → ${id} does not exist`);
    assert.equal(u.short, alias[code] ?? code, `UNI_IDS.${code} points at ${u.short}`);
  }
});

test("offline copy matches the live database (id → short, name, url)", async (t) => {
  const live = await loadLive();
  if (!live) return t.skip("no Supabase env: live comparison skipped");
  const list = loadStatic();
  assert.equal(list.length, live.length, "row count differs: run node scripts/sync-universities-fallback.mjs");
  for (const row of live) {
    const u = resolve(list, row.id)[0];
    assert.ok(u, `id ${row.id} missing offline`);
    assert.equal(u.short, row.short, `id ${row.id}`);
    assert.equal(u.name, row.name, `id ${row.id}`);
    assert.equal(u.url, row.url, `id ${row.id}`);
  }
});
