// Universities — detail page (Server Component).
// Metadata + CollegeOrUniversity/Breadcrumb JSON-LD are supplied by layout.tsx.
//
// Identity: the database id. The title, breadcrumb, JSON-LD and the body all
// come from the same record (fetchUniversityById), so they can never name two
// different universities. Until 2026-12 the body came from the static copy in
// ../data, which had its own numbering: /universities/10 showed AUST in the
// title and LIU in the content. The static copy is now generated from the
// database (scripts/sync-universities-fallback.mjs) and is only a fallback.
// The client island still refetches on mount to pick up org edits.
import { UNIVERSITIES } from "@/app/universities/data";
import { fetchUniversityById } from "@/lib/entities";
import UniversityDetailClient from "./UniversityDetailClient";

export function generateStaticParams() {
  return UNIVERSITIES.map((u) => ({ id: String(u.id) }));
}

export default async function UniversityDetailPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  let initialUni: any = null;
  if (Number.isFinite(id) && id > 0) {
    try {
      initialUni = await fetchUniversityById(id);
    } catch {
      initialUni = UNIVERSITIES.find((u) => u.id === id) ?? null;
    }
  }
  return <UniversityDetailClient initialUni={initialUni} id={id} />;
}
