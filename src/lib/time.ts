/**
 * Asia/Ulaanbaatar (UTC+8, DST байхгүй) цагтай ажиллах pure функцууд.
 */

export const TZ = 'Asia/Ulaanbaatar';
export const STALE_MINUTES = 30;

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toDate(d: Date | string | number): Date {
  return d instanceof Date ? d : new Date(d);
}

/** ISO/Date → "HH:mm" (ULAT) */
export function formatTimeULAT(d: Date | string | number): string {
  return timeFmt.format(toDate(d));
}

/** ISO/Date → "YYYY-MM-DD" (ULAT) */
export function formatDateULAT(d: Date | string | number): string {
  return dateFmt.format(toDate(d));
}

/** "YYYY-MM-DD HH:mm" (ULAT) */
export function formatDateTimeULAT(d: Date | string | number): string {
  return `${formatDateULAT(d)} ${formatTimeULAT(d)}`;
}

/** asOf-оос хойш өнгөрсөн бүтэн минут (сөрөг бол 0) */
export function minutesSince(
  asOf: Date | string | number,
  now: Date | number = Date.now(),
): number {
  const diff = toDate(now).getTime() - toDate(asOf).getTime();
  return Math.max(0, Math.floor(diff / 60_000));
}

/** Өгөгдөл хуучирсан эсэх (анхдагч: 30 минут) */
export function isStale(
  asOf: Date | string | number | null | undefined,
  now: Date | number = Date.now(),
  thresholdMinutes = STALE_MINUTES,
): boolean {
  if (asOf === null || asOf === undefined) return true;
  const t = toDate(asOf).getTime();
  if (Number.isNaN(t)) return true;
  return minutesSince(asOf, now) > thresholdMinutes;
}

/** "3 мин өмнө", "2 цаг өмнө", "5 өдөр өмнө" */
export function relativeTimeMn(
  asOf: Date | string | number,
  now: Date | number = Date.now(),
): string {
  const m = minutesSince(asOf, now);
  if (m < 1) return 'дөнгөж сая';
  if (m < 60) return `${m} мин өмнө`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} цаг өмнө`;
  return `${Math.floor(h / 24)} өдөр өмнө`;
}

/** Тайлан хуучирсан эсэх (анхдагч: 12 сар) */
export function isOlderThanMonths(
  date: Date | string | number,
  months: number,
  now: Date | number = Date.now(),
): boolean {
  const d = toDate(date);
  const limit = new Date(toDate(now).getTime());
  limit.setUTCMonth(limit.getUTCMonth() - months);
  return d.getTime() < limit.getTime();
}
