// Student journeys: "بأي مرحلة إنت؟" → "شو بدك تعمل اليوم؟" → one concrete step.
//
// Pure functions only (no React, no fetch, no "@/" imports) so they run in the
// node tests. Pages pass in the real data (schools, institutes, universities).
// Nothing here invents a fact: when the data does not say something, the
// journey shows it as a question to ask the institution.

export type StageId = "grade9" | "secondary" | "vocational" | "university" | "graduate";

export type StageAction = { id: string; ar: string; en: string; href: string };
export type Stage = { id: StageId; emoji: string; ar: string; en: string; hintAr: string; hintEn: string; actions: StageAction[] };

export const STAGES: Stage[] = [
  {
    id: "grade9", emoji: "🧭", ar: "صف تاسع (بريفيه)", en: "Grade 9 (Brevet)",
    hintAr: "ثانوي عام أو معهد مهني؟", hintEn: "General secondary or a vocational institute?",
    actions: [
      { id: "compare", ar: "قارن بين ثانوية ومعهد قريبين منك", en: "Compare a secondary school and an institute near you", href: "/start/grade-9" },
      { id: "vocational", ar: "شوف الاختصاصات المهنية بعد التاسع", en: "See vocational specialties after grade 9", href: "/vocational" },
      { id: "interests", ar: "اكتشف اهتماماتك", en: "Discover your interests", href: "/career-dna" },
    ],
  },
  {
    id: "secondary", emoji: "📚", ar: "ثانوي", en: "Secondary",
    hintAr: "اختيار الفرع، أو التقديم للجامعة", hintEn: "Choosing a branch, or applying to university",
    actions: [
      { id: "apply", ar: "قارن برنامجين جامعيين وخطّط للتقديم", en: "Compare two university programmes and plan applying", href: "/start/secondary" },
      { id: "branch", ar: "ساعدني بالفرع (علوم، اجتماع، آداب)", en: "Help me choose a branch", href: "/start/secondary?mode=branch" },
      { id: "scholarships", ar: "شوف المنح المفتوحة اليوم", en: "See scholarships open today", href: "/scholarships" },
    ],
  },
  {
    id: "vocational", emoji: "🛠️", ar: "مهني (BT / TS)", en: "Vocational (BT / TS)",
    hintAr: "كمّل دراسة أو ابدأ شغل", hintEn: "Continue studying or start working",
    actions: [
      { id: "plan", ar: "خطّتي: كمّل دراسة أو إبدأ شغل", en: "My plan: continue studying or start working", href: "/start/vocational" },
      { id: "continue", ar: "شوف كل الاختصاصات المهنية", en: "See all vocational specialties", href: "/vocational" },
            { id: "cv", ar: "حضّر سيرتك الذاتية", en: "Prepare your CV", href: "/tools/cv-builder" },
    ],
  },
  {
    id: "university", emoji: "🎓", ar: "جامعي", en: "University",
    hintAr: "تدريب، مشروع، أو تغيير اختصاص", hintEn: "Internship, project, or changing major",
    actions: [
      { id: "internship", ar: "لاقي تدريب يناسب اختصاصك ووقتك، واسأل عن احتسابه", en: "Find an internship that fits your week, and ask about credit", href: "/start/university" },
      { id: "track", ar: "تابع طلباتي ومواعيدها", en: "Track my applications and dates", href: "/tools/application-tracker" },
      { id: "skills", ar: "شو المهارات الناقصتني؟", en: "Which skills am I missing?", href: "/tools/skill-gap" },
    ],
  },
  {
    id: "graduate", emoji: "💼", ar: "خرّيج", en: "Graduate",
    hintAr: "أول وظيفة أو دراسات عليا", hintEn: "First job or graduate studies",
    actions: [
      { id: "job", ar: "خطّة أول وظيفة", en: "First-job plan", href: "/start/graduate" },
      { id: "interview", ar: "تمرّن على مقابلة", en: "Practise an interview", href: "/tools/interview-prep" },
      { id: "masters", ar: "دراسات عليا وتمويلها", en: "Graduate studies and funding", href: "/start/graduate?mode=study" },
    ],
  },
];

export function stageById(id: string | null | undefined): Stage | null {
  return STAGES.find((s) => s.id === id) ?? null;
}

