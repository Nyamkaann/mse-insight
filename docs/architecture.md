# Архитектур (Phase 0 төсөл)

## 1. Ерөнхий урсгал

```
GitHub Actions (cron, UTC)
  ├─ intraday.yml  */5 1-5 * * 1-5   ── [MSE ханш: эх сурвалж Q1-ээс хамаарна] ──► public/data/live/quotes.json (дарж бичнэ)
  ├─ daily.yml     30 5 * * 1-5      ── хаалт, mse.mn /news (өдрийн хураангуй, ногдол ашиг), mongolbank ханш ──► data/**
  │                0 18 * * *        ── compute-metrics → compute-scores → backtest ──► data/derived/**
  ├─ weekly.yml    0 1 * * 1         ── stat.mongolbank (хадгаламжийн хүү), mongolbank бодлогын хүү, инфляци ──► data/macro/*
  └─ monthly.yml   0 2 3 * *         ── 1212 / data.nso.mn (ДНБ) ──► data/macro/gdp.json
        │  hash өөрчлөгдсөн үед л commit (bot, `chore(data): …`), push-ийн өмнө `git pull --rebase`
        ▼
  deploy.yml (push: data/**, src/**, public/** except live/) ── astro build ──► GitHub Pages
        ▼
  Browser: Astro static + React islands
           quotes.json-ийг 60 сек тутам дахин уншина (§4)
```

- Repo: **public** → Actions минут хязгааргүй. GitHub Pages үнэгүй.
- Бүх workflow-д: `permissions: contents: write` (deploy-д `pages: write, id-token: write`), `concurrency: {group: <нэр>, cancel-in-progress: false}`, `timeout-minutes` (intraday 5, daily 20, compute 15), Node 22 + pnpm cache.
- Хуваарьт workflow 60 хоног repo-д идэвхгүй байвал GitHub түүнийг унтраадаг. Data commit тогтмол орох тул асуудалгүй, гэхдээ README-д тэмдэглэнэ.

## 2. ⚠️ MSE хувьцааны өгөгдлийн blocker ба хувилбарууд

Phase 0-ийн гол олдвор: mse.mn-ийн ханш, жагсаалт, тайлан **зөвхөн `/api`-аар** ачаалагддаг бөгөөд robots.txt үүнийг хаасан. "Зөвхөн HTML" шийдвэрийн хүрээнд хувьцаа бүрийн өгөгдөл авах боломжгүй.

| #     | Хувилбар                                                                                                         | Давуу тал                | Сул тал / эрсдэл                                                                       |
| ----- | ---------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------- |
| **A** | **MSE-ээс албан зөвшөөрөл / data feed хүсэх** (data@ / info@mse.mn руу захидал: `/api` ашиглах эсвэл өдрийн CSV) | Хууль ёсны, тогтвортой   | Хариу удаан ирж магадгүй, төлбөртэй байж болно                                         |
| B     | Playwright-аар хуудсыг render хийх                                                                               | Техникийн хувьд ажиллана | Browser өөрөө `/api` дууддаг тул robots-ийн утгыг зөрчсөнтэй ижил. **Санал болгохгүй** |
| C     | Зөвхөн `/news` (өдрийн хураангуй + ногдол ашиг)                                                                  | 100% зөвшөөрөгдсөн       | Хувьцаа бүрийн ханш байхгүй → screener, scoring, backtest хийх боломжгүй               |
| D     | Брокерын компани / Bloomberg / LSEG зэрэг лицензтэй эх сурвалж                                                   | Чанартай                 | Төлбөртэй, дахин нийтлэх эрх хязгаартай                                                |
| E     | Хэрэглэгч гараар оруулах (CSV upload → repo)                                                                     | Хууль ёсны               | Автомат биш, "real-time" байхгүй                                                       |

**Санал:** A-г яг одоо эхлүүлэх (захидлын төслийг би бэлтгэнэ). Хариу иртэл Phase 1 (суурь, UI) + mongolbank/stat.mongolbank ingestion + mse.mn `/news` parser-ийг үргэлжлүүлж, хувьцааны өгөгдлийг **seed (хуурамч биш, "жишээ" гэж тод тэмдэглэсэн) өгөгдлөөр** хөгжүүлнэ. Scraper-ийн давхарга `scripts/sources/mse/` нь adapter interface-тэй тул эх сурвалж тодорхой болмогц (A эсвэл D) зөвхөн adapter-ыг солино.

## 3. Санхүүгийн тайлангийн эх сурвалж (frc.mn-ийн оронд)

