// Shared helpers for the scholarships / internships / jobs pages.
// The DB is the only source of opportunities (a daily job expires stale rows and
// adds verified new ones), so everything here works on raw rows selected with `*`
// and treats newer columns (url, source, last_verified_at, level) as optional.
import { toArabicNumerals } from '@/lib/numbers';
import { isOpenItem } from '@/lib/deadline';

export { isOpenItem };

// ─── Scholarship type / region / GPA labels ──────────────────────────────────
export const SCH_TYPE_AR: Record<string, string> = {
  merit: 'جدارة',
  need: 'حاجة مادية',
  mixed: 'جدارة وحاجة',
  program: 'برنامج',
};

export function scholarshipTypeAr(type: string | null | undefined): string | null {
  if (!type) return null;
  return SCH_TYPE_AR[type] || type;
}

export function regionAr(region: string | null | undefined): string {
  if (!region || region === 'all' || region === 'الكل') return 'كل لبنان';
  return region;
}

/** min_gpa is stored as a percentage. Show it honestly, with the /20 equivalent. */
export function gpaAr(minGpa: number | string | null | undefined): string | null {
  const pct = Number(minGpa);
  if (!pct || !Number.isFinite(pct) || pct <= 0 || pct > 100) return null;
  const on20 = Math.round((pct / 100) * 20 * 2) / 2; // nearest half point
  const on20s = String(on20).replace('.', '٫');
  return `معدل ${toArabicNumerals(pct)}٪ تقريبًا (≈ ${toArabicNumerals(on20s)}/٢٠)`;
}

/** A link a student can actually open (not "#", not empty). */
export function realUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const u = url.trim();
  if (!u || u === '#' || !/^https?:\/\//i.test(u)) return null;
  return u;
}

// ─── Study level ─────────────────────────────────────────────────────────────
export type StudyLevel = 'undergrad' | 'grad' | 'any';
export type LevelFilter = 'undergrad' | 'grad' | 'all';

const GRAD_RE = /ماجستير|ماستر|دكتوراه|دكتوراة|دراسات عليا|الدراسات العليا|زمالة بحث|\bmasters?\b|master's|\bph\.?d\b|\bgraduate\b|postgraduate|post-graduate|doctoral|\bmba\b|postdoc/i;
const UNDERGRAD_RE = /بكالوريوس|البكالوريا|ليسانس|الثانوية|ثانوي|أوائل|اوائل|طلاب المدارس|سنة أولى جامعة|undergraduate|bachelor|high school|school leavers/i;

/**
 * The `level` column wins when set ('undergrad' | 'grad' | 'any'); otherwise the
 * level is read from the name / description / tag / fields text.
 */
export function inferLevel(row: Record<string, unknown>): StudyLevel {
  return levelInfo(row).level;
}

/**
 * Level plus whether we actually know it. `known` is false when neither the
 * column nor the text says anything; the row then counts as 'any' for filtering
 * but the UI should not claim a level.
 */
export function levelInfo(row: Record<string, unknown>): { level: StudyLevel; known: boolean } {
  const col = typeof row.level === 'string' ? row.level.trim().toLowerCase() : '';
  if (col === 'undergrad' || col === 'grad' || col === 'any') return { level: col, known: true };
  const text = [row.name, row.name_ar, row.name_en, row.title, row.description, row.description_short_ar,
    row.tag, Array.isArray(row.fields) ? (row.fields as unknown[]).join(' ') : row.fields]
    .filter(Boolean).join(' ');
  const g = GRAD_RE.test(text);
  const u = UNDERGRAD_RE.test(text);
  if (g && !u) return { level: 'grad', known: true };
  if (u && !g) return { level: 'undergrad', known: true };
  return { level: 'any', known: g && u };
}

/** Level from scholarships_global degree codes (bachelor / master / phd / postdoc). */
export function levelFromDegreeCodes(codes: (string | null | undefined)[]): StudyLevel | null {
  const c = codes.filter(Boolean) as string[];
  if (!c.length) return null;
  const ug = c.includes('bachelor');
  const gr = c.some(x => x !== 'bachelor');
  if (ug && gr) return 'any';
  return ug ? 'undergrad' : 'grad';
}

export function matchesLevel(level: StudyLevel, filter: LevelFilter): boolean {
  if (filter === 'all' || level === 'any') return true;
  return level === filter;
}

export const LEVEL_OPTIONS: { key: LevelFilter; ar: string }[] = [
  { key: 'undergrad', ar: 'جامعي' },
  { key: 'grad', ar: 'دراسات عليا' },
  { key: 'all', ar: 'الكل' },
];

export const LEVEL_BADGE_AR: Record<StudyLevel, string> = {
  undergrad: 'جامعي',
  grad: 'دراسات عليا',
  any: 'جامعي ودراسات عليا',
};

/**
 * Commonwealth Scholarships (UK) are only for citizens of Commonwealth countries,
 * and Lebanon is not a member, so they are hidden / flagged for Lebanese students.
 */