// ── Regions ────────────────────────────────────────────────────────────────
// Free-text regions in the data ("الشمال (طرابلس)", "حلات", "بيروت وبيبلوس"…)
// mapped to Lebanese governorates. "everywhere" = several branches: may be near.
export type Area = "north" | "beirut" | "mount" | "south" | "bekaa" | "everywhere" | "unknown";

const AREA_WORDS: [Area, RegExp][] = [
  ["everywhere", /كل لبنان|فروع متعددة|وفروع/],
  ["north", /الشمال|طرابلس|الكورة|البترون|عكار|زغرتا|المنية|الضنية|الميناء/],
  ["south", /الجنوب|صيدا|صور|النبطية|زهراني/],
  ["bekaa", /البقاع|زحلة|بعلبك/],
  ["beirut", /بيروت/],
  ["mount", /جبل لبنان|جبيل|بيبلوس|حلات|كسروان|المتن|بعبدا|الشوف|عاليه|دامور|دير القمر|الفنار|مشرف|عيناب|برج حمود|سهل علما/],
];

export function areaOf(region: string | null | undefined): Area {
  const r = String(region ?? "");
  for (const [a, re] of AREA_WORDS) if (re.test(r)) return a;
  return "unknown";
}

export const AREA_NAME: Record<Exclude<Area, "unknown" | "everywhere">, { ar: string; en: string }> = {
  north: { ar: "الشمال (طرابلس وجوارها)", en: "North (Tripoli area)" },
  beirut: { ar: "بيروت", en: "Beirut" },
  mount: { ar: "جبل لبنان", en: "Mount Lebanon" },
  south: { ar: "الجنوب", en: "South" },
  bekaa: { ar: "البقاع", en: "Bekaa" },
};

export type Proximity = "near" | "maybe" | "far";
export function proximity(studentArea: Area, placeRegion: string): Proximity {
  const a = areaOf(placeRegion);
  if (a === "everywhere" || a === "unknown") return "maybe";
  if (a === studentArea) return "near";
  // Beirut and Mount Lebanon are a short trip from each other.
  if ((a === "beirut" && studentArea === "mount") || (a === "mount" && studentArea === "beirut")) return "maybe";
  return "far";
}

// ── Interests → majors (university) and sectors (vocational) ────────────────
export type InterestId = "computer" | "engineering" | "business" | "health" | "arts" | "law" | "education" | "trades";
export const INTERESTS: { id: InterestId; ar: string; en: string; major: RegExp; sector: RegExp }[] = [
  { id: "computer", ar: "كمبيوتر وبرمجة", en: "Computers & coding", major: /حاسوب|كمبيوتر|معلومات|معلوماتية|برمج|computer|informat/i, sector: /معلومات|كمبيوتر|حاسوب|برمج|شبكات|إلكترون/ },
  { id: "engineering", ar: "هندسة", en: "Engineering", major: /هندس/, sector: /كهرباء|ميكانيك|إلكترون|تبريد/ },
  { id: "business", ar: "أعمال ومحاسبة", en: "Business & accounting", major: /أعمال|إدارة|محاسب|اقتصاد|تسويق/, sector: /محاسب|إدارة|تسويق|فندق|سياح|أعمال/ },
  { id: "health", ar: "صحة وتمريض", en: "Health & nursing", major: /طب|تمريض|صيدل|صحة|مختبر/, sector: /تمريض|صحة|مختبر/ },
  { id: "arts", ar: "فنون وتصميم وإعلام", en: "Arts, design & media", major: /فنون|تصميم|إعلام|عمارة|موسيق/, sector: /تصميم|فنون|غرافيك|جرافيك|تصوير|إعلام/ },
  { id: "law", ar: "حقوق وعلوم سياسية", en: "Law & politics", major: /حقوق|قانون|سياس/, sector: /^$/ },
  { id: "education", ar: "تعليم ولغات", en: "Teaching & languages", major: /تربية|آداب|ترجمة|لغ/, sector: /تربية|حضانة/ },
  { id: "trades", ar: "شغل بالإيدين (كهرباء، ميكانيك، مطبخ)", en: "Hands-on trades", major: /^$/, sector: /كهرباء|ميكانيك|طهي|طبخ|فندق|تبريد|بناء|نجار|حداد|CNC|هيدروليك/ },
];
export function interestById(id: string | null | undefined) {
  return INTERESTS.find((i) => i.id === id) ?? null;
}

