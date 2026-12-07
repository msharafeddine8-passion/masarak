"use client";
// Graduate journey: first job (open jobs in the field + CV, letter, tracker,
// interview) or graduate studies (open graduate scholarships, documents, and
// funding routes to ask about). Choices live in the URL; the plan can be
// saved, shared or printed. Openings and scholarships come from the database.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { isOpenItem } from "@/lib/deadline";
import { isJobRow, levelInfo } from "@/lib/opportunities";
import { AREA_NAME, INTERESTS, interestById, encodeState, decodeState, type Area, type InterestId } from "@/lib/journeys";
import { openingsFor, gradFunding, GRAD_DOCUMENTS, FUNDING_ROUTES, JOB_STEPS, type OpeningLike, type ScholarshipLike } from "@/lib/journeys-work";
import PlanActions, { restoreState } from "../PlanActions";

type Opening = OpeningLike & { url: string | null; deadline: string };
type Sch = ScholarshipLike & { deadline: string; url: string | null };
const AREAS = Object.keys(AREA_NAME) as (keyof typeof AREA_NAME)[];
const SAVED = "masarak.journey.graduate";

export default function GraduateJourney() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const [mode, setMode] = useState<"job" | "study">("job");
  const [interest, setInterest] = useState<InterestId | "">("");
  const [area, setArea] = useState<Area | "">("");
  const [jobs, setJobs] = useState<Opening[]>([]);
  const [sch, setSch] = useState<Sch[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState<string[]>([]);

  useEffect(() => {
    const st = restoreState(SAVED, decodeState, "interest");
    if (st.mode === "study") setMode("study");
    if (interestById(st.interest)) setInterest(st.interest as InterestId);
    if (st.area && st.area in AREA_NAME) setArea(st.area as Area);
    if (st.done) setDone(st.done.split(",").filter((d) => JOB_STEPS.some((s) => s.id === d)));
  }, []);

  useEffect(() => {
    let off = false;
    Promise.all([supabase.from("internships").select("*"), supabase.from("scholarships").select("*")]).then(([j, s]) => {
      if (off) return;
      setJobs(((j.data ?? []) as Record<string, any>[]).filter((r) => isJobRow(r)).map((r) => ({
        id: r.id, title: r.title ?? "", company: r.company ?? "", sector: r.sector ?? "", region: r.region ?? "",
        duration: r.duration ?? "", remote: !!r.remote, deadline: r.deadline ?? "", url: r.url ?? null,
        requirements: Array.isArray(r.requirements) ? r.requirements : [], description: r.description ?? "",
        open: isOpenItem({ active: r.active, deadline: r.deadline }),
      })));
      setSch(((s.data ?? []) as Record<string, any>[]).map((r) => {
        const lv = levelInfo(r);
        return {
          id: r.id, name: r.name ?? "", org: r.org ?? null, fields: r.fields, description: r.description ?? null,
          deadline: r.deadline ?? "", url: r.url ?? null,
          open: isOpenItem({ active: r.active, deadline: r.deadline }), grad: lv.known && (lv.level === "grad" || lv.level === "any"),
        };
      }));
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { off = true; };
  }, []);

  const query = encodeState({ mode: mode === "study" ? "study" : "", interest, area, done: done.join(",") });
  useEffect(() => { window.history.replaceState(null, "", query ? `/start/graduate?${query}` : "/start/graduate"); }, [query]);

  const fieldJobs = useMemo(() => (interest ? openingsFor(jobs, interest, area) : []), [jobs, interest, area]);
  const funding = useMemo(() => gradFunding(sch, interest || null).slice(0, 6), [sch, interest]);
  const toggle = (id: string) => setDone((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));

  const label = "block text-sm font-bold text-ink-muted mb-1";
  const box = "w-full border-2 border-line rounded-xl px-3 py-2.5 bg-surface focus:border-primary focus:outline-none";

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-8 pb-12 px-4">
        <div className="max-w-3xl mx-auto">
          <Link href="/start?stage=graduate" className="text-white/80 text-sm underline">{en ? "← Stages" : "← المراحل"}</Link>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-2">{en ? "Graduated: first job or graduate studies?" : "تخرّجت: أول وظيفة أو دراسات عليا؟"}</h1>
          <p className="text-white/85 text-sm mt-1">{en ? "Pick a direction and your field. You leave with a plan to save or share." : "اختار الاتجاه واختصاصك. بتطلع بخطة بتحفظها أو بتشاركها."}</p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-4">
        <div role="tablist" className="flex gap-2">
          {(["job", "study"] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} data-mode={m} onClick={() => setMode(m)}
              className={`flex-1 rounded-xl px-4 py-3 font-extrabold text-sm border-2 shadow-sm ${mode === m ? "bg-primary text-white border-primary" : "bg-surface border-line text-ink"}`}>
              {m === "job" ? (en ? "💼 First job" : "💼 أول وظيفة") : (en ? "🎓 Graduate studies" : "🎓 دراسات عليا")}
            </button>
          ))}
        </div>

        <div className="bg-surface rounded-2xl p-4 shadow-sm grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="interest">{en ? "My field" : "اختصاصي"}</label>
            <select id="interest" className={box} value={interest} onChange={(e) => setInterest(e.target.value as InterestId)}>
              <option value="">{en ? "Choose…" : "اختار…"}</option>
              {INTERESTS.filter((i) => i.id !== "trades").map((i) => <option key={i.id} value={i.id}>{en ? i.en : i.ar}</option>)}
            </select>
          </div>
          {mode === "job" && (
            <div>
              <label className={label} htmlFor="area">{en ? "Where I want to work" : "وين بدّي إشتغل"}</label>
              <select id="area" className={box} value={area} onChange={(e) => setArea(e.target.value as Area)}>
                <option value="">{en ? "Anywhere / remote" : "أي مكان / عن بُعد"}</option>
                {AREAS.map((a) => <option key={a} value={a}>{en ? AREA_NAME[a].en : AREA_NAME[a].ar}</option>)}
              </select>
            </div>
          )}
        </div>

        {!interest && <p className="text-sm text-ink-subtle text-center">{en ? "Choose your field." : "اختار اختصاصك."}</p>}

        {interest && (
          <section id="card" className="bg-surface rounded-2xl p-5 shadow-sm border-2 border-primary/30 space-y-5" aria-labelledby="card-title">
            <h2 id="card-title" className="text-xl font-extrabold text-primary">
              {mode === "job" ? (en ? "My first-job plan" : "خطّة أول وظيفة") : (en ? "My graduate studies plan" : "خطّة الدراسات العليا")}
            </h2>

            {mode === "job" ? (
              <>
                <div>
                  <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "1. Open jobs in my field" : "١. وظائف مفتوحة باختصاصي"}</h3>
                  {!loaded ? <p className="text-sm" role="status">{en ? "Loading…" : "عم نحمّل…"}</p>
                    : fieldJobs.length === 0 ? (
                      <p className="text-sm">{en ? "No open entry-level job in your field with us today. We add verified ones daily — " : "ما في وظيفة مفتوحة للمبتدئين باختصاصك عنّا اليوم. منزيد وظائف متحقّق منها كل يوم — "}
                        <Link href="/jobs" className="underline font-semibold">{en ? "all jobs" : "كل الوظائف"}</Link>.
                        {en ? " Meanwhile, the steps below get you ready." : " وبهالوقت، الخطوات تحت بتجهّزك."}
                      </p>
                    ) : (
                      <ul className="space-y-1 text-sm">{fieldJobs.slice(0, 5).map((o) => (
                        <li key={o.id}>💼 <span className="font-semibold">{o.title}</span> — {o.company}{o.url && <> · <a href={o.url} target="_blank" rel="noopener noreferrer" className="underline">{en ? "official page" : "الصفحة الرسمية"}</a></>}</li>
                      ))}</ul>
                    )}
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "2. My steps (tick when done)" : "٢. خطواتي (علّم لما تخلص)"}</h3>
                  <ul className="space-y-2">{JOB_STEPS.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 text-sm">
                      <input type="checkbox" id={`s-${s.id}`} checked={done.includes(s.id)} onChange={() => toggle(s.id)} />
                      <label htmlFor={`s-${s.id}`} className={done.includes(s.id) ? "line-through text-ink-subtle" : ""}>{en ? s.en : s.ar}</label>
                      <Link href={s.href} className="underline text-xs print:hidden">{en ? "open" : "افتح"}</Link>
                    </li>
                  ))}</ul>
                </div>
              </>
            ) : (
              <>
                <div>
                  <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "1. Graduate scholarships open today" : "١. منح دراسات عليا مفتوحة اليوم"}</h3>
                  {!loaded ? <p className="text-sm" role="status">{en ? "Loading…" : "عم نحمّل…"}</p>
                    : funding.length === 0 ? <p className="text-sm">{en ? "None open with us today." : "ما في منحة مفتوحة عنّا اليوم."} <Link href="/scholarships" className="underline font-semibold">{en ? "All scholarships" : "كل المنح"}</Link></p>
                    : (
                      <ul className="space-y-1 text-sm">{funding.map((s) => (
                        <li key={s.id}>🏆 <Link href={`/scholarships/${s.id}`} className="underline font-semibold">{s.name}</Link>{s.org ? ` — ${s.org}` : ""} · <span className="text-ink-subtle">{en ? "deadline" : "آخر موعد"}: {s.deadline}</span></li>
                      ))}</ul>
                    )}
                  <p className="text-[11px] text-ink-subtle mt-1">{en ? "Only scholarships whose text says graduate level are listed. Check eligibility on the official page." : "منعرض بس المنح اللي نصّها بيقول دراسات عليا. تأكّد من الشروط عالصفحة الرسمية."}</p>
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "2. Ways to fund it — ask the programme" : "٢. كيف بموّلها — اسأل البرنامج"}</h3>
                  <ul className="list-disc ps-5 text-sm space-y-1">{FUNDING_ROUTES.map((f) => <li key={f.ar}>{en ? f.en : f.ar}</li>)}</ul>
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "3. Documents to prepare" : "٣. أوراق حضّرها"}</h3>
                  <ul className="list-disc ps-5 text-sm space-y-1">{GRAD_DOCUMENTS.map((d) => <li key={d.ar}>{en ? d.en : d.ar}</li>)}</ul>
                  <p className="text-[11px] text-ink-subtle mt-1">{en ? "Each programme sets its own list." : "كل برنامج إلو لايحته."}</p>
                </div>
                <div className="flex flex-wrap gap-3 text-sm print:hidden">
                  <Link href="/study-abroad" className="underline font-semibold">{en ? "Study abroad" : "الدراسة بالخارج"}</Link>
                  <Link href="/tools/cv-builder" className="underline font-semibold">{en ? "CV" : "السيرة الذاتية"}</Link>
                  <Link href="/tools/application-tracker" className="underline font-semibold">{en ? "Track applications" : "تابع طلباتك"}</Link>
                </div>
              </>
            )}

            <PlanActions storageKey={SAVED} query={query} en={en} shareTitle={en ? "My plan after graduating" : "خطّتي بعد التخرّج"} />
          </section>
        )}
      </div>
    </main>
  );
}
