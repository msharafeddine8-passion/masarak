// /jobs — entry-level jobs (0–2 years experience) in Lebanon or remote.
// Source: `internships` rows the daily refresh job tags as jobs ('💼 وظيفة').
// Only open rows (active and not past the deadline) are listed; nothing is made up.
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { buildMetadata } from "@/lib/seo";
import Breadcrumbs from "@/components/Breadcrumbs";
import { daysUntilDeadline, isOpenItem, isRolling } from "@/lib/deadline";
import { toArabicNumerals } from "@/lib/numbers";
import { isJobRow, matchesRegion, realUrl, regionAr, REGION_FILTERS, verifiedLabelAr, type RegionFilter } from "@/lib/opportunities";

export const revalidate = 3600;

export const metadata = buildMetadata({
  title: "وظائف للمبتدئين في لبنان — فرص عمل أولى",
  description: "وظائف لحديثي التخرّج وأصحاب الخبرة القليلة في لبنان وعن بُعد، من مصادرها الرسمية. منعرض بس الوظائف المفتوحة للتقديم.",
  path: "/jobs",
  keywords: ["وظائف لبنان", "وظائف للخريجين", "entry level jobs Lebanon", "وظيفة أولى", "وظائف عن بعد"],
});

type Row = Record<string, unknown>;

async function getJobs(): Promise<{ rows: Row[]; failed: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { rows: [], failed: true };
  const supabase = createClient(url, key);
  const { data, error } = await supabase.from("internships").select("*").order("id", { ascending: false });
  if (error) return { rows: [], failed: true };
  const rows = ((data || []) as Row[]).filter(r => isJobRow(r) && isOpenItem({ active: r.active as boolean | null, deadline: r.deadline as string | null }));
  rows.sort((a, b) => (daysUntilDeadline(a.deadline as string) ?? 9999) - (daysUntilDeadline(b.deadline as string) ?? 9999));
  return { rows, failed: false };
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).map(String) : []);

