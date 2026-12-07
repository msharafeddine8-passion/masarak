// Journeys after school (batch 2, part 2): vocational, university, graduate.
//
// Pure functions only (no React, no fetch, no "@/" imports) so they run in the
// node tests. Pages pass in the real rows (tracks, institutes, internships,
// scholarships) and whether each row is open today (from lib/deadline).
// Nothing here invents a fact: what the data does not say becomes a question
// the student asks the institute, the faculty or the employer.

import { interestById, proximity, type Area, type InterestId } from "./journeys.ts";

// ── Vocational: certificate → continue or work ─────────────────────────────

/** Track sector (as stored) → the interest whose words find matching institutes and openings. */
export function interestForSector(sector: string): InterestId | null {
  if (/معلومات|حاسوب|كمبيوتر/.test(sector)) return "computer";
  if (/كهرباء|ميكانيك|إلكترون|تبريد/.test(sector)) return "engineering";
  if (/صحة|تمريض|طب/.test(sector)) return "health";
  if (/أعمال|مال|محاسب/.test(sector)) return "business";
  if (/إعلام|تصميم|فنون/.test(sector)) return "arts";
  if (/بناء|فندق|سياح|طهي/.test(sector)) return "trades";
  return null;
}

type TrackLike = { id: string; level: string; sector: string; name: string };
/** Tracks in the same sector at the target level (e.g. TS after BT). */
export function tracksAt<T extends TrackLike>(tracks: T[], level: string, sector: string): T[] {
  const lvl = level === "LT" ? ["LT", "licence"] : [level];
  return tracks.filter((t) => lvl.includes(t.level) && t.sector === sector);
}

type InstLike = { id: number; name: string; region: string; specialties: string[] };
/** Institutes nearest first; within the same distance, those listing the sector first. Each says whether it lists it. */
export function institutesForSector<I extends InstLike>(institutes: I[], area: Area, sector: string): { inst: I; teaches: boolean; proximity: ReturnType<typeof proximity> }[] {
  const it = interestForSector(sector);
  const re = it ? interestById(it)?.sector : null;
  const words = sector.split(/\s+و?|،/).filter((w) => w.length > 2);
  const teaches = (i: I) => i.specialties.some((s) => (re ? re.test(s) : false) || words.some((w) => s.includes(w)));
  const rank = { near: 0, maybe: 1, far: 2 } as const;
  return institutes
    .map((inst) => ({ inst, teaches: teaches(inst), proximity: proximity(area, inst.region) }))
    .sort((a, b) => rank[a.proximity] - rank[b.proximity] || Number(b.teaches) - Number(a.teaches));
}

/** Questions for the institute when continuing, and for an employer when starting work. */
export function vocationalQuestions(goal: "continue" | "work"): { ar: string; en: string }[] {
  if (goal === "continue") {
    return [
      { ar: "هل بتفتحوا هالاختصاص هالسنة، وشو شروط التسجيل؟", en: "Do you open this specialty this year, and on what conditions?" },
      { ar: "قدّيش مدة الدراسة عندكن، وكم يوم بالأسبوع؟", en: "How long are the studies here, and how many days a week?" },
      { ar: "فيني إشتغل وأنا عم أدرس؟ في دوام مسائي؟", en: "Can I work while studying? Is there an evening timetable?" },
      { ar: "قدّيش الرسوم، وفي إعفاء أو مساعدة؟", en: "What are the fees, and is there a waiver or aid?" },
    ];
  }
  return [
    { ar: "شو الشغل اليومي بالضبط، ومين بيدرّبني بالأول؟", en: "What is the daily work exactly, and who trains me at first?" },
    { ar: "قدّيش المعاش، وبالدولار أو بالليرة؟ في نقل أو ضمان؟", en: "What is the salary, in which currency? Transport or social security?" },
    { ar: "شو ساعات الدوام، وفي شغل سبت أو ليل؟", en: "What are the hours? Saturdays or nights?" },
    { ar: "في فترة تجربة؟ وبعدها في عقد مكتوب؟", en: "Is there a trial period, then a written contract?" },
  ];
}

// ── Openings (internships and jobs share one table) ─────────────────────────

export type OpeningLike = { id: number; title: string; company: string; sector: string; region: string; duration: string; remote: boolean; open: boolean; requirements?: string[]; description?: string };

/**
 * Does this opening belong to the field? Searched in sector, title and
 * requirements only. The free description is left out: "منصة UNV الإلكترونية"
 * (online platform) matched "إلكترون" and listed a UN volunteering call under
 * computing.
 */
export function openingMatches(o: OpeningLike, interest: InterestId | null): boolean {
  if (!interest) return true;
  const i = interestById(interest);
  if (!i) return true;
  const text = [o.sector, o.title, ...(o.requirements ?? [])].join(" ");
  // "IT" only as a capitalised word, never "it" inside English text.
  return i.major.test(text) || i.sector.test(text) || (interest === "computer" && (/تكنولوجيا|\bdata\b|software|developer|programm/i.test(text) || /\bIT\b/.test(text)));
}

