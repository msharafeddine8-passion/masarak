"use client";
// "بأي مرحلة إنت؟" → "شو بدك تعمل اليوم؟"
// The stage is kept in the URL (?stage=) so Back returns to the same choice,
// and remembered on this device only. Direct browsing stays one tap away.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { STAGES, stageById, type StageId } from "@/lib/journeys";

const KEY = "masarak.stage";

export default function StartPage() {
  const { dir, locale } = useI18n();
  const en = locale === "en";
  const [stage, setStage] = useState<StageId | null>(null);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("stage");
    const saved = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
    const s = stageById(fromUrl) ?? stageById(saved);
    if (s) setStage(s.id);
  }, []);

  function choose(id: StageId | null) {
    setStage(id);
    try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private mode */ }
    const url = id ? `/start?stage=${id}` : "/start";
    window.history.replaceState(null, "", url);
  }

  const current = stageById(stage);

  return (
    <main className="min-h-screen bg-bg pb-24" dir={dir}>
      <section className="bg-gradient-hero text-white pt-10 pb-14 px-4">
        <div className="max-w-xl mx-auto">
          <h1 className="text-3xl md:text-4xl font-extrabold mb-2">{en ? "Which stage are you at?" : "بأي مرحلة إنت؟"}</h1>
          <p className="text-white/85 text-sm">
            {en ? "Pick your stage, then what you want to do today. You get one clear next step." : "اختار مرحلتك، بعدين شو بدك تعمل اليوم. بتطلع بخطوة وحدة واضحة."}
          </p>
        </div>
      </section>

      <div className="max-w-xl mx-auto px-4 -mt-8 space-y-4">
        <div role="radiogroup" aria-label={en ? "Your stage" : "مرحلتك"} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {STAGES.map((s) => {
            const on = s.id === stage;
            return (
              <button
                key={s.id}
                role="radio"
                aria-checked={on}
                onClick={() => choose(on ? null : s.id)}
                data-stage={s.id}
                className={`text-start bg-surface rounded-2xl p-4 border-2 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${on ? "border-primary" : "border-line hover:border-primary/50"}`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden="true">{s.emoji}</span>
                  <div>
                    <div className="font-extrabold text-primary">{en ? s.en : s.ar}</div>
                    <div className="text-xs text-ink-subtle">{en ? s.hintEn : s.hintAr}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {current && (
          <section aria-live="polite" className="bg-surface rounded-2xl p-5 shadow-sm border border-line">
            <h2 className="text-xl font-extrabold text-primary mb-3">{en ? "What do you want to do today?" : "شو بدك تعمل اليوم؟"}</h2>
            <ul className="space-y-2">
              {current.actions.map((a, i) => (
                <li key={a.id}>
                  <Link
                    href={a.href}
                    data-action={a.id}
                    className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 font-bold text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${i === 0 ? "bg-primary text-white" : "bg-bg-soft text-ink hover:bg-bg-mint"}`}
                  >
                    <span>{en ? a.en : a.ar}</span>
                    <span aria-hidden="true">{dir === "rtl" ? "←" : "→"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="text-center text-sm text-ink-subtle">
          {en ? "Prefer to look around?" : "بتفضّل تتصفّح لحالك؟"}{" "}
          <Link href="/universities" className="underline font-semibold">{en ? "Universities" : "الجامعات"}</Link>{" · "}
          <Link href="/majors" className="underline font-semibold">{en ? "Majors" : "التخصصات"}</Link>{" · "}
          <Link href="/vocational" className="underline font-semibold">{en ? "Vocational" : "المهني"}</Link>{" · "}
          <Link href="/scholarships" className="underline font-semibold">{en ? "Scholarships" : "المنح"}</Link>
        </p>
      </div>
    </main>
  );
}
