/**
 * Job бүрийн нийтлэг гүйцэтгэгч: эх сурвалж тус бүрийг тусад нь ажиллуулж,
 * нэг нь унахад бусад нь үргэлжилнэ. Төлвийг status.json-д бичиж, алдаатай бол exit code 1
 * буцаана (workflow нь Issue нээнэ). Хуучин өгөгдөл хэвээр үлдэнэ.
 */
import { appendFile } from 'node:fs/promises';
import type { SourceStatus } from '../../src/lib/data/schemas';
import { log } from './logger';
import { recordJob } from './status';

export interface TaskResult {
  changed: boolean;
  records?: number;
}
export type Task = () => Promise<TaskResult>;

export async function runJob(job: string, tasks: Record<string, Task>): Promise<boolean> {
  const results: Record<string, SourceStatus> = {};
  const failures: string[] = [];
  for (const [name, task] of Object.entries(tasks)) {
    const at = new Date().toISOString();
    try {
      const r = await task();
      results[name] = {
        ok: true,
        at,
        changed: r.changed,
        ...(r.records !== undefined && { records: r.records }),
      };
      log.info(`${job}/${name} ok`, { changed: r.changed, records: r.records });
    } catch (err) {
      const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      results[name] = { ok: false, at, error: message.slice(0, 500) };
      failures.push(`${name}: ${message}`);
      log.error(`${job}/${name} failed`, { error: message.slice(0, 500) });
    }
  }
  await recordJob(job, results);

  // GitHub Actions: алдааны хураангуйг дараагийн алхам (Issue) руу дамжуулна
  if (process.env.GITHUB_OUTPUT) {
    const summary = failures.join('\n').replace(/\r?\n/g, '%0A');
    await appendFile(process.env.GITHUB_OUTPUT, `failures=${summary}\n`);
  }
  return failures.length === 0;
}

/** CLI entry: `tsx scripts/jobs/x.ts` */
export async function main(job: string, tasks: Record<string, Task>): Promise<void> {
  const ok = await runJob(job, tasks);
  process.exitCode = ok ? 0 : 1;
}
