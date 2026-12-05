# MSE Insight

Монголын хөрөнгийн биржийн (MSE) хувьцааны харьцуулалт, ногдол ашиг, загвар багцын dashboard.
Сервер, өгөгдлийн сангүй **"git scraping"** загвар: GitHub Actions өгөгдлийг татаж JSON болгон repo-д commit хийж, Astro static сайт түүнийг уншина.

> Энэхүү мэдээлэл нь зөвхөн мэдээллийн зорилготой бөгөөд хөрөнгө оруулалтын зөвлөгөө биш. Хөрөнгө оруулалтын шийдвэрийг өөрөө гаргана уу.

## Өгөгдлийн төлөв

| Өгөгдөл                                              | Эх сурвалж                                 | Төлөв                |
| ---------------------------------------------------- | ------------------------------------------ | -------------------- |
| Албан ханш, бодлогын хүү, инфляци                    | Монголбанк                                 | ✅ Бодит             |
| Хадгаламжийн жигнэсэн дундаж хүү                     | stat.mongolbank.mn                         | ✅ Бодит             |
| Үнэт цаасны жагсаалт, тайлан нийтлэгдсэн огноо       | open.mse.mn (хамгаалалтгүй хайлтын хуудас) | ✅ Бодит             |
| Ногдол ашгийн мэдэгдэл (2011 оноос)                  | mse.mn мэдээ                               | ✅ Бодит             |
| **Хувьцааны ханш, санхүүгийн тайлан, TOP-20 индекс** | —                                          | ⚠️ **Жишээ өгөгдөл** |
| ДНБ                                                  | 1212.mn                                    | ⏳ Гараар (хоосон)   |

mse.mn-ийн ханшийн өгөгдөл robots.txt-д хаалттай `/api`-аар, open.mse.mn-ийн арилжаа/тайлан anti-scraping хамгаалалттай `/securities/`-аар ирдэг тул **эдгээрийг татахгүй** ([docs/data-sources.md](docs/data-sources.md)). Зөвшөөрөгдсөн эх сурвалж олдох хүртэл `pnpm seed:sample` нь тодорхой seed-тэй жишээ ханш, тайлан үүсгэнэ. UI-д "Жишээ өгөгдөл" гэж тод харагдана.

## Хурдан эхлэх

```bash
corepack enable        # pnpm 11
pnpm install
pnpm dev               # http://localhost:4321 (repo-д commit хийгдсэн өгөгдлөөр)
```

Шаардлага: Node ≥ 22.23.4, pnpm 11.

## Командууд

