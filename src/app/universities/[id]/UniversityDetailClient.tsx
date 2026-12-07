"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { fetchUniversityById } from "@/lib/entities";
import { emit } from '@/lib/events/emit';
import { fetchOrgForEntity, type Organization } from "@/lib/org";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import VerifiedBadge from "@/components/VerifiedBadge";
import SaveButton from "@/components/SaveButton";
import CampusLife from "@/components/CampusLife";
import Breadcrumb from "@/components/Breadcrumb";
import UniversityOfficialSection from "@/components/social/UniversityOfficialSection";
import ErrorState from "@/components/ErrorState";
import { verifiedMonth } from "@/lib/data-provenance";
import { correctionMailto } from "@/lib/contact";

interface Review {
  id: number;
  user_id: string;
  rating: number;
  text: string;
  status_year: string | null;
  created_at: string;
}

function Stars({ n }: { n: number }) {
  return <span>{Array.from({ length: 5 }).map((_, i) => <span key={i} className={i < n ? "text-yellow-400" : "text-gray-200"}>★</span>)}</span>;
}

// Client island for the university detail page. Core data (`initialUni`) is
// passed from the server component so the full profile renders into the initial
// SSR HTML (SEO — previously the body was fetched in useEffect, so crawlers only
// saw a ⏳ skeleton). We still refetch by id on mount to pick up live DB edits.
export default function UniversityDetailClient({ initialUni, id }: { initialUni: any | null; id: number }) {
  const { t, dir, lang } = useI18n();
  const [uni, setUni] = useState<any | null>(initialUni);
  const [loading, setLoading] = useState(!initialUni);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState<'overview' | 'majors' | 'reviews' | 'admissions' | 'campus'>('overview');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [user, setUser] = useState<any | null>(null);
  const [profile, setProfile] = useState<any | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [org, setOrg] = useState<Organization | null>(null);
  const [logoOk, setLogoOk] = useState(true);
  const verified = org?.verification_status === 'verified';

  // FIX (audit C1): the main fetch had no .catch, so a failed load left `loading`
  // stuck true → an infinite ⏳ skeleton. Failures now surface via <ErrorState/>
  // with a Retry that re-runs the fetch. Secondary fetches stay best-effort.
  // With server-provided initialUni we never flash the skeleton nor clobber good
  // content on a failed refresh — the error only surfaces when we had no data.
  const loadUni = useCallback(() => {
    setError(null);
    fetchUniversityById(id)
      .then((u) => { if (u) setUni(u); setLoading(false); })
      .catch((e) => { if (!initialUni) setError(e); setLoading(false); });
  }, [id, initialUni]);

  useEffect(() => {
    loadUni();
    fetchOrgForEntity('university', id).then((o) => setOrg(o)).catch(() => { /* supplementary */ });
    loadReviews();
    loadUser();
    void emit('student.viewed_university', { entity_type: 'university', entity_id: String(id) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const loadUser = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      setUser(session.user);
      const { data } = await supabase.from('student_profiles').select('school_name, preferred_universities').eq('user_id', session.user.id).maybeSingle();
      if (data) setProfile(data);
    }
  };

  const loadReviews = async () => {
    const { data } = await supabase.from('entity_reviews').select('*').eq('entity_type', 'university').eq('entity_id', String(id)).eq('is_visible', true).order('created_at', { ascending: false });
    setReviews((data as Review[]) || []);
  };

  const canReview = !!user && !!profile && Array.isArray(profile.preferred_universities) && profile.preferred_universities.includes(uni?.short);
  const userAlreadyReviewed = reviews.some((r) => r.user_id === user?.id);

  // متوسط التقييم — فقط إذا في تقييمات حقيقية
  const avgRating = reviews.length > 0 ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null;

  if (loading) return <main className="min-h-screen flex items-center justify-center" dir={dir}><div>⏳</div></main>;

  if (error) return (
    <main className="min-h-screen bg-bg-soft flex items-center justify-center p-4" dir={dir}>
      <ErrorState error={error} onRetry={loadUni} context="university-detail" className="max-w-md w-full" />
    </main>
  );

  if (!uni) {
    return (
      <main className="min-h-screen bg-bg-soft flex items-center justify-center" dir={dir}>
        <div className="text-center max-w-md">
          <div className="text-6xl mb-4">🔍</div>
          <h1 className="text-2xl font-bold text-[#1b3a6b] mb-2">{t('dp.uni.not_found')}</h1>
          <Link href="/universities" className="px-5 py-2.5 bg-[#1b3a6b] text-white rounded-lg font-bold mt-4 inline-block">{t('dp.uni.back_btn')}</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-bg-soft pb-20" dir={dir}>
      <section className={`relative bg-gradient-to-br ${uni.color || 'from-[#1b3a6b] to-[#2d5391]'} text-white`}>
        {uni.photo && <div className="absolute inset-0 opacity-25">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={uni.photo} alt={uni.name} className="w-full h-full object-cover" /></div>}
        <div className="relative max-w-6xl mx-auto px-4 py-12">
          <div className="mb-4">
            <Breadcrumb items={[
              { label: t('nav.home') || 'الرئيسية', href: '/' },
              { label: t('nav.universities') || 'الجامعات', href: '/universities' },
              { label: uni.name || '...' },
            ]} variant="dark" />
          </div>
          <div className="flex flex-col md:flex-row items-start md:items-center gap-5">
            <div className="w-20 h-20 rounded-2xl bg-white shadow-lg flex items-center justify-center overflow-hidden shrink-0">
              {uni.logo && logoOk ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={uni.logo} alt={uni.name} className="w-14 h-14 object-contain"
                  onError={() => setLogoOk(false)} />
              ) : (
                <span className="text-5xl">{uni.emoji || '🏛️'}</span>
              )}
            </div>
            <div className="flex-1">
              <div className="text-sm opacity-85 mb-1">{uni.short} — {uni.campus || uni.region}</div>
              <h1 className="text-3xl md:text-4xl font-extrabold mb-3 flex items-center gap-2 flex-wrap">
                {uni.name}
                {verified && <VerifiedBadge size={26} />}
                <SaveButton entityType="university" entityId={uni.id} entityName={uni.name} className="ms-auto" />
              </h1>
              <div className="flex flex-wrap gap-2 text-sm">
                {uni.type && <span className="bg-surface/15 backdrop-blur px-3 py-1 rounded-full">{uni.type}</span>}
                {uni.lang && <span className="bg-surface/15 backdrop-blur px-3 py-1 rounded-full">{uni.lang}</span>}
                {/* تقييم النجوم — فقط إذا في تقييمات حقيقية من الطلاب */}
                {avgRating !== null && (
                  <span className="bg-yellow-400/90 text-[#1b3a6b] px-3 py-1 rounded-full font-bold">
                    ⭐ {avgRating}/5 ({reviews.length} {t('dp.uni.reviews_count_suffix')})
                  </span>
                )}
                {uni.founded && <span className="bg-surface/15 backdrop-blur px-3 py-1 rounded-full">{t('dp.uni.since')} {uni.founded}</span>}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {uni.url && <a href={uni.url} target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 bg-surface text-[#1b3a6b] rounded-lg font-bold text-sm text-center">{t('dp.uni.official_site')}</a>}
              {uni.scholarships && <Link href="/scholarships" className="px-5 py-2.5 bg-[#5cc4b8] text-[#1b3a6b] rounded-lg font-bold text-sm text-center">{t('dp.uni.scholarships_avail')}</Link>}
            </div>
          </div>
        </div>
      </section>

      <div className="bg-surface border-b border-line">
        <div className="max-w-6xl mx-auto px-4 py-5 grid grid-cols-2 md:grid-cols-5 gap-4 text-center">
          <Stat label={t('dp.uni.stat.students')} value={uni.students ? uni.students.toLocaleString('en-US') : '-'} />
          <Stat label={t('dp.uni.stat.faculties')} value={uni.faculties || '-'} />
          <Stat label={t('dp.uni.stat.tuition')} value={uni.tuitionMin === 0 ? t('dp.uni.tuition_free') : (uni.tuitionMin ? `$${uni.tuitionMin.toLocaleString('en-US')}–${(uni.tuitionMax || uni.tuitionMin).toLocaleString('en-US')}` : '-')} />
          <Stat label={t('dp.uni.stat.acceptance')} value={uni.acceptance ? `${uni.acceptance}%` : '-'} />
          <Stat label={t('dp.uni.stat.employ')} value={uni.employRate ? `${uni.employRate}%` : '-'} />
        </div>
        <div data-testid="uni-figures-note" className="max-w-6xl mx-auto px-4 pb-4 text-[11px] leading-5 text-ink-subtle text-center">
          {(() => {
            const month = verifiedMonth((uni as any).lastVerifiedAt, lang === 'en' ? 'en' : 'ar');
            const official = (uni as any).admissionsUrl || uni.url;
            return (
              <>
                {t('prov.uni.fees_estimate')}{month ? ` ${t('prov.checked')} ${month}.` : '.'}{' '}
                {t('prov.uni.rates_estimate')}{' '}
                {official && <a href={official} target="_blank" rel="noopener noreferrer" className="underline">{t('prov.confirm_official')}</a>}
                {' · '}
                <a href={correctionMailto(`${uni.name} (${uni.short})`, t('prov.field.uni_figures'), `/universities/${uni.id}`)} className="underline">{t('prov.report')}</a>
              </>
            );
          })()}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 mt-6">
        <div className="bg-surface rounded-2xl shadow-sm overflow-hidden">
          <div className="flex overflow-x-auto border-b">
            {([
              ...(verified ? [{ id: 'campus' as const, label: '✨ حياة الحرم', icon: '✨' }] : []),
              { id: 'overview' as const,   label: t('dp.uni.tab.overview'),   icon: '📋' },
              { id: 'majors' as const,     label: t('dp.uni.tab.majors'),     icon: '📚' },
              { id: 'reviews' as const,    label: `${t('dp.uni.tab.reviews')} (${reviews.length})`, icon: '⭐' },
              { id: 'admissions' as const, label: t('dp.uni.tab.admissions'), icon: '✅' },
            ]).map((tb) => (
              <button key={tb.id} onClick={() => setTab(tb.id)} className={`flex items-center gap-2 px-5 py-4 text-sm font-semibold whitespace-nowrap border-b-2 transition ${tab === tb.id ? 'border-[#1b3a6b] text-[#1b3a6b] bg-blue-50/40' : 'border-transparent text-ink-muted hover:bg-bg-soft'}`}>
                <span>{tb.icon}</span><span>{tb.label}</span>
              </button>
            ))}
          </div>

          <div className="p-6 md:p-8">
            {tab === 'campus' && org && <CampusLife org={org} />}

            {tab === 'overview' && (
              <div className="space-y-6">
                <UniversityOfficialSection uniId={id} uniName={uni.name} org={org} />
                <div><h3 className="font-bold text-lg text-[#1b3a6b] mb-2">{t('dp.uni.about')}</h3><p className="text-ink-muted leading-relaxed">{uni.desc || t('dp.uni.no_desc')}</p></div>
                <div className="grid md:grid-cols-2 gap-4">
                  <InfoRow label={t('dp.uni.info.campus')} value={uni.campus || '-'} />
                  <InfoRow label={t('dp.uni.info.accred')} value={uni.accred || '-'} />
                  <InfoRow label={t('dp.uni.info.founded')} value={uni.founded ? uni.founded.toString() : '-'} />
                  <InfoRow label={t('dp.uni.info.students')} value={uni.students ? uni.students.toLocaleString('en-US') : '-'} />
                </div>
                {uni.paths?.length > 0 && (
                  <div>
                    <h3 className="font-bold text-lg text-[#1b3a6b] mb-3">{t('dp.uni.paths')}</h3>
                    <div className="flex flex-wrap gap-2">{uni.paths.map((p: string) => <span key={p} className="px-3 py-1.5 bg-blue-50 text-[#1b3a6b] rounded-full text-sm font-semibold">{p}</span>)}</div>
                  </div>
                )}
                {uni.notes && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
                    <h3 className="font-bold text-[#1b3a6b] mb-2">{t('dp.uni.notes')}</h3>
                    <p className="text-ink-muted text-sm leading-relaxed whitespace-pre-line">{uni.notes}</p>
                  </div>
                )}
              </div>
            )}

            {tab === 'majors' && (
              <div>
                <h3 className="font-bold text-lg text-[#1b3a6b] mb-4">{t('dp.uni.majors_title')} ({uni.majors?.length || 0})</h3>
                {(uni.majors || []).length === 0 ? <div className="text-center text-ink-subtle py-8">{t('dp.uni.no_majors')}</div> : (
                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3">{(uni.majors || []).map((m: string, i: number) => <div key={i} className="bg-bg-soft border border-line rounded-xl p-4 text-sm font-semibold text-ink-muted">📚 {m}</div>)}</div>
                )}
              </div>
            )}

            {tab === 'reviews' && (
              <div>
                <div className="flex items-center justify-between mb-5">
                  <h3 className="font-bold text-lg text-[#1b3a6b]">{t('dp.uni.reviews_title')}</h3>
                  {canReview && !userAlreadyReviewed && <button onClick={() => setShowReviewForm(true)} className="px-4 py-2 bg-[#1b3a6b] text-white rounded-lg font-bold text-sm">{t('dp.uni.add_review')}</button>}
                </div>
                {!user && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4 text-sm text-blue-900">
                    {t('dp.uni.signin_to_review_pre')} <Link href="/auth/login" className="font-bold underline">{t('dp.uni.signin_link')}</Link> {t('dp.uni.signin_to_review_post')}
                  </div>
                )}
                {user && !canReview && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4 text-sm text-amber-900">
                    {t('dp.uni.gate_pre')} <strong>{uni.short}</strong> {t('dp.uni.gate_mid')} <Link href="/profile" className="font-bold underline">{t('dp.uni.profile_link')}</Link>.
                  </div>
                )}
                {reviews.length === 0 ? (
                  <div className="text-center py-12 bg-bg-soft rounded-xl">
                    <div className="text-5xl mb-3">💬</div>
                    <p className="text-ink-subtle">{t('dp.uni.no_reviews')}</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {reviews.map((r) => (
                      <div key={r.id} className="border border-line rounded-xl p-5">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <div className="font-bold text-ink">{t('dp.uni.alumni_label')}</div>
                            <div className="text-xs text-ink-subtle">{r.status_year || ''} • {new Date(r.created_at).toLocaleDateString(lang === 'ar' ? 'ar' : 'en')}</div>
                          </div>
                          <Stars n={r.rating} />
                        </div>
                        <p className="text-ink-muted text-sm leading-relaxed">{r.text}</p>
                      </div>
                    ))}
                  </div>
                )}
                {showReviewForm && user && <ReviewForm entityType="university" entityId={String(id)} onClose={() => setShowReviewForm(false)} onSubmit={async () => { await loadReviews(); setShowReviewForm(false); }} />}
              </div>
            )}

            {tab === 'admissions' && (
              <div className="space-y-5">
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
                  <h3 className="font-bold text-[#1b3a6b] mb-2">{t('dp.uni.adm.title')}</h3>
                  <div className="grid md:grid-cols-2 gap-3 text-sm">
                    <InfoRow label={t('dp.uni.adm.acceptance')} value={uni.acceptance ? `${uni.acceptance}%` : '-'} />
                    <InfoRow label={t('dp.uni.adm.lang')} value={uni.lang || '-'} />
                    <InfoRow label={t('dp.uni.adm.tuition')} value={uni.tuitionMin === 0 ? t('dp.uni.adm.tuition_free') : (uni.tuitionMin ? `$${uni.tuitionMin}–${uni.tuitionMax}${t('dp.uni.adm.year_suffix')}` : '-')} />
                    <InfoRow label={t('dp.uni.adm.scholarships')} value={uni.scholarships ? t('dp.uni.adm.yes') : t('dp.uni.adm.no')} />
                    {uni.application_deadline && <InfoRow label={t('dp.uni.adm.deadline')} value={uni.application_deadline} />}
                  </div>
                </div>
                {uni.requirements && <div className="bg-surface border border-line rounded-xl p-5"><h3 className="font-bold text-[#1b3a6b] mb-2">{t('dp.uni.adm.req')}</h3><p className="text-ink-muted text-sm leading-relaxed whitespace-pre-line">{uni.requirements}</p></div>}
                {(uni.phone || uni.email || uni.address) && (
                  <div className="bg-surface border border-line rounded-xl p-5">
                    <h3 className="font-bold text-[#1b3a6b] mb-3">{t('dp.uni.adm.contact')}</h3>
                    <div className="space-y-2 text-sm">
                      {uni.phone && <div><span className="text-ink-subtle">{t('dp.uni.adm.phone')}</span> <a href={`tel:${uni.phone}`} className="font-semibold text-[#1b3a6b]" dir="ltr">{uni.phone}</a></div>}
                      {uni.email && <div><span className="text-ink-subtle">{t('dp.uni.adm.email')}</span> <a href={`mailto:${uni.email}`} className="font-semibold text-[#1b3a6b]" dir="ltr">{uni.email}</a></div>}
                      {uni.address && <div><span className="text-ink-subtle">{t('dp.uni.adm.address')}</span> <span className="font-semibold">{uni.address}</span></div>}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-3">
                  {uni.url && <a href={uni.url} target="_blank" rel="noopener noreferrer" className="px-5 py-2.5 bg-[#1b3a6b] text-white rounded-lg font-bold text-sm">{t('dp.uni.cta.apply')}</a>}
                  <Link href="/tools/cost-calculator" className="px-5 py-2.5 border-2 border-[#1b3a6b] text-[#1b3a6b] rounded-lg font-bold text-sm">{t('dp.uni.cta.cost')}</Link>
                  <Link href="/scholarships" className="px-5 py-2.5 border-2 border-[#5cc4b8] text-[#1b3a6b] rounded-lg font-bold text-sm">{t('dp.uni.cta.scholarships')}</Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div><div className="text-2xl font-extrabold text-[#1b3a6b]">{value}</div><div className="text-xs text-ink-subtle mt-1">{label}</div></div>;
}
function InfoRow({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between items-center bg-bg-soft px-4 py-2.5 rounded-lg"><span className="text-ink-subtle text-sm">{label}</span><span className="font-semibold text-ink text-sm">{value}</span></div>;
}

function ReviewForm({ entityType, entityId, onClose, onSubmit }: { entityType: string; entityId: string; onClose: () => void; onSubmit: () => Promise<void> }) {
  const { t, dir } = useI18n();
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [statusYear, setStatusYear] = useState(t('dp.review.s.current'));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const submit = async () => {
    if (!text.trim()) { setErr(t('dp.review.err.empty')); return; }
    setSaving(true); setErr('');
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) { setErr(t('dp.review.err.login')); setSaving(false); return; }
    const { error } = await supabase.from('entity_reviews').upsert({
      user_id: session.user.id, entity_type: entityType, entity_id: entityId,
      rating, text: text.trim(), status_year: statusYear,
    }, { onConflict: 'user_id,entity_type,entity_id' });
    if (error) { setErr(error.message); setSaving(false); return; }
    await onSubmit(); setSaving(false);
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-surface rounded-2xl shadow-2xl w-full max-w-lg p-6" dir={dir}>
        <h2 className="text-xl font-bold text-[#1b3a6b] mb-4">{t('dp.review.modal')}</h2>
        <div className="space-y-4">
          <div><label className="block text-sm font-semibold mb-2">{t('dp.review.rating')}</label>
            <div className="flex gap-1 text-3xl">{[1,2,3,4,5].map((n) => <button key={n} onClick={() => setRating(n)} className={n <= rating ? 'text-yellow-400' : 'text-gray-300'}>★</button>)}</div>
          </div>
          <div><label className="block text-sm font-semibold mb-2">{t('dp.review.status')}</label>
            <select value={statusYear} onChange={(e) => setStatusYear(e.target.value)} className="w-full px-3 py-2 border border-line rounded-lg bg-surface">
              <option value={t('dp.review.s.current')}>{t('dp.review.s.current')}</option>
              <option value={t('dp.review.s.grad_2024')}>{t('dp.review.s.grad_2024')}</option>
              <option value={t('dp.review.s.grad_2023')}>{t('dp.review.s.grad_2023')}</option>
              <option value={t('dp.review.s.grad_old')}>{t('dp.review.s.grad_old')}</option>
            </select></div>
          <div><label className="block text-sm font-semibold mb-2">{t('dp.review.comment')}</label>
            <textarea value={text} onChange={(e) => setText(e.target.value)} className="w-full px-3 py-2 border border-line rounded-lg min-h-[120px]" /></div>
          {err && <div className="bg-red-50 text-red-700 p-3 rounded-lg text-sm">❌ {err}</div>}
          <div className="flex gap-2">
            <button onClick={submit} disabled={saving} className="flex-1 px-5 py-2.5 bg-[#1b3a6b] text-white rounded-lg font-bold disabled:opacity-50">{saving ? t('dp.review.publishing') : t('dp.review.publish')}</button>
            <button onClick={onClose} className="px-5 py-2.5 bg-bg-soft rounded-lg font-bold">{t('dp.review.cancel')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
