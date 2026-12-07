import { formatNumber } from '@/lib/numbers';

type Props = {
  /** Date string or null. If null or unreadable, nothing is shown. */
  date?: string | null;
  locale?: 'ar' | 'en';
  className?: string;
};

/**
 * Sprint 2.6: visible "آخر تحديث" badge on entity detail pages.
 * Sourced from the record's review date (`last_verified_at`) or `updated_at`;
 * with neither, nothing is shown, so the page never claims a review that did not happen.
 */
export default function LastUpdated({ date, locale = 'ar', className = '' }: Props) {
  // No date, no badge. A fixed fallback date (it was 1 April 2026) told every
  // student the page was checked on a day nobody checked it.
  if (!date) return null;
  const d = new Date(date);

  if (Number.isNaN(d.getTime())) return null;

  const formatter = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  let formatted = formatter.format(d);
  // Intl with ar-EG already uses Arabic Indic numerals. Just in case:
  if (locale === 'ar') formatted = formatNumber(formatted, 'ar');

  const label = locale === 'ar' ? 'آخر تحديث:' : 'Last updated:';

  return (
    <div
      className={`inline-flex items-center gap-1.5 text-xs text-ink-muted bg-bg-mint/40 px-2.5 py-1 rounded-full ${className}`}
      title={d.toISOString()}
    >
      <span aria-hidden="true">🕓</span>
      <span className="font-semibold">{label}</span>
      <time dateTime={d.toISOString()}>{formatted}</time>
    </div>
  );
}
