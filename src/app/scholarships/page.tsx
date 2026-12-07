"use client";
// Scholarships list. The DB is the only source: a daily job (scripts/refresh)
// switches off stale rows and adds verified new ones. Nothing is hardcoded here.
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useStudentContext } from "@/context/StudentContext";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { daysUntilDeadline, isOpenItem, isRolling, opportunityStatus, type OpportunityStatus } from "@/lib/deadline";
import { formatNumber } from "@/lib/numbers";
import {
  gpaAr, levelInfo, LEVEL_OPTIONS, matchesLevel, realUrl, regionAr, verifiedLabelAr,
  type LevelFilter, type StudyLevel,
} from "@/lib/opportunities";

interface Scholarship {
  id: number;
  name: string;
  org: string;
  amount: string;
  deadline: string;
  type: string;
  fields: string[];
  region: string;
  gpa: number;
  desc: string;
  link: string | null;
  emoji: string;
  tag: string;
  tagColor: string;
  level: StudyLevel;
  levelKnown: boolean;
  open: boolean;
  status: OpportunityStatus;
  verified: string | null;
}

const TYPE_KEYS: Record<string, TranslationKey> = {
  all: "sch.type.all", merit: "opp.type.merit", need: "opp.type.need", mixed: "opp.type.mixed", program: "opp.type.program",
};

const LEVEL_KEYS: Record<LevelFilter, TranslationKey> = {
  undergrad: "opp.level.undergrad", grad: "opp.level.grad", all: "opp.level.all",
};
const LEVEL_BADGE_KEYS: Record<StudyLevel, TranslationKey> = {
  undergrad: "opp.level.undergrad", grad: "opp.level.grad", any: "opp.level.any",
};

function mapRow(row: Record<string, unknown>): Scholarship {
  let fields: string[] = ["جميع التخصصات"];
  if (typeof row.fields === "string") {
    try { fields = JSON.parse(row.fields); } catch { fields = [row.fields]; }
  } else if (Array.isArray(row.fields)) {
    fields = row.fields as string[];
  }
  return {
    id:       Number(row.id),
    name:     String(row.name || ""),
    org:      String(row.org  || ""),
    amount:   String(row.amount || ""),
    deadline: String(row.deadline || ""),
    type:     String(row.type || ""),
    fields,
    region:   String(row.region || "all"),
    gpa:      Number(row.min_gpa || 0),
    desc:     String(row.description || ""),
    link:     realUrl(row.url),
    emoji:    String(row.emoji || "🏆"),
    tag:      String(row.tag || ""),
    tagColor: String(row.tag_color || "bg-blue-100 text-blue-700"),
    level:    levelInfo(row).level,
    levelKnown: levelInfo(row).known,
    open:     isOpenItem({ active: row.active as boolean | null, deadline: row.deadline as string | null }),
    status:   opportunityStatus({ active: row.active as boolean | null, deadline: row.deadline as string | null }),
    verified: verifiedLabelAr(row),
  };
}

function DeadlineBadge({ s }: { s: Scholarship }) {
  const { t, locale } = useI18n();
  if (s.status === 'unannounced') return <span className="text-xs font-semibold text-amber-700">{t('opp.unannounced')}</span>;
  if (!s.open) return <span className="text-xs font-bold text-ink-subtle bg-bg-soft px-2 py-0.5 rounded-full">{t('opp.closed')}</span>;
  if (isRolling(s.deadline)) return <span className="text-xs font-semibold text-emerald-700">{t('opp.rolling')}</span>;
  const days = daysUntilDeadline(s.deadline);
  if (days === null) return <span className="text-xs font-semibold text-ink-subtle">{s.deadline}</span>;
  if (days === 0) return <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded-full animate-pulse">{t('sch.deadline.today')}</span>;
  if (days <= 7) return <span className="text-xs font-bold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">⚡ {days === 1 ? t('sch.deadline.urgent_one') : `${formatNumber(days, locale)} ${t('sch.deadline.days_left')}`}</span>;
  if (days <= 30) return <span className="text-xs font-bold text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">🕐 {formatNumber(days, locale)} {t('sch.deadline.day')}</span>;
  return <span className="text-xs font-semibold text-ink-subtle">{s.deadline}</span>;
}

