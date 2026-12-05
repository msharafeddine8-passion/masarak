// Verified admissions facts for Lebanese-Bac applicants, Fall 2027 intake.
// Every entry was checked on the university's own page on 2026-12-05 and
// carries that URL. Do NOT add a date or rule here without an official source;
// when a university is not listed, the UI tells the student to check its
// admissions page instead of guessing a cut-off.
//
// Shared by /tools/bac-equivalence and the «من البكالوريا للجامعة» guide.

export const ADMISSIONS_CHECKED_ON = "2026-12-05";

export type AdmissionRound = {
  labelAr: string;
  labelEn: string;
  /** ISO date of the deadline (last day to apply), if the page gives an exact day. */
  deadline?: string;
  /** Free-text when the source only gives an approximate period. */
  approxAr?: string;
  approxEn?: string;
};

export type AdmissionFact = {
  /** `short` value in the `universities` table. */
  short: string;
  rounds: AdmissionRound[];
  notesAr: string[];
  notesEn: string[];
  sourceUrl: string;
};

export const ADMISSIONS: AdmissionFact[] = [
  {
    short: "AUB",
    rounds: [
      { labelAr: "الجولة المبكرة (Early Merit)", labelEn: "Early Merit round", deadline: "2026-10-31" },
      { labelAr: "الجولة العادية", labelEn: "Regular round", deadline: "2026-12-20" },
    ],
    notesAr: [
      "حامل البكالوريا اللبنانية يقدّم كطالب Sophomore (سنة ثانية).",
      "الـSAT مطلوب، مع معدّلات الصفّين العاشر والحادي عشر.",
      "طلاب فرع الاجتماع والاقتصاد يقدّمون في كلية الهندسة على التصميم الغرافيكي وهندسة المناظر الطبيعية فقط.",
    ],
    notesEn: [
      "Lebanese Bac holders apply as sophomores.",
      "The SAT is required, together with your Grade 10 and 11 averages.",
      "Sociology & Economics students can apply in the engineering faculty only to Graphic Design and Landscape Architecture.",
    ],
    sourceUrl: "https://www.aub.edu.lb/admissions/Pages/Deadlines.aspx",
  },
  {
    short: "LAU",
    rounds: [
      { labelAr: "المرحلة الأولى", labelEn: "Phase I", deadline: "2026-11-01" },
      { labelAr: "المرحلة الثانية", labelEn: "Phase II", deadline: "2027-01-15" },
    ],
    notesAr: [
      "للـSophomore: الـSAT والـACT اختياريان، لكن إثبات الإنكليزية مطلوب.",
      "طلب المنحة على أساس التفوّق: 31 كانون الثاني 2027، والمساعدة المالية: 30 نيسان 2027.",
    ],
    notesEn: [
      "For sophomores the SAT/ACT is optional, but proof of English is required.",
      "Merit scholarship: 31 Jan 2027; financial aid: 30 Apr 2027.",
    ],
    sourceUrl: "https://www.lau.edu.lb/apply/sophomore.php",
  },
  {
    short: "USJ",
    rounds: [
      { labelAr: "الفترة المبكرة", labelEn: "Early period", deadline: "2026-12-17" },
      { labelAr: "الفترة العادية", labelEn: "Regular period", deadline: "2027-06-18" },
      { labelAr: "الفترة المتأخرة", labelEn: "Late period", deadline: "2027-08-20" },
    ],
    notesAr: ["الطب وطب الأسنان والصيدلة فيها امتحان دخول."],
    notesEn: ["Medicine, dentistry and pharmacy have an entrance exam."],
    sourceUrl: "https://usj.edu.lb/pdf/admission/dossier-admission-27-28.pdf",
  },
  {
    short: "UOB",
    rounds: [
      { labelAr: "القبول المبكر", labelEn: "Early admission", approxAr: "آخر كانون الثاني 2027", approxEn: "end of January 2027" },
      { labelAr: "القبول العادي", labelEn: "Regular admission", approxAr: "آخر تموز 2027", approxEn: "end of July 2027" },
    ],
    notesAr: [
      "الـSAT مطلوب لحاملي البكالوريا اللبنانية (بعض الاختصاصات معفاة).",
      "القرار: 50% علامة SAT و50% معدّلات الصفّين العاشر والحادي عشر.",
    ],
    notesEn: [
      "The SAT is required for Lebanese Bac holders (some majors are exempt).",
      "Decision: 50% SAT and 50% Grade 10–11 averages.",
    ],
    sourceUrl: "https://balamand.edu.lb/ProspectiveStudents/Pages/UndergraduateAdmissions.aspx",
  },
  {
    short: "BAU",
    rounds: [
      { labelAr: "امتحان الدخول الأول (كل الاختصاصات) — الامتحان 27 شباط 2027", labelEn: "First entrance exam (all majors) — exam 27 Feb 2027", deadline: "2027-02-24" },
      { labelAr: "امتحان الدخول الثاني (من دون الطب وطب الأسنان والصيدلة) — الامتحان 10 آب 2027", labelEn: "Second entrance exam (excludes medicine, dentistry, pharmacy) — exam 10 Aug 2027", deadline: "2027-08-05" },
    ],
    notesAr: ["الطب وطب الأسنان والصيدلة متاحة فقط بامتحان شباط."],
    notesEn: ["Medicine, dentistry and pharmacy only go through the February exam."],
    sourceUrl: "https://www.bau.edu.lb/Admissions/ProspectiveStudents",
  },
  {
    short: "LU",
    rounds: [
      { labelAr: "التسجيل ومباريات الدخول", labelEn: "Registration and entrance exams", approxAr: "بين حزيران وأيلول، بعد نتائج البكالوريا — كل كلية تعلن مواعيدها", approxEn: "June to September, after the Bac results — each faculty announces its own dates" },
    ],
    notesAr: [
      "مثال 2026: كلية الإعلام استقبلت الطلبات 22 حزيران – 30 تموز و1 – 10 أيلول، والمباراة 15 أيلول.",
      "الطب وطب الأسنان والصيدلة: الدخول إلى السنة الثانية بمباراة بعد سنة أولى، حسب إعلانات الجامعة الأخيرة.",
    ],
    notesEn: [
      "Example 2026: the Faculty of Information took applications 22 Jun–30 Jul and 1–10 Sep; exam on 15 Sep.",
      "Medicine, dentistry and pharmacy: entry to year 2 is by a competitive exam after a first year, per the university's recent notices.",
    ],
    sourceUrl: "https://ul.edu.lb/en/date-entrance-exam-bachelors-degree-faculty-information-academic-year-2026%E2%80%932027",
  },
];

export const ADMISSIONS_BY_SHORT: Record<string, AdmissionFact> = Object.fromEntries(
  ADMISSIONS.map((a) => [a.short, a]),
);

/** Source for the 2026 cancellation of the official Bac exams. */
export const BAC_2026_SOURCE = "https://www.annahar.com/lebanon/324103/";
/** CRDP official results report: stream names and mention categories. */
export const CRDP_REPORT_SOURCE =
  "https://www.crdp.org/sites/default/files/2024-03/General%20Report%202021-2022.pdf";

/** North Lebanon / Tripoli detection on the free-text location columns. */
export function isNorth(u: { region?: string | null; campus?: string | null; campus_city?: string | null; campuses?: string[] | null }) {
  const text = [u.region, u.campus, u.campus_city, ...(u.campuses || [])].filter(Boolean).join(" ");
  return /طرابلس|الشمال|الكورة|عكار|البترون|Tripoli|North/i.test(text);
}

export function formatDate(iso: string, locale: "ar" | "en") {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString(locale === "ar" ? "ar-LB-u-nu-latn" : "en-GB", { day: "numeric", month: "long", year: "numeric" });
}
