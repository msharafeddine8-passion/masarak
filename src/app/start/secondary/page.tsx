"use client";
// Secondary journey. Two different questions, kept apart:
//   mode=branch → which secondary branch (SG / SV / SE / LH)
//   mode=apply  → final year: compare two programmes at two universities, with
//                 the cost calculator (with and without a scholarship), a
//                 documents list and two separate dates: admission and scholarship.
// Choices live in the URL so Back from a university page returns to the same
// comparison. A date we do not hold says so and links to the official page.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { correctionMailto } from "@/lib/contact";
import { UNIVERSITIES } from "@/app/universities/data";
import { opportunityStatus } from "@/lib/deadline";
import {
  AREA_NAME, INTERESTS, interestById, programmeOptions, calculatorLink, APPLICATION_DOCUMENTS,
  deadlinesFor, scholarshipFor, encodeState, decodeState, type Area, type InterestId, type BudgetFit, type Proximity,
} from "@/lib/journeys";

const AREAS = Object.keys(AREA_NAME) as (keyof typeof AREA_NAME)[];
const SAVED = "masarak.journey.secondary";
const PROX = { near: ["قريب منك", "Near you"], maybe: ["فروع متعددة أو قريب — تأكّد", "Several branches or close — check"], far: ["بعيد عن منطقتك", "Far from your area"] } as const;
const FIT = { within: ["ضمن ميزانيتك", "Within budget"], maybe: ["حسب الاختصاص، ممكن تتخطّى", "May exceed, depends on major"], over: ["فوق ميزانيتك", "Over budget"], unknown: ["القسط غير متوفر", "Fees not available"] } as const;

type Uni = (typeof UNIVERSITIES)[number];
type Live = { short: string; admissions_url: string | null; application_deadline_fall: string | null; application_deadline: string | null; deadline_source: string | null };
type Sch = { name: string; org: string | null; deadline: string | null; url: string | null; active: boolean | null };

const BRANCHES = [
  { id: "SG", ar: "علوم عامة (SG)", en: "General Sciences (SG)", focusAr: "رياضيات وفيزياء بالأساس", focusEn: "Mainly maths and physics" },
  { id: "SV", ar: "علوم الحياة (SV)", en: "Life Sciences (SV)", focusAr: "بيولوجيا وكيمياء", focusEn: "Biology and chemistry" },
  { id: "SE", ar: "اجتماع واقتصاد (SE)", en: "Sociology & Economics (SE)", focusAr: "اقتصاد وعلم اجتماع ورياضيات", focusEn: "Economics, sociology and maths" },
  { id: "LH", ar: "آداب وإنسانيات (LH)", en: "Literature & Humanities (LH)", focusAr: "لغات وأدب وفلسفة", focusEn: "Languages, literature, philosophy" },
];

