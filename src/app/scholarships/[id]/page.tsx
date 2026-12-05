// Scholarship detail page (SSR). Notifications, reminders and the /scholarships
// list all link here. Reads the `scholarships` table by id (or slug) with `*`,
// so it keeps working whether or not the newer columns (source,
// last_verified_at, level) exist yet.
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { buildMetadata } from "@/lib/seo";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ScholarshipSchema } from "@/components/StructuredData";
import EntitySocial from "@/components/social/EntitySocial";
import { daysUntilDeadline, isOpenItem, isRolling } from "@/lib/deadline";
import { toArabicNumerals } from "@/lib/numbers";
import {
  gpaAr, levelInfo, LEVEL_BADGE_AR, realUrl, regionAr, scholarshipTypeAr, verifiedLabelAr,
} from "@/lib/opportunities";

export const revalidate = 3600;

type Row = Record<string, unknown> & {
  id: number;
  name?: string | null;
  org?: string | null;
  amount?: string | null;
  deadline?: string | null;
  type?: string | null;
  fields?: unknown;
  region?: string | null;
  min_gpa?: number | null;
  description?: string | null;
  url?: string | null;
  emoji?: string | null;
  active?: boolean | null;
};

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key) : null;
}

async function getOne(idOrSlug: string): Promise<Row | null> {
  const supabase = client();
  if (!supabase) return null;
  const key = decodeURIComponent(idOrSlug);
  const q = supabase.from("scholarships").select("*");
  const { data, error } = /^\d+$/.test(key)
    ? await q.eq("id", Number(key)).maybeSingle()
    : await q.eq("slug", key).maybeSingle();
  if (error) console.warn("[scholarships/[id]]", error.message);
  return (data as Row | null) || null;
}

function fieldsOf(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String).filter(Boolean);
  if (typeof v === "string" && v) {
    try { const p = JSON.parse(v); return Array.isArray(p) ? p.map(String) : [v]; } catch { return [v]; }
  }
  return [];
}

function daysAr(n: number): string {
  if (n === 1) return "يوم واحد";
  if (n === 2) return "يومان";
  return `${toArabicNumerals(n)} ${n <= 10 ? "أيام" : "يومًا"}`;
}

export async function generateMetadata({ params }: { params: { id: string } }): Promise<Metadata> {
  const s = await getOne(params.id);
  if (!s) return buildMetadata({ title: "منحة غير موجودة", description: "هذه المنحة غير متوفّرة.", path: `/scholarships/${params.id}`, noIndex: true });
  const name = s.name || `منحة #${s.id}`;
  return buildMetadata({
    title: `${name} — منحة دراسيّة`,
    description: s.description || `تفاصيل منحة ${name}: ${s.org || ""} ${s.amount || ""}. الشروط، المجالات، والموعد النهائي للتقديم.`,
    path: `/scholarships/${s.id}`,
    keywords: [name, "منحة دراسية", s.org || "", "منح للطلاب في لبنان"].filter(Boolean) as string[],
    noIndex: !isOpenItem(s),
  });
}

