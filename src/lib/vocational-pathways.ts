// Lebanese technical certificates as explicit fields: what you hold, what you
// can go for, how long it takes, under which conditions, and on what source.
//
// Why: the vocational pages said "LT — 3 years after grade 9" and "BT — 2 years
// after grade 9". The ETF reports on Lebanon describe BT as 3 years after the
// Brevet (or the BP), TS after BT or the general Baccalaureate, and LT after TS.
// ETF is a review signal, not the decision maker: the Directorate General of
// Vocational and Technical Education (DGVTE) sets the rules each year. So every
// step carries its source and a status, and a missing fact is shown as
// "needs confirmation", never as "not eligible" or "admitted".

export type Certificate = "EB9" | "BP" | "BT" | "BAC" | "TS" | "LT";

export type PathStatus =
  | "reference"            // described by a public reference (ETF); confirm the current year with DGVTE
  | "needs_confirmation";  // no recent public source found

export type PathSource = { title: string; url: string; year: number };

export type PathStep = {
  target: Certificate;
  targetName: string;
  from: Certificate[];          // certificates that open this step
  durationYears: number | null; // null = unknown, show "needs confirmation"
  conditions: string[];
  status: PathStatus;
  sources: PathSource[];
};

export const CERT_NAME: Record<Certificate, string> = {
  EB9: "الشهادة المتوسطة (التاسع)",
  BP: "البريفيه المهني (BP)",
  BT: "البكالوريا الفنية (BT)",
  BAC: "الثانوية العامة",
  TS: "الامتياز الفني (TS)",
  LT: "الإجازة الفنية (LT)",
};

/** The authority that confirms conditions for the current year. */
export const VERIFY_WITH =
  "المديرية العامة للتعليم المهني والتقني (وزارة التربية) أو إدارة المعهد الذي تريد التسجيل فيه";

const ETF_2024: PathSource = {
  title: "ETF — Lebanon, national qualifications framework (2024)",
  url: "https://etf.europa.eu/sites/default/files/2024-07/Lebanon%202024.pdf",
  year: 2024,
};
const ETF_2021: PathSource = {
  title: "ETF — Lebanon, national qualifications framework (2021): BT lasts 3 years",
  url: "https://www.etf.europa.eu/sites/default/files/2021-07/lebanon.pdf",
  year: 2021,
};

export const PATH_STEPS: PathStep[] = [
  {
    target: "BT",
    targetName: CERT_NAME.BT,
    from: ["EB9", "BP"],
    durationYears: 3,
    conditions: ["النجاح بالشهادة المتوسطة أو حيازة البريفيه المهني", "الاختصاصات المتاحة تختلف من معهد لآخر"],
    status: "reference",
    sources: [ETF_2021, ETF_2024],
  },
  {
    target: "TS",
    targetName: CERT_NAME.TS,
    from: ["BT", "BAC"],
    durationYears: null,
    conditions: ["البكالوريا الفنية أو الثانوية العامة", "قد يُشترط اختصاص قريب من اختصاص الامتياز"],
    status: "reference",
    sources: [ETF_2024],
  },
  {
    target: "LT",
    targetName: CERT_NAME.LT,
    from: ["TS"],
    durationYears: null,
    conditions: ["الامتياز الفني (TS) في الاختصاص نفسه أو قريب منه"],
    status: "reference",
    sources: [ETF_2024],
  },
];

/** Level of a track as stored in the data ("BT", "TS", "LT", "licence"). */
export function stepForLevel(level: string): PathStep | null {
  const l = level === "licence" ? "LT" : level;
  return PATH_STEPS.find((s) => s.target === l) ?? null;
}

export type NextOption = {
  step: PathStep;
  /** Plain-language line for the student. Never a refusal or a promise. */
  note: string;
};

/**
 * What a student holding `current` can go for next. An unknown certificate
 * returns an empty list plus the authority to ask, never a refusal.
 */
export function nextOptions(current: Certificate): NextOption[] {
  return PATH_STEPS.filter((s) => s.from.includes(current)).map((step) => ({
    step,
    note:
      step.durationYears !== null
        ? `${step.targetName}: ${step.durationYears} سنوات حسب المرجع. تأكّد من شروط هذه السنة مع ${VERIFY_WITH}.`
        : `${step.targetName}: المدة تحتاج تأكيداً. اسأل ${VERIFY_WITH}.`,
  }));
}

/** One-line duration label that never invents a number. */
export function durationLabel(step: PathStep): string {
  const from = step.from.map((c) => CERT_NAME[c]).join(" أو ");
  return step.durationYears !== null
    ? `${step.durationYears} سنوات بعد ${from}`
    : `بعد ${from} — المدة تحتاج تأكيداً`;
}
