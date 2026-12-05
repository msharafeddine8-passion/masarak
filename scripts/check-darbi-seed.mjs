#!/usr/bin/env node
// Mechanical checks for a «دربي» seed file (default: supabase/seed/darbi_eb9_math.sql).
// Parses the VALUES of the units, lessons and questions inserts and checks
// question shape per type. Exit code 1 on any error.
//   node scripts/check-darbi-seed.mjs [path/to/seed.sql]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2] || resolve(root, 'supabase/seed/darbi_eb9_math.sql');
const sql = readFileSync(file, 'utf8');

// Answer encoding (inside options): see the header of the seed file.
// Minimal SQL tuple reader: 'strings' with '' escapes, numbers, null, array[...]::text[].
function readTuples(block) {
  const rows = [];
  let i = 0;
  const ws = () => { while (i < block.length && /[\s,]/.test(block[i])) i++; };
  while (true) {
    ws();
    if (i >= block.length) break;
    if (block[i] !== '(') throw new Error(`expected ( at ${i}: ${block.slice(i, i + 40)}`);
    i++;
    const row = [];
    while (true) {
      ws();
      if (block[i] === ')') { i++; break; }
      if (block[i] === "'") {
        let v = ''; i++;
        while (true) {
          if (block[i] === "'" && block[i + 1] === "'") { v += "'"; i += 2; continue; }
          if (block[i] === "'") { i++; break; }
          v += block[i++];
        }
        row.push(v);
      } else if (block.startsWith('array[', i)) {
        const end = block.indexOf(']::text[]', i);
        const inner = block.slice(i + 6, end);
        row.push(inner.split(',').map((x) => x.trim().replace(/^'|'$/g, '')));
        i = end + 9;
      } else {
        const m = /^(null|-?\d+(\.\d+)?)/.exec(block.slice(i));
        if (!m) throw new Error(`bad token at ${i}: ${block.slice(i, i + 40)}`);
        row.push(m[1] === 'null' ? null : Number(m[1]));
        i += m[1].length;
      }
    }
    rows.push(row);
  }
  return rows;
}
function valuesAfter(marker, endMarker) {
  const start = sql.indexOf(marker);
  if (start < 0) throw new Error(`missing: ${marker}`);
  const from = sql.indexOf('from (values', start) + 'from (values'.length;
  const to = sql.indexOf(endMarker, from);
  return readTuples(sql.slice(from, to));
}

const errors = [];
const err = (id, msg) => errors.push(`${id}: ${msg}`);

const units = valuesAfter('insert into public.curriculum_units', ') as v(sort');
const lessons = valuesAfter('insert into public.curriculum_lessons', ') as v(usort');
const qs = valuesAfter('insert into public.quiz_questions', ') as v(usort');

// Units and lessons
const unitSorts = new Set(units.map((u) => u[0]));
units.forEach((u, k) => {
  if (u[0] !== k + 1) err(`unit ${u[0]}`, 'unit sorts must be 1..n in order');
  if (!u[1] || !u[2] || !u[3] || !u[4]) err(`unit ${u[0]}`, 'missing title_ar/title_fr/title_en/official_ref');
});
const lessonKeys = new Set();
for (const [us, ls, title, kind, skills] of lessons) {
  const id = `lesson ${us}.${ls}`;
  if (!unitSorts.has(us)) err(id, 'unknown unit');
  lessonKeys.add(`${us}.${ls}`);
  if (!title) err(id, 'missing title');
  if (!['learn', 'practice', 'checkpoint', 'exam'].includes(kind)) err(id, `bad kind ${kind}`);
  if (ls === 5 && kind !== 'checkpoint') err(id, 'lesson 5 must be a checkpoint');
  if (ls < 5 && !['learn', 'practice'].includes(kind)) err(id, 'lessons 1-4 must be learn/practice');
  if (!skills.length || skills.some((s) => !/^MATH\.EB9\.[A-Z_]+\.[A-Z0-9_]+$/.test(s))) err(id, `bad skill codes ${skills}`);
}
for (const us of unitSorts) for (let ls = 1; ls <= 5; ls++) if (!lessonKeys.has(`${us}.${ls}`)) err(`unit ${us}`, `missing lesson ${ls}`);

// Questions
const AR_DIGIT = /[٠-٩]/;
const LATIN_DIGIT = /[0-9]/;
const isNumeric = (s) => /^[-−]?[0-9٠-٩.,٫/]+$/.test(s) && /[0-9٠-٩]/.test(s);
const perLesson = {};
const counts = {};
const stems = new Set();
let mcqPos = [0, 0, 0, 0];