// ── Grade 9: one secondary school + one institute ───────────────────────────
type SchoolLike = { id: number; name: string; region: string; area?: string; type: string; lang?: string; feesMin?: number | null; feesMax?: number | null; website?: string };
type InstituteLike = { id: number; name: string; region: string; type: string; specialties: string[]; website?: string };

/** Schools that teach the general secondary track, nearest first (vocational schools excluded). */
export function secondaryOptions<T extends SchoolLike>(schools: T[], area: Area): T[] {
  const rank = { near: 0, maybe: 1, far: 2 } as const;
  return schools
    .filter((s) => s.type !== "مهنية")
    .map((s) => ({ s, p: proximity(area, `${s.region} ${s.area ?? ""}`) }))
    .sort((a, b) => rank[a.p] - rank[b.p] || (a.s.type === "رسمية" ? -1 : 0) - (b.s.type === "رسمية" ? -1 : 0))
    .map((x) => x.s);
}

/** Institutes nearest first; those teaching a specialty matching the interest come first within the same distance. */
export function instituteOptions<T extends InstituteLike>(institutes: T[], area: Area, interest: InterestId | null): T[] {
  const rank = { near: 0, maybe: 1, far: 2 } as const;
  const re = interest ? interestById(interest)?.sector : null;
  const fits = (i: T) => (re && i.specialties.some((s) => re.test(s)) ? 0 : 1);
  return [...institutes].sort((a, b) => rank[proximity(area, a.region)] - rank[proximity(area, b.region)] || fits(a) - fits(b));
}

/** Monthly travel cost from what the student pays per school day (22 school days a month). */
export function monthlyTravel(perDay: number | null | undefined): number | null {
  if (perDay == null || !Number.isFinite(perDay) || perDay <= 0) return null;
  return Math.round(perDay * 22);
}

/** Questions to take on a visit. Facts we do not hold become questions, never guesses. */
export function visitQuestions(kind: "school" | "institute"): { ar: string; en: string }[] {
  const common = [
    { ar: "شو لغة التدريس بكل مادة؟", en: "What is the teaching language of each subject?" },
    { ar: "كيف بيكون نهار دراسي عادي، ومن أيّا ساعة لأيّا ساعة؟", en: "What does a normal school day look like, and its hours?" },
    { ar: "قدّيش الرسوم هالسنة، وشو بيدخل فيها (كتب، نقل، تسجيل)؟", en: "What are this year's fees and what do they include?" },
  ];
  if (kind === "institute") {
    return [
      ...common,
      { ar: "كم ساعة بالأسبوع بالمشغل أو المختبر، وكم ساعة نظري؟", en: "How many hours a week in the workshop vs theory?" },
      { ar: "بعد الـBT، هل فيني كمّل TS عندكن أو وين؟ وشو الشروط هالسنة؟", en: "After the BT, where can I continue to TS, and on what conditions this year?" },
      { ar: "في تدريب عند شركات خلال الدراسة؟", en: "Is there a work placement during the studies?" },
    ];
  }
  return [
    ...common,
    { ar: "أي فروع بتفتحوا بالثانوي (علوم عامة، علوم حياة، اجتماع واقتصاد، آداب)؟", en: "Which secondary branches do you offer?" },
    { ar: "في دعم أو صفوف تقوية للرسمي؟", en: "Is there support for the official exams?" },
  ];
}

// ── Secondary → university ──────────────────────────────────────────────────
type UniLike = { id: number; name: string; short: string; region: string; majors: string[]; tuitionMin: number | null; tuitionMax: number | null; lang?: string; url?: string };

export type BudgetFit = "within" | "maybe" | "over" | "unknown";
export function budgetFit(u: { tuitionMin: number | null; tuitionMax: number | null }, budget: number | null): BudgetFit {
  if (budget == null || budget <= 0) return "unknown";
  if (u.tuitionMin == null && u.tuitionMax == null) return "unknown";
  const lo = u.tuitionMin ?? u.tuitionMax!;
  const hi = u.tuitionMax ?? u.tuitionMin!;
  if (hi <= budget) return "within";
  if (lo <= budget) return "maybe";
  return "over";
}