/** Open openings in the field, those near or remote first. Closed rows are never listed. */
export function openingsFor<O extends OpeningLike>(rows: O[], interest: InterestId | null, area: Area | ""): O[] {
  const rank = (o: O) => (o.remote ? 0 : area ? { near: 0, maybe: 1, far: 2 }[proximity(area, o.region)] : 1);
  return rows.filter((o) => o.open && openingMatches(o, interest)).sort((a, b) => rank(a) - rank(b));
}

// ── University: internship that fits the student's week + course credit ─────

export type Schedule = "full" | "part" | "flexible" | "unknown";
/** Reads the duration text: "بدوام كامل" = full time, "مرن" = flexible; anything else is unknown. */
export function scheduleOf(duration: string): Schedule {
  const d = duration || "";
  if (/مرن|flexible|حسب/i.test(d)) return "flexible";
  if (/دوام كامل|full[- ]?time/i.test(d)) return "full";
  if (/دوام جزئي|part[- ]?time|ساعات/i.test(d)) return "part";
  return "unknown";
}

export type Fit = "fits" | "summer" | "ask";
/**
 * Does the internship fit the hours the student has? A full-time one does not
 * fit a semester week of under 35 hours, but may fit the summer. Unknown → ask.
 */
export function weekFit(schedule: Schedule, hoursPerWeek: number, term: "semester" | "summer"): Fit {
  if (schedule === "flexible") return "fits";
  if (schedule === "full") return term === "summer" || hoursPerWeek >= 35 ? "fits" : "summer";
  if (schedule === "part") return hoursPerWeek >= 10 ? "fits" : "ask";
  return "ask";
}

/** Total hours of an internship. Faculties count hours differently: the page asks how many they need. */
export function totalHours(hoursPerWeek: number, weeks: number): number | null {
  if (!Number.isFinite(hoursPerWeek) || !Number.isFinite(weeks) || hoursPerWeek <= 0 || weeks <= 0) return null;
  return Math.round(hoursPerWeek * weeks);
}

/** A small project to show work when no internship fits. Suggestions, not facts. */
export const PROJECT_IDEAS: Record<InterestId, { ar: string; en: string }[]> = {
  computer: [
    { ar: "اعمل موقع أو تطبيق صغير لمحل أو جمعية بمنطقتك، وحطّ الكود على GitHub", en: "Build a small site or app for a local shop or NGO, code on GitHub" },
    { ar: "حلّل بيانات عامة (أسعار، طقس، نتائج) واكتب شو لقيت", en: "Analyse public data (prices, weather, results) and write what you found" },
  ],
  engineering: [
    { ar: "صمّم حل لمشكلة بالبيت أو بالحي (طاقة، مي، تهوئة) مع رسومات وحسابات", en: "Design a fix for a home or neighbourhood problem with drawings and figures" },
    { ar: "رافق مهندس بورشة أسبوع واكتب تقرير يومي", en: "Shadow an engineer on a site for a week and keep a daily report" },
  ],
  business: [
    { ar: "حضّر خطة تسويق أو جدول حسابات لمحل صغير", en: "Prepare a marketing plan or a bookkeeping sheet for a small shop" },
    { ar: "اعمل دراسة سوق صغيرة: ٢٠ مقابلة وتقرير صفحتين", en: "Run a small market study: 20 interviews and a two-page report" },
  ],
  health: [
    { ar: "تطوّع بحملة توعية صحية أو بمستوصف", en: "Volunteer in a health awareness campaign or a clinic" },
    { ar: "حضّر ملصق توعية مبني على مصادر رسمية (وزارة الصحة، WHO)", en: "Make an awareness poster from official sources" },
  ],
  arts: [
    { ar: "اعمل هوية بصرية أو محتوى لجمعية أو محل، وجمّعهن ببورتفوليو", en: "Create a visual identity or content for an NGO or shop, in a portfolio" },
    { ar: "صوّر سلسلة قصيرة عن منطقتك", en: "Shoot a short series about your area" },
  ],
  law: [
    { ar: "لخّص قانون أو قرار جديد بلغة بسيطة للناس", en: "Summarise a new law or decision in plain language" },
    { ar: "تطوّع بعيادة قانونية أو جمعية حقوقية", en: "Volunteer at a legal clinic or rights NGO" },
  ],
  education: [
    { ar: "علّم صف تقوية أو لغة لتلاميذ بمنطقتك، ووثّق النتائج", en: "Tutor pupils in your area and record the results" },
    { ar: "ترجم مادة مفيدة لجمعية", en: "Translate useful material for an NGO" },
  ],
  trades: [
    { ar: "نفّذ شغلة كاملة (تمديد، صيانة، طبخة لحدث) وصوّر قبل وبعد", en: "Complete one real job and photograph before and after" },
    { ar: "اشتغل مع معلّم بالمصلحة أسبوعين", en: "Work two weeks alongside a master tradesperson" },
  ],
};

