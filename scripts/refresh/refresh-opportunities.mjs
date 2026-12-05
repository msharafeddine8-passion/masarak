// Daily refresh of scholarships and internships/jobs.
//
//   1. Expire: every active row whose deadline (Arabic text, e.g. "31 مارس 2026")
//      has passed, or whose page is gone (HTTP 404/410), gets active=false.
//      Rows are never deleted, so saved items and history keep working.
//   2. Discover: Claude searches the web for opportunities that are open now,
//      then a second call turns its notes into rows (structured output).
//   3. Verify before insert: the official URL must answer, the deadline must be
//      in the future, and the URL/name must not already be in the table.
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY.
// Optional: DRY_RUN=1 (report only), SKIP_DISCOVER=1, MAX_NEW=10 (per kind),
//   IMPORT=file.json (add candidates found elsewhere instead of searching),
//   LIST=1 (print the active rows and exit).
// Run by .github/workflows/refresh-opportunities.yml every day.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readFileSync } from "node:fs";

const DRY = !!process.env.DRY_RUN;
const MAX_NEW = Number(process.env.MAX_NEW || 10);
const MODEL = "claude-opus-5-5";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

// ---------------------------------------------------------------- dates
const MONTHS = {
  "يناير": 1, "كانون الثاني": 1, "فبراير": 2, "شباط": 2, "مارس": 3, "آذار": 3,
  "أبريل": 4, "ابريل": 4, "نيسان": 4, "مايو": 5, "أيار": 5, "ايار": 5,
  "يونيو": 6, "يونيه": 6, "حزيران": 6, "يوليو": 7, "يوليه": 7, "تموز": 7,
  "أغسطس": 8, "اغسطس": 8, "آب": 8, "سبتمبر": 9, "أيلول": 9, "ايلول": 9,
  "أكتوبر": 10, "اكتوبر": 10, "تشرين الأول": 10, "نوفمبر": 11, "تشرين الثاني": 11,
  "ديسمبر": 12, "كانون الأول": 12,
};
const MONTH_OUT = ["", "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو",
  "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const toLatinDigits = (s) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

/** Parse "31 مارس 2026" / "2026-03-31". Returns a UTC date or null (rolling / unknown). */
export function parseDeadline(text) {
  if (!text) return null;
  const s = toLatinDigits(String(text)).trim();
  const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const year = s.match(/(\d{4})/);
  if (!year) return null;
  // Longest month names first so "تشرين الثاني" wins over a shorter match.
  const name = Object.keys(MONTHS).sort((a, b) => b.length - a.length).find((m) => s.includes(m));
  if (!name) return null;
  const day = s.replace(year[1], "").match(/(\d{1,2})/);
  const month = MONTHS[name];
  // No day given ("مارس 2026"): treat as the last day of that month.
  const d = day ? +day[1] : new Date(Date.UTC(+year[1], month, 0)).getUTCDate();
  return new Date(Date.UTC(+year[1], month - 1, d));
}
const formatDeadline = (d) => `${d.getUTCDate()} ${MONTH_OUT[d.getUTCMonth() + 1]} ${d.getUTCFullYear()}`;

// Today in Beirut, as a UTC midnight, so a deadline "today" is still open.
function beirutToday() {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Beirut" }).format(new Date());
  const [y, m, d] = p.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
const TODAY = beirutToday();

// ---------------------------------------------------------------- urls
const normUrl = (u) => {
  try {
    const x = new URL(u);
    return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "")).toLowerCase();
  } catch {
    return String(u || "").toLowerCase();
  }
};
const normName = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();

/** "ok" | "gone" (404/410) | "unknown" (blocked, timeout, 5xx: don't act on it). */
async function checkUrl(url) {
  if (!/^https?:\/\//.test(url || "")) return "gone";
  for (const method of ["HEAD", "GET"]) {
    try {
      const r = await fetch(url, {
        method,
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; MasarakLinkCheck/1.0)" },
      });
      if (r.status === 404 || r.status === 410) return "gone";
      if (r.ok) return "ok";
      if (method === "GET") return "unknown";
    } catch {
      if (method === "GET") return "unknown";
    }
  }
  return "unknown";
}

