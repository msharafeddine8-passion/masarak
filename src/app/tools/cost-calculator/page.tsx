"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

// Tuition in the DB is a band (tuition_min–tuition_max). Showing only the
// minimum made every school look cheaper than it is, so presets carry both
// ends and the totals are shown as a range. A missing figure is shown as
// "not available" — never as $0.
type Preset = { name: string; short: string; min: number | null; max: number | null };

const L = {
  ar: {
    missing: "القسط غير متوفر",
    missingHint: "ما عنا رقم موثوق لقسط هالجامعة. اسأل مكتب القبول، أو اكتب القسط يدويًا.",
    from: "من",
    to: "إلى",
    tuitionMin: "القسط السنوي — الحدّ الأدنى ($)",
    tuitionMax: "القسط السنوي — الحدّ الأعلى ($)",
    rangeNote: "القسط يختلف حسب الاختصاص وعدد الأرصدة؛ لهيك منعرض مجال من الأدنى للأعلى.",
    selected: "الجامعة المختارة:",
  },
  en: {
    missing: "Tuition not available",
    missingHint: "We have no reliable tuition figure for this university. Ask its admissions office, or type the tuition manually.",
    from: "from",
    to: "to",
    tuitionMin: "Yearly tuition — minimum ($)",
    tuitionMax: "Yearly tuition — maximum ($)",
    rangeNote: "Tuition varies by major and credit load, so we show a range from minimum to maximum.",
    selected: "Selected university:",
  },
} as const;

function money(n: number) {
  return "$" + Math.round(n).toLocaleString("en-US");
}
function moneyRange(a: number, b: number) {
  return Math.round(a) === Math.round(b) ? money(a) : `${money(a)} – ${money(b)}`;
}

