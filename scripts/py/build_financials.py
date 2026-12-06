#!/usr/bin/env python3
"""
Татсан болон гараар оруулсан тайлангийн PDF-ээс data/financials/{TICKER}.json үүсгэнэ.

Эх файлууд:
  .cache/mse-reports/{TICKER}/{YYYY}Q{2|4}.pdf   — fetch_reports.py татсан (mse.mn/uploads)
  imports/financials/{TICKER}/{YYYY}Q{2|4}.pdf   — хүн гараар хадгалсан шинэ тайлан
  imports/financials/*.csv                         — скан тайлангаас хүн гараар оруулсан тоо
Давуу эрх: CSV > imports/ PDF > татсан PDF.

CSV багана: ticker,period,revenue,netIncome,totalAssets,totalEquity,totalDebt,unit,source[,npl]
  npl: чанаргүй зээлийн харьцаа хувиар (3.5 = 3.5%), банк/ББСБ-д л. Нэгж (unit)-д хамаарахгүй.
  period = FY2024 | 2025H1, unit = 1 | 1000 | 1000000 (тайлангийн нэгж), source = PDF-ийн URL.

Талбарууд:
  Q2 → "{он}H1" (6 сарын хуримтлагдсан орлого), Q4 → "FY{он}".
  publishedAt: open.mse.mn-ийн "Санхүү тайлан" мэдээллийн (data/disclosures.json) тухайн үеийн
    төгсгөлөөс хойшхи хамгийн эхний огноо. Олдохгүй бол үеийн төгсгөл + 90 хоног (болгоомжтой).
  sharesOutstanding: config/shares.json (гараар, эх сурвалжтай) → ногдол ашгийн мэдэгдлийн
    нийт дүн ÷ DPS (data/dividends.json) → null.
  dps: энд null. scripts/jobs/enrich-financials.ts бодит ногдол ашгаас бөглөнө.
Задлаж чадаагүй (скан зураг, загвар танигдаагүй, баланс тэнцэхгүй) тайланг алгасаж тайлагнана.
Бодит тайлан нэг ч олдоогүй компанийн жишээ файлд хүрэхгүй.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import financial_reports as fr  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "mse-reports"
IMPORTS = ROOT / "imports" / "financials"
OUT_DIR = ROOT / "data" / "financials"
SECTORS = ROOT / "data" / "sectors.json"
DISCLOSURES = ROOT / "data" / "disclosures.json"
DIVIDENDS = ROOT / "data" / "dividends.json"
SHARES = ROOT / "config" / "shares.json"
FILE_RE = re.compile(r"^(\d{4})Q([24])(?:_EN)?\.pdf$")


def load(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


def whole(v: float | None) -> int | None:
    """₮-ийн бутархайг тоймлоно (JSON-д 1.0e12 биш бүхэл тоо)."""
    return None if v is None else int(round(v))


def period_info(year: int, quarter: int) -> tuple[str, str]:
    return (f"{year}H1", f"{year}-06-30") if quarter == 2 else (f"FY{year}", f"{year}-12-31")


def published_at(dates: list[str], period_end: str) -> tuple[str, bool]:
    """(огноо, бодит эсэх). dates = тухайн компанийн "Санхүү тайлан" мэдээллийн огноонууд."""
    after = sorted(d for d in dates if d > period_end)
    if after:
        return after[0], True
    fallback = (date.fromisoformat(period_end) + timedelta(days=90)).isoformat()
    return fallback, False


def shares_for(ticker: str, overrides: dict, dividends: list[dict]) -> tuple[float | None, str]:
    o = overrides.get(ticker)
    if o and o.get("shares"):
        return float(o["shares"]), f"config/shares.json ({o.get('source', '')})"
    best = None
    for d in dividends:
        if d.get("ticker") == ticker and d.get("totalAmount") and d.get("dps"):
            if best is None or d["announcedAt"] > best["announcedAt"]:
                best = d
    if best:
        return float(round(best["totalAmount"] / best["dps"])), f"ногдол ашгийн мэдэгдэл {best['announcedAt']}"
    return None, "олдсонгүй"


def report_files(ticker: str) -> dict[tuple[int, int], Path]:
    found: dict[tuple[int, int], Path] = {}
    for base in (CACHE / ticker, IMPORTS / ticker):  # imports/ сүүлд → давуу эрхтэй
        if not base.is_dir():
            continue
        for f in sorted(base.iterdir(), key=lambda p: ("_EN" in p.name, p.name)):
            m = FILE_RE.match(f.name)
            if m:
                key = (int(m[1]), int(m[2]))
                if base == IMPORTS / ticker or key not in found:
                    found[key] = f
    return found


def parse_file(path: Path) -> tuple[dict | None, str | None, str]:
    """(талбарууд, алдаа, extraction). Текстгүй PDF-д ocr_reports.py-ийн {pdf}.ocr.txt-ийг уншина."""
    extraction = "text"
    try:
        lines = fr.extract_lines(str(path))
    except Exception as e:  # эвдэрсэн эсвэл нууц үгтэй PDF
        return None, f"PDF нээгдсэнгүй ({type(e).__name__})", extraction
    if sum(len(l) for l in lines) < 200:
        en = path.with_name(path.stem + "_EN.pdf")
        if en.exists():
            lines = fr.extract_lines(str(en))
    if sum(len(l) for l in lines) < 200:
        ocr = path.with_name(path.name + ".ocr.txt")
        if not ocr.exists():
            return None, "текстгүй (скан зураг, OCR хийгдээгүй)", extraction
        import ocr_reports

        lines = [ocr_reports.fix_line(l) for l in ocr.read_text(encoding="utf-8").split("\n") if l.strip()]
        extraction = "ocr"
    year = int(FILE_RE.match(path.name)[1]) if FILE_RE.match(path.name) else None
    found = fr.report_year(lines)
    if year and found and found != year:
        return None, f"файлд {found} оны тайлан байна ({year} биш)", extraction
    p = fr.parse_lines(lines)
    fields = fr.to_fields(p)
    problems = fr.check(fields)
    if extraction == "ocr" and not problems:
        # Нэг тоотой мөр: тайлант үе үү, өмнөх үе үү гэдэг тодорхойгүй (нөгөө багана уншигдаагүй)
        if p.ncols.get("netIncome", 0) < 2:
            problems.append("цэвэр ашгийн мөрийн хоёр багана уншигдаагүй")
        if fields["revenue"] is not None and min(p.ncols.get(k, 2) for k in ("sales", "premiums", "interestIncome")) < 2:
            fields["revenue"] = None
    if extraction == "ocr" and not problems and (p.raw.get("totalEquity") is None or p.raw.get("totalLiabilities") is None):
        # өмчийг хөрөнгө − өрөөр нөхвөл баланс шалгалт утгаа алдана → OCR-д гурвууланг шаардана
        problems.append("өр эсвэл өмчийн мөр уншигдаагүй (баланс шалгах боломжгүй)")
    if problems:
        return None, ("OCR: " if extraction == "ocr" else "") + "; ".join(problems), extraction
    return fields, None, extraction


def drop_outliers(periods: list[dict]) -> tuple[list[dict], list[str]]:
    """Нэгжийн алдаа (төгрөг ↔ мянган/сая төгрөг): нийт хөрөнгө нь компанийн бүх үеийн медианаас
    500+ дахин зөрүүтэй үеийг хасна. Медиантай харьцуулдаг тул нэг алдаатай үе хөршөө хасуулахгүй,
    хурдан өсч буй компанийн бодит өсөлтийг (×20) ч хасахгүй."""
    vals = sorted(p["totalAssets"] for p in periods if p["totalAssets"] and p["totalAssets"] > 0)
    if len(vals) < 2:
        return periods, []
    med = vals[len(vals) // 2]
    keep, dropped = [], []
    for p in periods:
        a = p["totalAssets"]
        if a and a > 0 and max(a / med, med / a) >= 500:
            dropped.append(p["period"])
        else:
            keep.append(p)
    return keep, dropped


def drop_ocr_duplicates(periods: list[dict]) -> tuple[list[dict], list[str]]:
    """OCR үеийн нийт хөрөнгө, цэвэр ашиг хоёулаа өөр үеийнхтэй (±0.5%) ижил бол өмнөх үеийн
    баганыг уншсан гэж үзэж хасна."""
    def same(x, y):
        return x is not None and y is not None and abs(x - y) <= 0.005 * max(abs(x), abs(y), 1)

    keep, dropped = [], []
    for p in periods:
        dup = p.get("extraction") == "ocr" and any(
            q is not p and same(p["totalAssets"], q["totalAssets"]) and same(p["netIncome"], q["netIncome"])
            for q in periods)
        (dropped.append(p["period"]) if dup else keep.append(p))
    return keep, dropped


CSV_FIELDS = ("revenue", "netIncome", "totalAssets", "totalEquity", "totalDebt")


def manual_rows() -> dict[tuple[str, str], dict]:
    """imports/financials/*.csv → {(ticker, period): fields}. Алдаатай мөрийг ValueError-оор зогсооно."""
    import csv

    rows: dict[tuple[str, str], dict] = {}
    for f in sorted(IMPORTS.glob("*.csv")) if IMPORTS.is_dir() else []:
        with f.open(encoding="utf-8-sig", newline="") as fh:
            for n, r in enumerate(csv.DictReader(fh), start=2):
                t = (r.get("ticker") or "").strip().upper()
                period = (r.get("period") or "").strip()
                if not t or not re.fullmatch(r"FY\d{4}|\d{4}H1", period):
                    raise ValueError(f"{f.name}:{n}: ticker/period буруу ({t!r}, {period!r})")
                unit = float((r.get("unit") or "1").replace(",", "") or 1)
                vals = {}
                for k in CSV_FIELDS:
                    raw = (r.get(k) or "").replace(",", "").replace(" ", "").strip()
                    if raw in ("", "-"):
                        vals[k] = None
                        continue
                    neg = raw.startswith("(") and raw.endswith(")")
                    v = float(raw.strip("()")) * unit
                    vals[k] = -v if neg else v
                npl = (r.get("npl") or "").replace("%", "").strip()
                if npl not in ("", "-"):
                    v = float(npl) / 100
                    if not 0 <= v <= 1:
                        raise ValueError(f"{f.name}:{n}: npl 0–100% байх ёстой ({npl!r})")
                    vals["npl"] = v
                problems = fr.check({**vals, "totalLiabilities": None})
                if problems:
                    raise ValueError(f"{f.name}:{n}: {'; '.join(problems)}")
                rows[(t, period)] = vals
    return rows


def build(tickers: list[str], dry_run: bool) -> int:
    disclosures = load(DISCLOSURES, {"items": []})["items"]
    dividends = load(DIVIDENDS, {"dividends": []})["dividends"]
    overrides = load(SHARES, {}).get("shares", {})
    manual = manual_rows()
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    summary = []
    for t in tickers:
        files = report_files(t)
        dates = [d["date"] for d in disclosures if d.get("ticker") == t and d.get("categoryId") == 9]
        shares, shares_src = shares_for(t, overrides, dividends)
        periods, skipped, estimated = [], [], 0
        keys = set(files) | {(int(p[-4:] if p.startswith("FY") else p[:4]), 4 if p.startswith("FY") else 2)
                             for (mt, p) in manual if mt == t}
        for year, q in sorted(keys):
            period, end = period_info(year, q)
            if (t, period) in manual:
                fields, extraction = manual[(t, period)], "manual"
            else:
                fields, err, extraction = parse_file(files[(year, q)])
                if err:
                    skipped.append(f"{year}Q{q}: {err}")
                    continue
            pub, real = published_at(dates, end)
            estimated += not real
            periods.append({
                "period": period, "periodEnd": end, "publishedAt": pub,
                "revenue": whole(fields["revenue"]), "netIncome": whole(fields["netIncome"]),
                "totalAssets": whole(fields["totalAssets"]), "totalEquity": whole(fields["totalEquity"]),
                "totalDebt": whole(fields["totalDebt"]), "sharesOutstanding": whole(shares), "dps": None,
                "extraction": extraction,
                **({"npl": round(fields["npl"], 6)} if fields.get("npl") is not None else {}),
            })
        periods, dupes = drop_ocr_duplicates(periods)
        skipped += [f"{x}: OCR тоо өөр үеийнхтэй давхцсан (өмнөх үеийн багана уншигдсан)" for x in dupes]
        periods, dropped = drop_outliers(periods)
        skipped += [f"{x}: нийт хөрөнгө бусад үеийн медианаас 500+ дахин зөрүүтэй (нэгжийн алдаа байж болзошгүй)" for x in dropped]
        line = f"{t}: {len(periods)} үе"
        if periods:
            line += f" ({periods[0]['period']}–{periods[-1]['period']}), хувьцааны тоо: {shares_src}"
        n_ocr = sum(p["extraction"] == "ocr" for p in periods)
        if n_ocr:
            line += f", {n_ocr} үе OCR"
        if estimated:
            line += f", {estimated} үеийн нийтлэгдсэн огноо таамаг (+90 хоног)"
        summary.append(line)
        summary += [f"    алгассан {s}" for s in skipped]
        if periods and not dry_run:
            obj = {"ticker": t, "currency": "MNT", "periods": periods,
                   "source": "Монголын хөрөнгийн бирж (компанийн санхүүгийн тайлан)",
                   "sourceUrl": "https://mse.mn/uploads/finance/", "fetchedAt": now, "sample": False}
            OUT_DIR.mkdir(parents=True, exist_ok=True)
            (OUT_DIR / f"{t}.json").write_text(
                json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print("\n".join(summary))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tickers", nargs="*")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)
    tickers = a.tickers or sorted(load(SECTORS, {"sectors": {}})["sectors"])
    return build(tickers, a.dry_run)


if __name__ == "__main__":
    sys.exit(main())
