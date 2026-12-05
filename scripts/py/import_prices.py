#!/usr/bin/env python3
"""
mse.mn-ээс хүн гараар хадгалсан ханшийн CSV-г data/ JSON болгож импортлоно.

MSE-ийн бичгэн зөвшөөрлөөр (docs/assumptions.md A18) хүн browser-оор ердийн
байдлаар хуулж/хадгалсан өгөгдлийг уншина. Сүлжээнд хандахгүй.

Хэрэглээ:
  python3 scripts/py/import_prices.py prices imports/prices/          # хавтас дахь бүх .csv
  python3 scripts/py/import_prices.py prices APU.csv --dry-run
  python3 scripts/py/import_prices.py index imports/top20.csv          # TOP-20 индекс

Ханшийн CSV-ийн хоёр хэлбэр (толгой мөр заавал, монгол/англи нэр хоёулаа болно):
  1) Олон хувьцаа: ticker,date,open,high,low,close,volume,value
  2) Нэг хувьцаа:  date,open,high,low,close,volume,value  (файлын нэр = APU.csv)
value (арилжааны дүн ₮) байхгүй бол close × volume гэж ойролцоолно.
Индексийн CSV: date,value

Дүрэм:
  - Жишээ (sample) файлыг бүхэлд нь солино. Бодит файлтай бол огноогоор нэгтгэж,
    ижил огнооны зөрүүтэй утгыг шинээр нь дарж, анхааруулна.
  - Алдаатай мөр байвал (огноо, тоо, OHLC зөрчил) тухайн файлыг огт бичихгүй.
  - Тоон дахь таслал, хоосон зай, ₮ тэмдгийг хасна (1,234.5 → 1234.5).
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PRICES_DIR = ROOT / "data" / "prices" / "daily"
INDEX_FILE = ROOT / "data" / "market" / "top20.json"
SECURITIES_FILE = ROOT / "data" / "securities.json"

SOURCE = "Монголын хөрөнгийн бирж (гараар импортолсон)"
SOURCE_URL = "https://mse.mn/trade-history"
TICKER_RE = re.compile(r"^[A-Z0-9]{2,6}$")

# Толгой мөрийн нэр → дотоод талбар (жижиг үсгээр, хоосон зайгүйгээр харьцуулна)
HEADER_ALIASES: dict[str, str] = {}
for key, names in {
    "ticker": ["ticker", "symbol", "код", "тикер", "симбол", "хувьцаа"],
    "date": ["date", "огноо", "өдөр", "tradedate"],
    "open": ["open", "нээлт", "нээлтийнханш", "нээлтийнүнэ"],
    "high": ["high", "дээд", "дээдханш", "хамгийнөндөр"],
    "low": ["low", "доод", "доодханш", "хамгийнбага"],
    "close": ["close", "closingprice", "хаалт", "хаалтынханш", "хаалтынүнэ"],
    "volume": ["volume", "тооширхэг", "ширхэг", "хэмжээ", "арилжсантоо"],
    "value": ["value", "turnover", "үнийндүн", "арилжааныдүн", "дүн"],
}.items():
    for n in names:
        HEADER_ALIASES[n] = key

PRICE_REQUIRED = ["date", "open", "high", "low", "close", "volume"]


class ImportError_(Exception):
    """Импортын алдаа (мөрийн дугаартай мессеж)."""


@dataclass
class Report:
    written: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)


def norm_header(h: str) -> str:
    return re.sub(r"[\s_\-.,₮()]", "", h.strip().lower().lstrip("﻿"))


def parse_number(raw: str, *, line: int, col: str) -> float:
    s = re.sub(r"[\s,₮]", "", (raw or "").strip())
    if s in ("", "-", "—"):
        raise ImportError_(f"мөр {line}: '{col}' хоосон")
    try:
        return float(s)
    except ValueError as e:
        raise ImportError_(f"мөр {line}: '{col}' тоо биш ({raw!r})") from e


def parse_date(raw: str, *, line: int) -> str:
    s = (raw or "").strip()
    m = re.fullmatch(r"(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T].*)?", s)
    if not m:
        raise ImportError_(f"мөр {line}: огноо YYYY-MM-DD хэлбэртэй байх ёстой ({raw!r})")
    try:
        return date(int(m[1]), int(m[2]), int(m[3])).isoformat()
    except ValueError as e:
        raise ImportError_(f"мөр {line}: огноо буруу ({raw!r})") from e


def clean_num(x: float) -> int | float:
    """Бүхэл бол int (JSON-д 5690.0 биш 5690)."""
    return int(x) if float(x).is_integer() else round(x, 6)


def read_rows(text: str) -> tuple[list[str], list[dict[str, str]]]:
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    rows = [r for r in reader if any(c.strip() for c in r)]
    if not rows:
        raise ImportError_("файл хоосон")
    header = [HEADER_ALIASES.get(norm_header(h), norm_header(h)) for h in rows[0]]
    out = []
    for r in rows[1:]:
        out.append({header[i]: (r[i] if i < len(r) else "") for i in range(len(header))})
    return header, out


def parse_price_csv(text: str, default_ticker: str | None) -> tuple[dict[str, list[dict]], list[str]]:
    """CSV → {ticker: [bar, ...]}. Алдаатай бол ImportError_ (бүх алдааг цуглуулна)."""
    header, rows = read_rows(text)
    missing = [k for k in PRICE_REQUIRED if k not in header]
    if missing:
        raise ImportError_(f"толгой мөрөнд дутуу багана: {', '.join(missing)} (байгаа: {', '.join(header)})")
    if "ticker" not in header and not default_ticker:
        raise ImportError_("ticker багана алга, файлын нэр нь тикер биш (жишээ: APU.csv)")

    bars: dict[str, dict[str, dict]] = {}
    errors: list[str] = []
    warnings: list[str] = []
    approx = 0
    for i, r in enumerate(rows, start=2):
        try:
            t = (r.get("ticker") or default_ticker or "").strip().upper()
            if not TICKER_RE.match(t):
                raise ImportError_(f"мөр {i}: тикер буруу ({t!r})")
            d = parse_date(r["date"], line=i)
            o, h, l, c = (parse_number(r[k], line=i, col=k) for k in ("open", "high", "low", "close"))
            v = parse_number(r["volume"], line=i, col="volume")
            if min(o, h, l, c) <= 0 or v < 0:
                raise ImportError_(f"мөр {i}: ханш эерэг, тоо ширхэг сөрөг биш байх ёстой")
            if l > min(o, c) or h < max(o, c):
                raise ImportError_(f"мөр {i}: OHLC зөрчилтэй (o={o}, h={h}, l={l}, c={c})")
            if (r.get("value") or "").strip():
                val = parse_number(r["value"], line=i, col="value")
            else:
                val = round(c * v)
                approx += 1
            bar = {"d": d, "o": clean_num(o), "h": clean_num(h), "l": clean_num(l),
                   "c": clean_num(c), "v": clean_num(v), "val": clean_num(val)}
            prev = bars.setdefault(t, {}).get(d)
            if prev and prev != bar:
                warnings.append(f"{t} {d}: файл дотор давхардсан огноо, сүүлийнхийг авлаа")
            bars[t][d] = bar
        except ImportError_ as e:
            errors.append(str(e))
    if errors:
        raise ImportError_("; ".join(errors[:20]) + (f" … нийт {len(errors)} алдаа" if len(errors) > 20 else ""))
    if approx:
        warnings.append(f"{approx} мөрөнд арилжааны дүн байхгүй тул хаалт × ширхэгээр ойролцоолсон")
    return {t: [by_d[d] for d in sorted(by_d)] for t, by_d in bars.items()}, warnings


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def write_json(path: Path, obj: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    tmp.replace(path)


def load_json(path: Path) -> dict | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None


def known_equities() -> set[str]:
    data = load_json(SECURITIES_FILE) or {}
    return {s["ticker"] for s in data.get("securities", []) if s.get("kind") == "equity"}


def merge_bars(existing: dict | None, new: list[dict], ticker: str, report: Report) -> list[dict]:
    if not existing or existing.get("sample"):
        if existing:
            report.warnings.append(f"{ticker}: жишээ ханшийг бодит өгөгдлөөр бүхэлд нь солив")
        return new
    by_d = {b["d"]: b for b in existing.get("bars", [])}
    changed = 0
    for b in new:
        if b["d"] in by_d and by_d[b["d"]] != b:
            changed += 1
        by_d[b["d"]] = b
    if changed:
        report.warnings.append(f"{ticker}: {changed} өдрийн өмнөх утгыг шинээр дарав")
    return [by_d[d] for d in sorted(by_d)]


def import_prices(paths: list[Path], *, dry_run: bool, allow_unknown: bool, prices_dir: Path = PRICES_DIR,
                  equities: set[str] | None = None) -> Report:
    report = Report()
    equities = known_equities() if equities is None else equities
    for p in paths:
        default_ticker = p.stem.upper() if TICKER_RE.match(p.stem.upper()) else None
        try:
            by_ticker, warns = parse_price_csv(p.read_text(encoding="utf-8-sig"), default_ticker)
        except (ImportError_, UnicodeDecodeError) as e:
            report.errors.append(f"{p.name}: {e}")
            continue
        report.warnings += [f"{p.name}: {w}" for w in warns]
        for t, bars in sorted(by_ticker.items()):
            if equities and t not in equities and not allow_unknown:
                report.skipped.append(f"{t}: securities.json-д хувьцаа гэж бүртгэлгүй (--allow-unknown)")
                continue
            target = prices_dir / f"{t}.json"
            merged = merge_bars(load_json(target), bars, t, report)
            obj = {"ticker": t, "bars": merged, "source": SOURCE, "sourceUrl": SOURCE_URL,
                   "fetchedAt": now_iso(), "sample": False}
            if not dry_run:
                write_json(target, obj)
            report.written.append(f"{t}: {len(bars)} мөр ({bars[0]['d']} – {bars[-1]['d']}), нийт {len(merged)}")
    return report


def import_index(path: Path, *, dry_run: bool, index_file: Path = INDEX_FILE) -> Report:
    report = Report()
    try:
        header, rows = read_rows(path.read_text(encoding="utf-8-sig"))
        if "date" not in header or "value" not in header:
            raise ImportError_("индексийн CSV-д date, value багана хэрэгтэй")
        series: dict[str, float] = {}
        for i, r in enumerate(rows, start=2):
            v = parse_number(r["value"], line=i, col="value")
            if v <= 0:
                raise ImportError_(f"мөр {i}: индекс эерэг байх ёстой")
            series[parse_date(r["date"], line=i)] = clean_num(v)
    except (ImportError_, UnicodeDecodeError) as e:
        report.errors.append(f"{path.name}: {e}")
        return report
    existing = load_json(index_file)
    if existing and not existing.get("sample"):
        merged = {p["d"]: p["value"] for p in existing.get("series", [])} | series
    else:
        merged = series
    obj = {"name": "MSE TOP-20", "series": [{"d": d, "value": merged[d]} for d in sorted(merged)],
           "source": SOURCE, "sourceUrl": "https://mse.mn/mse-index", "fetchedAt": now_iso(), "sample": False}
    if not dry_run:
        write_json(index_file, obj)
    report.written.append(f"TOP-20: {len(series)} өдөр, нийт {len(merged)}")
    return report


def expand(inputs: list[str]) -> list[Path]:
    out: list[Path] = []
    for s in inputs:
        p = Path(s)
        out += sorted(p.glob("*.csv")) if p.is_dir() else [p]
    return out


def print_report(r: Report, dry_run: bool) -> None:
    title = "Шалгалт (бичээгүй)" if dry_run else "Бичсэн"
    for label, items in ((title, r.written), ("Алгассан", r.skipped), ("Анхааруулга", r.warnings), ("Алдаа", r.errors)):
        if items:
            print(f"\n{label} ({len(items)}):")
            for x in items:
                print(f"  - {x}")
    if r.written and not dry_run:
        print("\nДараа нь: pnpm compute:metrics && pnpm compute:scores && pnpm verify:data")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    pp = sub.add_parser("prices", help="хувьцааны өдрийн ханш")
    pp.add_argument("inputs", nargs="+", help="CSV файл эсвэл хавтас")
    pp.add_argument("--dry-run", action="store_true", help="шалгаад бичихгүй")
    pp.add_argument("--allow-unknown", action="store_true", help="securities.json-д байхгүй тикерийг ч бичнэ")
    pi = sub.add_parser("index", help="TOP-20 индекс")
    pi.add_argument("input")
    pi.add_argument("--dry-run", action="store_true")
    a = ap.parse_args(argv)

    if a.cmd == "prices":
        files = expand(a.inputs)
        if not files:
            print("CSV файл олдсонгүй", file=sys.stderr)
            return 2
        r = import_prices(files, dry_run=a.dry_run, allow_unknown=a.allow_unknown)
    else:
        r = import_index(Path(a.input), dry_run=a.dry_run)
    print_report(r, a.dry_run)
    return 1 if r.errors else 0


if __name__ == "__main__":
    sys.exit(main())