export default function SecondaryJourney() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const L = (pair: readonly [string, string]) => (en ? pair[1] : pair[0]);
  const [mode, setMode] = useState<"apply" | "branch">("apply");
  const [area, setArea] = useState<Area | "">("");
  const [interest, setInterest] = useState<InterestId | "">("");
  const [budget, setBudget] = useState<string>("");
  const [picked, setPicked] = useState<string[]>([]); // university short codes, max 2
  const [live, setLive] = useState<Record<string, Live>>({});
  const [sch, setSch] = useState<Sch[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    let st = decodeState(window.location.search);
    if (!st.area && !st.mode) { try { st = decodeState(localStorage.getItem(SAVED) || ""); } catch { /* ignore */ } }
    if (st.mode === "branch") setMode("branch");
    if (st.area && st.area in AREA_NAME) setArea(st.area as Area);
    if (interestById(st.interest)) setInterest(st.interest as InterestId);
    if (st.budget) setBudget(st.budget);
    if (st.pick) setPicked(st.pick.split(",").filter(Boolean).slice(0, 2));
  }, []);

  useEffect(() => {
    const q = encodeState({ mode: mode === "branch" ? "branch" : "", area, interest, budget, pick: picked.join(",") });
    window.history.replaceState(null, "", q ? `/start/secondary?${q}` : "/start/secondary");
  }, [mode, area, interest, budget, picked]);

  const options = useMemo(
    () => (area && interest ? programmeOptions(UNIVERSITIES as Uni[], area, interest, Number(budget) || null).slice(0, 8) : []),
    [area, interest, budget],
  );
  const chosen = picked.map((s) => options.find((o) => o.uni.short === s)).filter(Boolean) as typeof options;

  // Official pages and dates for the two picked universities, from the live database.
  useEffect(() => {
    if (picked.length === 0) return;
    supabase.from("universities").select("short,admissions_url,application_deadline_fall,application_deadline,deadline_source").in("short", picked)
      .then(({ data }) => { if (data) setLive((m) => ({ ...m, ...Object.fromEntries((data as Live[]).map((d) => [d.short, d])) })); });
    supabase.from("scholarships").select("name,org,deadline,url,active").eq("active", true)
      .then(({ data }) => { if (data) setSch(data as Sch[]); });
  }, [picked]);

  function toggle(short: string) {
    setPicked((p) => (p.includes(short) ? p.filter((x) => x !== short) : p.length >= 2 ? [p[1], short] : [...p, short]));
  }
  function save() {
    const q = encodeState({ mode: mode === "branch" ? "branch" : "", area, interest, budget, pick: picked.join(",") });
    try { localStorage.setItem(SAVED, q); setNote(en ? "Saved on this device." : "انحفظت على هالجهاز."); } catch { setNote(en ? "Could not save here." : "ما قدرنا نحفظ هون."); }
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: en ? "My university plan" : "خطة تقديمي للجامعة", url: window.location.href });
      else { await navigator.clipboard.writeText(window.location.href); setNote(en ? "Link copied." : "نسخنا الرابط."); }
    } catch { /* cancelled */ }
  }

  const label = "block text-sm font-bold text-ink-muted mb-1";
  const box = "w-full border-2 border-line rounded-xl px-3 py-2.5 bg-surface focus:border-primary focus:outline-none";
  const tab = (on: boolean) => `flex-1 py-2.5 rounded-xl font-bold text-sm ${on ? "bg-primary text-white" : "bg-bg-soft text-ink-muted"}`;

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-8 pb-12 px-4">
        <div className="max-w-3xl mx-auto">
          <Link href="/start?stage=secondary" className="text-white/80 text-sm underline">{en ? "← Stages" : "← المراحل"}</Link>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-2">{en ? "Secondary: your branch, or your university plan" : "ثانوي: الفرع، أو خطة الجامعة"}</h1>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-4">
        <div className="bg-surface rounded-2xl p-2 shadow-sm flex gap-2" role="tablist">
          <button role="tab" aria-selected={mode === "apply"} className={tab(mode === "apply")} onClick={() => setMode("apply")}>{en ? "Final year: apply to university" : "سنة التخرّج: التقديم للجامعة"}</button>
          <button role="tab" aria-selected={mode === "branch"} className={tab(mode === "branch")} onClick={() => setMode("branch")}>{en ? "Choosing a branch" : "اختيار الفرع"}</button>
        </div>

        {mode === "branch" && (
          <section className="bg-surface rounded-2xl p-5 shadow-sm space-y-3">
            <p className="text-sm">{en ? "The branch is chosen during secondary school, before any university application. Each branch weighs different subjects:" : "الفرع بتختاره خلال الثانوي، قبل أي تقديم للجامعة. كل فرع بيركّز على مواد مختلفة:"}</p>
            <ul className="grid sm:grid-cols-2 gap-2">
              {BRANCHES.map((b) => (
                <li key={b.id} className="bg-bg-soft rounded-xl p-3">
                  <div className="font-bold text-primary">{en ? b.en : b.ar}</div>
                  <div className="text-xs text-ink-subtle">{en ? b.focusEn : b.focusAr}</div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-ink-subtle">{en ? "Which branch a major accepts is set by each university: check its admission page before you choose." : "أي فرع بيقبل فيه كل تخصص بتحدّده الجامعة نفسها: شوف صفحة القبول قبل ما تختار."}</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/career-dna" className="px-4 py-2 rounded-xl bg-primary text-white font-bold text-sm">{en ? "Discover your interests" : "اكتشف اهتماماتك"}</Link>
              <Link href="/majors" className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Browse majors" : "تصفّح التخصصات"}</Link>
            </div>
          </section>
        )}

        {mode === "apply" && (
          <>
            <div className="bg-surface rounded-2xl p-4 shadow-sm grid sm:grid-cols-3 gap-3">
              <div>
                <label className={label} htmlFor="area">{en ? "Your area" : "منطقتك"}</label>
                <select id="area" className={box} value={area} onChange={(e) => { setArea(e.target.value as Area); setPicked([]); }}>
                  <option value="">{en ? "Choose…" : "اختار…"}</option>
                  {AREAS.map((a) => <option key={a} value={a}>{en ? AREA_NAME[a].en : AREA_NAME[a].ar}</option>)}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="interest">{en ? "What you want to study" : "شو بدك تدرس"}</label>
                <select id="interest" className={box} value={interest} onChange={(e) => { setInterest(e.target.value as InterestId); setPicked([]); }}>
                  <option value="">{en ? "Choose…" : "اختار…"}</option>
                  {INTERESTS.filter((i) => i.id !== "trades").map((i) => <option key={i.id} value={i.id}>{en ? i.en : i.ar}</option>)}
                </select>
              </div>
              <div>
                <label className={label} htmlFor="budget">{en ? "Yearly budget ($)" : "ميزانيتك بالسنة ($)"}</label>
                <input id="budget" inputMode="numeric" className={box} value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, ""))} placeholder="5000" />
              </div>
            </div>

            {area && interest && (
              <fieldset className="bg-surface rounded-2xl p-4 shadow-sm">
                <legend className="font-extrabold text-primary mb-1">{en ? "Pick two programmes to compare" : "نقّي برنامجين للمقارنة"}</legend>
                <p className="text-xs text-ink-subtle mb-3">{en ? "From Masarak's university list; fees are yearly estimates." : "من قائمة جامعات مسارك؛ الأقساط تقديرية بالسنة."}</p>
                {options.length === 0 && <p className="text-sm text-ink-subtle">{en ? "No programme in our list matches yet." : "ما في برنامج بقائمتنا مطابق بعد."}</p>}
                <div className="space-y-2">
                  {options.map((o) => {
                    const on = picked.includes(o.uni.short);
                    return (
                      <label key={o.uni.short} data-uni={o.uni.short} className={`flex gap-3 items-start rounded-xl p-3 border-2 cursor-pointer ${on ? "border-primary bg-bg-mint/40" : "border-line"}`}>
                        <input type="checkbox" checked={on} onChange={() => toggle(o.uni.short)} className="mt-1" />
                        <span className="flex-1">
                          <span className="block font-bold text-sm">{o.uni.name} <span className="text-ink-subtle">({o.uni.short})</span></span>
                          <span className="block text-xs text-ink-subtle">{o.programme} · {o.uni.region} · {L(PROX[o.proximity as Proximity])}</span>
                          <span className="block text-xs">
                            {o.uni.tuitionMin != null ? `$${o.uni.tuitionMin.toLocaleString("en-US")}–${(o.uni.tuitionMax ?? o.uni.tuitionMin).toLocaleString("en-US")}` : ""}{" "}
                            <span className={o.fit === "within" ? "text-emerald-700 font-semibold" : o.fit === "over" ? "text-red-700 font-semibold" : "text-amber-700 font-semibold"}>{L(FIT[o.fit as BudgetFit])}</span>
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {chosen.length === 2 && (
              <section id="plan" className="bg-surface rounded-2xl p-5 shadow-sm border-2 border-primary/30" aria-labelledby="plan-title">
                <h2 id="plan-title" className="text-xl font-extrabold text-primary mb-4">{en ? "My application plan" : "خطة تقديمي"}</h2>
                <div className="grid md:grid-cols-2 gap-4">
                  {chosen.map((o) => {
                    const lv = live[o.uni.short];
                    const s = scholarshipFor(o.uni, sch);
                    const [adm, schD] = deadlinesFor(
                      { date: lv?.application_deadline_fall || lv?.application_deadline || null, source: lv?.deadline_source || null },
                      s && opportunityStatus({ active: s.active, deadline: s.deadline }) !== "closed" ? { date: s.deadline, source: s.url } : null,
                    );
                    const officialAdm = lv?.admissions_url || o.uni.url;
                    return (
                      <div key={o.uni.short} className="bg-bg-soft rounded-xl p-4 space-y-2 text-sm">
                        <Link href={`/universities/${o.uni.id}`} className="font-extrabold text-primary underline block">{o.uni.name}</Link>
                        <div>{o.programme} · {o.uni.lang} · {o.uni.region}</div>
                        <div>
                          {en ? "Yearly fees (estimate): " : "القسط السنوي (تقديري): "}
                          {o.uni.tuitionMin != null ? `$${o.uni.tuitionMin.toLocaleString("en-US")}–${(o.uni.tuitionMax ?? o.uni.tuitionMin).toLocaleString("en-US")}` : (en ? "not available" : "غير متوفر")}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Link className="underline font-semibold" href={calculatorLink(o.uni.short)}>{en ? "Total cost, no scholarship" : "الكلفة الكاملة بلا منحة"}</Link>
                          <Link className="underline font-semibold" href={calculatorLink(o.uni.short, 50)}>{en ? "With a 50% scholarship" : "مع منحة ٥٠٪"}</Link>
                        </div>
                        <div className="pt-2 border-t border-line">
                          <div><b>{en ? "Admission deadline: " : "موعد القبول: "}</b>{adm.date ?? (en ? "not announced here" : "مش معلن عنّا")}{" "}
                            {officialAdm && <a href={officialAdm} target="_blank" rel="noopener noreferrer" className="underline">{en ? "admission page" : "صفحة القبول"}</a>}
                          </div>
                          <div><b>{en ? "Scholarship deadline: " : "موعد المنحة: "}</b>{schD.date ?? (en ? "not announced here — ask the financial aid office" : "مش معلن عنّا — اسأل مكتب المساعدات المالية")}{" "}
                            {schD.source && <a href={schD.source} target="_blank" rel="noopener noreferrer" className="underline">{en ? "scholarship page" : "صفحة المنحة"}</a>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <h3 className="font-bold text-primary mt-5 mb-2">{en ? "Documents to prepare" : "المستندات اللي لازم تحضّرها"}</h3>
                <ul className="list-disc ps-5 space-y-1 text-sm">
                  {APPLICATION_DOCUMENTS.map((d) => <li key={d.ar}>{en ? d.en : d.ar}</li>)}
                </ul>
                <p className="text-[11px] text-ink-subtle mt-2 leading-5">
                  {en ? "A general list: each university sets its own documents and dates. The admission and the scholarship are two separate applications with separate dates." : "قائمة عامة: كل جامعة بتحدّد مستنداتها ومواعيدها. القبول والمنحة طلبين منفصلين، ولكل واحد موعده."}{" "}
                  <a className="underline" href={correctionMailto(chosen.map((o) => o.uni.short).join(" / "), en ? "application plan" : "خطة التقديم", "/start/secondary")}>{en ? "Report a wrong figure" : "بلّغ عن معلومة خاطئة"}</a>
                </p>

                <div className="flex flex-wrap gap-2 mt-4 print:hidden">
                  <button onClick={save} className="px-4 py-2 rounded-xl bg-primary text-white font-bold text-sm">{en ? "Save" : "احفظ"}</button>
                  <button onClick={share} className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Share" : "شارك"}</button>
                  <Link href="/tools/application-tracker" className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Track my applications" : "تابع طلباتي"}</Link>
                  {note && <span role="status" className="text-sm text-ink-subtle self-center">{note}</span>}
                </div>
              </section>
            )}
            {chosen.length === 1 && <p className="text-sm text-ink-subtle text-center">{en ? "Pick one more to compare." : "نقّي واحد كمان لتقارن."}</p>}
          </>
        )}
      </div>
    </main>
  );
}
