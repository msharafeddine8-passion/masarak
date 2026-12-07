"use client";
// Vocational journey: "I hold this certificate in this specialty" → continue
// studying (next certificate, tracks, nearby institutes) or start working
// (open openings in the field, salary estimate, CV and interview, questions for
// an employer). Choices live in the URL; facts we lack are questions to ask.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { fetchInstitutes, fetchTracks } from "@/lib/entities";
import { isOpenItem } from "@/lib/deadline";
import { isJobRow } from "@/lib/opportunities";
import { correctionMailto } from "@/lib/contact";
import { nextOptions, durationLabel, CERT_NAME, VERIFY_WITH, type Certificate } from "@/lib/vocational-pathways";
import { AREA_NAME, encodeState, decodeState, type Area } from "@/lib/journeys";
import { interestForSector, tracksAt, institutesForSector, vocationalQuestions, openingsFor, JOB_STEPS, type OpeningLike } from "@/lib/journeys-work";
import PlanActions, { restoreState } from "../PlanActions";

type Track = { id: string; level: string; sector: string; name: string; salaryLB?: string };
type Institute = { id: number; name: string; region: string; specialties: string[] };
type Opening = OpeningLike & { job: boolean; url: string | null; deadline: string };

const CERTS: Certificate[] = ["BP", "BT", "BAC", "TS"];
const AREAS = Object.keys(AREA_NAME) as (keyof typeof AREA_NAME)[];
const SAVED = "masarak.journey.vocational";
const PROX_AR = { near: "قريب منك", maybe: "قد يكون قريباً — تأكّد", far: "بعيد عن منطقتك" } as const;

