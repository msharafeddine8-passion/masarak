"use client";
// Grade 9 journey: compare one secondary school and one vocational institute,
// by interest and region, and leave with a card of two options + visit questions.
// The choices live in the URL, so Back from a detail page returns to the same
// comparison and a shared link opens the same card. Facts we do not hold are
// shown as questions to ask, never as guesses.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { fetchInstitutes, fetchTracks } from "@/lib/entities";
import { correctionMailto } from "@/lib/contact";
import { nextOptions, CERT_NAME, VERIFY_WITH } from "@/lib/vocational-pathways";
import {
  AREA_NAME, INTERESTS, interestById, secondaryOptions, instituteOptions, proximity,
  monthlyTravel, visitQuestions, instituteTeaches, encodeState, decodeState, type Area, type InterestId,
} from "@/lib/journeys";

type School = { id: number; name: string; region: string; area?: string; type: string; lang?: string; feesMin: number | null; feesMax: number | null; website?: string };
type Institute = { id: number; name: string; region: string; type: string; specialties: string[]; website?: string };
type Track = { id: string; level: string; sector: string; subjects?: string[]; name: string };

const AREAS = Object.keys(AREA_NAME) as (keyof typeof AREA_NAME)[];
const SAVED = "masarak.journey.grade9";
const PROX_AR = { near: "قريب منك", maybe: "قد يكون قريباً — تأكّد", far: "بعيد عن منطقتك" } as const;