export default async function ScholarshipDetailPage({ params }: { params: { id: string } }) {
  const s = await getOne(params.id);
  if (!s) notFound();

  const name = s.name || `منحة #${s.id}`;
  const open = isOpenItem(s);
  const days = daysUntilDeadline(s.deadline);
  const pastDeadline = days !== null && days < 0;
  const rolling = isRolling(s.deadline);
  const url = realUrl(s.url);
  const fields = fieldsOf(s.fields);
  const typeAr = scholarshipTypeAr(s.type);
  const gpa = gpaAr(s.min_gpa);
  const { level, known: levelKnown } = levelInfo(s);
  const verified = verifiedLabelAr(s);

  let deadlineText = s.deadline || "";
  if (rolling) deadlineText = "مفتوح طوال السنة / بلا موعد محدد";
  else if (open && days !== null) deadlineText += days === 0 ? " — اليوم آخر يوم!" : ` — باقي ${daysAr(days)}`;

  const Row = ({ label, value }: { label: string; value: string }) => (
    <div className="flex justify-between gap-3 border-b border-line py-2.5 text-sm">
      <span className="text-ink-muted shrink-0">{label}</span>
      <span className="font-semibold text-ink text-left">{value}</span>
    </div>
  );

  return (
    <div dir="rtl" className="min-h-screen bg-bg">
      {open && (
        <ScholarshipSchema
          name={name}
          description={(s.description || `${name} — ${s.org || ""} ${s.amount || ""}`).slice(0, 300)}
          provider={s.org || "مسارك"}
          url={`/scholarships/${s.id}`}
        />
      )}
      <main className="max-w-3xl mx-auto px-4 py-8 space-y-5">
        <Breadcrumbs items={[
          { label: "الرئيسية", href: "/" },
          { label: "المنح", href: "/scholarships" },
          { label: name },
        ]} />

        <div className="bg-gradient-hero rounded-3xl p-6 md:p-8 text-white shadow-floaty">
          <div className="flex items-start gap-4">
            <span className="text-5xl shrink-0">{s.emoji || "🏆"}</span>
            <div>
              <h1 className="text-2xl md:text-3xl font-extrabold mb-1">{name}</h1>
              {s.org && <p className="text-white/85">{s.org}</p>}
              <div className="flex flex-wrap gap-2 mt-3">
                {levelKnown && <span className="text-xs font-bold bg-surface/20 px-2.5 py-1 rounded-full">🎓 {LEVEL_BADGE_AR[level]}</span>}
                {typeAr && <span className="text-xs font-bold bg-surface/20 px-2.5 py-1 rounded-full">{typeAr}</span>}
                {verified && <span className="text-xs font-bold bg-emerald-500/30 px-2.5 py-1 rounded-full">✅ {verified}</span>}
              </div>
            </div>
          </div>
        </div>

        {!open && (
          <div className="bg-bg-soft border-2 border-line rounded-2xl p-5 text-center">
            <div className="text-3xl mb-1">⏹</div>
            <p className="font-extrabold text-ink text-lg">انتهى موعد التقديم</p>
            <p className="text-sm text-ink-muted mt-1">
              {pastDeadline
                ? "خلص موعد هالدورة. غالبًا بتنفتح من جديد السنة الجاية، فراجع الموقع الرسمي لتعرف الموعد الجديد."
                : "هالمنحة موقوفة حاليًا لأنها ما عادت متاحة أو ما قدرنا نتأكد منها من مصدرها."}
            </p>
          </div>
        )}

        <EntitySocial itemType="scholarship" itemId={String(s.id)} discussHref="/community/scholarships" />

        <section className="bg-surface rounded-2xl border border-line p-5 md:p-6">
          <h2 className="font-extrabold text-lg mb-3">تفاصيل المنحة</h2>
          {s.amount && <Row label="التغطية / المبلغ" value={s.amount} />}
          {typeAr && <Row label="نوع المنحة" value={typeAr} />}
          <Row label="المرحلة الدراسية" value={levelKnown ? LEVEL_BADGE_AR[level] : "غير محددة (راجع الموقع الرسمي)"} />
          <Row label="الموعد النهائي" value={deadlineText || "غير محدد"} />
          <Row label="المنطقة" value={regionAr(s.region)} />
          <Row label="المعدل المطلوب" value={gpa || "غير محدد"} />
          {fields.length > 0 && (
            <div className="pt-3">
              <span className="text-sm text-ink-muted block mb-2">المجالات</span>
              <div className="flex flex-wrap gap-2">
                {fields.map((f) => <span key={f} className="text-xs font-semibold px-3 py-1 rounded-full bg-bg-soft border border-line">{f}</span>)}
              </div>
            </div>
          )}
          {gpa && (
            <p className="text-xs text-ink-subtle mt-3">
              المعدل مسجّل كنسبة مئوية، والرقم على ٢٠ تقريبي لتقارنه بعلاماتك بالمدرسة. الشرط الدقيق موجود على الموقع الرسمي.
            </p>
          )}
        </section>

        {s.description && (
          <section className="bg-surface rounded-2xl border border-line p-5 md:p-6">
            <h2 className="font-extrabold text-lg mb-3">عن المنحة</h2>
            <p className="text-ink-muted leading-relaxed whitespace-pre-line">{s.description}</p>
          </section>
        )}

        <div className="flex flex-wrap gap-2">
          {open && url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="flex-1 text-center font-bold py-3 rounded-2xl bg-primary text-white hover:bg-primary-dark">
              التقديم من الموقع الرسمي ↗
            </a>
          )}
          {open && !url && (
            <span className="flex-1 text-center font-semibold py-3 rounded-2xl bg-bg-soft text-ink-muted border border-line">
              الرابط الرسمي غير متوفر بعد
            </span>
          )}
          {!open && url && (
            <a href={url} target="_blank" rel="noopener noreferrer" className="flex-1 text-center font-bold py-3 rounded-2xl bg-surface border-2 border-line text-ink-muted hover:border-primary">
              الموقع الرسمي (للاطّلاع) ↗
            </a>
          )}
          <Link href="/scholarships" className="flex-1 text-center font-bold py-3 rounded-2xl bg-surface border-2 border-line text-ink hover:border-primary">
            {open ? "كل المنح" : "المنح المفتوحة الآن"}
          </Link>
        </div>

        {open && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800 text-center">
            💡 تابع مواعيد منحك في <Link href="/scholarships/tracker" className="font-bold underline">متتبّع المنح</Link>
          </div>
        )}
      </main>
    </div>
  );
}
