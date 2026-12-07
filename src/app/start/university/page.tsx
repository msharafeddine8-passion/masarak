"use client";
// University journey: an internship that fits my week, how many hours it adds
// up to, a project when nothing fits, and a ready message asking the faculty
// whether it counts for credit. Choices live in the URL. Openings come from the
// database only; hours and credits are asked of the faculty, never assumed.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { isOpenItem } from "@/lib/deadline";
import { isJobRow, TRACKER_KEY } from "@/lib/opportunities";
import { AREA_NAME, INTERESTS, interestById, encodeState, decodeState, type Area, type InterestId } from "@/lib/journeys";
import { openingsFor, scheduleOf, weekFit, totalHours, PROJECT_IDEAS, creditEnquiry, type OpeningLike } from "@/lib/journeys-work";
import PlanActions, { restoreState } from "../PlanActions";

type Opening = OpeningLike & { url: string | null; deadline: string; stipend: string };
const AREAS = Object.keys(AREA_NAME) as (keyof typeof AREA_NAME)[];
const SAVED = "masarak.journey.university";
const HOURS = [10, 20, 40];
const WEEKS = [4, 8, 12];
const FIT_AR = { fits: "بيناسب وقتك", summer: "دوام كامل — بيناسب الصيف أكتر", ask: "الدوام مش واضح — اسأل" } as const;
const FIT_EN = { fits: "Fits your week", summer: "Full time — better for the summer", ask: "Hours unclear — ask" } as const;

