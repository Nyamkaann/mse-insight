/**
 * mse.mn-ийн ногдол ашгийн мэдээг нэг удаад олноор нь татах (анхны backfill).
 * `pnpm backfill:dividends` (MSE_NEWS_MAX-аар хязгаар өөрчилнө, анхдагч 600)
 */
import { createHttpClient } from '../lib/http';
import { main } from '../lib/run-job';
import { taskDividends } from './tasks';

const http = createHttpClient();
await main('backfill', {
  dividends: () => taskDividends(http, { maxNew: Number(process.env.MSE_NEWS_MAX ?? 600) }),
});