| Команд                                                                | Тайлбар                                                                                      |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm dev` / `pnpm build` / `pnpm preview`                            | Хөгжүүлэлт / static build (`dist/`) / build-ийг үзэх                                         |
| `pnpm scrape:daily`                                                   | Ханш, үнэт цаас, мэдээлэл ил тод болгол, ногдол ашгийн мэдээ → үзүүлэлт → оноо, backtest     |
| `pnpm scrape:weekly`                                                  | Бодлогын хүү, инфляци, хадгаламжийн хүү                                                      |
| `pnpm scrape:monthly`                                                 | ДНБ-ий файл хуучирсан эсэхийг шалгана                                                        |
| `pnpm scrape:intraday`                                                | Арилжааны цагийг шалгана. Одоогоор зөвшөөрөгдсөн эх сурвалжгүй тул юу ч бичихгүй (`--force`) |
| `pnpm backfill:dividends`                                             | mse.mn-ийн бүх ногдол ашгийн мэдээг нэг дор татах (≈8 мин)                                   |
| `pnpm compute:metrics` / `pnpm compute:scores`                        | Санхүүгийн үзүүлэлт / factor оноо + backtest                                                 |
| `pnpm seed:sample`                                                    | Жишээ ханш, тайлан, индекс, quotes (бодит файлыг дарж бичихгүй)                              |
| `pnpm test` / `pnpm test:coverage`                                    | Vitest (core coverage ≥ 80% шаардлагатай)                                                    |
| `pnpm test:e2e`                                                       | Playwright e2e + axe хүртээмжийн шалгалт (`pnpm build`-ийн дараа)                            |
| `pnpm lint` / `pnpm check` / `pnpm typecheck:scripts` / `pnpm format` | Чанарын шалгалт                                                                              |

## Архитектур

```
GitHub Actions (cron, UTC)
  daily.yml    30 5 * * 1-5, 0 20 * * *  → data/** (scrape → compute-metrics → compute-scores)
  weekly.yml   0 1 * * 1                 → data/macro/*
  monthly.yml  0 2 3 * *                 → ДНБ шалгалт
  intraday.yml workflow_dispatch         → public/data/live/quotes.json (эх сурвалж олдмогц cron асаана)
      │ агуулга өөрчлөгдсөн үед л commit (fetchedAt-ийг тооцохгүй), push-ийн өмнө pull --rebase
      ▼
  deploy.yml  (push эсвэл scrape workflow дууссаны дараа) → astro build → GitHub Pages
      ▼
  Browser: Astro static + React islands. quotes.json-ийг 60 сек тутам дахин уншина.
```

- **Найдвартай байдал:** эх сурвалж бүр тусдаа task. Нэг нь унахад бусад нь үргэлжилж, хуучин өгөгдөл хэвээр үлдэнэ. Бүх өгөгдлийг zod-оор шалгана ([src/lib/data/schemas.ts](src/lib/data/schemas.ts)). Төлөв [data/meta/status.json](data/meta/status.json) болон `/status` хуудсанд харагдана.
- **Alert:** scrape унавал `scrape-failure` + `job:<нэр>` label-тэй Issue нээнэ. Ижил алдаа давтагдвал байгаа Issue-д comment нэмж, амжилттай болмогц хаана.
- **Эелдэг scraper:** [scripts/lib/http.ts](scripts/lib/http.ts) нь сайт бүрт ≤1 хүсэлт/сек, 3 хүртэл retry (exponential backoff), `MSE-Insight-Bot/1.0 (+repo URL)` UA ашиглана. [config/sources.ts](config/sources.ts)-д бүртгэлгүй host болон хориотой замд (robots.txt, anti-scraping) хүсэлт явуулахаас **кодын түвшинд** татгалзана.
- **Look-ahead bias-гүй:** тайланг нийтлэгдсэн огнооноос, ногдол ашгийг зарласан огнооноос хойш л ашиглана.
- **"Real-time"-ийн хязгаар:** GitHub Actions cron-ийн хамгийн бага интервал 5 минут бөгөөд ачааллаас хамаарч 5–15 минут хоцорч болно. UI нь "Сүүлд шинэчлэгдсэн HH:mm" харуулж, 30 минутаас хуучирвал анхааруулна.

Дэлгэрэнгүй: [docs/architecture.md](docs/architecture.md), [docs/data-sources.md](docs/data-sources.md), [docs/assumptions.md](docs/assumptions.md), [docs/legal.md](docs/legal.md), сайтын `/methodology`.

## GitHub дээр тохируулах

1. **Public** repo үүсгэж push хийнэ (Actions минут хязгааргүй).
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Actions → General → Workflow permissions: Read and write permissions** (data commit, Issue нээхэд).
4. **Actions** табаас `weekly`, `daily`-г нэг удаа `Run workflow`-оор гараар ажиллуулж шалгана.
5. Хуваарьт workflow-ууд repo 60 хоног идэвхгүй бол GitHub унтраадаг. Data commit тогтмол орох тул ихэвчлэн асуудалгүй.

**Secrets шаардлагагүй.** Бүх эх сурвалж нийтэд ил, `GITHUB_TOKEN` хангалттай. `.env.example`-д локал build-ийн хувьсагчид бий:

| Хувьсагч            | Хаана                                     | Тайлбар                                                                                                       |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `SITE`, `BASE`      | deploy.yml автоматаар (`configure-pages`) | GitHub Pages project site-ийн URL, base path                                                                  |
| `PUBLIC_QUOTES_URL` | deploy.yml                                | Live ханшийг `raw.githubusercontent.com`-оос шууд унших хурдан зам (intraday commit бүрт дахин build хийхгүй) |

Cloudflare Pages ашиглах бол build command `pnpm build`, output `dist`, `SITE`/`BASE`-ийг тохируулна.

## GitHub Actions-ийн минутын тооцоо

Public repo-д хязгааргүй. Private болбол (сард 2,000 минут):

| Workflow                                | Сард ажиллах | Нэг удаа | Сард       |
| --------------------------------------- | ------------ | -------- | ---------- |
| intraday (`*/5`, 01–05 UTC, ажлын өдөр) | ~1,260       | ~1 мин   | ~1,260     |
| daily (2×/өдөр)                         | ~50          | 2–4 мин  | ~150       |
| weekly + monthly                        | ~5           | 1–2 мин  | ~10        |
| deploy                                  | ~50          | 2 мин    | ~100       |
| ci (verify + e2e)                       | ~20 PR       | 6 мин    | ~120       |
| **Нийт**                                |              |          | **≈1,640** |

Private repo-д intraday-г `*/10` болговол ≈630 минут хэмнэнэ. Intraday одоогоор идэвхгүй тул бодит хэрэглээ ≈380 мин/сар.

## Бодит ханшийн эх сурвалж нэмэх

1. `scripts/sources/<эх сурвалж>/`-д `fetch.ts` + pure `parse.ts` + бодит fixture бүхий `parse.test.ts` бичнэ.
2. Host-ийг `disallow`-той хамт [config/sources.ts](config/sources.ts)-д нэмнэ (robots.txt, ToS-ийг шалгасны дараа).
3. `data/prices/daily/{TICKER}.json` (`priceHistoryFile` schema, `sample` талбаргүй)-д бичих task нэмнэ. Seed скрипт бодит файлыг дарж бичихгүй.
4. Intraday-д [scripts/jobs/intraday.ts](scripts/jobs/intraday.ts)-ийн `providers` массивт adapter нэмж, [intraday.yml](.github/workflows/intraday.yml)-ийн `schedule`-ийг асаана.

## Төслийн бүтэц

```
config/        market.ts holidays.json sources.ts scoring.ts aliases.json
scripts/       lib/ (http, json-store, run-job) · sources/ (mongolbank, statmongolbank, openmse, mse) · jobs/ · seed/
src/lib/core/  normalize, market, metrics, dividends, scoring, portfolio, backtest (pure + тест)
src/lib/data/  schemas.ts (zod), load.ts (build үед унших)
src/components ui/ charts/ tables/ stock/ dividends/ portfolio/ compare/ market/
src/pages/     / · /stocks · /stocks/[ticker] · /compare · /dividends · /portfolio · /methodology · /status · /about · /dev/ui
data/          scrape хийсэн болон тооцоолсон JSON (commit хийгдэнэ)
tests/         fixtures/ (бодит HTML/JSON) · e2e/ (Playwright + axe)
docs/          data-sources · architecture · assumptions · legal
```

## Чанар

- Vitest: 167 тест, `src/lib/core` coverage ≈ 99%.
- Playwright: 35 e2e (desktop + mobile), axe WCAG 2.1 AA шалгалт light/dark горимд.
- Lighthouse (mobile, локал): бүх үндсэн хуудас Performance 98–100, Accessibility 100, Best Practices 100, SEO 100.
- Design: Tavan Bogd Capital-ийн brand өнгө, glassmorphism, `prefers-reduced-motion` / `prefers-reduced-transparency` / `backdrop-filter`-гүй browser-т fallback.

## Хууль эрх зүй

Санхүүгийн зохицуулах хорооны хөрөнгө оруулалтын зөвлөх үйлчилгээний зохицуулалт, өгөгдөл дахин нийтлэх нөхцөлийн тэмдэглэл: [docs/legal.md](docs/legal.md). Олон нийтэд нээхээс өмнө хуульчаар хянуулахыг зөвлөж байна.