export type ProgrammeOption<U extends UniLike> = { uni: U; programme: string; proximity: Proximity; fit: BudgetFit };

/** Programmes matching the interest, nearest and most affordable first. Unknown fees are kept, last. */
export function programmeOptions<U extends UniLike>(unis: U[], area: Area, interest: InterestId, budget: number | null): ProgrammeOption<U>[] {
  const re = interestById(interest)?.major;
  if (!re) return [];
  const p = { near: 0, maybe: 1, far: 2 } as const;
  const f = { within: 0, maybe: 1, unknown: 2, over: 3 } as const;
  const out: ProgrammeOption<U>[] = [];
  for (const u of unis) {
    const programme = u.majors.find((m) => re.test(m));
    if (!programme) continue;
    out.push({ uni: u, programme, proximity: proximity(area, u.region), fit: budgetFit(u, budget) });
  }
  return out.sort((a, b) => p[a.proximity] - p[b.proximity] || f[a.fit] - f[b.fit] || (a.uni.tuitionMin ?? 1e9) - (b.uni.tuitionMin ?? 1e9));
}

/** Link to the cost calculator, set up for one university, with or without a scholarship. */
export function calculatorLink(short: string, scholarshipPercent = 0, transportMonthly?: number | null): string {
  const q = new URLSearchParams({ uni: short });
  if (scholarshipPercent > 0) q.set("scholarship", String(scholarshipPercent));
  if (transportMonthly && transportMonthly > 0) q.set("transport", String(transportMonthly));
  return `/tools/cost-calculator?${q.toString()}`;
}

/** A general list; each university sets its own — the page says so. */
export const APPLICATION_DOCUMENTS: { ar: string; en: string }[] = [
  { ar: "إفادة علامات الصفوف الثانوية (أو آخر سنتين)", en: "Secondary school transcripts (or the last two years)" },
  { ar: "الشهادة الرسمية أو إفادة نجاح (بعد صدور النتائج)", en: "Official exam certificate or pass statement (after results)" },
  { ar: "إخراج قيد أو هوية، وصور شمسية", en: "ID or civil record, and photos" },
  { ar: "نتيجة امتحان لغة أو امتحان دخول إذا طلبته الجامعة", en: "Language or entrance test result if the university asks" },
  { ar: "لطلب منحة: مستندات الوضع المادي للعائلة إذا طُلبت", en: "For aid: family financial documents if requested" },
];

export type Deadline = { label: "admission" | "scholarship"; date: string | null; source: string | null };
/** Admission and scholarship dates are kept apart: one known date never stands in for the other. */
export function deadlinesFor(admission: { date?: string | null; source?: string | null } | null, scholarship: { date?: string | null; source?: string | null } | null): Deadline[] {
  return [
    { label: "admission", date: admission?.date || null, source: admission?.source || null },
    { label: "scholarship", date: scholarship?.date || null, source: scholarship?.source || null },
  ];
}

// ── Saving and sharing: the state lives in the URL ─────────────────────────
// Back from a detail page restores the comparison; a shared link opens the
// same card. Only what the student picked goes in the link, never their name.
export function encodeState(state: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  return q.toString();
}
export function decodeState(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).forEach((v, k) => { out[k] = v; });
  return out;
}

/**
 * A scholarship belongs to a university only when its funder or title names the
 * university in full. Short codes are not enough: "UT" matched "UTS" (a Twente
 * master's) and showed its date as Université de Tripoli's scholarship deadline.
 */
export function scholarshipFor<S extends { org?: string | null; name: string }>(uni: { name: string }, list: S[]): S | null {
  const full = uni.name.trim();
  if (full.length < 6) return null;
  return list.find((s) => `${s.org ?? ""} ${s.name}`.includes(full)) ?? null;
}

/** Does this institute list a specialty matching the interest? No interest → true. */
export function instituteTeaches(inst: { specialties: string[] }, interest: InterestId | null): boolean {
  if (!interest) return true;
  const re = interestById(interest)?.sector;
  return !!re && inst.specialties.some((s) => re.test(s));
}