export default function ScholarshipsPage() {
  const { t, dir, locale } = useI18n();
  const { profile, savedScholarships, toggleSaveScholarship } = useStudentContext();

  // Eligibility wizard state
  const [showEligibility, setShowEligibility] = useState(false);
  const [eGpa, setEGpa] = useState(profile?.gpa || 75);
  const [eMajor, setEMajor] = useState("");
  const [eRegion, setERegion] = useState(profile?.region || "");
  const [eligibilityRun, setEligibilityRun] = useState(false);

  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch]   = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [gpaFilter, setGpaFilter]   = useState(0);
  // School students are the main audience: default to undergraduate.
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("undergrad");
  const [hideExpired, setHideExpired] = useState(true);

  useEffect(() => {
    supabase
      .from("scholarships")
      .select("*")
      .order("id", { ascending: true })
      .then(({ data, error }) => {
        if (error) setLoadError(true);
        setScholarships((data || []).map((r) => mapRow(r as Record<string, unknown>)));
        setLoading(false);
      });
  }, []);

  const openCount = useMemo(() => scholarships.filter(s => s.open).length, [scholarships]);

  const filtered = useMemo(() => scholarships
    .filter(s => {
      const q = search.trim();
      const matchSearch = !q || s.name.includes(q) || s.org.includes(q) || s.fields.some(f => f.includes(q));
      const matchType   = typeFilter === "all" || s.type === typeFilter;
      const matchGpa    = gpaFilter === 0 || !s.gpa || s.gpa <= gpaFilter;
      const matchLevel  = matchesLevel(s.level, levelFilter);
      const matchOpen   = !hideExpired || s.status !== "closed";
      return matchSearch && matchType && matchGpa && matchLevel && matchOpen;
    })
    // Open ones first, then the closest deadline.
    .sort((a, b) => {
      if (a.open !== b.open) return a.open ? -1 : 1;
      const da = daysUntilDeadline(a.deadline) ?? 9999;
      const db = daysUntilDeadline(b.deadline) ?? 9999;
      return a.open ? da - db : db - da;
    }), [scholarships, search, typeFilter, gpaFilter, levelFilter, hideExpired]);

  const MAJOR_OPTIONS = [t('sch.major.all'),"الهندسة","الطب","الأعمال","الحقوق","الفنون","التربية","العلوم","الاقتصاد","الإعلام"];

  const eligibilityMatches = useMemo(() => {
    if (!eligibilityRun) return null;
    return scholarships.filter(s => s.open && matchesLevel(s.level, levelFilter)).map(s => {
      let score = 0;
      if (!s.gpa || s.gpa <= eGpa) score += 40;
      else if (s.gpa - eGpa <= 5) score += 20;
      if (eMajor === "" || eMajor === t('sch.major.all') || s.fields.includes("جميع التخصصات") || s.fields.some(f => f.includes(eMajor) || eMajor.includes(f))) score += 30;
      if (s.region === "all" || s.region.includes(eRegion) || eRegion === "") score += 30;
      return { ...s, matchPct: Math.min(score, 100) };
    }).filter(s => s.matchPct >= 40).sort((a, b) => b.matchPct - a.matchPct);
  }, [eligibilityRun, eGpa, eMajor, eRegion, scholarships, levelFilter, t]);

  return (
    <div className="min-h-screen bg-bg relative overflow-hidden" dir={dir}>
      <div className="absolute top-20 -right-32 w-96 h-96 bg-mint rounded-full blur-3xl opacity-25 pointer-events-none" />
      <div className="absolute top-1/3 -left-20 w-80 h-80 bg-accent rounded-full blur-3xl opacity-15 pointer-events-none" />

      <main className="relative max-w-5xl mx-auto px-4 py-8">
        {/* Hero */}
        <div className="bg-gradient-hero rounded-4xl p-8 md:p-10 mb-6 text-white shadow-floaty relative overflow-hidden">
          <div className="absolute inset-0 bg-pattern-dots opacity-15" style={{ backgroundSize: '20px 20px' }} />
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-mint/30 rounded-full blur-3xl" />
          <div className="absolute top-4 left-8 text-3xl animate-float opacity-50">🎓</div>

          <div className="relative flex items-center gap-5">
            <div className="text-7xl animate-bounce-soft drop-shadow-2xl">🏆</div>
            <div>
              <span className="inline-block bg-surface/15 backdrop-blur px-3 py-1 rounded-full text-xs font-bold mb-2">{t('sch.badge')}</span>
              <h1 className="text-3xl md:text-4xl font-extrabold mb-1">{t('sch.title.short')}</h1>
              <p className="text-white/90">
                {loading ? t('opp.loading') : (
                  <><strong className="text-mint">{formatNumber(openCount, locale)}</strong> {t('opp.sch.open_now')}</>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Eligibility Wizard */}
        <div className="bg-surface rounded-2xl border-2 border-blue-200 shadow-sm mb-6 overflow-hidden">
          <button onClick={() => setShowEligibility(!showEligibility)}
            className="w-full flex items-center justify-between p-5 text-right hover:bg-blue-50 transition-colors">
            <div className="flex items-center gap-3">
              <span className="text-2xl">🎯</span>
              <div>
                <p className="font-bold text-ink">{t('sch.elig.title')}</p>
                <p className="text-sm text-ink-subtle">{t('sch.elig.subtitle')}</p>
              </div>
            </div>
            <span className="text-ink-subtle text-xl">{showEligibility ? "▲" : "▼"}</span>
          </button>
          {showEligibility && (
            <div className="border-t border-blue-100 p-5 bg-blue-50">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div>
                  <label className="text-sm font-bold text-ink-muted block mb-2">{t('sch.elig.gpa')} <strong>{formatNumber(eGpa, locale)}%</strong></label>
                  <input type="range" min={40} max={100} value={eGpa} onChange={e => setEGpa(+e.target.value)}
                    className="w-full accent-blue-600" />
                </div>
                <div>
                  <label className="text-sm font-bold text-ink-muted block mb-2">{t('sch.elig.major')}</label>
                  <select value={eMajor} onChange={e => setEMajor(e.target.value)}
                    className="w-full border-2 border-line rounded-xl px-3 py-2 text-sm bg-surface focus:border-blue-400 focus:outline-none">
                    {MAJOR_OPTIONS.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-bold text-ink-muted block mb-2">{t('sch.elig.region')}</label>
                  <select value={eRegion} onChange={e => setERegion(e.target.value)}
                    className="w-full border-2 border-line rounded-xl px-3 py-2 text-sm bg-surface focus:border-blue-400 focus:outline-none">
                    <option value="">{t('sch.elig.any_region')}</option>
                    {["بيروت","جبل لبنان","الشمال","الجنوب","البقاع"].map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
              </div>
              <button onClick={() => { setEligibilityRun(true); setShowEligibility(false); }}
                className="bg-blue-600 text-white font-bold px-6 py-2.5 rounded-xl text-sm hover:bg-blue-700 transition-colors">
                {t('sch.elig.run')}
              </button>
            </div>
          )}
        </div>

        {/* Eligibility Results */}
        {eligibilityRun && eligibilityMatches && (
          <div className="mb-6 bg-green-50 border-2 border-green-200 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-green-800 flex items-center gap-2">
                ✅ {t('sch.elig.found')} <span className="bg-green-600 text-white rounded-full px-2 py-0.5 text-sm">{formatNumber(eligibilityMatches.length, locale)}</span> {t('sch.elig.found.suffix')}
              </h3>
              <button onClick={() => setEligibilityRun(false)} className="text-sm text-ink-subtle hover:text-ink-muted">{t('sch.elig.close')}</button>
            </div>
            {eligibilityMatches.length === 0 ? (
              <p className="text-sm text-green-900">{t('opp.sch.elig_none')}</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">
                {eligibilityMatches.slice(0, 4).map(s => (
                  <Link key={s.id} href={`/scholarships/${s.id}`} className="bg-surface rounded-xl p-4 border border-green-100 flex items-center gap-3 hover:border-green-300">
                    <span className="text-2xl">{s.emoji}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-ink text-sm truncate">{s.name}</p>
                      <p className="text-xs text-ink-subtle">{s.amount}{s.gpa ? ` · ${gpaAr(s.gpa)}` : ""}</p>
                    </div>
                    <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded-lg whitespace-nowrap">{formatNumber(s.matchPct, locale)}% {t('sch.elig.match')}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Filters */}
        <div className="card mb-6">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="text-xs font-bold text-ink-subtle">{t('opp.level.label')}</span>
            {LEVEL_OPTIONS.map(o => (
              <button key={o.key} onClick={() => setLevelFilter(o.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${levelFilter === o.key ? "bg-primary text-white border-primary" : "bg-bg-soft border-line text-ink-muted hover:border-primary/40"}`}>
                {t(LEVEL_KEYS[o.key])}
              </button>
            ))}
          </div>
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <input value={search} onChange={e => setSearch(e.target.value)}
                className="w-full border-2 border-line rounded-xl px-4 py-3 text-sm focus:border-primary focus:outline-none"
                placeholder={t('sch.search.detailed')} />
            </div>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
              className="border-2 border-line rounded-xl px-4 py-3 text-sm focus:border-primary focus:outline-none bg-surface min-w-[160px]">
              {Object.entries(TYPE_KEYS).map(([k, vKey]) => <option key={k} value={k}>{t(vKey)}</option>)}
            </select>
            <select value={gpaFilter} onChange={e => setGpaFilter(Number(e.target.value))}
              className="border-2 border-line rounded-xl px-4 py-3 text-sm focus:border-primary focus:outline-none bg-surface min-w-[160px]">
              <option value={0}>{t('sch.gpa.any')}</option>
              <option value={70}>{t('sch.gpa.70')}</option>
              <option value={75}>{t('sch.gpa.75')}</option>
              <option value={80}>{t('sch.gpa.80')}</option>
              <option value={85}>{t('sch.gpa.85')}</option>
            </select>
          </div>

          <div className="flex items-center justify-between mt-3 text-sm text-text-sub flex-wrap gap-2">
            <span data-testid="sch-counts">{t('sch.showing')} <strong className="text-primary">{formatNumber(filtered.length, locale)}</strong> {t('sch.count.label')} <span className="text-ink-subtle">· {t('opp.count.open_today')} {formatNumber(openCount, locale)} · {t('opp.count.total')} {formatNumber(scholarships.length, locale)}</span></span>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setHideExpired(!hideExpired)}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors ${
                  hideExpired
                    ? "bg-green-50 border-green-300 text-green-700"
                    : "bg-bg-soft border-line text-ink-subtle"
                }`}
              >
                {hideExpired ? "✅" : "🔲"} {hideExpired ? t('sch.hide_expired') : t('sch.show_expired')}
              </button>
              {savedScholarships.length > 0 && (
                <span className="text-accent font-semibold">⭐ {formatNumber(savedScholarships.length, locale)} {t('sch.count.label')}</span>
              )}
            </div>
          </div>
        </div>

        {/* Results */}
        {loading ? (
          <div className="card text-center py-12 text-ink-muted">{t('opp.loading')}</div>
        ) : filtered.length === 0 ? (
          <div className="card text-center py-12">
            <div className="text-5xl mb-4">{loadError ? "⚠️" : "🔍"}</div>
            <p className="font-bold text-ink mb-2">{loadError ? t('opp.load_error') : t('opp.sch.empty.title')}</p>
            {!loadError && <p className="text-sm text-text-sub max-w-lg mx-auto mb-5 leading-relaxed">{t('opp.sch.empty.body')}</p>}
            <div className="flex flex-wrap gap-2 justify-center">
              {hideExpired && (
                <button onClick={() => setHideExpired(false)} className="px-4 py-2 rounded-xl bg-bg-soft border border-line text-sm font-bold text-ink-muted hover:border-primary">
                  {t('opp.show_closed')}
                </button>
              )}
              {levelFilter !== "all" && (
                <button onClick={() => setLevelFilter("all")} className="px-4 py-2 rounded-xl bg-bg-soft border border-line text-sm font-bold text-ink-muted hover:border-primary">
                  {t('opp.level.show_all')}
                </button>
              )}
              <Link href="/study-abroad/scholarships" className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold">
                🌍 {t('opp.sch.global')}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filtered.map(s => {
              const isSaved = savedScholarships.includes(s.id);
              return (
                <div key={s.id} className={`card hover:shadow-lg transition-all hover:-translate-y-0.5 ${s.open ? "" : "opacity-75"}`}>
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="text-3xl">{s.emoji}</div>
                      <div>
                        <div className="flex flex-wrap gap-1 mb-1">
                          {s.tag && <span className={`badge ${s.tagColor} text-xs inline-block`}>{s.tag}</span>}
                          {s.levelKnown && <span className="badge bg-bg-soft text-ink-muted text-xs inline-block">🎓 {t(LEVEL_BADGE_KEYS[s.level])}</span>}
                        </div>
                        <Link href={`/scholarships/${s.id}`} className="font-bold text-primary text-sm leading-snug hover:underline">{s.name}</Link>
                      </div>
                    </div>
                    <button onClick={() => toggleSaveScholarship(s.id)} aria-label={t('opp.save')}
                      aria-pressed={isSaved}
                      className={`text-xl transition-transform hover:scale-110 ${isSaved ? "" : "grayscale opacity-30"}`}>
                      ⭐
                    </button>
                  </div>

                  <p className="text-text-sub text-sm mb-4 leading-relaxed">{s.desc}</p>

                  <div className="space-y-2 mb-4">
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-text-sub">{t('sch.card.amount')}</span>
                      <span className="font-bold text-success text-left">{s.amount}</span>
                    </div>
                    <div className="flex justify-between text-sm items-center gap-2">
                      <span className="text-text-sub">{t('sch.card.deadline')}</span>
                      <DeadlineBadge s={s} />
                    </div>
                    {s.type && (
                      <div className="flex justify-between text-sm gap-2">
                        <span className="text-text-sub">{t('opp.type.label')}</span>
                        <span className="font-semibold text-ink">{TYPE_KEYS[s.type] ? t(TYPE_KEYS[s.type]) : s.type}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-text-sub">{t('sch.card.required_gpa')}</span>
                      <span className="font-semibold text-primary text-left">{gpaAr(s.gpa) || t('opp.unspecified')}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-text-sub">{t('opp.region.label')}</span>
                      <span className="text-text-main text-xs">{regionAr(s.region)}</span>
                    </div>
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-text-sub">{t('sch.card.fields')}</span>
                      <span className="text-text-main text-xs text-left">{s.fields.join("، ")}</span>
                    </div>
                    {s.verified && <p className="text-[11px] text-emerald-600 font-semibold">✅ {s.verified}</p>}
                  </div>

                  <div className="flex gap-2">
                    <Link href={`/scholarships/${s.id}`}
                      className="flex-1 py-2.5 rounded-xl text-sm text-center block bg-bg-soft text-ink-muted font-bold hover:bg-primary/10 hover:text-primary">
                      {t('opp.details')}
                    </Link>
                    {!s.open ? (
                      <span className="flex-1 py-2.5 rounded-xl text-sm text-center block bg-bg-soft text-ink-subtle cursor-not-allowed select-none">
                        {t('opp.closed')}
                      </span>
                    ) : !s.link ? (
                      <span className="flex-1 py-2.5 rounded-xl text-xs text-center flex items-center justify-center bg-bg-soft text-ink-subtle select-none leading-snug px-2">
                        {t('opp.no_link')}
                      </span>
                    ) : (
                      <a href={s.link} target="_blank" rel="noopener noreferrer"
                        className="flex-1 btn-primary py-2.5 rounded-xl text-sm text-center block">
                        {t('sch.card.apply')}
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tips */}
        <div className="card mt-8 bg-light border-2 border-accent/20">
          <h3 className="font-bold text-primary mb-3 flex items-center gap-2">
            <span>💡</span> {t('sch.tips.title')}
          </h3>
          <ul className="space-y-2 text-sm text-text-sub">
            {(['sch.tip.1','sch.tip.2','sch.tip.3','sch.tip.4','sch.tip.5'] as TranslationKey[]).map((tipKey, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-accent mt-0.5">✓</span>
                <span>{t(tipKey)}</span>
              </li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
