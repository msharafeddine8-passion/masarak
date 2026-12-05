"use client";

// Lebanese Bac tool — what a mark out of 20 means, by stream, and where to
// check admissions. It deliberately does NOT convert the Bac to a SAT score or
// a US GPA (no official equivalence exists) and does NOT print admission
// cut-offs: the old hardcoded "minBac" numbers had no source. Admission facts
// shown here come from ./admissions.ts, each with its official URL; every other
// university links to its own website from the `universities` table.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import {
  ADMISSIONS_BY_SHORT,
  ADMISSIONS_CHECKED_ON,
  BAC_2026_SOURCE,
  CRDP_REPORT_SOURCE,
  formatDate,
  isNorth,
} from "./admissions";

type Stream = "SG" | "SV" | "SE" | "LH";
type Lang = "ar" | "en";

type Uni = {
  id: number;
  short: string;
  name: string;
  url: string | null;
  region: string | null;
  campus: string | null;
  campus_city: string | null;
  campuses?: string[] | null;
  type: string | null;
};

const STREAMS: { id: Stream; ar: string; en: string }[] = [
  { id: "SG", ar: "علوم عامة", en: "General Sciences" },
  { id: "SV", ar: "علوم الحياة", en: "Life Sciences" },
  { id: "SE", ar: "اجتماع واقتصاد", en: "Sociology & Economics" },
  { id: "LH", ar: "آداب وإنسانيات", en: "Literature & Humanities" },
];

// Mention bands commonly used for the Lebanese Bac. We could not find an
// official MEHE text publishing the thresholds; CRDP's results report confirms
// the categories but not the cut-offs, so the UI says so plainly.
type Band = { min: number; ar: string; fr: string };
const BANDS: Band[] = [
  { min: 16, ar: "ممتاز", fr: "Très bien" },
  { min: 14, ar: "جيّد جدًّا", fr: "Bien" },
  { min: 12, ar: "جيّد", fr: "Assez bien" },
  { min: 10, ar: "مقبول", fr: "Passable" },
];

function bandOf(mark: number): Band | null {
  return BANDS.find((b) => mark >= b.min) ?? null;
}

