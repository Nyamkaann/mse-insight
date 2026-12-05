/**
 * Арилжааны цагаар ханш шинэчлэх job.
 * ⚠️ Одоогоор robots/anti-scraping-д нийцсэн intraday ханшийн эх сурвалж байхгүй (docs/assumptions.md A10).
 * Энэ job нь арилжааны цонхыг шалгаад, provider тохируулагдаагүй бол юу ч бичихгүйгээр гарна.
 * Эх сурвалж олдвол `providers` массивт adapter нэмэхэд хангалттай.
 */
import { HOLIDAYS, INTRADAY_WINDOW } from '../../config/market';
import { isWithinWindow } from '../../src/lib/core/market';
import { quotesFile, type QuotesFile } from '../../src/lib/data/schemas';
import { writeJsonIfChanged } from '../lib/json-store';
import { log } from '../lib/logger';
import { DATA_PATHS } from '../lib/paths';

export type QuotesProvider = () => Promise<QuotesFile>;
const providers: QuotesProvider[] = [];

const force = process.argv.includes('--force');
if (!force && !isWithinWindow(new Date(), INTRADAY_WINDOW, HOLIDAYS)) {
  log.info('Арилжааны цаг биш. Зогслоо');
} else if (providers.length === 0) {
  log.warn(
    'Intraday ханшийн зөвшөөрөгдсөн эх сурвалж тохируулагдаагүй. quotes.json шинэчлэгдсэнгүй',
  );
} else {
  for (const provider of providers) {
    try {
      const data = await provider();
      const w = await writeJsonIfChanged(DATA_PATHS.quotes, data, quotesFile);
      log.info('quotes', { changed: w.changed, count: data.quotes.length });
      break;
    } catch (err) {
      log.error('quotes provider failed', { error: String(err) });
      process.exitCode = 1;
    }
  }
}
