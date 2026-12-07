// Where a number that can change a student's decision comes from.
// Fees, admission rates, employment rates and salaries are shown with their
// year and source when we have them, and as an estimate to confirm when we do
// not. Every such block offers a way to report a wrong figure; the report goes
// to the support inbox, where an editor checks it and edits the record in the
// admin dashboard (nothing is changed automatically). The link itself is
// correctionMailto in src/lib/contact.ts.

export type Provenance = {
  /** Official page the figure was taken from, if any. */
  sourceUrl?: string | null;
  /** Human name of the source, e.g. "موقع الجامعة". */
  sourceName?: string | null;
  /** Academic or calendar year the figure is for, e.g. "2026-2027". */
  year?: string | null;
  /** When an editor last checked the record. */
  verifiedAt?: string | null;
};

export type ProvenanceKind = "official" | "estimate";

/** A figure counts as official only when it names a source page. */
export function provenanceKind(p: Provenance): ProvenanceKind {
  return p.sourceUrl ? "official" : "estimate";
}

/** "2026-12-05" → "كانون الأول 2026"; anything unreadable → null. */
export function verifiedMonth(iso: string | null | undefined, locale: "ar" | "en" = "ar"): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const AR = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  const EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${(locale === "ar" ? AR : EN)[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
