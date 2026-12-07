// Shared deadline helper for scholarships, internships and jobs.
//
// Deadlines in the DB are free text written by people and by the daily refresh
// job (scripts/refresh/refresh-opportunities.mjs), so this accepts:
//   - Egyptian month names  (يناير … ديسمبر, incl. يونيه/يوليه and hamza-less spellings)
//   - Levantine month names (كانون الثاني، شباط، آذار، نيسان، أيار، حزيران، تموز، آب،
//                            أيلول، تشرين الأول، تشرين الثاني، كانون الأول)
//   - Arabic-Indic digits   (٣١ آذار ٢٠٢٧)
//   - ISO dates             (2027-03-31, with or without a time)
//   - dd/mm/yyyy            (31/03/2027)
//   - month + year only     ("آذار 2027" = last day of that month)
//   - rolling / no deadline ("مفتوح طوال السنة", "مستمر", "rolling", empty …)
//
// "Today" is the calendar day in Beirut, so a deadline that is today is still
// open all day, and the server and the browser agree on the answer.

const MONTHS: Record<string, number> = {
  // Egyptian / MSA (normalised: no hamza on alef)
  'يناير': 0, 'فبراير': 1, 'مارس': 2, 'ابريل': 3, 'مايو': 4,
  'يونيو': 5, 'يونيه': 5, 'يوليو': 6, 'يوليه': 6, 'اغسطس': 7,
  'سبتمبر': 8, 'اكتوبر': 9, 'نوفمبر': 10, 'ديسمبر': 11,
  // Levantine
  'كانون الثاني': 0, 'شباط': 1, 'اذار': 2, 'نيسان': 3, 'ايار': 4,
  'حزيران': 5, 'تموز': 6, 'اب': 7, 'ايلول': 8,
  'تشرين الاول': 9, 'تشرين الثاني': 10, 'كانون الاول': 11,
  // English (some imported rows)
  'january': 0, 'february': 1, 'march': 2, 'april': 3, 'may': 4, 'june': 5,
  'july': 6, 'august': 7, 'september': 8, 'october': 9, 'november': 10, 'december': 11,
  'jan': 0, 'feb': 1, 'mar': 2, 'apr': 3, 'jun': 5, 'jul': 6, 'aug': 7,
  'sep': 8, 'sept': 8, 'oct': 9, 'nov': 10, 'dec': 11,
};
// Longest names first so "تشرين الثاني" wins over a shorter accidental match.
const MONTH_NAMES = Object.keys(MONTHS).sort((a, b) => b.length - a.length);
const LETTER = '[a-z\\u0621-\\u064A]';

const ROLLING = [
  'مفتوح', 'مستمر', 'متواصل', 'طوال السنه', 'طوال السنة', 'طول السنة', 'على مدار السنة', 'دائم',
  'متجدد', 'غير محدد', 'بدون موعد', 'لا يوجد موعد', 'rolling', 'ongoing',
  'open', 'year-round', 'year round', 'tbd', 'n/a',
];

function normalize(s: string): string {
  return s
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[ً-ْـ]/g, '') // harakat + tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export type ParsedDeadline =
  | { kind: 'date'; date: Date }      // UTC midnight of the deadline day
  | { kind: 'rolling' }               // open all year / no fixed date
  | { kind: 'unknown' };              // text we could not read

export function parseDeadline(input: string | null | undefined): ParsedDeadline {
  if (input == null) return { kind: 'rolling' };
  const raw = String(input).trim();
  if (!raw || raw === '—' || raw === '-') return { kind: 'rolling' };
  const s = normalize(raw);

  const iso = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) return dateOf(+iso[1], +iso[2] - 1, +iso[3]);

  const dmy = s.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (dmy) return dateOf(+dmy[3], +dmy[2] - 1, +dmy[1]);

  const year = s.match(/(\d{4})/);
  const month = MONTH_NAMES.find(m => new RegExp(`(^|[^a-z\\u0621-\\u064A])${m}(?!${LETTER})`).test(s));
  if (year && month) {
    const rest = s.replace(year[1], ' ');
    const day = rest.match(/(\d{1,2})/);
    const m = MONTHS[month];
    const y = +year[1];
    const d = day ? +day[1] : new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return dateOf(y, m, d);
  }

  if (ROLLING.some(w => s.includes(w))) return { kind: 'rolling' };
  return { kind: 'unknown' };
}

