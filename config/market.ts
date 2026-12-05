/**
 * MSE арилжааны хуваарь (ULAT, UTC+8). Эх сурвалж: docs/data-sources.md §6 (assumption A3).
 * GitHub Actions cron (UTC): intraday `*\/5 1-5 * * 1-5`. Script доторх шалгалт нарийвчилж хязгаарлана.
 */
import holidaysFile from './holidays.json';

export interface Session {
  name: string;
  /** "HH:mm" ULAT */
  start: string;
  end: string;
}

export const MARKET_TZ = 'Asia/Ulaanbaatar';
export const MARKET_UTC_OFFSET_HOURS = 8;

export const SESSIONS: readonly Session[] = [
  { name: 'Нээлтийн дуудлага худалдаа', start: '09:40', end: '10:00' },
  { name: 'Тасралтгүй арилжаа', start: '10:00', end: '13:00' },
  { name: 'Хаалтын ханш', start: '13:00', end: '13:05' },
];

/** Intraday scrape хийх цонх (арилжааны өмнө/дараах жижиг зайтай) */
export const INTRADAY_WINDOW: Session = { name: 'intraday', start: '09:40', end: '13:10' };

export const HOLIDAYS: readonly string[] = holidaysFile.holidays.map((h) => h.date);