// ---------------------------------------------------------------- 1. expire
async function expire(table, nameCol) {
  // select("*") so this works before and after the 20261205 migration adds internships.url.
  const { data, error } = await db.from(table).select("*").eq("active", true);
  if (error) throw new Error(`${table}: ${error.message}`);
  const off = [];
  for (const row of data) {
    const d = parseDeadline(row.deadline);
    if (d && d < TODAY) off.push({ id: row.id, why: `deadline ${row.deadline}`, name: row[nameCol] });
  }
  // Dead links, only for rows that are still in date (and only a hard 404/410).
  const live = data.filter((r) => !off.some((o) => o.id === r.id) && r.url);
  for (const row of live) {
    if ((await checkUrl(row.url)) === "gone") off.push({ id: row.id, why: "page gone (404)", name: row[nameCol] });
  }
  console.log(`[${table}] active ${data.length}, switching off ${off.length}`);
  for (const o of off) console.log(`  - #${o.id} ${o.name} (${o.why})`);
  if (!DRY && off.length) {
    const { error: e } = await db.from(table).update({ active: false }).in("id", off.map((o) => o.id));
    if (e) throw new Error(`${table} update: ${e.message}`);
  }
  // Rows that passed both checks were verified today.
  const kept = data.filter((r) => !off.some((o) => o.id === r.id)).map((r) => r.id);
  if (!DRY && kept.length && data[0] && "last_verified_at" in data[0]) {
    await db.from(table).update({ last_verified_at: new Date().toISOString() }).in("id", kept);
  }
  return off.length;
}

// ---------------------------------------------------------------- 2. discover
const anthropic = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;

const ScholarshipOut = z.object({
  items: z.array(z.object({
    name: z.string().describe("Arabic name of the scholarship"),
    org: z.string().describe("Granting organisation, as written officially"),
    amount: z.string().describe("Arabic, e.g. 'تغطية كاملة' or '50% من الرسوم'; 'غير محدد' if the page does not say"),
    deadline_iso: z.string().describe("YYYY-MM-DD, exactly as on the official page"),
    type: z.enum(["merit", "need", "mixed", "program"]),
    fields: z.array(z.string()).describe("Arabic field names, or ['جميع التخصصات']"),
    level: z.string().describe("Arabic: بكالوريوس / ماجستير / دكتوراه / برنامج"),
    description: z.string().describe("One or two Arabic sentences, only facts from the page"),
    url: z.string().describe("Official page of this scholarship (not a news/aggregator site)"),
    emoji: z.string(),
  })),
});

const InternshipOut = z.object({
  items: z.array(z.object({
    title: z.string().describe("Arabic job/internship title"),
    company: z.string(),
    kind: z.enum(["internship", "job", "volunteer"]),
    sector: z.string().describe("Arabic sector, e.g. تكنولوجيا، محاسبة ومالية، عمل إنساني"),
    region: z.string().describe("Arabic Lebanese region (بيروت، جبل لبنان، الشمال، الجنوب، البقاع) or 'عن بُعد'"),
    remote: z.boolean(),
    paid: z.enum(["paid", "unpaid", "unknown"]),
    duration: z.string().describe("Arabic, e.g. '3 أشهر'; 'غير محدد' if not stated"),
    stipend: z.string().describe("Only if the page states it, else 'غير محدد'"),
    deadline_iso: z.string().describe("YYYY-MM-DD closing date from the official page"),
    skills: z.array(z.string()),
    requirements: z.array(z.string()).describe("Arabic, from the page"),
    description: z.string().describe("One or two Arabic sentences, facts only"),
    url: z.string().describe("The posting itself (official site or the organisation's posting on a job board)"),
    emoji: z.string(),
  })),
});

const BRIEF = {
  scholarships: `Find scholarships that are OPEN NOW for students from Lebanon (school leavers and university students): Lebanese universities' own scholarships and financial aid, Arab-region programmes, and international ones Lebanese students may apply to (e.g. government scholarships, university-funded programmes).`,
  internships: `Find internships, graduate programmes and entry-level jobs (0–2 years experience) that are OPEN NOW in Lebanon or remote for people in Lebanon: companies, banks, NGOs and UN agencies, startups.`,
};