const L = {
  ar: {
    back: "→ الأدوات",
    title: "🎓 علامة البكالوريا اللبنانية: شو بتعني؟",
    subtitle: "اختر فرعك وعلامتك من 20، وشوف تقديرك وكيف تتحقّق من شروط القبول بكل جامعة.",
    stream: "فرعك",
    mark: "علامتك (من 20)",
    mention: "التقدير",
    fail: "أقلّ من 10 — غير ناجح",
    nextBand: (n: string, b: string) => `ناقصك ${n} علامة لتوصل لتقدير «${b}».`,
    topBand: "إنت بأعلى فئة تقدير.",
    bandsTitle: "فئات التقدير (من 20)",
    bandsNote:
      "هذه الفئات المعتمدة عادةً. تقارير المركز التربوي الرسمية تذكر فئات التقدير لكن ما لقينا نصًّا رسميًا منشورًا بحدودها، فتأكّد من وزارة التربية.",
    noSat: "ليش ما في «تحويل لـSAT» أو GPA؟",
    noSatBody:
      "ما في معادلة رسمية بين البكالوريا والـSAT أو الـGPA الأميركي. الـSAT امتحان مستقل بتقدّمه بنفسك؛ جامعات متل AUB والبلمند بتطلبه، وبتنظر كمان بمعدّلات الصفّين العاشر والحادي عشر — مش بس بعلامة البكالوريا.",
    year2026:
      "تنبيه: بعام 2026 أُلغيت الامتحانات الرسمية للثانوية العامة وأخد الطلاب إفادات نجاح من مدارسهم. لم يُعلن بعد كيف ستجري امتحانات 2027.",
    streamNotes: {
      SG: "فرعك علمي ويفتح أغلب الاختصاصات العلمية والهندسية والصحية. تأكّد من شروط كل اختصاص.",
      SV: "فرعك علمي ويفتح عادةً الطب والصحة والعلوم وكثيرًا من الهندسة. بعض البرامج قد تطلب رياضيات أقوى — تأكّد من الجامعة.",
      SE: "اختصاصات كثيرة (الهندسة، الطب…) قد تكون محدودة لفرعك حسب الجامعة. مثال موثّق: في AUB يقدّم طلاب الاجتماع والاقتصاد في كلية الهندسة على التصميم الغرافيكي وهندسة المناظر الطبيعية فقط، وعلى أي اختصاص في باقي الكليات.",
      LH: "فرعك يفتح الحقوق والإعلام واللغات والتربية والعلوم الإنسانية. الاختصاصات العلمية والهندسية والصحية غالبًا تشترط فرعًا علميًا — تأكّد من الجامعة.",
    } as Record<Stream, string>,
    unisTitle: "وين تتحقّق من شروط القبول؟",
    unisIntro:
      "ما منعرض «علامة دنيا» لأي جامعة: الشروط بتختلف حسب الاختصاص وبتتغيّر كل سنة. للجامعات اللي تحقّقنا منها منعرض المواعيد مع المصدر، ولغيرها رابط موقع الجامعة.",
    north: "الجامعة اللبنانية وجامعات الشمال وطرابلس",
    rest: "جامعات أخرى في لبنان",
    loading: "عم نحمّل الجامعات…",
    checkSite: "موقع الجامعة — ابحث فيه عن «القبول» (Admissions)",
    noSite: "ما عنا رابط لموقعها — اتّصل بالجامعة.",
    details: "تفاصيل",
    source: "المصدر",
    closed: "انتهى",
    open: "مفتوح",
    deadline: "آخر موعد",
    checked: `المواعيد تحقّقنا منها على المواقع الرسمية بتاريخ ${ADMISSIONS_CHECKED_ON} وتخصّ الدخول في خريف 2027.`,
    public: "رسمية",
    guide: "دليل: من البكالوريا للجامعة — شو بتعمل ومتى ←",
    sources: "المصادر",
    srcCrdp: "المركز التربوي للبحوث والإنماء — التقرير العام لنتائج الامتحانات الرسمية 2021–2022 (الفروع وفئات التقدير)",
    srcBac2026: "النهار — قرار إلغاء الامتحانات الرسمية 2026",
  },
  en: {
    back: "← Tools",
    title: "🎓 Your Lebanese Bac mark: what does it mean?",
    subtitle: "Pick your stream and mark out of 20 to see your mention and how to check each university's admission rules.",
    stream: "Your stream",
    mark: "Your mark (out of 20)",
    mention: "Mention",
    fail: "Below 10 — not passed",
    nextBand: (n: string, b: string) => `You need ${n} more points to reach “${b}”.`,
    topBand: "You are in the top mention band.",
    bandsTitle: "Mention bands (out of 20)",
    bandsNote:
      "These are the bands commonly used. CRDP's official reports list the mention categories, but we found no published official text with the cut-offs, so confirm with the Ministry of Education.",
    noSat: "Why no “SAT” or GPA conversion?",
    noSatBody:
      "There is no official equivalence between the Lebanese Bac and the SAT or a US GPA. The SAT is a separate test you sit yourself; universities such as AUB and Balamand require it and also look at your Grade 10 and 11 averages — not only your Bac mark.",
    year2026:
      "Note: in 2026 the official secondary exams were cancelled and students received pass certificates from their schools. How the 2027 exams will run has not been announced yet.",
    streamNotes: {
      SG: "A science stream that opens most science, engineering and health majors. Check each major's requirements.",
      SV: "A science stream that usually opens medicine, health and sciences, and much of engineering. Some programmes may want stronger maths — check with the university.",
      SE: "Many majors (engineering, medicine…) may be restricted for your stream depending on the university. Verified example: at AUB, Sociology & Economics students can apply in engineering only to Graphic Design and Landscape Architecture, and to any major in the other faculties.",
      LH: "Your stream opens law, media, languages, education and the humanities. Science, engineering and health majors usually require a science stream — check with the university.",
    } as Record<Stream, string>,
    unisTitle: "Where to check admission requirements",
    unisIntro:
      "We do not show a “minimum mark” for any university: requirements vary by major and change every year. For universities we verified, we show the dates with the source; for the others, a link to their website.",
    north: "Lebanese University and North / Tripoli universities",
    rest: "Other universities in Lebanon",
    loading: "Loading universities…",
    checkSite: "University website — look for “Admissions”",
    noSite: "We have no website link — contact the university.",
    details: "Details",
    source: "Source",
    closed: "closed",
    open: "open",
    deadline: "Deadline",
    checked: `Dates verified on official websites on ${ADMISSIONS_CHECKED_ON}, for Fall 2027 entry.`,
    public: "Public",
    guide: "Guide: from the Bac to university — what to do and when →",
    sources: "Sources",
    srcCrdp: "CRDP — General report on the 2021–2022 official exam results (streams and mention categories)",
    srcBac2026: "Annahar — decision cancelling the 2026 official exams",
  },
};

type Strings = (typeof L)["ar"];