export function isCommonwealth(s: { slug?: unknown; name_en?: unknown; name?: unknown }): boolean {
  return /commonwealth|الكومنولث/i.test(`${s.slug || ''} ${s.name_en || ''} ${s.name || ''}`);
}

// ─── Internships / jobs ──────────────────────────────────────────────────────
function textOf(row: Record<string, unknown>): string {
  const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]).join(' ') : typeof v === 'string' ? v : '');
  return [row.title, row.tag, row.type, row.duration, row.description, arr(row.requirements), arr(row.skills)]
    .filter(Boolean).join(' ');
}

/** Entry-level job rows (the daily job tags them '💼 وظيفة'). */
export function isJobRow(row: Record<string, unknown>): boolean {
  const tag = String(row.tag || '');
  const type = String(row.type || '');
  const kind = String(row.kind || '');
  return tag.includes('وظيفة') || type === 'وظيفة' || kind === 'job';
}

const UNI_REQUIRED_RE = /سنة\s*\d|\byear\s*\d|خر[يّ]+ج|بكالوريوس|ماجستير|\bdegree\b|\bgpa\b|كلية|ترخيص|تخصص ذي صلة|طالب (?:جامعي|هندسة|تمريض|طب)/i;
const NO_DEGREE_RE = /لا يشترط|لا يُشترط|بدون شهادة|بلا شهادة|no degree|طلاب المدارس|طلاب الثانوي|ثانوي|high school|1[5-8]\+|1[5-8] سنة/i;
const SUMMER_RE = /صيف|صيفي|summer/i;

/**
 * Suitable for school students: volunteering, a summer programme, or no degree
 * required — and nothing in the requirements asks for a university year/degree.
 */
export function isSchoolFriendly(row: Record<string, unknown>): boolean {
  const reqs = Array.isArray(row.requirements) ? (row.requirements as unknown[]).join(' ') : String(row.requirements || '');
  if (UNI_REQUIRED_RE.test(reqs)) return false;
  const all = textOf(row);
  const volunteer = String(row.type || '') === 'تطوعي' || /تطو[ّ]?ع|volunteer/i.test(all);
  return volunteer || SUMMER_RE.test(all) || NO_DEGREE_RE.test(all);
}

// ─── Regions ─────────────────────────────────────────────────────────────────
export const REGION_FILTERS = ['الكل', 'بيروت', 'جبل لبنان', 'الشمال', 'الجنوب', 'البقاع', 'عن بُعد'] as const;
export type RegionFilter = (typeof REGION_FILTERS)[number];

const REGION_WORDS: Record<Exclude<RegionFilter, 'الكل'>, RegExp> = {
  'بيروت': /بيروت|beirut/i,
  'جبل لبنان': /جبل|المتن|كسروان|جونية|الشوف|بعبدا|عاليه|جبيل|mount lebanon/i,
  'الشمال': /الشمال|شمال|طرابلس|عكار|زغرتا|البترون|الكورة|المنية|الضنية|بشري|north|tripoli/i,
  'الجنوب': /الجنوب|جنوب|صيدا|صور|النبطية|south/i,
  'البقاع': /البقاع|بقاع|زحلة|بعلبك|الهرمل|bekaa/i,
  'عن بُعد': /عن ب[ُ]?عد|remote|أونلاين|اونلاين|online/i,
};

export function matchesRegion(row: Record<string, unknown>, filter: RegionFilter): boolean {
  if (filter === 'الكل') return true;
  const region = String(row.region || '');
  if (filter === 'عن بُعد') return Boolean(row.remote) || REGION_WORDS['عن بُعد'].test(region);
  // "all" / "كل لبنان" rows are open to every region.
  if (!region || region === 'all' || /كل لبنان|جميع المناطق|لبنان$/.test(region)) return true;
  return REGION_WORDS[filter].test(region);
}

// ─── Verification ────────────────────────────────────────────────────────────
/** Days since last_verified_at, or null when the row was never verified. */
export function verifiedDaysAgo(row: Record<string, unknown>, now: Date = new Date()): number | null {
  const v = row.last_verified_at;
  if (typeof v !== 'string' || !v) return null;
  const t = new Date(v).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((now.getTime() - t) / 86400000));
}

export function verifiedLabelAr(row: Record<string, unknown>): string | null {
  const d = verifiedDaysAgo(row);
  if (d === null) return null;
  if (d === 0) return 'تم التحقق اليوم';
  if (d === 1) return 'تم التحقق أمس';
  return `تم التحقق قبل ${toArabicNumerals(d)} أيام`;
}

// ─── Applied-to internships (localStorage) ───────────────────────────────────
export const APPLIED_KEY = 'masarak_applied_internships';
/** Same key the application tracker (/tools/application-tracker) reads. */
export const TRACKER_KEY = 'masarak_applications';