export default function UniversityJourney() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const [interest, setInterest] = useState<InterestId | "">("");
  const [area, setArea] = useState<Area | "">("");
  const [hours, setHours] = useState(10);
  const [weeks, setWeeks] = useState(8);
  const [term, setTerm] = useState<"semester" | "summer">("semester");
  const [pick, setPick] = useState<number | null>(null);
  const [uni, setUni] = useState("");
  const [rows, setRows] = useState<Opening[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    const st = restoreState(SAVED, decodeState, "interest");
    if (interestById(st.interest)) setInterest(st.interest as InterestId);
    if (st.area && st.area in AREA_NAME) setArea(st.area as Area);
    if (HOURS.includes(Number(st.h))) setHours(Number(st.h));
    if (WEEKS.includes(Number(st.w))) setWeeks(Number(st.w));
    if (st.term === "summer") setTerm("summer");
    if (st.pick) setPick(Number(st.pick));
    if (st.uni) setUni(st.uni);
  }, []);

  useEffect(() => {
    let off = false;
    supabase.from("internships").select("*").then(({ data }) => {
      if (off) return;
      setRows(((data ?? []) as Record<string, any>[]).filter((r) => !isJobRow(r)).map((r) => ({
        id: r.id, title: r.title ?? "", company: r.company ?? "", sector: r.sector ?? "", region: r.region ?? "",
        duration: r.duration ?? "", remote: !!r.remote, deadline: r.deadline ?? "", url: r.url ?? null, stipend: r.stipend ?? "",
        requirements: Array.isArray(r.requirements) ? r.requirements : [], description: r.description ?? "",
        open: isOpenItem({ active: r.active, deadline: r.deadline }),
      })));
      setLoaded(true);
    }, () => setLoaded(true));
    return () => { off = true; };
  }, []);

  const query = encodeState({ interest, area, h: hours, w: weeks, term: term === "summer" ? "summer" : "", pick, uni });
  useEffect(() => { window.history.replaceState(null, "", `/start/university?${query}`); }, [query]);

  const list = useMemo(() => (interest ? openingsFor(rows, interest, area).slice(0, 6) : []), [rows, interest, area]);
  const chosen = list.find((o) => o.id === pick) ?? null;
  const major = interest ? (interestById(interest)?.ar ?? "") : "";
  const total = totalHours(hours, weeks);
  const mail = creditEnquiry({ major, university: uni || undefined, company: chosen?.company, title: chosen?.title, weeks, hoursPerWeek: hours, term });

  function track() {
    if (!chosen) return;
    try {
      const all = JSON.parse(localStorage.getItem(TRACKER_KEY) || "[]");
      const apps = Array.isArray(all) ? all : [];
      const id = `internship-${chosen.id}`;
      if (!apps.some((a: { id?: string }) => a?.id === id)) {
        apps.unshift({ id, type: "internship", institution: chosen.company, program: chosen.title, deadline: chosen.deadline, status: "drafting", notes: en ? "Ask the faculty about credit" : "اسأل الكلية عن الاحتساب", createdAt: new Date().toISOString() });
        localStorage.setItem(TRACKER_KEY, JSON.stringify(apps));
      }
      setNote(en ? "Added to your application tracker." : "انزاد عمتابعة طلباتك.");
    } catch { setNote(en ? "Could not save here." : "ما قدرنا نحفظ هون."); }
  }
  async function copyMail() {
    try { await navigator.clipboard.writeText(`${mail.subject}\n\n${mail.body}`); setNote(en ? "Message copied." : "نسخنا الرسالة."); } catch { /* blocked */ }
  }

  const label = "block text-sm font-bold text-ink-muted mb-1";
  const box = "w-full border-2 border-line rounded-xl px-3 py-2.5 bg-surface focus:border-primary focus:outline-none";
  const chip = (on: boolean) => `px-3 py-2 rounded-xl text-sm font-bold border-2 ${on ? "bg-primary text-white border-primary" : "bg-surface border-line"}`;

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-8 pb-12 px-4">
        <div className="max-w-3xl mx-auto">
          <Link href="/start?stage=university" className="text-white/80 text-sm underline">{en ? "← Stages" : "← المراحل"}</Link>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-2">{en ? "An internship that fits my week" : "تدريب بيناسب وقتي"}</h1>
          <p className="text-white/85 text-sm mt-1">{en ? "Your field, your hours, and a message to ask your faculty about credit." : "اختصاصك، ساعاتك، ورسالة جاهزة تسأل فيها كليتك عن احتساب التدريب."}</p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-4">
        <div className="bg-surface rounded-2xl p-4 shadow-sm space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className={label} htmlFor="interest">{en ? "My field" : "اختصاصي"}</label>
              <select id="interest" className={box} value={interest} onChange={(e) => { setInterest(e.target.value as InterestId); setPick(null); }}>
                <option value="">{en ? "Choose…" : "اختار…"}</option>
                {INTERESTS.map((i) => <option key={i.id} value={i.id}>{en ? i.en : i.ar}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="area">{en ? "My area" : "منطقتي"}</label>
              <select id="area" className={box} value={area} onChange={(e) => setArea(e.target.value as Area)}>
                <option value="">{en ? "Any" : "أي منطقة"}</option>
                {AREAS.map((a) => <option key={a} value={a}>{en ? AREA_NAME[a].en : AREA_NAME[a].ar}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="uni">{en ? "My university (optional)" : "جامعتي (اختياري)"}</label>
              <input id="uni" className={box} value={uni} maxLength={60} onChange={(e) => setUni(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-4 items-center text-sm">
            <span className="font-bold text-ink-muted">{en ? "When" : "إيمتى"}:</span>
            <button className={chip(term === "semester")} onClick={() => setTerm("semester")}>{en ? "During the semester" : "خلال الفصل"}</button>
            <button className={chip(term === "summer")} onClick={() => setTerm("summer")}>{en ? "Summer" : "بالصيف"}</button>
          </div>
          <div className="flex flex-wrap gap-4 items-center text-sm">
            <span className="font-bold text-ink-muted">{en ? "Hours a week" : "ساعات بالأسبوع"}:</span>
            {HOURS.map((h) => <button key={h} className={chip(hours === h)} onClick={() => setHours(h)}>{h}</button>)}
            <span className="font-bold text-ink-muted ms-2">{en ? "Weeks" : "أسابيع"}:</span>
            {WEEKS.map((w) => <button key={w} className={chip(weeks === w)} onClick={() => setWeeks(w)}>{w}</button>)}
          </div>
        </div>

        {!interest && <p className="text-sm text-ink-subtle text-center">{en ? "Start with your field." : "ابدأ باختصاصك."}</p>}

        {interest && (
          <section id="card" className="bg-surface rounded-2xl p-5 shadow-sm border-2 border-primary/30 space-y-5" aria-labelledby="card-title">
            <h2 id="card-title" className="text-xl font-extrabold text-primary">{en ? "My internship plan" : "خطّة تدريبي"}</h2>

            <div>
              <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "1. Open internships in my field" : "١. تدريبات مفتوحة باختصاصي"}</h3>
              {!loaded ? <p className="text-sm" role="status">{en ? "Loading…" : "عم نحمّل…"}</p>
                : list.length === 0 ? (
                  <p className="text-sm">{en ? "No open internship in your field with us today. We add verified ones daily. Meanwhile, a project (below) shows your work just as well." : "ما في تدريب مفتوح باختصاصك عنّا اليوم. منزيد فرص متحقّق منها كل يوم. وبهالوقت، مشروع (تحت) بيورجي شغلك متل التدريب."}</p>
                ) : (
                  <div className="space-y-2">
                    {list.map((o) => {
                      const fit = weekFit(scheduleOf(o.duration), hours, term);
                      return (
                        <label key={o.id} className={`flex gap-3 items-start rounded-xl p-3 border-2 cursor-pointer ${pick === o.id ? "border-primary bg-bg-mint/40" : "border-line"}`}>
                          <input type="radio" name="pick" checked={pick === o.id} onChange={() => setPick(o.id)} className="mt-1" />
                          <span className="text-sm">
                            <span className="block font-bold">{o.title}</span>
                            <span className="block text-xs text-ink-subtle">{o.company} · {o.remote ? (en ? "remote" : "عن بُعد") : o.region} · {o.duration || (en ? "duration not given" : "المدة مش مذكورة")}</span>
                            <span className={`block text-xs font-semibold ${fit === "fits" ? "text-emerald-700" : "text-amber-700"}`}>{en ? FIT_EN[fit] : FIT_AR[fit]}</span>
                            {o.url && <a href={o.url} target="_blank" rel="noopener noreferrer" className="text-xs underline">{en ? "Official page" : "الصفحة الرسمية"}</a>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              <Link href="/internships/hub" className="text-xs underline mt-2 inline-block">{en ? "All internships" : "كل التدريبات"}</Link>
            </div>

            <div>
              <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "2. My hours" : "٢. ساعاتي"}</h3>
              <p className="text-sm"><span className="font-bold">{hours}</span> {en ? "h/week ×" : "ساعة بالأسبوع ×"} <span className="font-bold">{weeks}</span> {en ? "weeks ≈" : "أسابيع ≈"} <span className="font-bold">{total}</span> {en ? "hours" : "ساعة"}</p>
              <p className="text-xs text-amber-700 font-semibold">{en ? "Faculties set their own minimum — the message below asks yours." : "كل كلية بتحدّد حدّها الأدنى — الرسالة تحت بتسأل كليتك."}</p>
            </div>

            <div>
              <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "3. Or a project that shows my work" : "٣. أو مشروع بيورجي شغلي"}</h3>
              <ul className="list-disc ps-5 text-sm space-y-1">{PROJECT_IDEAS[interest].map((p) => <li key={p.ar}>{en ? p.en : p.ar}</li>)}</ul>
            </div>

            <div>
              <h3 className="font-extrabold text-sm text-primary mb-2">{en ? "4. Ask my faculty about credit" : "٤. إسأل كليتي عن الاحتساب"}</h3>
              <pre data-testid="credit-mail" className="whitespace-pre-wrap text-sm bg-bg-soft rounded-xl p-3 font-sans" dir="rtl">{mail.subject}{"\n\n"}{mail.body}</pre>
              <div className="flex flex-wrap gap-2 mt-2 print:hidden">
                <button onClick={copyMail} className="px-3 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Copy message" : "انسخ الرسالة"}</button>
                <a href={`mailto:?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`} className="px-3 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Open in email" : "افتحها بالإيميل"}</a>
                {chosen && <button onClick={track} className="px-3 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Add to my tracker" : "زيدها عمتابعة طلباتي"}</button>}
                {note && <span role="status" className="text-sm text-ink-subtle self-center">{note}</span>}
              </div>
            </div>

            <PlanActions storageKey={SAVED} query={query} en={en} shareTitle={en ? "My internship plan" : "خطّة تدريبي"} />
          </section>
        )}
      </div>
    </main>
  );
}
