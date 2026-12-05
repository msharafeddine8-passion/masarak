"use client";
// Internships hub. The DB is the only source: a daily job (scripts/refresh)
// switches off stale rows and adds verified new ones. Entry-level jobs (tag
// '💼 وظيفة') live on /jobs, not here.
import { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { useI18n, type TranslationKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { daysUntilDeadline, isOpenItem, isRolling } from "@/lib/deadline";
import { formatNumber } from "@/lib/numbers";
import {
  APPLIED_KEY, TRACKER_KEY, isJobRow, isSchoolFriendly, matchesRegion, realUrl, regionAr,
  REGION_FILTERS, verifiedLabelAr, type RegionFilter,
} from "@/lib/opportunities";

// ─── Types ─────────────────────────────────────────────────────────────────────
type Internship = {
  id: number;
  title: string;
  company: string;
  companyEmoji: string;
  sector: string;
  region: string;
  type: string;
  duration: string;
  stipend: string;
  deadline: string;
  skills: string[];
  desc: string;
  requirements: string[];
  benefits: string[];
  tag: string;
  tagColor: string;
  featured: boolean;
  remote: boolean;
  url: string | null;
  open: boolean;
  school: boolean;
  verified: string | null;
  raw: Record<string, unknown>;
};

type AppliedEntry = { id: number; title: string; company: string; deadline: string; at: string };

function mapRow(row: Record<string, unknown>): Internship {
  const arr = (v: unknown): string[] => Array.isArray(v) ? (v as unknown[]).map(String)
    : typeof v === 'string' && v ? (() => { try { const p = JSON.parse(v); return Array.isArray(p) ? p.map(String) : [v]; } catch { return [v]; } })()
    : [];
  return {
    id: Number(row.id),
    title: String(row.title || ""),
    company: String(row.company || ""),
    companyEmoji: String(row.company_emoji || "💼"),
    sector: String(row.sector || ""),
    region: String(row.region || ""),
    type: String(row.type || ""),
    duration: String(row.duration || ""),
    stipend: String(row.stipend || ""),
    deadline: String(row.deadline || ""),
    skills: arr(row.skills),
    desc: String(row.description || ""),
    requirements: arr(row.requirements),
    benefits: arr(row.benefits),
    tag: String(row.tag || ""),
    tagColor: String(row.tag_color || "bg-blue-100 text-blue-700"),
    featured: Boolean(row.featured),
    remote: Boolean(row.remote),
    url: realUrl(row.url),
    open: isOpenItem({ active: row.active as boolean | null, deadline: row.deadline as string | null }),
    school: isSchoolFriendly(row),
    verified: verifiedLabelAr(row),
    raw: row,
  };
}

const TYPES = ["الكل", "مدفوع", "غير مدفوع", "تطوعي"] as const;

// ─── AI CV Tips ────────────────────────────────────────────────────────────────
const CV_TIPS = [
  { icon:"🎯", titleKey:"intern.tip1.title", tipKey:"intern.tip1.body" },
  { icon:"📊", titleKey:"intern.tip2.title", tipKey:"intern.tip2.body" },
  { icon:"🔗", titleKey:"intern.tip3.title", tipKey:"intern.tip3.body" },
  { icon:"⚡", titleKey:"intern.tip4.title", tipKey:"intern.tip4.body" },
  { icon:"📏", titleKey:"intern.tip5.title", tipKey:"intern.tip5.body" },
];

function readApplied(): AppliedEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(APPLIED_KEY) || "[]");
    return Array.isArray(v) ? v.filter(x => x && typeof x.id === "number") : [];
  } catch { return []; }
}

/** Mirror into the application tracker (/tools/application-tracker) so it shows there too. */
function syncTracker(entry: AppliedEntry, add: boolean) {
  try {
    const list = JSON.parse(localStorage.getItem(TRACKER_KEY) || "[]");
    const apps = Array.isArray(list) ? list : [];
    const id = `internship-${entry.id}`;
    const rest = apps.filter((a: { id?: string }) => a?.id !== id);
    const next = add
      ? [{ id, type: "internship", institution: entry.company, program: entry.title, deadline: entry.deadline, status: "submitted", createdAt: entry.at }, ...rest]
      : rest;
    localStorage.setItem(TRACKER_KEY, JSON.stringify(next));
  } catch { /* storage full / blocked: the local applied list still works */ }
}

