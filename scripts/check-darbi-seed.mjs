#!/usr/bin/env node
// Mechanical checks for «دربي» seed files, any subject and language.
//   node scripts/check-darbi-seed.mjs [seed.sql ...] [--base tree.sql]
// With no file: every supabase/seed/darbi_*.sql, in name order, so stems are
// also checked for clashes between files (stem_hash is UNIQUE in quiz_questions).
// A file that only adds a translation (no units/lessons inserts) takes its lesson
// tree from --base, or, for darbi_<track>_<subject>_<lang>.sql, from
// darbi_<track>_<subject>.sql.
//
// Every `from (values …) as v(col, …)` block is read, and its columns are taken
// by name from the v(…) list, so column order does not matter. The block's table
// is the nearest `insert into public.X` / `update public.X` before it. Subject and
// language come from v.subject / v.language when present, else from the literals
// of the statement: select 'math', 'fr', … (see darbi_eb9_math.sql), or from a
// "fr"/"en" tag when the select derives the language from v.tags.
// Exit code 1 on any problem.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, basename } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const seedDir = resolve(root, 'supabase/seed');
const args = process.argv.slice(2);
let base = null;
const files = [];
for (let k = 0; k < args.length; k++) {
  if (args[k] === '--base') base = resolve(args[++k]);
  else files.push(resolve(args[k]));
}
if (!files.length) {
  for (const f of readdirSync(seedDir).sort()) if (/^darbi_.*\.sql$/.test(f)) files.push(resolve(seedDir, f));
}

const SUBJECTS = ['math', 'physics', 'chemistry', 'biology', 'arabic', 'french', 'english', 'history', 'geography', 'civics', 'philosophy', 'economics', 'sociology'];
const SUBJECT_RE = new RegExp(`'(${SUBJECTS.join('|')})'`);
const TF = { ar: ['صح', 'خطأ'], fr: ['Vrai', 'Faux'], en: ['True', 'False'] };
const COG = ['recall', 'understanding', 'application', 'analysis'];
const AR_DIGIT = /[٠-٩]/;
const LATIN_DIGIT = /[0-9]/;
const isNumeric = (s) => /^[-−]?[0-9٠-٩.,٫/]+$/.test(s) && /[0-9٠-٩]/.test(s);
const MIN_PER_LESSON = 5;