export default async function JobsPage({ searchParams }: { searchParams: { region?: string } }) {
  const { rows, failed } = await getJobs();
  const region = (REGION_FILTERS as readonly string[]).includes(searchParams.region || "") ? (searchParams.region as RegionFilter) : "الكل";
  const jobs = rows.filter(r => matchesRegion(r, region));

  return (
    <div dir="rtl" className="min-h-screen bg-bg">
      <main className="max-w-5xl mx-auto px-4 py-8">
        <Breadcrumbs items={[{ label: "الرئيسية", href: "/" }, { label: "الوظائف" }]} />

        <div className="bg-gradient-hero rounded-4xl p-8 md:p-10 mb-6 text-white shadow-floaty relative overflow-hidden mt-3">
          <div className="absolute inset-0 bg-pattern-dots opacity-15" style={{ backgroundSize: "20px 20px" }} />
          <div className="relative flex items-center gap-5">
            <div className="text-6xl">💼</div>
            <div>
              <h1 className="text-3xl md:text-4xl font-extrabold mb-1">وظائف للمبتدئين</h1>
              <p className="text-white/90">
                {failed
                  ? "ما قدرنا نحمّل الوظائف هلّق."
                  : <>
                      <strong className="text-mint">{toArabicNumerals(rows.length)}</strong> {rows.length === 1 ? "وظيفة مفتوحة" : "وظيفة مفتوحة للتقديم"} لحديثي التخرّج وأصحاب الخبرة القليلة (٠–٢ سنة)
                    </>}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-surface rounded-2xl p-4 shadow-sm border border-line mb-5 flex flex-wrap gap-1.5 items-center">
          <span className="text-xs font-bold text-ink-subtle ml-1">المنطقة:</span>
          {REGION_FILTERS.map(r => (
            <Link key={r} href={r === "الكل" ? "/jobs" : `/jobs?region=${encodeURIComponent(r)}`}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${region === r ? "bg-primary text-white border-primary" : "bg-bg-soft border-line text-ink-muted hover:border-primary/40"}`}>
              {r}
            </Link>
          ))}
        </div>

        {jobs.length === 0 ? (
          <div className="bg-surface rounded-2xl border border-line p-10 text-center">
            <div className="text-5xl mb-3">{failed ? "⚠️" : "🗂️"}</div>
            <p className="font-extrabold text-ink text-lg mb-2">
              {failed ? "صار خطأ بتحميل الوظائف" : region === "الكل" ? "ما في وظائف مفتوحة حاليًا" : `ما في وظائف مفتوحة حاليًا بـ${region}`}
            </p>
            <p className="text-sm text-ink-muted max-w-lg mx-auto leading-relaxed mb-5">
              {failed
                ? "جرّب تحدّث الصفحة بعد شوي."
                : "منضيف الوظائف بس بعد ما نتأكد إنها حقيقية ومفتوحة من مصدرها الرسمي، ومنشيلها أول ما يخلص موعدها. لهيك القائمة أحيانًا بتكون قصيرة أو فاضية. بالوقت الحالي فيك تشوف فرص التدريب والتطوّع، أو تجهّز سيرتك الذاتية."}
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              <Link href="/internships/hub" className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold">🚀 فرص التدريب</Link>
              <Link href="/tools/cv-builder" className="px-4 py-2 rounded-xl bg-bg-soft border border-line text-sm font-bold text-ink-muted">📄 جهّز سيرتك الذاتية</Link>
              {region !== "الكل" && <Link href="/jobs" className="px-4 py-2 rounded-xl bg-bg-soft border border-line text-sm font-bold text-ink-muted">كل المناطق</Link>}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {jobs.map(j => {
              const url = realUrl(j.url);
              const deadline = String(j.deadline || "");
              const days = daysUntilDeadline(deadline);
              const verified = verifiedLabelAr(j);
              const reqs = arr(j.requirements);
              return (
                <article key={String(j.id)} className="bg-surface rounded-2xl border border-line shadow-sm p-5">
                  <div className="flex items-start gap-4 flex-wrap">
                    <div className="text-4xl">{String(j.company_emoji || "💼")}</div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        {j.sector ? <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{String(j.sector)}</span> : null}
                        {j.remote ? <span className="text-xs font-bold bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full">🌐 عن بُعد</span> : null}
                      </div>
                      <h2 className="font-extrabold text-ink text-base">{String(j.title || "")}</h2>
                      <p className="text-sm text-primary font-semibold">{String(j.company || "")}</p>
                      {j.description ? <p className="text-sm text-ink-muted mt-2 leading-relaxed">{String(j.description)}</p> : null}
                      {reqs.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {reqs.slice(0, 4).map(r => <li key={r} className="text-xs text-ink-muted flex gap-2"><span className="text-primary">•</span>{r}</li>)}
                        </ul>
                      )}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-xs text-ink-subtle">
                        <span>📍 {j.remote ? "عن بُعد" : regionAr(j.region as string)}</span>
                        {j.stipend && j.stipend !== "غير محدد" ? <span>💰 {String(j.stipend)}</span> : null}
                        <span className={days !== null && days <= 7 ? "text-red-600 font-semibold" : ""}>
                          ⏰ {isRolling(deadline) ? "مفتوح طوال السنة" : `آخر موعد: ${deadline}`}
                        </span>
                        {verified && <span className="text-emerald-600 font-semibold">✅ {verified}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4">
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer" className="block w-full text-center text-sm font-bold py-2.5 rounded-xl bg-primary text-white hover:bg-primary-dark">
                        قدّم من الإعلان الرسمي ↗
                      </a>
                    ) : (
                      <span className="block w-full text-center text-sm font-semibold py-2.5 rounded-xl bg-bg-soft text-ink-subtle">الرابط الرسمي غير متوفر بعد</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <p className="text-center text-xs text-ink-subtle mt-8">
          تأكّد دايمًا من الشروط والموعد على الإعلان الرسمي قبل ما تقدّم. مسارك ما بيطلب منك أي رسوم للتقديم.
        </p>
      </main>
    </div>
  );
}