function DeadlineLine({ i }: { i: Internship }) {
  const { t, locale } = useI18n();
  if (!i.open) return <span className="font-semibold text-ink-subtle">⏹ {t('opp.closed')}{i.deadline ? ` · ${i.deadline}` : ""}</span>;
  if (isRolling(i.deadline)) return <span className="font-semibold text-emerald-700">♾️ {t('opp.rolling')}</span>;
  const days = daysUntilDeadline(i.deadline);
  const urgent = days !== null && days <= 7;
  return (
    <span className={`font-semibold ${urgent ? "text-red-600" : "text-ink-muted"}`}>
      ⏰ {t('intern.deadline.label')}: {i.deadline}
      {days !== null && (days === 0 ? ` · ${t('sch.deadline.today')}` : urgent ? ` · ${formatNumber(days, locale)} ${t('sch.deadline.days_left')}` : "")}
    </span>
  );
}

export default function InternshipHubPage() {
  const { t, dir, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<"browse"|"companies"|"tips">("browse");
  const [search, setSearch] = useState("");
  const [filterSector, setFilterSector] = useState("الكل");
  const [filterType, setFilterType] = useState<(typeof TYPES)[number]>("الكل");
  const [filterRegion, setFilterRegion] = useState<RegionFilter>("الكل");
  const [filterSchool, setFilterSchool] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [expandedId, setExpandedId] = useState<number|null>(null);
  const [applied, setApplied] = useState<AppliedEntry[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [internships, setInternships] = useState<Internship[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    supabase
      .from("internships")
      .select("*")
      .order("id", { ascending: true })
      .then(({ data, error }) => {
        if (error) setLoadError(true);
        const rows = (data || []) as Record<string, unknown>[];
        setInternships(rows.filter(r => !isJobRow(r)).map(mapRow));
        setLoading(false);
      });
  }, []);

  // «قدّمت»: localStorage always; saved_items too when signed in (item_data.applied).
  useEffect(() => {
    const local = readApplied();
    setApplied(local);
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setUserId(data.user.id);
      const { data: rows, error } = await supabase
        .from("saved_items")
        .select("item_id, item_data, created_at")
        .eq("user_id", data.user.id)
        .eq("item_type", "internship");
      if (error || !rows) return;
      const remote: AppliedEntry[] = rows
        .filter(r => (r.item_data as Record<string, unknown> | null)?.applied === true)
        .map(r => {
          const d = (r.item_data || {}) as Record<string, unknown>;
          return { id: Number(r.item_id), title: String(d.title || ""), company: String(d.company || ""), deadline: String(d.deadline || ""), at: String(d.applied_at || r.created_at || "") };
        });
      if (!remote.length) return;
      const merged = [...local];
      for (const r of remote) if (!merged.some(m => m.id === r.id)) merged.push(r);
      setApplied(merged);
      try { localStorage.setItem(APPLIED_KEY, JSON.stringify(merged)); } catch {}
    });
  }, []);

  const toggleApplied = useCallback(async (i: Internship) => {
    const exists = applied.some(a => a.id === i.id);
    const entry: AppliedEntry = { id: i.id, title: i.title, company: i.company, deadline: i.deadline, at: new Date().toISOString() };
    const next = exists ? applied.filter(a => a.id !== i.id) : [entry, ...applied];
    setApplied(next);
    try { localStorage.setItem(APPLIED_KEY, JSON.stringify(next)); } catch {}
    syncTracker(entry, !exists);
    if (!userId) return;
    // saved_items has UNIQUE(user_id,item_type,item_id). If the student had already
    // saved this internship, only flip the flag; otherwise the row exists just for
    // «قدّمت» and is removed again on un-mark.
    const match = () => supabase.from("saved_items").select("id, item_data")
      .eq("user_id", userId).eq("item_type", "internship").eq("item_id", String(i.id)).maybeSingle();
    const { data: row } = await match();
    const prev = (row?.item_data || {}) as Record<string, unknown>;
    if (exists) {
      if (!row) return;
      if (prev.saved_before === true) {
        const { applied: _a, applied_at: _b, saved_before: _c, ...rest } = prev;
        await supabase.from("saved_items").update({ item_data: rest }).eq("id", row.id);
      } else {
        await supabase.from("saved_items").delete().eq("id", row.id);
      }
    } else {
      const item_data = { ...prev, title: i.title, company: i.company, deadline: i.deadline, url: i.url,
        applied: true, applied_at: entry.at, saved_before: Boolean(row) };
      if (row) await supabase.from("saved_items").update({ item_data }).eq("id", row.id);
      else await supabase.from("saved_items").insert({ user_id: userId, item_type: "internship", item_id: String(i.id), item_data });
    }
  }, [applied, userId]);

  const openList = useMemo(() => internships.filter(i => i.open), [internships]);
  const pool = showClosed ? internships : openList;

  const sectors = useMemo(
    () => ["الكل", ...Array.from(new Set(pool.map(i => i.sector).filter(Boolean)))],
    [pool]
  );

  const filtered = useMemo(() => {
    const q = search.trim();
    return pool.filter(i => {
      const matchSearch = !q || i.title.includes(q) || i.company.includes(q) || i.sector.includes(q);
      const matchSector = filterSector === "الكل" || i.sector === filterSector;
      const matchType = filterType === "الكل" || i.type === filterType;
      const matchRegion = matchesRegion(i.raw, filterRegion);
      const matchSchool = !filterSchool || i.school;
      return matchSearch && matchSector && matchType && matchRegion && matchSchool;
    }).sort((a, b) => {
      if (a.open !== b.open) return a.open ? -1 : 1;
      return (daysUntilDeadline(a.deadline) ?? 9999) - (daysUntilDeadline(b.deadline) ?? 9999);
    });
  }, [pool, search, filterSector, filterType, filterRegion, filterSchool]);

  const featuredInternships = openList.filter(i => i.featured);

  // Organisations with open opportunities, straight from the data (no made-up profiles).
  const orgs = useMemo(() => {
    const m = new Map<string, { name: string; emoji: string; sectors: Set<string>; count: number }>();
    for (const i of openList) {
      const o = m.get(i.company) || { name: i.company, emoji: i.companyEmoji, sectors: new Set<string>(), count: 0 };
      o.count += 1;
      if (i.sector) o.sectors.add(i.sector);
      m.set(i.company, o);
    }
    return Array.from(m.values()).sort((a, b) => b.count - a.count);
  }, [openList]);

  const appliedIds = applied.map(a => a.id);

  return (
    <div dir={dir} className="min-h-screen bg-bg">

      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* Hero */}
        <div className="bg-gradient-hero rounded-4xl p-8 md:p-12 mb-8 text-white shadow-floaty relative overflow-hidden">
          <div className="absolute inset-0 bg-pattern-dots opacity-15" style={{ backgroundSize: '20px 20px' }} />
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-mint/30 rounded-full blur-3xl" />
          <div className="absolute top-6 left-1/4 text-3xl animate-float opacity-50">💼</div>
          <div className="absolute bottom-8 right-1/4 text-3xl animate-float opacity-50" style={{ animationDelay: '1s' }}>🎯</div>
          <div className="flex items-start justify-between flex-wrap gap-4">
            <div>
              <div className="inline-flex items-center gap-2 bg-surface/20 rounded-full px-3 py-1 text-sm font-bold mb-4">
                💼 {t('opp.ins.badge')}
              </div>
              <h1 className="text-3xl md:text-4xl font-extrabold mb-3">{t('ins.hero.title')}</h1>
              <p className="text-purple-100 text-lg max-w-xl">
                {loading ? t('opp.loading') : <><strong>{formatNumber(openList.length, locale)}</strong> {t('opp.ins.open_now')}</>}
              </p>
            </div>
            <div className="text-6xl opacity-80">🚀</div>
          </div>

          {/* Stats (open items only) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
            {[
              { n: openList.filter(i=>i.type==="مدفوع").length, label: t('ins.stat.paid'),   emoji:"💰" },
              { n: openList.filter(i=>i.school).length,         label: t('opp.ins.stat.school'), emoji:"🎒" },
              { n: openList.filter(i=>i.remote).length,         label: t('ins.stat.remote'), emoji:"🌐" },
              { n: orgs.length,                                 label: t('opp.ins.stat.orgs'), emoji:"🏢" },
            ].map(s => (
              <div key={s.label} className="bg-surface/15 rounded-2xl p-4 text-center">
                <div className="text-2xl mb-1">{s.emoji}</div>
                <div className="text-2xl font-extrabold">{formatNumber(s.n, locale)}</div>
                <div className="text-xs text-purple-200">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-surface rounded-2xl p-1.5 shadow-sm border border-line mb-6">
          {([
            ["browse",    t('ins.tab.browse')],
            ["companies", t('opp.ins.tab.orgs')],
            ["tips",      t('ins.tab.tips')],
          ] as const).map(([tab, label]) => (
            <button key={tab} onClick={() => setActiveTab(tab)}
              className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold transition-colors ${activeTab === tab ? "bg-purple-600 text-white shadow" : "text-ink-muted hover:bg-bg-soft"}`}>
              {label}
            </button>
          ))}
        </div>

        {/* ── Browse Tab ── */}
        {activeTab === "browse" && (
          <div>
            {/* Featured (open only) */}
            {featuredInternships.length > 0 && (
              <div className="mb-6">
                <h2 className="text-lg font-extrabold text-ink mb-3">{t('ins.featured.title')}</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {featuredInternships.slice(0,4).map(i => (
                    <div key={i.id} className="bg-gradient-to-r from-purple-50 to-indigo-50 border-2 border-purple-200 rounded-2xl p-4">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="text-3xl">{i.companyEmoji}</span>
                        <div>
                          <h3 className="font-bold text-ink text-sm">{i.title}</h3>
                          <p className="text-xs text-purple-600 font-semibold">{i.company}</p>
                        </div>
                        {i.tag && <span className={`mr-auto text-xs font-bold px-2 py-1 rounded-full ${i.tagColor}`}>{i.tag}</span>}
                      </div>
                      <div className="flex items-center justify-between text-xs text-ink-subtle mb-3">
                        <span>💰 {i.stipend}</span>
                        <span>📍 {i.remote ? t('ins.remote.label') : regionAr(i.region)}</span>
                        <span>⏱️ {i.duration}</span>
                      </div>
                      <button onClick={() => setExpandedId(expandedId === i.id ? null : i.id)}
                        className="w-full text-xs font-bold py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-700">
                        {t('ins.detail.cta')}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Filters */}
            <div className="bg-surface rounded-2xl p-4 shadow-sm border border-line mb-5">
              <div className="flex flex-wrap gap-3 mb-3 items-center">
                <div className="flex-1 min-w-48">
                  <input value={search} onChange={e => setSearch(e.target.value)}
                    placeholder={t('ins.filter.search')}
                    className="w-full border border-line rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-purple-400" />
                </div>
                <button onClick={() => setFilterSchool(v => !v)} title={t('opp.ins.school.hint')}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${filterSchool ? "bg-amber-500 text-white border-amber-500" : "bg-amber-50 border-amber-200 text-amber-800 hover:border-amber-400"}`}>
                  🎒 {t('opp.ins.school')}
                </button>
                <label className="flex items-center gap-2 text-sm font-semibold text-ink-muted cursor-pointer">
                  <input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} className="rounded" />
                  {t('opp.show_closed')}
                </label>
              </div>
              {filterSchool && <p className="text-xs text-amber-800 mb-3">{t('opp.ins.school.hint')}</p>}
              <div className="flex flex-wrap gap-1.5 mb-2 items-center">
                <span className="text-xs font-bold text-ink-subtle ml-1">{t('opp.region.label')}:</span>
                {REGION_FILTERS.map(r => (
                  <button key={r} onClick={() => setFilterRegion(r)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filterRegion === r ? "bg-emerald-600 text-white border-emerald-600" : "bg-bg-soft border-line text-ink-muted hover:border-emerald-300"}`}>
                    {r === "الكل" ? t('ins.type.all') : r}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {TYPES.map(ty => (
                  <button key={ty} onClick={() => setFilterType(ty)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filterType === ty ? "bg-purple-600 text-white border-purple-600" : "bg-bg-soft border-line text-ink-muted hover:border-purple-300"}`}>
                    {ty === "مدفوع" ? t('ins.type.paid') : ty === "تطوعي" ? t('ins.type.volunteer') : ty === "غير مدفوع" ? t('ins.type.unpaid') : t('ins.type.all')}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sectors.map(s => (
                  <button key={s} onClick={() => setFilterSector(s)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filterSector === s ? "bg-blue-600 text-white border-blue-600" : "bg-bg-soft border-line text-ink-muted hover:border-blue-300"}`}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <p className="text-sm text-ink-subtle"><strong>{formatNumber(filtered.length, locale)}</strong> {t('intern.results.count')}</p>
              <Link href="/jobs" className="text-xs font-bold text-purple-700 hover:underline">💼 {t('opp.jobs.link')} ←</Link>
            </div>

            {/* Internship Cards */}
            <div className="space-y-4">
              {filtered.map(i => {
                const isExp = expandedId === i.id;
                const isApplied = appliedIds.includes(i.id);
                return (
                  <div key={i.id}
                    className={`bg-surface rounded-2xl border shadow-sm hover:shadow-md transition-all overflow-hidden ${isExp ? "border-purple-400 ring-2 ring-purple-100" : "border-line"} ${i.open ? "" : "opacity-75"}`}>
                    <div className="p-5">
                      <div className="flex items-start gap-4 flex-wrap">
                        <div className="text-4xl">{i.companyEmoji}</div>
                        <div className="flex-1">
                          <div className="flex items-start justify-between flex-wrap gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                {i.tag && <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${i.tagColor}`}>{i.tag}</span>}
                                {i.remote && <span className="text-xs font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">🌐 {t('intern.remote.badge')}</span>}
                                {i.type && <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${i.type === "مدفوع" ? "bg-green-100 text-green-700" : i.type === "تطوعي" ? "bg-teal-100 text-teal-700" : "bg-bg-soft text-ink-muted"}`}>{i.type}</span>}
                                {i.school && <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">🎒 {t('opp.ins.school')}</span>}
                              </div>
                              <h3 className="font-extrabold text-ink text-base">{i.title}</h3>
                              <p className="text-sm text-purple-700 font-semibold">{i.company}</p>
                            </div>
                            <div className="text-left text-xs text-ink-subtle space-y-1">
                              {i.stipend && <div>💰 {i.stipend}</div>}
                              <div>📍 {i.remote ? t('ins.remote.label') : regionAr(i.region)}</div>
                              {i.duration && <div>⏱️ {i.duration}</div>}
                            </div>
                          </div>

                          <p className="text-sm text-ink-muted mt-2 leading-relaxed">{i.desc}</p>

                          <div className="flex flex-wrap gap-1.5 mt-3">
                            {i.skills.map(s => (
                              <span key={s} className="text-xs bg-purple-50 text-purple-700 font-semibold px-2 py-0.5 rounded-full border border-purple-200">{s}</span>
                            ))}
                          </div>

                          <div className="flex items-center gap-3 mt-3 text-xs flex-wrap">
                            <DeadlineLine i={i} />
                            {i.verified && <span className="text-emerald-600 font-semibold">✅ {i.verified}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex gap-2 mt-4 flex-wrap">
                        <button onClick={() => setExpandedId(isExp ? null : i.id)}
                          className="flex-1 text-xs font-bold py-2 rounded-xl bg-bg-soft text-ink-muted hover:bg-purple-50 hover:text-purple-700 transition-colors">
                          {isExp ? "▲ " + t('intern.card.hide') : "▼ " + t('intern.card.details')}
                        </button>
                        {i.open && (i.url ? (
                          <a href={i.url} target="_blank" rel="noopener noreferrer"
                            className="flex-1 text-center text-xs font-bold py-2 rounded-xl bg-purple-600 text-white hover:bg-purple-700 transition-colors">
                            {t('opp.ins.apply_official')}
                          </a>
                        ) : (
                          <span className="flex-1 text-center text-xs font-semibold py-2 rounded-xl bg-bg-soft text-ink-subtle select-none">
                            {t('opp.no_link')}
                          </span>
                        ))}
                        {!i.open && (
                          <span className="flex-1 text-center text-xs font-semibold py-2 rounded-xl bg-bg-soft text-ink-subtle select-none">
                            {t('opp.closed')}
                          </span>
                        )}
                        {(i.open || isApplied) && (
                          <button onClick={() => toggleApplied(i)} aria-pressed={isApplied}
                            className={`flex-1 text-xs font-bold py-2 rounded-xl transition-colors border ${isApplied ? "bg-green-600 text-white border-green-600" : "bg-surface text-green-700 border-green-300 hover:bg-green-50"}`}>
                            {isApplied ? "✓ " + t('opp.ins.applied') : t('opp.ins.mark_applied')}
                          </button>
                        )}
                      </div>

                      {isExp && (
                        <div className="mt-4 pt-4 border-t border-line grid md:grid-cols-2 gap-4">
                          <div>
                            <p className="text-xs font-bold text-ink-muted mb-2">📋 {t('intern.detail.requirements')}</p>
                            <ul className="space-y-1.5">
                              {i.requirements.map(r => (
                                <li key={r} className="flex items-start gap-2 text-xs text-ink-muted">
                                  <span className="text-purple-500 mt-0.5">•</span>{r}
                                </li>
                              ))}
                            </ul>
                          </div>
                          {i.benefits.length > 0 && (
                            <div>
                              <p className="text-xs font-bold text-ink-muted mb-2">🎁 {t('intern.detail.benefits')}</p>
                              <ul className="space-y-1.5">
                                {i.benefits.map(b => (
                                  <li key={b} className="flex items-start gap-2 text-xs text-ink-muted">
                                    <span className="text-green-500 mt-0.5">✓</span>{b}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!loading && filtered.length === 0 && (
              <div className="text-center py-14 bg-surface rounded-2xl border border-line">
                <div className="text-5xl mb-4">{loadError ? "⚠️" : "🔍"}</div>
                <p className="font-bold text-ink mb-2">{loadError ? t('opp.load_error') : t('opp.ins.empty.title')}</p>
                {!loadError && <p className="text-sm text-ink-subtle max-w-lg mx-auto mb-5 leading-relaxed">{t('opp.ins.empty.body')}</p>}
                {!showClosed && (
                  <button onClick={() => setShowClosed(true)} className="px-4 py-2 rounded-xl bg-bg-soft border border-line text-sm font-bold text-ink-muted hover:border-purple-400">
                    {t('opp.show_closed')}
                  </button>
                )}
              </div>
            )}
            {loading && <div className="text-center py-14 text-ink-muted">{t('opp.loading')}</div>}

            {/* Applied list (persists on this device, and in the account when signed in) */}
            {applied.length > 0 && (
              <div className="mt-8 bg-blue-50 border border-blue-200 rounded-2xl p-5">
                <h3 className="font-bold text-ink mb-1">✅ {t('opp.ins.applied.title')} ({formatNumber(applied.length, locale)})</h3>
                <p className="text-xs text-ink-subtle mb-3">
                  {userId ? t('opp.ins.applied.note_account') : t('opp.ins.applied.note_device')}{" "}
                  <Link href="/tools/application-tracker" className="text-blue-600 font-semibold">{t('intern.saved.track')} ←</Link>
                </p>
                <div className="flex flex-wrap gap-2">
                  {applied.map(a => {
                    const i = internships.find(x => x.id === a.id);
                    return (
                      <div key={a.id} className="flex items-center gap-2 bg-surface rounded-xl px-3 py-2 border border-blue-200 text-sm">
                        <span>{i?.companyEmoji || "💼"}</span>
                        <span className="font-semibold text-ink-muted">{i?.company || a.company}</span>
                        <span className="text-xs text-ink-subtle">— {i?.title || a.title}</span>
                        {i && <button onClick={() => toggleApplied(i)} aria-label={t('opp.ins.unmark')} className="text-gray-300 hover:text-red-400 transition-colors text-xs mr-1">✕</button>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── Organisations Tab (from the data, open opportunities only) ── */}
        {activeTab === "companies" && (
          orgs.length === 0 ? (
            <div className="text-center py-14 bg-surface rounded-2xl border border-line text-ink-muted">{loading ? t('opp.loading') : t('opp.ins.empty.title')}</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {orgs.map(c => (
                <div key={c.name} className="bg-surface rounded-2xl border border-line shadow-sm hover:shadow-md transition-all p-5">
                  <div className="text-4xl mb-3">{c.emoji}</div>
                  <h3 className="font-extrabold text-ink mb-2">{c.name}</h3>
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    {Array.from(c.sectors).map(s => <span key={s} className="text-xs bg-blue-50 text-blue-600 font-bold px-2 py-0.5 rounded-full">{s}</span>)}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-600 bg-purple-50 px-3 py-1.5 rounded-full">
                      {formatNumber(c.count, locale)} {t('intern.company.available')}
                    </span>
                    <button onClick={() => { setActiveTab("browse"); setSearch(c.name); }}
                      className="text-xs font-bold text-blue-600 hover:underline">
                      {t('intern.company.view')} ←
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* ── Tips Tab ── */}
        {activeTab === "tips" && (
          <div className="space-y-5">
            <div className="bg-gradient-to-r from-purple-600 to-indigo-700 rounded-2xl p-6 text-white">
              <h2 className="text-xl font-extrabold mb-2">💡 {t('intern.tips.title')}</h2>
              <p className="text-purple-100">{t('intern.tips.subtitle')}</p>
            </div>

            {CV_TIPS.map((tip, i) => (
              <div key={i} className="bg-surface rounded-2xl border border-line shadow-sm p-5">
                <div className="flex items-start gap-4">
                  <div className="text-3xl">{tip.icon}</div>
                  <div>
                    <h3 className="font-extrabold text-ink mb-2">{t(tip.titleKey as TranslationKey)}</h3>
                    <p className="text-ink-muted text-sm leading-relaxed">{t(tip.tipKey as TranslationKey)}</p>
                  </div>
                </div>
              </div>
            ))}

            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-6">
              <h3 className="font-extrabold text-ink mb-3">🛠️ {t('intern.tools.title')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Link href="/tools/cv-builder"
                  className="flex items-center gap-3 bg-surface rounded-xl p-4 border border-blue-200 hover:border-blue-400 hover:shadow-sm transition-all">
                  <span className="text-2xl">📄</span>
                  <div>
                    <div className="font-bold text-ink text-sm">CV Builder</div>
                    <div className="text-xs text-ink-subtle">{t('intern.tool.cv.desc')}</div>
                  </div>
                  <span className="mr-auto text-blue-600">←</span>
                </Link>
                <Link href="/tools/cover-letter"
                  className="flex items-center gap-3 bg-surface rounded-xl p-4 border border-blue-200 hover:border-blue-400 hover:shadow-sm transition-all">
                  <span className="text-2xl">✉️</span>
                  <div>
                    <div className="font-bold text-ink text-sm">Cover Letter</div>
                    <div className="text-xs text-ink-subtle">{t('intern.tool.cover.desc')}</div>
                  </div>
                  <span className="mr-auto text-blue-600">←</span>
                </Link>
                <Link href="/tools/interview-prep"
                  className="flex items-center gap-3 bg-surface rounded-xl p-4 border border-blue-200 hover:border-blue-400 hover:shadow-sm transition-all">
                  <span className="text-2xl">🎤</span>
                  <div>
                    <div className="font-bold text-ink text-sm">{t('intern.tool.interview.title')}</div>
                    <div className="text-xs text-ink-subtle">{t('intern.tool.interview.desc')}</div>
                  </div>
                  <span className="mr-auto text-blue-600">←</span>
                </Link>
                <Link href="/tools/skill-gap"
                  className="flex items-center gap-3 bg-surface rounded-xl p-4 border border-blue-200 hover:border-blue-400 hover:shadow-sm transition-all">
                  <span className="text-2xl">📊</span>
                  <div>
                    <div className="font-bold text-ink text-sm">Skill Gap Analyzer</div>
                    <div className="text-xs text-ink-subtle">{t('intern.tool.skillgap.desc')}</div>
                  </div>
                  <span className="mr-auto text-blue-600">←</span>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="mt-10 bg-gradient-to-r from-purple-600 to-indigo-700 rounded-3xl p-8 text-white text-center">
          <h2 className="text-2xl font-extrabold mb-3">🎯 {t('intern.cta.title')}</h2>
          <p className="text-purple-100 mb-6">{t('intern.cta.subtitle')}</p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link href="/tools/cv-builder"
              className="bg-surface text-purple-700 font-bold px-6 py-3 rounded-xl hover:bg-purple-50 transition-colors">
              📄 {t('intern.cta.cv')}
            </Link>
            <Link href="/scholarships"
              className="bg-surface/20 text-white font-bold px-6 py-3 rounded-xl hover:bg-surface/30 transition-colors border border-white/30">
              🏆 {t('intern.cta.scholarships')}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