function dateOf(y: number, m: number, d: number): ParsedDeadline {
  if (!(m >= 0 && m <= 11 && d >= 1 && d <= 31 && y > 1900)) return { kind: 'unknown' };
  const date = new Date(Date.UTC(y, m, d));
  return Number.isNaN(date.getTime()) ? { kind: 'unknown' } : { kind: 'date', date };
}

/** Today in Beirut as UTC midnight. */
export function beirutToday(now: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Beirut', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
    return new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  } catch {
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  }
}

/** Back-compat: the deadline as a Date (null for rolling / unreadable). */
export function parseArabicDeadline(s: string | null | undefined): Date | null {
  const p = parseDeadline(s);
  return p.kind === 'date' ? p.date : null;
}

/** Whole days until the deadline (0 = today is the last day, negative = passed). */
export function daysUntilDeadline(deadlineStr: string | null | undefined, now: Date = new Date()): number | null {
  const p = parseDeadline(deadlineStr);
  if (p.kind !== 'date') return null;
  return Math.round((p.date.getTime() - beirutToday(now).getTime()) / 86400000);
}

export type DeadlineStatus = 'expired' | 'urgent' | 'soon' | 'open';

export function deadlineStatus(deadlineStr: string | null | undefined, now: Date = new Date()): DeadlineStatus | null {
  const days = daysUntilDeadline(deadlineStr, now);
  if (days === null) return null;
  if (days < 0) return 'expired';
  if (days <= 7) return 'urgent';
  if (days <= 30) return 'soon';
  return 'open';
}

export function isDeadlinePassed(deadlineStr: string | null | undefined, now: Date = new Date()): boolean {
  const days = daysUntilDeadline(deadlineStr, now);
  return days !== null && days < 0;
}

/**
 * The one definition of an opportunity's state, used for every count and filter:
 *   upcoming    — applications have not opened yet (opens_at is after today)
 *   open        — the deadline is today or later, or the funder says "open all year"
 *   closed      — switched off, or the deadline day has ended (Beirut calendar day)
 *   unannounced — no date, or a date we cannot read: shown, but not counted as open
 * The last day is open all day: a deadline without an hour closes at the end of
 * that day in Beirut. The funder's own timezone is not stored yet, so a funder in
 * another timezone may close a few hours earlier or later — the page says so.
 */
export type OpportunityStatus = 'upcoming' | 'open' | 'closed' | 'unannounced';

export function opportunityStatus(
  item: { active?: boolean | null; deadline?: string | null; opens_at?: string | null },
  now: Date = new Date(),
): OpportunityStatus {
  if (item.active === false) return 'closed';
  if (item.opens_at) {
    const o = parseDeadline(item.opens_at);
    if (o.kind === 'date' && o.date.getTime() > beirutToday(now).getTime()) return 'upcoming';
  }
  const raw = item.deadline == null ? '' : String(item.deadline).trim();
  if (!raw || raw === '—' || raw === '-') return 'unannounced';
  const p = parseDeadline(raw);
  if (p.kind === 'rolling') return 'open';
  if (p.kind === 'unknown') return 'unannounced';
  return p.date.getTime() < beirutToday(now).getTime() ? 'closed' : 'open';
}

/** Open today, by the definition above. */
export function isOpenItem(
  item: { active?: boolean | null; deadline?: string | null; opens_at?: string | null },
  now: Date = new Date(),
): boolean {
  return opportunityStatus(item, now) === 'open';
}

/** True when the text says "open all year" or there is no date at all. */
export function isRolling(deadlineStr: string | null | undefined): boolean {
  return parseDeadline(deadlineStr).kind === 'rolling';
}