export default function CostCalculatorPage() {
  const { t, dir, locale } = useI18n();
  const l = L[locale === "en" ? "en" : "ar"];
  const [presets, setPresets] = useState<Preset[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(true);
  const [tuitionMin, setTuitionMin] = useState(4000);
  const [tuitionMax, setTuitionMax] = useState(8000);
  const [selected, setSelected] = useState<Preset | null>(null);

  useEffect(() => {
    supabase
      .from("universities")
      .select("name, short, tuition_min, tuition_max")
      .order("name")
      .then(({ data }) => {
        if (data && data.length > 0) {
          setPresets(
            data.map((u) => ({
              name: u.name,
              short: u.short || u.name,
              min: u.tuition_min ?? u.tuition_max ?? null,
              max: u.tuition_max ?? u.tuition_min ?? null,
            }))
          );
        }
        setPresetsLoading(false);
      });
  }, []);
  const [years, setYears] = useState(4);
  const [books, setBooks] = useState(500);
  const [transport, setTransport] = useState(100);
  const [living, setLiving] = useState(0);
  const [scholarshipPercent, setScholarshipPercent] = useState(0);

  const totals = useMemo(() => {
    const calc = (tuition: number) => {
      const annualGross = tuition + books + transport * 12 + living * 12;
      const totalGross = annualGross * years;
      const scholarshipDiscount = (tuition * years * scholarshipPercent) / 100;
      const totalNet = totalGross - scholarshipDiscount;
      return { scholarshipDiscount, totalNet, monthlyAvg: Math.round(totalNet / (years * 12)) };
    };
    const lo = Math.min(tuitionMin, tuitionMax);
    const hi = Math.max(tuitionMin, tuitionMax);
    return { lo, hi, min: calc(lo), max: calc(hi) };
  }, [tuitionMin, tuitionMax, years, books, transport, living, scholarshipPercent]);

  function pickPreset(p: Preset) {
    setSelected(p);
    if (p.min == null || p.max == null) return; // keep the user's numbers; show the notice
    setTuitionMin(p.min);
    setTuitionMax(p.max);
  }

  // Journeys open the calculator already set up:
  //   /tools/cost-calculator?uni=AUST&scholarship=50&transport=60
  // so a student can see the same programme with and without a scholarship.
  useEffect(() => {
    if (presetsLoading || typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const uni = q.get("uni");
    if (uni) {
      const p = presets.find((x) => x.short.toLowerCase() === uni.toLowerCase());
      if (p) pickPreset(p);
    }
    const pct = Number(q.get("scholarship"));
    if (Number.isFinite(pct) && pct > 0 && pct <= 100) setScholarshipPercent(pct);
    const tr = Number(q.get("transport"));
    if (Number.isFinite(tr) && tr > 0) setTransport(tr);
    // Run once, after the university list arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetsLoading]);

  return (
    <main className="min-h-screen bg-bg-soft py-12 px-4" dir={dir}>
      <div className="container mx-auto max-w-4xl">
        <div className="text-center mb-10">
          <Link href="/" className="text-sm text-ink-subtle hover:text-primary mb-2 inline-block">
            {t('g.back')}
          </Link>
          <h1 className="text-4xl font-extrabold text-primary">{t('cc.title')}</h1>
          <p className="text-ink-muted mt-3 text-lg">{t('cc.subtitle')}</p>
        </div>

        <div className="mb-8">
          <div className="text-sm font-semibold text-ink-muted mb-3">{t('cc.presets.label')}</div>
          <div className="flex flex-wrap gap-2">
            {presetsLoading ? (
              // Skeleton placeholders while fetching
              Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-9 w-32 bg-bg-soft rounded-xl animate-pulse"
                />
              ))
            ) : (
              presets.map((p) => {
                const missing = p.min == null || p.max == null;
                const active = selected?.short === p.short;
                return (
                  <button
                    key={p.short}
                    onClick={() => pickPreset(p)}
                    title={p.name}
                    className={`px-4 py-2 bg-surface border-2 rounded-xl text-sm font-semibold hover:border-primary hover:bg-primary/5 transition-colors ${active ? "border-primary" : "border-line"} ${missing ? "text-ink-subtle" : ""}`}
                  >
                    {p.short} — {missing ? l.missing : <span dir="ltr">{moneyRange(p.min!, p.max!)}</span>}
                    {!missing && t('cc.presets.per_year')}
                  </button>
                );
              })
            )}
          </div>
          {selected && (
            <div className="mt-3 text-sm text-ink-muted">
              {l.selected} <b>{selected.name}</b>
              {selected.min == null || selected.max == null ? (
                <div className="mt-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3">
                  <b>{l.missing}.</b> {l.missingHint}
                </div>
              ) : null}
            </div>
          )}
          <p className="mt-2 text-xs text-ink-subtle">{l.rangeNote}</p>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-surface rounded-2xl shadow-sm border border-line p-6 space-y-5">
            <h2 className="text-xl font-bold text-primary mb-4">{t('cc.section.input')}</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-ink-muted mb-2">{l.tuitionMin}</label>
                <input type="number" value={tuitionMin} onChange={(e) => { setSelected(null); setTuitionMin(Number(e.target.value) || 0); }} className="w-full border-2 border-line rounded-xl px-4 py-2.5 focus:border-primary focus:outline-none" min="0" />
              </div>
              <div>
                <label className="block text-sm font-semibold text-ink-muted mb-2">{l.tuitionMax}</label>
                <input type="number" value={tuitionMax} onChange={(e) => { setSelected(null); setTuitionMax(Number(e.target.value) || 0); }} className="w-full border-2 border-line rounded-xl px-4 py-2.5 focus:border-primary focus:outline-none" min="0" />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-muted mb-2">{t('cc.input.years')}</label>
              <div className="flex items-center gap-3">
                <input type="range" min="1" max="7" value={years} onChange={(e) => setYears(Number(e.target.value))} className="flex-1 accent-primary" />
                <span className="font-bold text-2xl text-primary w-12 text-center">{years}</span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-muted mb-2">{t('cc.input.books')}</label>
              <input type="number" value={books} onChange={(e) => setBooks(Number(e.target.value) || 0)} className="w-full border-2 border-line rounded-xl px-4 py-2.5 focus:border-primary focus:outline-none" min="0" />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-muted mb-2">{t('cc.input.transport')}</label>
              <input type="number" value={transport} onChange={(e) => setTransport(Number(e.target.value) || 0)} className="w-full border-2 border-line rounded-xl px-4 py-2.5 focus:border-primary focus:outline-none" min="0" />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-muted mb-2">{t('cc.input.living')}</label>
              <input type="number" value={living} onChange={(e) => setLiving(Number(e.target.value) || 0)} className="w-full border-2 border-line rounded-xl px-4 py-2.5 focus:border-primary focus:outline-none" min="0" />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink-muted mb-2">{t('cc.input.scholarship')}</label>
              <div className="flex items-center gap-3">
                <input type="range" min="0" max="100" step="5" value={scholarshipPercent} onChange={(e) => setScholarshipPercent(Number(e.target.value))} className="flex-1 accent-primary" />
                <span className="font-bold text-2xl text-primary w-16 text-center">{scholarshipPercent}%</span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-gradient-to-br from-primary to-[#1A8456] text-white rounded-2xl p-6 shadow-lg">
              <div className="text-sm opacity-90 mb-1">{t('cc.result.total_label')} ({years} {t('cc.result.years')})</div>
              <div className="text-4xl font-extrabold mb-2" dir="ltr">{moneyRange(totals.min.totalNet, totals.max.totalNet)}</div>
              {scholarshipPercent > 0 && (
                <div className="text-sm opacity-90">{t('cc.result.saved_with_scholar')} <span dir="ltr">{moneyRange(totals.min.scholarshipDiscount, totals.max.scholarshipDiscount)}</span> {t('cc.result.with_scholarship')}</div>
              )}
            </div>

            <div className="bg-surface rounded-2xl border border-line p-6">
              <div className="text-sm text-ink-subtle mb-1">{t('cc.result.monthly')}</div>
              <div className="text-3xl font-bold text-ink mb-4"><span dir="ltr">{moneyRange(totals.min.monthlyAvg, totals.max.monthlyAvg)}</span>{t('cc.result.monthly.suffix')}</div>
              <div className="border-t pt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-ink-muted">{t('cc.bd.tuition')}</span>
                  <span className="font-semibold" dir="ltr">{moneyRange(totals.lo * years, totals.hi * years)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">{t('cc.bd.books')}</span>
                  <span className="font-semibold">${(books * years).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">{t('cc.bd.transport')}</span>
                  <span className="font-semibold">${(transport * 12 * years).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">{t('cc.bd.living')}</span>
                  <span className="font-semibold">${(living * 12 * years).toLocaleString()}</span>
                </div>
              </div>
            </div>

            <Link href="/scholarships" className="block bg-amber-50 border-2 border-amber-200 rounded-2xl p-5 hover:bg-amber-100 transition-colors">
              <div className="font-bold text-amber-900 mb-1">{t('cc.find_scholar.title')}</div>
              <p className="text-sm text-amber-900">{t('cc.find_scholar.body')}</p>
            </Link>
          </div>
        </div>

        <p className="text-xs text-ink-subtle text-center mt-8">
          {t('cc.disclaimer')}
        </p>
      </div>
    </main>
  );
}