async function research(kind, existingNames) {
  const prompt = `${BRIEF[kind]}

Today is ${TODAY.toISOString().slice(0, 10)}. Rules:
- Only items whose application deadline is at least 5 days after today, read from the item's own page. Skip anything with no clear deadline.
- Every item needs the URL of its own official page. Do not use aggregator or news pages as the URL.
- Never guess a value (amount, stipend, deadline). If the page does not state it, say so.
- Skip anything already in this list: ${existingNames.slice(0, 150).join(" | ") || "(empty)"}
- Aim for up to ${MAX_NEW} good items; fewer real ones beat more doubtful ones.

Write your findings as plain notes, one item per block, with every field you found and the URL.`;

  const messages = [{ role: "user", content: prompt }];
  let notes = "";
  for (let turn = 0; turn < 4; turn++) {
    // Server-side fallback: if the model declines, the API reruns the request
    // on a fallback model inside the same call.
    const res = await anthropic.beta.messages
      .stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high" },
        tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 15 }],
        messages,
      })
      .finalMessage();
    notes += res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      continue;
    }
    if (res.stop_reason === "refusal") console.warn(`[${kind}] research was declined`);
    break;
  }
  return notes;
}

async function extract(kind, notes) {
  const res = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(kind === "scholarships" ? ScholarshipOut : InternshipOut) },
    messages: [{
      role: "user",
      content: `Turn these research notes into rows. Write names, descriptions and fields in Arabic (keep official English names of organisations). Copy URLs and deadlines exactly. Drop any item missing a URL or a deadline. Do not add anything that is not in the notes.\n\n<notes>\n${notes}\n</notes>`,
    }],
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) return [];
  return res.parsed_output.items;
}

const TAG_COLORS = ["bg-green-100 text-green-700", "bg-blue-100 text-blue-700", "bg-amber-100 text-amber-700",
  "bg-purple-100 text-purple-700", "bg-cyan-100 text-cyan-700"];

function toScholarshipRow(it, d) {
  return {
    name: it.name, org: it.org, amount: it.amount, deadline: formatDeadline(d), type: it.type,
    fields: it.fields?.length ? it.fields : ["جميع التخصصات"], region: "all", min_gpa: null,
    description: it.description, url: it.url, emoji: it.emoji || "🎓",
    tag: it.level || "منحة", tag_color: TAG_COLORS[it.name.length % TAG_COLORS.length],
    active: true, country_code: "LB", country_scope: ["LB"], is_featured: false,
  };
}

function toInternshipRow(it, d) {
  const type = it.kind === "volunteer" ? "تطوعي" : it.paid === "unpaid" ? "غير مدفوع" : "مدفوع";
  const tag = it.kind === "job" ? "💼 وظيفة" : it.remote ? "🌐 Remote" : "🆕 جديد";
  return {
    title: it.title, company: it.company, company_emoji: it.emoji || "💼", sector: it.sector,
    region: it.remote ? "عن بُعد" : it.region, type, duration: it.duration, stipend: it.stipend,
    deadline: formatDeadline(d), skills: it.skills ?? [], description: it.description,
    requirements: it.requirements ?? [], benefits: [], tag, tag_color: TAG_COLORS[it.title.length % TAG_COLORS.length],
    remote: it.remote, active: true, featured: false, country_code: "LB", url: it.url,
  };
}

async function loadExisting(kind) {
  const { data: existing, error } = await db.from(kind).select("*");
  if (error) throw new Error(`${kind}: ${error.message}`);
  if (existing[0] && !("url" in existing[0])) {
    console.log(`[${kind}] no url column yet: run supabase/migrations/20261205_opportunity_sources.sql. Skipping.`);
    return null;
  }
  return existing;
}

