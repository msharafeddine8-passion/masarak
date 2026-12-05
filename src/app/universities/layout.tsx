import { buildMetadata } from "@/lib/seo";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { UNIVERSITIES } from "./data";

export const revalidate = 3600;

export const metadata = buildMetadata({
  title: "دليل الجامعات 2026 — مقارنة، رسوم، تخصصات",
  description:
    "قارن بين الجامعات في المنطقة العربية والعالم: الرسوم، التخصصات، شروط القبول، ومعدلات التوظيف — كل المعلومات في مكان واحد.",
  path: "/universities",
  keywords: ["دليل الجامعات","أفضل الجامعات","مقارنة جامعات","رسوم الجامعات","قبول الجامعات","تخصصات جامعية"],
});

type IndexRow = { id: number; name: string; emoji: string | null; region: string | null; campus: string | null; campuses?: string[] | null };

// Live list from the `universities` table, so the count and the ids match the
// detail pages (the static ./data copy had 35 entries with different ids).
// Falls back to the static copy only if the database can't be reached.
async function getIndex(): Promise<IndexRow[]> {
  const u = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const k = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (u && k) {
    try {
      const { data, error } = await createClient(u, k)
        .from("universities")
        .select("*")
        .eq("is_active", true)
        .order("id");
      if (!error && data && data.length > 0) return data as IndexRow[];
    } catch {
      /* fall through to the static copy */
    }
  }
  return UNIVERSITIES.map((x) => ({ id: x.id, name: x.name, emoji: x.emoji, region: x.region, campus: x.campus }));
}

const toArabicDigits = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

// Server-rendered SEO link index — visible to crawlers even when the interactive
// listing is client-rendered. Each entity gets a real anchor link.
export default async function UniversitiesLayout({ children }: { children: React.ReactNode }) {
  const list = await getIndex();
  return (
    <>
      {children}
      <nav aria-label="كل الجامعات" className="bg-surface border-t border-line py-10" dir="rtl">
        <div className="max-w-6xl mx-auto px-4">
          <h2 className="text-2xl font-extrabold text-[#012730] mb-2">كل الجامعات (تصفّح سريع)</h2>
          <p className="text-sm text-ink-muted mb-5">{toArabicDigits(list.length)} جامعة في لبنان — اضغط الاسم للذهاب لصفحة التفاصيل</p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-2 text-sm">
            {list.map(u => (
              <li key={u.id}>
                <Link
                  href={`/universities/${u.id}`}
                  className="text-[#1b3a6b] hover:underline font-semibold flex items-center gap-2"
                >
                  <span>{u.emoji || "🏛️"}</span>
                  <span>{u.name}</span>
                  <span className="text-xs text-ink-subtle font-normal">— {u.campuses?.length ? u.campuses.join("، ") : u.campus || u.region}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </>
  );
}
