/**
 * data/meta/status.json-д job болон эх сурвалж бүрийн сүүлийн төлвийг бичнэ.
 * /status хуудас болон Issue alert энэ файлыг ашиглана.
 */
import { statusFile, type SourceStatus, type StatusFile } from '../../src/lib/data/schemas';
import { readJson, writeJsonIfChanged } from './json-store';
import { DATA_PATHS } from './paths';

export async function recordJob(
  job: string,
  sources: Record<string, SourceStatus>,
  at: Date = new Date(),
): Promise<StatusFile> {
  const current = (await readJson(DATA_PATHS.status, statusFile)) ?? { jobs: {} };
  const ok = Object.values(sources).every((s) => s.ok);
  const prev = current.jobs[job];
  const iso = at.toISOString();
  // Өмнө амжилттай ажилласан эх сурвалжийн "at"-ийг алдаа гарсан ч хадгалахгүй, шинэ төлвийг бичнэ
  const next: StatusFile = {
    jobs: {
      ...current.jobs,
      [job]: {
        lastRun: iso,
        lastSuccess: ok ? iso : (prev?.lastSuccess ?? null),
        ok,
        sources: { ...prev?.sources, ...sources },
      },
    },
  };
  await writeJsonIfChanged(DATA_PATHS.status, next, statusFile);
  return next;
}