// SQL tuple reader: 'strings' with '' escapes (optional ::cast), numbers, null,
// true/false, array['a','b']::text[], and -- comments between tuples.
function readTuples(block) {
  const rows = [];
  let i = 0;
  const ws = () => {
    while (i < block.length) {
      if (/[\s,]/.test(block[i])) i++;
      else if (block.startsWith('--', i)) { const n = block.indexOf('\n', i); i = n < 0 ? block.length : n + 1; }
      else break;
    }
  };
  const skipCast = () => { const c = /^::[a-z_]+(\[\])?/i.exec(block.slice(i)); if (c) i += c[0].length; };
  const readString = () => {
    let v = ''; i++;
    while (true) {
      if (i >= block.length) throw new Error('unterminated string');
      if (block[i] === "'" && block[i + 1] === "'") { v += "'"; i += 2; continue; }
      if (block[i] === "'") { i++; break; }
      v += block[i++];
    }
    return v;
  };
  while (true) {
    ws();
    if (i >= block.length) break;
    if (block[i] !== '(') throw new Error(`expected ( at: ${block.slice(i, i + 50)}`);
    i++;
    const row = [];
    while (true) {
      ws();
      if (block[i] === ')') { i++; break; }
      if (block[i] === "'") { row.push(readString()); skipCast(); }
      else if (/^array\s*\[/i.test(block.slice(i, i + 7))) {
        i = block.indexOf('[', i) + 1;
        const items = [];
        while (true) {
          while (/[\s,]/.test(block[i])) i++;
          if (block[i] === ']') { i++; break; }
          if (block[i] === "'") items.push(readString());
          else throw new Error(`bad array item at: ${block.slice(i, i + 40)}`);
        }
        skipCast();
        row.push(items);
      } else {
        const m = /^(null|true|false|-?\d+(\.\d+)?)/i.exec(block.slice(i));
        if (!m) throw new Error(`bad token at: ${block.slice(i, i + 50)}`);
        const t = m[1].toLowerCase();
        row.push(t === 'null' ? null : t === 'true' ? true : t === 'false' ? false : Number(m[1]));
        i += m[1].length;
        skipCast();
      }
    }
    rows.push(row);
  }
  return rows;
}

// Index of the ')' that closes the '(' at `open`, skipping strings and -- comments.
function closeParen(sql, open) {
  let depth = 0;
  for (let i = open; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") {
      i++;
      while (i < sql.length) { if (sql[i] === "'" && sql[i + 1] === "'") { i += 2; continue; } if (sql[i] === "'") break; i++; }
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') { const n = sql.indexOf('\n', i); if (n < 0) return -1; i = n; continue; }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

function readBlocks(sql) {
  const blocks = [];
  const re = /from\s*\(\s*values/gi;
  let m;
  while ((m = re.exec(sql))) {
    const open = sql.indexOf('(', m.index);
    const close = closeParen(sql, open);
    if (close < 0) throw new Error('unclosed values block');
    const after = /^\)\s*as\s+v\s*\(([^)]*)\)/i.exec(sql.slice(close));
    re.lastIndex = close;
    if (!after) continue;
    const cols = after[1].split(',').map((c) => c.trim().toLowerCase());
    const stmt = [...sql.slice(0, m.index).matchAll(/(insert\s+into|update)\s+public\.([a-z_]+)/gi)].pop();
    const start = stmt ? stmt.index : 0;
    const head = sql.slice(start, m.index);
    const end = sql.indexOf(';', close);
    const tail = sql.slice(close, end < 0 ? sql.length : end);
    const langLit = /select\s+'[a-z_]+'\s*,\s*'(ar|fr|en)'/i.exec(head);
    const inner = sql.slice(sql.indexOf('values', m.index) + 6, close);
    blocks.push({
      table: stmt ? stmt[2].toLowerCase() : '?',
      kind: stmt ? stmt[1].toLowerCase().split(/\s+/)[0] : '?',
      subject: SUBJECT_RE.exec(head)?.[1] ?? SUBJECT_RE.exec(tail)?.[1] ?? null,
      lang: langLit?.[1] ?? null,
      // e.g. case when v.tags::jsonb @> '["en"]' then 'en' else 'fr' end
      langFromTags: /case\s+when\s+v\.tags/i.test(head),
      rows: readTuples(inner).map((r, k) => {
        if (r.length !== cols.length) throw new Error(`${stmt?.[2]} row ${k + 1}: ${r.length} values for ${cols.length} columns`);
        return Object.fromEntries(cols.map((c, j) => [c, r[j]]));
      }),
    });
  }
  return blocks;
}

const treeOf = (blocks) => ({
  units: blocks.filter((b) => b.table === 'curriculum_units' && b.kind === 'insert'),
  lessons: blocks.filter((b) => b.table === 'curriculum_lessons' && b.kind === 'insert'),
});

const allStems = new Map(); // stem -> file, across every file checked
let failed = false;

function check(file) {
  const errors = [];
  const err = (id, msg) => errors.push(`${id}: ${msg}`);
  const blocks = readBlocks(readFileSync(file, 'utf8'));
  let { units, lessons } = treeOf(blocks);
  let treeFrom = null;
  if (!units.length) {
    let b = base;
    const m = /^(darbi_[a-z0-9]+_[a-z]+)_(ar|fr|en)\.sql$/.exec(basename(file));
    if (!b && m && existsSync(resolve(dirname(file), `${m[1]}.sql`))) b = resolve(dirname(file), `${m[1]}.sql`);
    if (b) { ({ units, lessons } = treeOf(readBlocks(readFileSync(b, 'utf8')))); treeFrom = basename(b); }
  }
  if (!units.length) err(basename(file), 'no units insert, and no --base tree');

  // Units: sorts 1..n per subject, every unit has title_ar and official_ref.
  const unitKeys = new Set();
  const unitSorts = {};
  for (const b of units) for (const r of b.rows) {
    const s = r.subject ?? b.subject ?? '?';
    unitKeys.add(`${s}|${r.sort}`);
    (unitSorts[s] ||= []).push(r.sort);
    if (!r.title_ar) err(`unit ${s} ${r.sort}`, 'missing title_ar');
    if (!r.official_ref) err(`unit ${s} ${r.sort}`, 'missing official_ref');
  }
  for (const [s, sorts] of Object.entries(unitSorts)) {
    [...sorts].sort((a, b) => a - b).forEach((v, k) => { if (v !== k + 1) err(`units ${s}`, `sorts must be 1..n, got ${v} at ${k + 1}`); });
  }

  // Lessons: at least 3 per unit, sorts 1..n, the last one a checkpoint.
  const lessonKeys = new Set();
  const perUnit = {};
  for (const b of lessons) for (const r of b.rows) {
    const s = r.subject ?? b.subject ?? '?';
    const us = r.usort, ls = r.lsort ?? r.sort;
    const id = `lesson ${s} ${us}.${ls}`;
    if (!unitKeys.has(`${s}|${us}`)) err(id, 'unknown unit');
    lessonKeys.add(`${s}|${us}.${ls}`);
    (perUnit[`${s} ${us}`] ||= []).push({ ls, kind: r.kind, id });
    if (!r.title_ar) err(id, 'missing title_ar');
    if (!['learn', 'practice', 'checkpoint', 'exam'].includes(r.kind)) err(id, `bad kind ${r.kind}`);
    const skills = r.skills ?? r.skill_codes;
    if (!Array.isArray(skills) || !skills.length || skills.some((x) => !/^[A-Z]+\.[A-Z0-9]+\.[A-Z0-9_]+\.[A-Z0-9_]+$/.test(x))) err(id, `bad skill codes ${skills}`);
  }
  for (const [u, ls] of Object.entries(perUnit)) {
    ls.sort((a, b) => a.ls - b.ls);
    if (ls.length < 3) err(`unit ${u}`, `only ${ls.length} lessons`);
    ls.forEach((l, k) => { if (l.ls !== k + 1) err(l.id, 'lesson sorts must be 1..n'); });
    const last = ls[ls.length - 1];
    if (last.kind !== 'checkpoint') err(last.id, 'the last lesson of a unit must be a checkpoint');
    ls.slice(0, -1).forEach((l) => { if (!['learn', 'practice'].includes(l.kind)) err(l.id, 'lessons before the last must be learn/practice'); });
  }

  // Lesson titles set by update blocks (translations) must hit real lessons.
  for (const b of blocks.filter((x) => x.table === 'curriculum_lessons' && x.kind === 'update')) for (const r of b.rows) {
    const s = r.subject ?? b.subject ?? '?';
    if (!lessonKeys.has(`${s}|${r.usort}.${r.lsort}`)) err(`title ${s} ${r.usort}.${r.lsort}`, 'no such lesson');
  }

  // Questions
  const qBlocks = blocks.filter((b) => b.table === 'quiz_questions');
  if (!qBlocks.length) err(basename(file), 'no quiz_questions insert');
  const perLesson = {};
  const counts = {};
  const byLang = {};
  const mcqPos = [0, 0, 0, 0];
  let total = 0;

  for (const b of qBlocks) for (const r of b.rows) {
    total++;
    const s = r.subject ?? b.subject ?? '?';
    let tagLang = null;
    try { tagLang = JSON.parse(r.tags).find((t) => ['ar', 'fr', 'en'].includes(t)) ?? null; } catch { /* reported below */ }
    const lang = r.language ?? r.lang ?? b.lang ?? (b.langFromTags ? tagLang : null);
    const { usort: us, lsort: ls, question_type: type, difficulty: d, skill_code: skill, cognitive_skill: cog, stem, options: optsJ, correct_index: ci, explanation: expl, tags: tagsJ } = r;
    const id = `q ${s}/${lang} ${us}.${ls} «${String(stem).slice(0, 40)}»`;
    if (!['ar', 'fr', 'en'].includes(lang)) err(id, `language must be ar/fr/en, got ${lang}`);
    byLang[lang] = (byLang[lang] || 0) + 1;
    if (!lessonKeys.has(`${s}|${us}.${ls}`)) err(id, 'no such lesson');
    perLesson[`${s}|${us}.${ls}|${lang}`] = (perLesson[`${s}|${us}.${ls}|${lang}`] || 0) + 1;
    counts[type] = (counts[type] || 0) + 1;
    if (typeof stem !== 'string' || !stem.trim()) { err(id, 'empty stem'); continue; }
    if (allStems.has(stem)) err(id, `same stem as a question in ${basename(allStems.get(stem))}: stem_hash is UNIQUE, it would be skipped`);
    else allStems.set(stem, file);
    if (![1, 2, 3].includes(d)) err(id, `difficulty ${d}`);
    if (!/^[A-Z]+\.[A-Z0-9]+\./.test(String(skill))) err(id, `bad skill_code ${skill}`);
    if (!COG.includes(cog)) err(id, `bad cognitive_skill ${cog}`);
    if (!expl || String(expl).length < 10) err(id, 'missing explanation');
    if (/\$/.test(stem + optsJ + expl)) err(id, 'LaTeX-like text');
    try { if (!Array.isArray(JSON.parse(tagsJ))) throw 0; } catch { err(id, 'tags not a JSON array'); }
    let opts;
    try { opts = JSON.parse(optsJ); } catch { err(id, 'options not JSON'); continue; }
    if (!Number.isInteger(ci)) err(id, 'correct_index not an integer');
    const noDup = (arr, what) => { if (new Set(arr).size !== arr.length) err(id, `duplicate ${what}`); };
    const nonEmpty = (arr, what) => { if (arr.some((o) => typeof o !== 'string' || !o.trim())) err(id, `empty ${what}`); };
    const isObj = opts && !Array.isArray(opts) && typeof opts === 'object';

    switch (type) {
      case 'mcq':
        if (!Array.isArray(opts) || opts.length < 3 || opts.length > 4) { err(id, 'mcq needs 3-4 options'); break; }
        nonEmpty(opts, 'option'); noDup(opts, 'options');
        if (ci < 0 || ci >= opts.length) err(id, `correct_index ${ci} out of range`); else mcqPos[ci]++;
        break;
      case 'true_false':
        if (JSON.stringify(opts) !== JSON.stringify(TF[lang] ?? TF.ar)) err(id, `true_false options must be ${JSON.stringify(TF[lang] ?? TF.ar)}`);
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
          if (lang === 'ar' && !acc.some((a) => isNumeric(a) && AR_DIGIT.test(a))) err(id, 'numeric answer without Arabic-Indic digits');
        }
        break;
      }
      case 'order_steps':
        if (!isObj || opts.type !== 'order_steps' || !Array.isArray(opts.steps)) { err(id, 'options must be {"type":"order_steps","steps":[...]}'); break; }
        if (ci !== 0) err(id, 'correct_index must be 0');
        if (opts.steps.length < 3) err(id, 'needs at least 3 steps');
        nonEmpty(opts.steps, 'step'); noDup(opts.steps, 'steps');
        break;
      case 'match_pairs': {
        if (!isObj || opts.type !== 'match_pairs' || !Array.isArray(opts.pairs)) { err(id, 'options must be {"type":"match_pairs","pairs":[...]}'); break; }
        if (ci !== 0) err(id, 'correct_index must be 0');
        const p = opts.pairs;
        if (p.length < 3 || p.length > 5) err(id, `needs 3-5 pairs, has ${p.length}`);
        if (p.some((x) => !Array.isArray(x) || x.length !== 2)) { err(id, 'each pair must be [left, right]'); break; }
        nonEmpty(p.flat(), 'pair item'); noDup(p.map((x) => x[0]), 'left items'); noDup(p.map((x) => x[1]), 'right items');
        break;
      }
      default:
        err(id, `unknown question_type ${type}`);
    }
  }

  // Coverage: every lesson of the file's subjects has questions in each language the file writes.
  const subjects = new Set(qBlocks.flatMap((b) => b.rows.map((r) => r.subject ?? b.subject ?? '?')));
  for (const key of lessonKeys) {
    if (!subjects.has(key.split('|')[0])) continue;
    for (const l of Object.keys(byLang)) {
      const n = perLesson[`${key}|${l}`] || 0;
      if (n < MIN_PER_LESSON) err(`lesson ${key} ${l}`, `has ${n} questions, needs ${MIN_PER_LESSON}`);
    }
  }

  const pct = (k) => `${k} ${counts[k] || 0} (${Math.round(((counts[k] || 0) / (total || 1)) * 100)}%)`;
  const n = (bs) => bs.reduce((a, b) => a + b.rows.length, 0);
  console.log(`\n${basename(file)}${treeFrom ? `  (lesson tree from ${treeFrom})` : ''}`);
  console.log(`subjects ${[...subjects].join(', ')}; units ${n(units)}, lessons ${n(lessons)}, questions ${total} (${Object.entries(byLang).map(([l, c]) => `${l} ${c}`).join(', ')})`);
  console.log(['mcq', 'true_false', 'fill_blank', 'order_steps', 'match_pairs'].map(pct).join(', '));
  console.log(`mcq correct_index spread 0/1/2/3: ${mcqPos.join('/')}`);
  if (errors.length) {
    failed = true;
    console.error(`${errors.length} problem(s):\n` + errors.slice(0, 60).map((e) => '  - ' + e).join('\n') + (errors.length > 60 ? `\n  … ${errors.length - 60} more` : ''));
  } else console.log('OK');
}

for (const f of files) {
  try { check(f); } catch (e) { failed = true; console.error(`\n${basename(f)}: ${e.message}`); }
}
process.exit(failed ? 1 : 0);
