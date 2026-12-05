#!/usr/bin/env python3
"""
MSE-д компаниудын өгсөн хагас жил (Q2), жилийн (Q4) санхүүгийн тайлангийн PDF-ийг татна.

Эх сурвалж: https://mse.mn/uploads/finance/{openMseId}{он}{улирал}report.pdf
  - robots.txt-д зөвшөөрөгдсөн (`/uploads`), бот хамгаалалтгүй static файл.
  - MSE-ийн бичгэн зөвшөөрөл (docs/assumptions.md A18).
  - Энэ URL хэлбэр 2025Q2 хүртэл ажилладаг. Түүнээс хойшхи тайланг imports/financials/-д
    гараар хийнэ (scripts/py/import_financials.py).

Татсан PDF-ийг .cache/mse-reports/-д хадгална (git-д орохгүй). 404-ийг missing.json-д
тэмдэглэж дахин асуухгүй (--recheck-missing). Секундэд 1-ээс олон хүсэлт явуулахгүй.

Хэрэглээ:
  python3 scripts/py/fetch_reports.py                # бүх компани, 2015–2025
  python3 scripts/py/fetch_reports.py APU KHAN --from 2022
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "mse-reports"
SECURITIES = ROOT / "data" / "securities.json"
SECTORS = ROOT / "data" / "sectors.json"
USER_AGENT = "MSE-Insight-Bot/1.0 (+https://github.com/Nyamkaann/mse-insight)"
ALLOWED = ("https://mse.mn/uploads/finance/",)
MIN_INTERVAL = 1.0

_last = 0.0


def report_url(mse_id: int, year: int, quarter: int) -> str:
    return f"https://mse.mn/uploads/finance/{mse_id}{year}{quarter}report.pdf"


def cache_path(ticker: str, year: int, quarter: int) -> Path:
    return CACHE / ticker / f"{year}Q{quarter}.pdf"


def get(url: str) -> bytes | None:
    """200 → bytes, 404 → None. Бусад алдаа exception. Зөвшөөрөгдсөн замаас өөр рүү явахгүй."""
    global _last
    if not url.startswith(ALLOWED):
        raise ValueError(f"зөвшөөрөгдөөгүй URL: {url}")
    wait = MIN_INTERVAL - (time.monotonic() - _last)
    if wait > 0:
        time.sleep(wait)
    _last = time.monotonic()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            final = r.geturl()
            if not final.startswith(ALLOWED) or urlparse(final).hostname != "mse.mn":
                raise ValueError(f"зөвшөөрөгдөөгүй redirect: {final}")
            body = r.read()
            ctype = r.headers.get("Content-Type", "")
            if "pdf" not in ctype and not body.startswith(b"%PDF"):
                return None  # 200 боловч HTML (олдоогүй хуудас)
            return body
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise


def targets(tickers: list[str]) -> list[tuple[str, int]]:
    secs = json.loads(SECURITIES.read_text(encoding="utf-8"))["securities"]
    universe = set(json.loads(SECTORS.read_text(encoding="utf-8"))["sectors"])
    ids = {s["ticker"]: s["openMseId"] for s in secs if s.get("openMseId")}
    want = tickers or sorted(universe)
    missing = [t for t in want if t not in ids]
    if missing:
        raise SystemExit(f"openMseId алга: {', '.join(missing)}")
    return [(t, ids[t]) for t in want]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tickers", nargs="*")
    ap.add_argument("--from", dest="start", type=int, default=2015)
    ap.add_argument("--to", dest="end", type=int, default=2025)
    ap.add_argument("--recheck-missing", action="store_true")
    a = ap.parse_args(argv)

    missing_file = CACHE / "missing.json"
    missing: set[str] = set(json.loads(missing_file.read_text())) if missing_file.exists() else set()
    if a.recheck_missing:
        missing = set()
    got = skipped = absent = 0
    errors: list[str] = []
    for ticker, mse_id in targets(a.tickers):
        for year in range(a.start, a.end + 1):
            for q in (2, 4):
                url = report_url(mse_id, year, q)
                dest = cache_path(ticker, year, q)
                if dest.exists() or url in missing:
                    skipped += 1
                    continue
                try:
                    body = get(url)
                except Exception as e:  # сүлжээний алдаа: дараа дахин оролдоно
                    errors.append(f"{ticker} {year}Q{q}: {e}")
                    continue
                if body is None:
                    missing.add(url)
                    absent += 1
                    continue
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(body)
                got += 1
                print(f"  {ticker} {year}Q{q} ({len(body) // 1024} KB)", flush=True)
        CACHE.mkdir(parents=True, exist_ok=True)
        missing_file.write_text(json.dumps(sorted(missing), indent=0))
    print(f"\nТатсан {got}, кэшээс/өмнө нь олдоогүй {skipped}, олдоогүй {absent}, алдаа {len(errors)}")
    for e in errors[:20]:
        print("  !", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