frc.mn-д компани тус бүрийн санхүүгийн тайлан бүтэцтэй хэлбэрээр байхгүй. Боломжит эх сурвалжууд:

1. mse.mn "Компанийн тайлан" (`/api`, §2-тэй ижил blocker. MSE-ийн зөвшөөрөлд хамт хүснэ)
2. Компаниудын өөрсдийн вэб сайт дахь жилийн тайлан PDF (TOP-20-ийн хувьд гараар + PDF parser)
3. Look-ahead bias-аас сэргийлэхийн тулд **нийтлэгдсэн огноо** бүхий эх сурвалж хэрэгтэй. MSE-ийн тайлангийн жагсаалтад огноо байдаг (хуучин сайтын `Date` багана).

## 4. Live quotes-ийн хурдан зам

Intraday бүрт Astro-г бүтнээр build хийх (~1–2 мин) шаардлагагүй.

**Санал: browser нь `quotes.json`-ийг repo-оос шууд уншина.**

- `https://raw.githubusercontent.com/<owner>/<repo>/main/public/data/live/quotes.json?t=<epoch>`: CORS `*`, CDN cache ≈5 мин (query string нь cache-ийг бүрэн тойрдоггүй).
- Нөөц зам: Pages дээрх `/data/live/quotes.json`, өдөрт 1 удаа build хийхэд шинэчлэгдэнэ.
- UI нь `asOf` талбарыг харуулж, 30 минутаас хуучирвал анхааруулна. Тиймээс CDN cache-ийн 5 минутын нэмэлт хоцрогдол хүлээн зөвшөөрөгдөхүйц.
- `deploy.yml`-ийн `paths-ignore: public/data/live/**` → intraday commit бүр deploy өдөөхгүй.

## 5. Actions-ийн минутын тооцоо (private болсон тохиолдолд лавлагаа)

| Workflow                                 | Ажиллах тоо/сар | Нэг удаа (тооцоолсон)       | Сард               |
| ---------------------------------------- | --------------- | --------------------------- | ------------------ |
| intraday (*/5, 01–05 UTC, ≈60/өдөр × 21) | ~1,260          | ~1 мин (дээш нь бүхэлчилнэ) | ~1,260             |
| daily (2×/өдөр)                          | ~50             | 2–4 мин                     | ~150               |
| weekly + monthly                         | ~5              | 2 мин                       | ~10                |
| deploy (~1–2/өдөр)                       | ~45             | 2 мин                       | ~90                |
| ci (PR)                                  | ~20             | 3 мин                       | ~60                |
| **Нийт**                                 |                 |                             | **≈1,570 / 2,000** |

Public repo-д хязгааргүй. Private болбол intraday-г `*/10` болгоход ≈940 мин хэмнэнэ.

## 6. Repo-ийн хэмжээ

- `public/data/live/quotes.json`: дарж бичнэ (≈10–20 KB).
- Intraday түүх: өдрийн эцэст `data/prices/intraday/YYYY-MM.json`-д нэгтгэнэ (≈ 150 хувьцаа × 40 snapshot × 21 өдөр ≈ 2–3 MB/сар бол JSON-ийг ticker → [t, p] compact array хэлбэрээр хадгална).
- Raw хариу: `actions/upload-artifact` (retention 7 хоног), repo-д commit хийхгүй.
- Git түүх жилд ≈100–300 MB болж өсөх эрсдэлтэй. Хэрэв хэтэрвэл intraday history-г тусдаа `data` branch эсвэл Releases asset рүү шилжүүлнэ.

## 7. Алдааны урсгал

1. Parser zod validation-д унавал хуучин файлыг хэвээр үлдээнэ. `data/meta/status.json`-д `{job, source, ok:false, error, at}` бичнэ.
2. Workflow `actions/github-script`: `label:scrape-failure` + `source:<нэр>` label-тэй нээлттэй issue хайна → байвал comment нэмнэ, байхгүй бол шинээр нээнэ. Амжилттай болмогц issue-г автоматаар хаана.
3. Сайт нь хуучин өгөгдлөөрөө ажилласаар байна. `/status` хуудас `status.json`-ийг харуулна.

## 8. Шинээр нэмэгдсэн шийдвэрүүд

- `config/sources.ts`: эх сурвалж бүрийн `robotsAllowed`, `minIntervalMs`, `baseUrl`-ийг нэг дор тодорхойлно. `http.ts` нь robots-д хаалттай зам руу хүсэлт явуулахаас **кодын түвшинд** татгалзана (allowlist).
- Монголбанкны JSON нь `success:false`-ийг HTTP 200-тай буцаадаг тул zod schema-д `success: z.literal(true)` байна.