export default function VocationalJourney() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const [cert, setCert] = useState<Certificate | "">("");
  const [sector, setSector] = useState("");
  const [area, setArea] = useState<Area | "">("");
  const [goal, setGoal] = useState<"continue" | "work">("continue");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [openings, setOpenings] = useState<Opening[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const st = restoreState(SAVED, decodeState, "cert");
    if (CERTS.includes(st.cert as Certificate)) setCert(st.cert as Certificate);
    if (st.sector) setSector(st.sector);
    if (st.area && st.area in AREA_NAME) setArea(st.area as Area);
    if (st.goal === "work") setGoal("work");
  }, []);

  useEffect(() => {
    let off = false;
    Promise.all([fetchTracks(), fetchInstitutes(), supabase.from("internships").select("*")]).then(([tr, inst, op]) => {
      if (off) return;
      setTracks(tr as Track[]);
      setInstitutes(inst as Institute[]);
      setOpenings(((op.data ?? []) as Record<string, any>[]).map((r) => ({
        id: r.id, title: r.title ?? "", company: r.company ?? "", sector: r.sector ?? "", region: r.region ?? "",
        duration: r.duration ?? "", remote: !!r.remote, deadline: r.deadline ?? "", url: r.url ?? null,
        requirements: Array.isArray(r.requirements) ? r.requirements : [], description: r.description ?? "",
        open: isOpenItem({ active: r.active, deadline: r.deadline }), job: isJobRow(r),
      })));
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { off = true; };
  }, []);

  const query = encodeState({ cert, sector, area, goal: goal === "work" ? "work" : "" });
  useEffect(() => { window.history.replaceState(null, "", query ? `/start/vocational?${query}` : "/start/vocational"); }, [query]);

  const sectors = useMemo(() => Array.from(new Set(tracks.map((t) => t.sector))).sort(), [tracks]);
  const next = cert ? nextOptions(cert) : [];
  const interest = sector ? interestForSector(sector) : null;
  const near = useMemo(() => (area && sector ? institutesForSector(institutes, area, sector).slice(0, 4) : []), [institutes, area, sector]);
  const fieldOpenings = useMemo(() => openingsFor(openings, interest, area), [openings, interest, area]);
  const myTrack = tracks.find((t) => t.sector === sector && t.level === (cert === "BP" || cert === "BAC" ? "BT" : cert)) ?? tracks.find((t) => t.sector === sector);
  const ready = cert && sector && area;

  const label = "block text-sm font-bold text-ink-muted mb-1";
  const box = "w-full border-2 border-line rounded-xl px-3 py-2.5 bg-surface focus:border-primary focus:outline-none";

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-8 pb-12 px-4">
        <div className="max-w-3xl mx-auto">
          <Link href="/start?stage=vocational" className="text-white/80 text-sm underline">{en ? "← Stages" : "← المراحل"}</Link>
          <h1 className="text-2xl md:text-3xl font-extrabold mt-2">{en ? "After my certificate: continue or work?" : "بعد شهادتي: كمّل أو إشتغل؟"}</h1>
          <p className="text-white/85 text-sm mt-1">{en ? "Tell us what you hold and where you live. You leave with a plan to save or share." : "قلّنا شو معك ووين ساكن. بتطلع بخطة بتحفظها أو بتشاركها."}</p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 -mt-6 space-y-4">
        <div className="bg-surface rounded-2xl p-4 shadow-sm grid sm:grid-cols-3 gap-3">
          <div>
            <label className={label} htmlFor="cert">{en ? "My certificate" : "شهادتي"}</label>
            <select id="cert" className={box} value={cert} onChange={(e) => setCert(e.target.value as Certificate)}>
              <option value="">{en ? "Choose…" : "اختار…"}</option>
              {CERTS.map((c) => <option key={c} value={c}>{CERT_NAME[c]}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="sector">{en ? "My specialty" : "اختصاصي"}</label>
            <select id="sector" className={box} value={sector} onChange={(e) => setSector(e.target.value)}>
              <option value="">{loaded ? (en ? "Choose…" : "اختار…") : (en ? "Loading…" : "عم نحمّل…")}</option>
              {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="area">{en ? "My area" : "منطقتي"}</label>
            <select id="area" className={box} value={area} onChange={(e) => setArea(e.target.value as Area)}>
              <option value="">{en ? "Choose…" : "اختار…"}</option>
              {AREAS.map((a) => <option key={a} value={a}>{en ? AREA_NAME[a].en : AREA_NAME[a].ar}</option>)}
            </select>
          </div>
        </div>

        {!ready && <p className="text-sm text-ink-subtle text-center">{en ? "Fill the three choices." : "عبّي الخيارات التلاتة."}</p>}

        {ready && (
          <>
            <div role="tablist" className="flex gap-2">
              {(["continue", "work"] as const).map((g) => (
                <button key={g} role="tab" aria-selected={goal === g} data-goal={g} onClick={() => setGoal(g)}
                  className={`flex-1 rounded-xl px-4 py-3 font-extrabold text-sm border-2 ${goal === g ? "bg-primary text-white border-primary" : "bg-surface border-line text-ink"}`}>
                  {g === "continue" ? (en ? "📚 Continue studying" : "📚 كمّل دراسة") : (en ? "🧰 Start working" : "🧰 إبدأ شغل")}
                </button>
              ))}
            </div>

            <section id="card" className="bg-surface rounded-2xl p-5 shadow-sm border-2 border-primary/30" aria-labelledby="card-title">
              <h2 id="card-title" className="text-xl font-extrabold text-primary mb-1">
                {goal === "continue" ? (en ? "My plan to continue" : "خطّتي لكمّل") : (en ? "My plan to start working" : "خطّتي لإبدأ شغل")}
              </h2>
              <p className="text-xs text-ink-subtle mb-4">{CERT_NAME[cert as Certificate]} · {sector} · {en ? AREA_NAME[area as keyof typeof AREA_NAME].en : AREA_NAME[area as keyof typeof AREA_NAME].ar}</p>

              {goal === "continue" ? (
                <div className="space-y-4">
                  <Block title={en ? "1. The next certificate" : "١. الشهادة الجاية"}>
                    {next.length === 0 ? (
                      <p className="text-sm">{en ? `We do not hold a next step for this certificate. Ask ${VERIFY_WITH}.` : `ما عنّا خطوة جاية مسجّلة لهالشهادة. اسأل ${VERIFY_WITH}.`}</p>
                    ) : next.map((o) => {
                      const tr = tracksAt(tracks, o.step.target, sector);
                      return (
                        <div key={o.step.target} className="rounded-xl bg-bg-soft p-3 mb-2">
                          <div className="font-bold">{o.step.targetName}</div>
                          <div className="text-sm">{durationLabel(o.step)}</div>
                          <ul className="list-disc ps-5 text-xs text-ink-muted mt-1">{o.step.conditions.map((c) => <li key={c}>{c}</li>)}</ul>
                          {tr.length > 0 && (
                            <div className="text-sm mt-2">{en ? "In your specialty: " : "باختصاصك: "}
                              {tr.map((t, i) => <span key={t.id}>{i > 0 && "، "}<Link className="underline font-semibold" href={`/vocational/${t.id}`}>{t.name}</Link></span>)}
                            </div>
                          )}
                          {tr.length === 0 && <div className="text-xs text-amber-700 font-semibold mt-2">{en ? "No track in this specialty in our list — ask the institute." : "ما في مسار بهالاختصاص بقائمتنا — اسأل المعهد."}</div>}
                          <div className="text-[11px] text-ink-subtle mt-1">{en ? "Source" : "المصدر"}: {o.step.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="underline me-2">{s.title}</a>)}</div>
                        </div>
                      );
                    })}
                    {(cert === "TS" || cert === "BT") && (
                      <p className="text-sm mt-1">{en ? "Thinking of university? Each university decides how it counts a technical certificate: " : "بتفكّر بالجامعة؟ كل جامعة بتقرّر كيف بتحسب الشهادة الفنية: "}
                        <Link href="/tools/bac-equivalence" className="underline font-semibold">{en ? "equivalence" : "المعادلة"}</Link>{en ? ", then ask the admissions office." : "، وبعدين اسأل مكتب القبول."}
                      </p>
                    )}
                  </Block>
                  <Block title={en ? "2. Institutes near you" : "٢. معاهد قريبة منك"}>
                    {near.length === 0 ? <p className="text-sm text-ink-subtle">{en ? "No institutes in our list yet." : "ما في معاهد بقائمتنا بعد."}</p> : (
                      <ul className="space-y-1 text-sm">
                        {near.map(({ inst, teaches, proximity }) => (
                          <li key={inst.id}>
                            <Link href={`/vocational/institute/${inst.id}`} className="underline font-semibold">{inst.name}</Link>
                            <span className="text-xs text-ink-subtle"> · {PROX_AR[proximity]}</span>
                            {!teaches && <span className="text-xs text-amber-700 font-semibold"> · {en ? "specialty not in its list — ask" : "الاختصاص مش بقائمته — اسأل"}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Block>
                  <Block title={en ? "3. Ask the institute" : "٣. إسأل المعهد"}><Questions items={vocationalQuestions("continue")} en={en} /></Block>
                </div>
              ) : (
                <div className="space-y-4">
                  <Block title={en ? "1. Openings in your field" : "١. فرص مفتوحة باختصاصك"}>
                    {!loaded ? <p className="text-sm" role="status">{en ? "Loading…" : "عم نحمّل…"}</p>
                      : fieldOpenings.length === 0 ? (
                        <p className="text-sm">{en ? "No open opening in your field with us today. We add verified ones daily — check " : "ما في فرصة مفتوحة باختصاصك عنّا اليوم. منزيد فرص متحقّق منها كل يوم — شوف "}
                          <Link href="/jobs" className="underline font-semibold">{en ? "jobs" : "الوظائف"}</Link>{" · "}
                          <Link href="/internships/hub" className="underline font-semibold">{en ? "internships" : "التدريبات"}</Link>.
                          {en ? " Meanwhile, ask the institute which companies take its graduates." : " وبهالوقت، اسأل معهدك أي شركات بتاخد خرّيجينه."}
                        </p>
                      ) : (
                        <ul className="space-y-1 text-sm">
                          {fieldOpenings.slice(0, 5).map((o) => (
                            <li key={o.id}>{o.job ? "💼" : "🎓"} <span className="font-semibold">{o.title}</span> — {o.company}{o.url && <> · <a href={o.url} target="_blank" rel="noopener noreferrer" className="underline">{en ? "official page" : "الصفحة الرسمية"}</a></>}</li>
                          ))}
                        </ul>
                      )}
                  </Block>
                  {myTrack?.salaryLB && (
                    <Block title={en ? "2. What it may pay" : "٢. قدّيش ممكن يعطي"}>
                      <p className="text-sm"><span className="font-bold">{myTrack.salaryLB}</span> {en ? "a month in Lebanon" : "بالشهر بلبنان"}</p>
                      <p className="text-[11px] text-ink-subtle">{en ? "Masarak estimate, no named survey yet — ask the employer." : "تقدير من مسارك، مش من مسح منشور — تأكّد من صاحب الشغل."}{" "}
                        <a className="underline" href={correctionMailto(myTrack.name, en ? "salary" : "المعاش", "/start/vocational")}>{en ? "Report a wrong figure" : "بلّغ عن معلومة خاطئة"}</a></p>
                    </Block>
                  )}
                  <Block title={en ? "3. Get ready" : "٣. حضّر حالك"}>
                    <ol className="list-decimal ps-5 text-sm space-y-1">
                      {JOB_STEPS.map((s) => <li key={s.id}><Link href={s.href} className="underline font-semibold">{en ? s.en : s.ar}</Link></li>)}
                    </ol>
                  </Block>
                  <Block title={en ? "4. Ask the employer" : "٤. إسأل صاحب الشغل"}><Questions items={vocationalQuestions("work")} en={en} /></Block>
                </div>
              )}

              <p className="text-[11px] text-ink-subtle mt-4 leading-5">
                {en ? "This plan gathers information; it is not an admission or a job offer." : "هالخطة بتجمع معلومات، مش قبول ولا عرض شغل."}
              </p>
              <PlanActions storageKey={SAVED} query={query} en={en} shareTitle={en ? "My plan after my certificate" : "خطّتي بعد شهادتي"} />
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><h3 className="font-extrabold text-sm text-primary mb-2">{title}</h3>{children}</div>;
}

function Questions({ items, en }: { items: { ar: string; en: string }[]; en: boolean }) {
  return <ul className="list-disc ps-5 space-y-1 text-sm">{items.map((q) => <li key={q.ar}>{en ? q.en : q.ar}</li>)}</ul>;
}