// Checks every candidate (deadline, duplicates, URL) and inserts the good ones.
async function addItems(kind, items, existing) {
  const table = kind;
  const nameCol = kind === "scholarships" ? "name" : "title";
  const hasSource = !existing[0] || "source" in existing[0];
  const seenUrl = new Set(existing.map((r) => normUrl(r.url)).filter(Boolean));
  const seenName = new Set(existing.map((r) => normName(r[nameCol])));
  const minDate = new Date(TODAY.getTime() + 3 * 86400000);

  const rows = [];
  for (const it of items) {
    const label = it.name || it.title;
    const d = parseDeadline(it.deadline_iso);
    if (!d || d < minDate) { console.log(`  skip ${label}: deadline ${it.deadline_iso}`); continue; }
    if (seenUrl.has(normUrl(it.url)) || seenName.has(normName(label))) { console.log(`  skip ${label}: already listed`); continue; }
    if ((await checkUrl(it.url)) === "gone") { console.log(`  skip ${label}: URL does not open`); continue; }
    seenUrl.add(normUrl(it.url));
    seenName.add(normName(label));
    const row = kind === "scholarships" ? toScholarshipRow(it, d) : toInternshipRow(it, d);
    if (hasSource) Object.assign(row, { source: "auto", last_verified_at: new Date().toISOString() });
    rows.push(row);
    if (rows.length >= MAX_NEW) break;
  }
  console.log(`[${table}] candidates ${items.length}, adding ${rows.length}`);
  for (const r of rows) console.log(`  + ${r.name || r.title} · ${r.deadline} · ${r.url}`);
  if (!DRY && rows.length) {
    const { error: e } = await db.from(table).insert(rows);
    if (e) throw new Error(`${table} insert: ${e.message}`);
  }
  return rows.length;
}

async function discover(kind) {
  const existing = await loadExisting(kind);
  if (!existing) return 0;
  const notes = await research(kind, existing.map((r) => r[kind === "scholarships" ? "name" : "title"]));
  return addItems(kind, await extract(kind, notes), existing);
}

// ---------------------------------------------------------------- main
// LIST=1: print what is already listed and active (for the local search task).
if (process.env.LIST) {
  for (const kind of ["scholarships", "internships"]) {
    const nameCol = kind === "scholarships" ? "name" : "title";
    const { data, error } = await db.from(kind).select("*").eq("active", true);
    if (error) throw new Error(`${kind}: ${error.message}`);
    console.log(`# ${kind} (${data.length} active)`);
    for (const r of data) console.log(`${r[nameCol]} | ${r.deadline ?? ""} | ${r.url ?? ""}`);
  }
  process.exit(0);
}

const summary = {};
summary.expiredScholarships = await expire("scholarships", "name");
summary.expiredInternships = await expire("internships", "title");

if (process.env.IMPORT) {
  // Candidates found by someone else (the daily Claude task on the owner's
  // computer, scripts/refresh/LOCAL_TASK.md): {"scholarships":[…],"internships":[…]},
  // same fields as ScholarshipOut / InternshipOut. Each kind is validated whole.
  const input = JSON.parse(readFileSync(process.env.IMPORT, "utf8"));
  for (const kind of ["scholarships", "internships"]) {
    const schema = kind === "scholarships" ? ScholarshipOut : InternshipOut;
    const parsed = schema.safeParse({ items: input[kind] ?? [] });
    if (!parsed.success) {
      console.error(`[${kind}] import rejected: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      summary[`new_${kind}`] = "rejected";
      process.exitCode = 1;
      continue;
    }
    const existing = await loadExisting(kind);
    summary[`new_${kind}`] = existing ? await addItems(kind, parsed.data.items, existing) : 0;
  }
} else if (process.env.SKIP_DISCOVER) {
  console.log("Discovery skipped (SKIP_DISCOVER).");
} else if (!anthropic) {
  console.log("ANTHROPIC_API_KEY not set: expiry done, discovery skipped.");
} else {
  for (const kind of ["scholarships", "internships"]) {
    try {
      summary[`new_${kind}`] = await discover(kind);
    } catch (err) {
      // One kind failing must not undo the other or the expiry pass.
      console.error(`[${kind}] discovery failed:`, err instanceof Anthropic.APIError ? `${err.status} ${err.message}` : err);
      summary[`new_${kind}`] = "failed";
      process.exitCode = 1;
    }
  }
}
console.log(DRY ? "DRY RUN, nothing written." : "Done.", JSON.stringify(summary));