export default function Grade9Journey() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const [area, setArea] = useState<Area | "">("");
  const [interest, setInterest] = useState<InterestId | "">("");
  const [schoolId, setSchoolId] = useState<number | null>(null);
  const [instId, setInstId] = useState<number | null>(null);
  const [fareS, setFareS] = useState<string>("");
  const [fareI, setFareI] = useState<string>("");
  const [schools, setSchools] = useState<School[]>([]);
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState("");

  // Restore from the link (Back, shared card) or from this device.
  useEffect(() => {
    let st = decodeState(window.location.search);
    if (!st.area) { try { st = decodeState(localStorage.getItem(SAVED) || ""); } catch { /* ignore */ } }
    if (st.area && st.area in AREA_NAME) setArea(st.area as Area);
    if (interestById(st.interest)) setInterest(st.interest as InterestId);
    if (st.school) setSchoolId(Number(st.school));
    if (st.inst) setInstId(Number(st.inst));
    if (st.fs) setFareS(st.fs);
    if (st.fi) setFareI(st.fi);
  }, []);

  useEffect(() => {
    let off = false;
    Promise.all([
      supabase
        .from("schools")
        .select("id,name,governorate,city_or_area,region,type,lang,teaching_languages,fees_min,fees_max,website")
        .eq("country_code", "LB").eq("is_active", true).limit(400),
      fetchInstitutes(),
      fetchTracks(),
    ]).then(([s, inst, tr]) => {
      if (off) return;
      const rows = (s.data ?? []) as Record<string, any>[];
      setSchools(rows.map((r) => ({
        id: r.id, name: r.name,
        region: [r.governorate, r.city_or_area, r.region].filter(Boolean).join(" "),
        type: r.type ?? "", lang: Array.isArray(r.teaching_languages) && r.teaching_languages.length ? r.teaching_languages.join(" / ") : r.lang ?? undefined,
        feesMin: r.fees_min ?? null, feesMax: r.fees_max ?? null, website: r.website ?? undefined,
      })));
      setInstitutes(inst as Institute[]);
      setTracks(tr as Track[]);
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { off = true; };
  }, []);

  // Keep the URL in step with the choices (replace, so Back leaves the journey in one step).
  useEffect(() => {
    const q = encodeState({ area, interest, school: schoolId, inst: instId, fs: fareS, fi: fareI });
    window.history.replaceState(null, "", q ? `/start/grade-9?${q}` : "/start/grade-9");
  }, [area, interest, schoolId, instId, fareS, fareI]);

  const schoolList = useMemo(() => (area ? secondaryOptions(schools, area).slice(0, 6) : []), [schools, area]);
  const instList = useMemo(() => (area ? instituteOptions(institutes, area, interest || null).slice(0, 6) : []), [institutes, area, interest]);
  const school = schools.find((s) => s.id === schoolId) ?? null;
  const inst = institutes.find((i) => i.id === instId) ?? null;
  const btTracks = useMemo(() => {
    const re = interest ? interestById(interest)?.sector : null;
    return tracks.filter((t) => t.level === "BT" && (!re || re.test(t.sector)));
  }, [tracks, interest]);
  // Subjects come from the chosen institute, never from the student's interest
  // alone: the Tripoli institute teaches CNC/building, not computing.
  const instTeaches = inst ? instituteTeaches(inst, interest || null) : true;
  const afterBT = nextOptions("BT");
  const afterBAC = nextOptions("BAC");

  function save() {
    const q = encodeState({ area, interest, school: schoolId, inst: instId, fs: fareS, fi: fareI });
    try { localStorage.setItem(SAVED, q); setNote(en ? "Saved on this device." : "انحفظت على هالجهاز."); } catch { setNote(en ? "Could not save here." : "ما قدرنا نحفظ هون."); }
  }
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: en ? "My two options after grade 9" : "خياراتي بعد التاسع", url });
      else { await navigator.clipboard.writeText(url); setNote(en ? "Link copied." : "نسخنا الرابط."); }
    } catch { /* cancelled */ }
  }

  const label = "block text-sm font-bold text-ink-muted mb-1";
  const box = "w-full border-2 border-line rounded-xl px-3 py-2.5 bg-surface focus:border-primary focus:outline-none";

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-8 pb-12 px-4">
        <div className="max-w-3xl mx-auto">
          <Link href="/start?stage=grade9" className="text-white/80 text-sm underline">{en ? "← Stages" : "← المراحل"}</Link>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-2">{en ? "After grade 9: secondary school or institute?" : "بعد التاسع: ثانوية أو معهد؟"}</h1>
          <p className="text-white/85 text-sm mt-1">{en ? "Pick your area and interest, choose one of each, and take the card to your visit." : "اختار منطقتك واهتمامك، نقّي وحدة من كل نوع، وخود البطاقة معك عالزيارة."}</p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-4">
        <div className="bg-surface rounded-2xl p-4 shadow-sm grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label} htmlFor="area">{en ? "Your area" : "منطقتك"}</label>
            <select id="area" className={box} value={area} onChange={(e) => { setArea(e.target.value as Area); setSchoolId(null); setInstId(null); }}>
              <option value="">{en ? "Choose…" : "اختار…"}</option>
              {AREAS.map((a) => <option key={a} value={a}>{en ? AREA_NAME[a].en : AREA_NAME[a].ar}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="interest">{en ? "What interests you" : "شو بيهمّك"}</label>
            <select id="interest" className={box} value={interest} onChange={(e) => { setInterest(e.target.value as InterestId); setInstId(null); }}>
              <option value="">{en ? "Not sure yet" : "بعدني مش متأكد"}</option>
              {INTERESTS.map((i) => <option key={i.id} value={i.id}>{en ? i.en : i.ar}</option>)}
            </select>
          </div>
        </div>

        {!area && <p className="text-sm text-ink-subtle text-center">{en ? "Start with your area." : "ابدأ بمنطقتك."}</p>}
        {area && !loaded && <p className="text-sm text-ink-subtle text-center" role="status">{en ? "Loading…" : "عم نحمّل…"}</p>}

        {area && loaded && (
          <div className="grid md:grid-cols-2 gap-4">
            <Picker
              title={en ? "1. A secondary school" : "١. ثانوية (تعليم عام)"}
              empty={en ? "No schools in our list for this area yet." : "ما في مدارس بقائمتنا لهالمنطقة بعد."}
              items={schoolList.map((s) => ({ id: s.id, name: s.name, sub: `${s.type} · ${PROX_AR[proximity(area as Area, s.region)]}` }))}
              value={schoolId} onChange={setSchoolId} name="school"
            />
            <Picker
              title={en ? "2. A vocational institute" : "٢. معهد مهني (BT)"}
              empty={en ? "No institutes in our list yet." : "ما في معاهد بقائمتنا بعد."}
              items={instList.map((i) => ({ id: i.id, name: i.name, sub: `${i.specialties.slice(0, 3).join("، ")} · ${PROX_AR[proximity(area as Area, i.region)]}` }))}
              value={instId} onChange={setInstId} name="inst"
            />
          </div>
        )}

        {school && inst && (
          <section id="card" className="bg-surface rounded-2xl p-5 shadow-sm border-2 border-primary/30 print:shadow-none" aria-labelledby="card-title">
            <h2 id="card-title" className="text-xl font-extrabold text-primary mb-4">{en ? "My two options" : "خياريّ بعد التاسع"}</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-separate border-spacing-y-1">
                <thead>
                  <tr className="text-ink-subtle text-xs">
                    <th className="text-start font-semibold w-28"></th>
                    <th className="text-start font-bold text-primary">
                      <Link href={`/schools/${school.id}`} className="underline">{school.name}</Link>
                    </th>
                    <th className="text-start font-bold text-primary">
                      <Link href={`/vocational/institute/${inst.id}`} className="underline">{inst.name}</Link>
                    </th>
                  </tr>
                </thead>
                <tbody className="align-top">
                  <Row k={en ? "Path" : "المسار"} a={en ? "General secondary → official Bac" : "ثانوي عام ← الشهادة الثانوية الرسمية"} b={en ? "Technical Baccalaureate (BT), 3 years" : "بكالوريا تقنية (BT)، ٣ سنين حسب مرجع ETF"} />
                  <Row k={en ? "What you study" : "شو بتدرس"}
                    a={en ? "Languages, maths, sciences, social studies; you pick a branch in year 2." : "لغات، رياضيات، علوم واجتماعيات؛ بالسنة التانية بتختار فرع."}
                    b={
                      <>
                        {(en ? "Specialties listed: " : "الاختصاصات عنّا: ") + inst.specialties.join("، ")}
                        {instTeaches && interest && btTracks.length > 0 && (
                          <span className="block text-xs text-ink-subtle mt-1">{btTracks.slice(0, 1).map((t) => `${t.name}: ${(t.subjects ?? []).slice(0, 3).join("، ")}`).join("")}</span>
                        )}
                        {!instTeaches && (
                          <span className="block text-xs text-amber-700 font-semibold mt-1">
                            {en ? "Your interest is not in this institute's list with us — ask whether they teach it." : "اهتمامك مش بقائمة هالمعهد عنّا — اسأل إذا بيعلّموه."}
                          </span>
                        )}
                      </>
                    } />
                  <Row k={en ? "Workshop time" : "وقت المشغل"} a={en ? "Not part of general secondary" : "مش جزء من الثانوي العام"} b={<Ask en={en} />} />
                  <Row k={en ? "Teaching language" : "لغة التدريس"} a={school.lang ?? <Ask en={en} />} b={<Ask en={en} />} />
                  <Row k={en ? "A school day" : "نهار دراسي"} a={<Ask en={en} />} b={<Ask en={en} />} />
                  <Row k={en ? "Fees (estimate)" : "الرسوم (تقديرية)"}
                    a={school.feesMin == null ? <Ask en={en} />
                      : school.feesMin === 0 && !school.feesMax ? (en ? "Listed as $0 — ask about registration fees" : "مسجّلة عنّا $0 — اسأل عن رسوم التسجيل")
                      : `$${school.feesMin.toLocaleString("en-US")}${school.feesMax ? `–${school.feesMax.toLocaleString("en-US")}` : ""} ${en ? "/ year" : "بالسنة"}`}
                    b={<Ask en={en} />} />
                  <Row k={en ? "Travel / month" : "كلفة الطريق بالشهر"}
                    a={<Fare v={fareS} set={setFareS} en={en} id="fs" />}
                    b={<Fare v={fareI} set={setFareI} en={en} id="fi" />} />
                  <Row k={en ? "What comes next" : "بعدها شو فيك تكمّل"}
                    a={afterBAC.map((o) => o.step.targetName).concat(en ? ["University"] : ["الجامعة"]).join(" · ")}
                    b={afterBT.map((o) => `${o.step.targetName} ← ${CERT_NAME.LT}`).join(" · ") + (en ? " · or work" : " · أو الشغل")} />
                  <Row k={en ? "Who to ask" : "مين بتسأل"} a={en ? "The school's administration" : "إدارة المدرسة"} b={en ? `The institute, or ${VERIFY_WITH}` : `المعهد، أو ${VERIFY_WITH}`} />
                </tbody>
              </table>
            </div>

            <div className="grid md:grid-cols-2 gap-4 mt-5">
              <Questions title={en ? "Ask the school" : "إسأل المدرسة"} items={visitQuestions("school")} en={en} />
              <Questions title={en ? "Ask the institute" : "إسأل المعهد"} items={visitQuestions("institute")} en={en} />
            </div>

            <p className="text-[11px] text-ink-subtle mt-4 leading-5">
              {en
                ? "This card compares information, it is not an admission decision. Conditions for this year are set by the institution and the Directorate of Vocational and Technical Education."
                : "هالبطاقة مقارنة معلومات، مش قرار قبول. شروط هالسنة بتحدّدها المؤسسة والمديرية العامة للتعليم المهني والتقني."}{" "}
              <a className="underline" href={correctionMailto(`${school.name} / ${inst.name}`, en ? "grade 9 comparison" : "مقارنة التاسع", "/start/grade-9")}>{en ? "Report a wrong figure" : "بلّغ عن معلومة خاطئة"}</a>
            </p>

            <div className="flex flex-wrap gap-2 mt-4 print:hidden">
              <button onClick={save} className="px-4 py-2 rounded-xl bg-primary text-white font-bold text-sm">{en ? "Save" : "احفظ"}</button>
              <button onClick={share} className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Share" : "شارك"}</button>
              <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-bg-soft font-bold text-sm">{en ? "Print" : "اطبع"}</button>
              {note && <span role="status" className="text-sm text-ink-subtle self-center">{note}</span>}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function Picker({ title, items, value, onChange, name, empty }: { title: string; items: { id: number; name: string; sub: string }[]; value: number | null; onChange: (id: number) => void; name: string; empty: string }) {
  return (
    <fieldset className="bg-surface rounded-2xl p-4 shadow-sm">
      <legend className="font-extrabold text-primary mb-2">{title}</legend>
      {items.length === 0 && <p className="text-sm text-ink-subtle">{empty}</p>}
      <div className="space-y-2">
        {items.map((it) => (
          <label key={it.id} className={`flex gap-3 items-start rounded-xl p-3 border-2 cursor-pointer ${value === it.id ? "border-primary bg-bg-mint/40" : "border-line"}`}>
            <input type="radio" name={name} checked={value === it.id} onChange={() => onChange(it.id)} className="mt-1" />
            <span><span className="block font-bold text-sm">{it.name}</span><span className="block text-xs text-ink-subtle">{it.sub}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Row({ k, a, b }: { k: string; a: React.ReactNode; b: React.ReactNode }) {
  return (
    <tr>
      <th scope="row" className="text-start text-xs text-ink-subtle font-semibold pe-2 py-1.5">{k}</th>
      <td className="bg-bg-soft rounded-s-lg px-3 py-1.5">{a}</td>
      <td className="bg-bg-soft rounded-e-lg px-3 py-1.5">{b}</td>
    </tr>
  );
}

function Ask({ en }: { en: boolean }) {
  return <span className="text-amber-700 font-semibold">{en ? "Ask on your visit" : "اسأل بالزيارة"}</span>;
}

function Fare({ v, set, en, id }: { v: string; set: (s: string) => void; en: boolean; id: string }) {
  const m = monthlyTravel(Number(v));
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <label htmlFor={id} className="sr-only">{en ? "Fare per day ($)" : "أجرة الطريق باليوم ($)"}</label>
      <input id={id} inputMode="decimal" value={v} onChange={(e) => set(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={en ? "$ per day" : "$ باليوم"} className="w-20 border border-line rounded-lg px-2 py-1 bg-surface" />
      {m != null && <span className="font-bold">≈ ${m} {en ? "/ month" : "بالشهر"}</span>}
    </span>
  );
}

function Questions({ title, items, en }: { title: string; items: { ar: string; en: string }[]; en: boolean }) {
  return (
    <div>
      <h3 className="font-bold text-sm text-primary mb-2">{title}</h3>
      <ul className="list-disc ps-5 space-y-1 text-sm">
        {items.map((q) => <li key={q.ar}>{en ? q.en : q.ar}</li>)}
      </ul>
    </div>
  );
}