function UniCard({ u, l, lang, today }: { u: Uni; l: Strings; lang: Lang; today: string }) {
  const fact = ADMISSIONS_BY_SHORT[u.short];
  const where = (u.campuses && u.campuses.length ? u.campuses.join(" — ") : u.campus || u.region) || "";
  return (
    <div className="border border-line rounded-xl p-4 bg-surface">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-extrabold text-primary">
            {u.short === "LU" ? "UL" : u.short}
            {u.type === "حكومية" && (
              <span className="ms-2 text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">{l.public}</span>
            )}
          </div>
          <div className="text-xs text-ink-muted mt-0.5">{u.name}</div>
          {where && <div className="text-xs text-ink-subtle mt-0.5">📍 {where}</div>}
        </div>
        <Link href={`/universities/${u.id}`} className="text-xs text-primary hover:underline shrink-0">
          {l.details}
        </Link>
      </div>

      {fact && (
        <div className="mt-3 space-y-1.5 text-xs">
          {fact.rounds.map((r) => {
            const closed = r.deadline ? r.deadline < today : false;
            return (
              <div key={r.labelEn} className="flex flex-wrap items-center gap-x-2">
                <span className="font-semibold text-ink">{lang === "ar" ? r.labelAr : r.labelEn}:</span>
                <span className="text-ink-muted">
                  {r.deadline ? `${l.deadline} ${formatDate(r.deadline, lang)}` : lang === "ar" ? r.approxAr : r.approxEn}
                </span>
                {r.deadline && (
                  <span className={`px-1.5 rounded ${closed ? "bg-bg-soft text-ink-subtle" : "bg-emerald-100 text-emerald-800"}`}>
                    {closed ? l.closed : l.open}
                  </span>
                )}
              </div>
            );
          })}
          <ul className="list-disc ps-5 text-ink-muted space-y-0.5 pt-1">
            {(lang === "ar" ? fact.notesAr : fact.notesEn).map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-block text-primary hover:underline">
            {l.source} ↗
          </a>
        </div>
      )}

      <div className="mt-3 text-xs">
        {u.url ? (
          <a href={u.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
            {l.checkSite} ↗
          </a>
        ) : (
          <span className="text-ink-subtle">{l.noSite}</span>
        )}
      </div>
    </div>
  );
}

export default function BacEquivalencePage() {
  const { dir, locale } = useI18n();
  const lang: Lang = locale === "en" ? "en" : "ar";
  const l = L[lang] as Strings;
  const [stream, setStream] = useState<Stream>("SG");
  const [mark, setMark] = useState(13);
  const [unis, setUnis] = useState<Uni[] | null>(null);

  useEffect(() => {
    supabase
      .from("universities")
      .select("*")
      .eq("is_active", true)
      .order("id")
      .then(({ data }) => setUnis((data as Uni[] | null) ?? []));
  }, []);

  const band = bandOf(mark);
  const next = useMemo(() => {
    const higher = [...BANDS].reverse().find((b) => b.min > mark);
    return higher ? { gap: (higher.min - mark).toFixed(1), name: lang === "ar" ? higher.ar : higher.fr } : null;
  }, [mark, lang]);

  const groups = useMemo(() => {
    const list = unis ?? [];
    const isLocal = (u: Uni) => u.type === "حكومية" || isNorth(u);
    // Public university first, then the ones with verified admissions facts.
    const rank = (u: Uni) => (u.type === "حكومية" ? 0 : ADMISSIONS_BY_SHORT[u.short] ? 1 : 2);
    const byRank = (a: Uni, b: Uni) => rank(a) - rank(b);
    return {
      north: list.filter(isLocal).sort(byRank),
      rest: list.filter((u) => !isLocal(u)).sort(byRank),
    };
  }, [unis]);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className="min-h-screen bg-bg py-12 px-4" dir={dir}>
      <div className="container mx-auto max-w-4xl">
        <div className="text-center mb-8">
          <Link href="/tools" className="text-sm text-ink-subtle hover:text-primary mb-2 inline-block">
            {l.back}
          </Link>
          <h1 className="text-3xl md:text-4xl font-extrabold text-primary">{l.title}</h1>
          <p className="text-ink-muted mt-3 text-lg">{l.subtitle}</p>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-6 text-sm text-amber-900">
          {l.year2026}{" "}
          <a href={BAC_2026_SOURCE} target="_blank" rel="noopener noreferrer" className="underline">
            {l.source}
          </a>
        </div>

        {/* Stream + mark */}
        <div className="bg-surface rounded-2xl shadow-sm border border-line p-6 mb-6">
          <div className="text-lg font-bold text-ink mb-3">{l.stream}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6" role="radiogroup" aria-label={l.stream}>
            {STREAMS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={stream === s.id}
                onClick={() => setStream(s.id)}
                className={`rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors ${
                  stream === s.id ? "border-primary bg-primary/5 text-primary" : "border-line text-ink-muted hover:border-primary"
                }`}
              >
                {lang === "ar" ? s.ar : s.en} <span className="text-xs opacity-70">{s.id}</span>
              </button>
            ))}
          </div>

          <label htmlFor="bac-mark" className="block text-lg font-bold text-ink mb-3">
            {l.mark}
          </label>
          <div className="flex items-center gap-4 mb-4">
            <input
              type="range"
              min="0"
              max="20"
              step="0.1"
              value={mark}
              onChange={(e) => setMark(Number(e.target.value))}
              className="flex-1 accent-primary"
              aria-label={l.mark}
            />
            <input
              id="bac-mark"
              type="number"
              min="0"
              max="20"
              step="0.1"
              value={mark}
              onChange={(e) => setMark(Math.min(20, Math.max(0, Number(e.target.value) || 0)))}
              className="w-24 border-2 border-primary rounded-xl px-3 py-2 text-2xl font-extrabold text-primary text-center"
            />
            <span className="text-ink-subtle font-bold">/20</span>
          </div>

          <div className="rounded-xl bg-primary/5 border border-primary/20 p-4 text-center" aria-live="polite">
            <div className="text-sm text-ink-muted">{l.mention}</div>
            <div className="text-2xl font-extrabold text-primary mt-1">{band ? `${band.ar} — ${band.fr}` : l.fail}</div>
            <div className="text-sm text-ink-muted mt-1">
              {next ? l.nextBand(next.gap, next.name) : band ? l.topBand : null}
            </div>
          </div>

          <p className="mt-4 text-sm text-ink-muted bg-bg-soft rounded-xl p-3">{l.streamNotes[stream]}</p>
        </div>

        {/* Bands table */}
        <div className="bg-surface rounded-2xl shadow-sm border border-line p-6 mb-6">
          <h2 className="text-xl font-bold text-ink mb-3">{l.bandsTitle}</h2>
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            {[...BANDS].reverse().map((b, i, arr) => {
              const upper = i < arr.length - 1 ? (arr[i + 1].min - 0.01).toFixed(2) : "20";
              const active = band?.min === b.min;
              return (
                <div
                  key={b.min}
                  className={`flex justify-between rounded-lg px-3 py-2 border ${active ? "border-primary bg-primary/5 font-bold" : "border-line"}`}
                >
                  <span>
                    {b.ar} · {b.fr}
                  </span>
                  <span dir="ltr">
                    {b.min} – {upper}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-ink-subtle mt-3">{l.bandsNote}</p>
          <h3 className="font-bold text-ink mt-5 mb-1">{l.noSat}</h3>
          <p className="text-sm text-ink-muted">{l.noSatBody}</p>
        </div>

        {/* Universities */}
        <div className="bg-surface rounded-2xl shadow-sm border border-line p-6 mb-6">
          <h2 className="text-xl font-bold text-ink mb-2">{l.unisTitle}</h2>
          <p className="text-sm text-ink-muted mb-1">{l.unisIntro}</p>
          <p className="text-xs text-ink-subtle mb-4">{l.checked}</p>

          {unis === null ? (
            <p className="text-ink-subtle text-sm">{l.loading}</p>
          ) : (
            <>
              <h3 className="font-bold text-emerald-700 mb-3">{l.north}</h3>
              <div className="grid sm:grid-cols-2 gap-3 mb-6">
                {groups.north.map((u) => (
                  <UniCard key={u.id} u={u} l={l} lang={lang} today={today} />
                ))}
              </div>
              <details>
                <summary className="cursor-pointer font-bold text-ink-muted mb-3">
                  {l.rest} ({groups.rest.length})
                </summary>
                <div className="grid sm:grid-cols-2 gap-3 mt-3">
                  {groups.rest.map((u) => (
                    <UniCard key={u.id} u={u} l={l} lang={lang} today={today} />
                  ))}
                </div>
              </details>
            </>
          )}
        </div>

        <Link
          href="/guides/from-bac-to-university"
          className="block bg-primary text-white rounded-2xl p-5 text-center font-bold hover:opacity-90 transition-opacity mb-6"
        >
          {l.guide}
        </Link>

        <div className="text-xs text-ink-subtle">
          <div className="font-bold mb-1">{l.sources}</div>
          <ul className="list-disc ps-5 space-y-0.5">
            <li>
              <a href={CRDP_REPORT_SOURCE} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {l.srcCrdp}
              </a>
            </li>
            <li>
              <a href={BAC_2026_SOURCE} target="_blank" rel="noopener noreferrer" className="hover:underline">
                {l.srcBac2026}
              </a>
            </li>
          </ul>
        </div>
      </div>
    </main>
  );
}