/**
 * Message to the faculty asking whether the internship counts for credit.
 * Hours and credits differ between faculties, so it asks rather than states.
 */
export function creditEnquiry(p: { major: string; university?: string; company?: string; title?: string; weeks: number; hoursPerWeek: number; term: "semester" | "summer" }): { subject: string; body: string } {
  const total = totalHours(p.hoursPerWeek, p.weeks);
  const what = p.title && p.company ? `«${p.title}» عند ${p.company}` : "تدريب عملي";
  const subject = `طلب احتساب تدريب — ${p.major}`;
  const body = [
    "حضرة منسّق التدريب المحترم،",
    "",
    `أنا طالب/ة ${p.major}${p.university ? ` في ${p.university}` : ""}، وعم فكّر قدّم على ${what}.`,
    `المدة: ${p.weeks} أسابيع، ${p.hoursPerWeek} ساعة بالأسبوع${total ? ` (حوالي ${total} ساعة)` : ""}، ${p.term === "summer" ? "خلال الصيف" : "خلال الفصل"}.`,
    "",
    "بدّي إسأل:",
    "١. هل بينحسب هالتدريب بأرصدة (credits)؟ وكم؟",
    "٢. شو الحد الأدنى من الساعات المطلوبة؟",
    "٣. شو الأوراق اللازمة (اتفاقية تدريب، تقييم المشرف، تقرير)؟",
    "٤. لأيمتى لازم سجّل التدريب عندكن؟",
    "",
    "شكراً،",
  ].join("\n");
  return { subject, body };
}

// ── Graduate: first job, or graduate studies + funding ──────────────────────

export type ScholarshipLike = { id: number; name: string; org?: string | null; fields?: unknown; description?: string | null; open: boolean; grad: boolean };

/** Graduate-level scholarships open today; those naming the field first. Level must be known as graduate. */
export function gradFunding<S extends ScholarshipLike>(rows: S[], interest: InterestId | null): S[] {
  const re = interest ? interestById(interest)?.major : null;
  const text = (s: S) => [s.name, s.org ?? "", Array.isArray(s.fields) ? s.fields.join(" ") : String(s.fields ?? ""), s.description ?? ""].join(" ");
  const named = (s: S) => (re && re.test(text(s)) ? 0 : 1);
  return rows.filter((s) => s.open && s.grad).sort((a, b) => named(a) - named(b));
}

/** Documents most graduate programmes ask for. Each programme sets its own list. */
export const GRAD_DOCUMENTS: { ar: string; en: string }[] = [
  { ar: "كشف علامات الجامعة وشهادة التخرّج (مصدّقة إذا طُلب)", en: "University transcript and degree (certified if asked)" },
  { ar: "سيرة ذاتية (CV)", en: "CV" },
  { ar: "رسالة دافع (Statement of purpose)", en: "Statement of purpose" },
  { ar: "رسالتين توصية من أساتذة أو مدراء", en: "Two recommendation letters" },
  { ar: "نتيجة امتحان لغة (IELTS / TOEFL / DELF) إذا طلبها البرنامج", en: "Language test (IELTS / TOEFL / DELF) if the programme asks" },
];

/** Ways to fund graduate study, as questions to ask the programme. None is promised. */
export const FUNDING_ROUTES: { ar: string; en: string }[] = [
  { ar: "منحة كاملة أو جزئية (شوف المنح المفتوحة فوق)", en: "Full or partial scholarship (see open ones above)" },
  { ar: "مساعد تدريس أو بحث: اسأل القسم إذا في، وشو بيغطّي", en: "Teaching or research assistantship: ask the department" },
  { ar: "حسم أو تقسيط من الجامعة: اسأل مكتب المساعدات المالية", en: "University discount or instalments: ask financial aid" },
  { ar: "شغل بدوام جزئي مع برنامج مسائي", en: "Part-time work with an evening programme" },
];

/** Steps of a first-job plan, each linked to the tool that does it. */
export const JOB_STEPS: { id: string; ar: string; en: string; href: string }[] = [
  { id: "cv", ar: "جهّز سيرتك الذاتية", en: "Prepare your CV", href: "/tools/cv-builder" },
  { id: "letter", ar: "اكتب رسالة تقديم قصيرة", en: "Write a short cover letter", href: "/tools/cover-letter" },
  { id: "apply", ar: "قدّم وسجّل كل طلب مع تاريخه", en: "Apply and log each application with its date", href: "/tools/application-tracker" },
  { id: "interview", ar: "تمرّن على مقابلة", en: "Practise an interview", href: "/tools/interview-prep" },
];