for (const row of qs) {
  const [us, ls, type, d, skill, cog, stem, optsJ, ci, expl, tagsJ] = row;
  const id = `q ${us}.${ls} «${String(stem).slice(0, 40)}»`;
  if (row.length !== 11) { err(id, `expected 11 columns, got ${row.length}`); continue; }
  if (!lessonKeys.has(`${us}.${ls}`)) err(id, 'no such lesson');
  perLesson[`${us}.${ls}`] = (perLesson[`${us}.${ls}`] || 0) + 1;
  counts[type] = (counts[type] || 0) + 1;
  if (stems.has(stem)) err(id, 'duplicate stem'); stems.add(stem);
  if (![1, 2, 3].includes(d)) err(id, `difficulty ${d}`);
  if (!/^MATH.EB9./.test(skill)) err(id, 'bad skill_code');
  if (!['recall', 'understanding', 'application', 'analysis'].includes(cog)) err(id, `bad cognitive_skill ${cog}`);
  if (!expl || expl.length < 10) err(id, 'missing explanation');
  if (/[\$]/.test(stem + optsJ + expl)) err(id, 'LaTeX-like text');
  try { const t = JSON.parse(tagsJ); if (!Array.isArray(t)) throw 0; } catch { err(id, 'tags not a JSON array'); }
  let opts;
  try { opts = JSON.parse(optsJ); } catch { err(id, 'options not JSON'); continue; }
  if (!Number.isInteger(ci)) err(id, 'correct_index not an integer');
  const noDup = (arr, what) => { if (new Set(arr).size !== arr.length) err(id, `duplicate ${what}`); };
  const nonEmpty = (arr, what) => { if (arr.some((o) => typeof o !== 'string' || !o.trim())) err(id, `empty ${what}`); };
  const isObj = opts && !Array.isArray(opts) && typeof opts === 'object';

  switch (type) {
    case 'mcq':
      if (!Array.isArray(opts) || opts.length !== 4) { err(id, 'mcq needs an array of 4 options'); break; }
      nonEmpty(opts, 'option'); noDup(opts, 'options');
      if (ci < 0 || ci > 3) err(id, `correct_index ${ci} out of range`); else mcqPos[ci]++;
      break;
    case 'true_false':
      if (JSON.stringify(opts) !== JSON.stringify(['صح', 'خطأ'])) err(id, 'true_false options must be ["صح","خطأ"]');
      if (ci !== 0 && ci !== 1) err(id, `correct_index ${ci} out of range`);
      break;
    case 'fill_blank': {
      if (!isObj || opts.type !== 'fill_blank') { err(id, 'options must be {"type":"fill_blank",...}'); break; }
      if (ci !== 0) err(id, 'correct_index must be 0');
      const acc = opts.accept;
      if (typeof opts.answer !== 'string' || !opts.answer) err(id, 'missing answer');
      if (!Array.isArray(acc) || !acc.length) { err(id, 'missing accept'); break; }
      nonEmpty(acc, 'accept'); noDup(acc, 'accept values');
      if (!acc.includes(opts.answer)) err(id, 'accept must include answer');
      if (isNumeric(opts.answer)) {
        if (!acc.some((a) => isNumeric(a) && LATIN_DIGIT.test(a))) err(id, 'numeric answer without Latin digits');
        if (!acc.some((a) => isNumeric(a) && AR_DIGIT.test(a))) err(id, 'numeric answer without Arabic-Indic digits');
      }
      break;
    }
    case 'order_steps': {
      if (!isObj || opts.type !== 'order_steps' || !Array.isArray(opts.steps)) { err(id, 'options must be {"type":"order_steps","steps":[...]}'); break; }
      if (ci !== 0) err(id, 'correct_index must be 0');
      if (opts.steps.length < 3) err(id, 'needs at least 3 steps');
      nonEmpty(opts.steps, 'step'); noDup(opts.steps, 'steps');
      break;
    }
    case 'match_pairs': {
      if (!isObj || opts.type !== 'match_pairs' || !Array.isArray(opts.pairs)) { err(id, 'options must be {"type":"match_pairs","pairs":[...]}'); break; }
      if (ci !== 0) err(id, 'correct_index must be 0');
      const p = opts.pairs;
      if (p.length < 3 || p.length > 4) err(id, `needs 3-4 pairs, has ${p.length}`);
      if (p.some((x) => !Array.isArray(x) || x.length !== 2)) { err(id, 'each pair must be [left, right]'); break; }
      nonEmpty(p.flat(), 'pair item'); noDup(p.map((x) => x[0]), 'left items'); noDup(p.map((x) => x[1]), 'right items');
      break;
    }
    default:
      err(id, `unknown question_type ${type}`);
  }
}

// Coverage: at least 10 questions per lesson in units 1-4, at least 6 after.
for (const key of lessonKeys) {
  const need = Number(key.split('.')[0]) <= 4 ? 10 : 6;
  if ((perLesson[key] || 0) < need) err(`lesson ${key}`, `has ${perLesson[key] || 0} questions, needs ${need}`);
}

const total = qs.length;
const pct = (k) => `${k} ${counts[k] || 0} (${Math.round(((counts[k] || 0) / total) * 100)}%)`;
console.log(`${file}`);
console.log(`units ${units.length}, lessons ${lessons.length}, questions ${total}`);
console.log(['mcq', 'true_false', 'fill_blank', 'order_steps', 'match_pairs'].map(pct).join(', '));
console.log(`mcq correct_index spread 0/1/2/3: ${mcqPos.join('/')}`);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n` + errors.map((e) => '  - ' + e).join('\n'));
  process.exit(1);
}
console.log('OK: all checks passed');
