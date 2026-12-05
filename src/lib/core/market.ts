/**
 * Арилжааны өдөр/цагийг шалгах pure функцууд (ULAT = UTC+8, DST байхгүй).
 */

export interface TimeWindow {
  start: string; // "HH:mm"
  end: string; // "HH:mm"
}

const OFFSET_MS = 8 * 60 * 60 * 1000;

/** UTC огноог ULAT-ийн { date: 'YYYY-MM-DD', minutes: өдрийн минут, weekday: 0=Ням } болгох */
export function toUlatParts(d: Date): { date: string; minutes: number; weekday: number } {
  const local = new Date(d.getTime() + OFFSET_MS);
  const date = local.toISOString().slice(0, 10);
  return {
    date,
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
    weekday: local.getUTCDay(),
  };
}

export function hhmmToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`Invalid time: ${hhmm}`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) throw new Error(`Invalid time: ${hhmm}`);
  return h * 60 + min;
}

/** Ажлын өдөр мөн баяр биш эсэх */
export function isTradingDay(d: Date, holidays: readonly string[]): boolean {
  const { date, weekday } = toUlatParts(d);
  if (weekday === 0 || weekday === 6) return false;
  return !holidays.includes(date);
}

/** Тухайн мөч арилжааны өдрийн [start, end) цонхонд багтах эсэх */
export function isWithinWindow(d: Date, window: TimeWindow, holidays: readonly string[]): boolean {
  if (!isTradingDay(d, holidays)) return false;
  const { minutes } = toUlatParts(d);
  return minutes >= hhmmToMinutes(window.start) && minutes < hhmmToMinutes(window.end);
}

export type MarketPhase = 'closed' | 'pre-open' | 'open' | 'closing' | 'after-hours';

/** UI-д "Зах зээл нээлттэй" гэх мэт төлөв харуулах */
export function marketPhase(
  d: Date,
  holidays: readonly string[],
  sessions: { auction: TimeWindow; continuous: TimeWindow; close: TimeWindow },
): MarketPhase {
  if (!isTradingDay(d, holidays)) return 'closed';
  const { minutes } = toUlatParts(d);
  const inW = (w: TimeWindow) =>
    minutes >= hhmmToMinutes(w.start) && minutes < hhmmToMinutes(w.end);
  if (inW(sessions.auction)) return 'pre-open';
  if (inW(sessions.continuous)) return 'open';
  if (inW(sessions.close)) return 'closing';
  if (minutes >= hhmmToMinutes(sessions.close.end)) return 'after-hours';
  return 'closed';
}

/** Өмнөх арилжааны өдөр (ULAT, YYYY-MM-DD). maxLookback-ээс хэтэрвэл алдаа */
export function previousTradingDay(d: Date, holidays: readonly string[], maxLookback = 15): string {
  let t = d.getTime();
  for (let i = 0; i < maxLookback; i++) {
    t -= 24 * 60 * 60 * 1000;
    const cand = new Date(t);
    if (isTradingDay(cand, holidays)) return toUlatParts(cand).date;
  }
  throw new Error('No trading day found within lookback');
}
