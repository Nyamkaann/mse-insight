#!/usr/bin/env python3
"""
Скан зураг хэлбэртэй (текстгүй) санхүүгийн тайлангийн PDF-ийг OCR-оор уншина.

Шаардлага (зөвхөн локал машинд, CI-д хэрэггүй):
  brew install tesseract tesseract-lang poppler     # mon.traineddata, pdftoppm
  pip install -r scripts/py/requirements.txt        # pypdf, numpy, pillow (шугам арилгах)

Үр дүн: {pdf}.ocr.txt (PDF-ийн хажууд, .cache/ дотор → git-д орохгүй). build_financials.py
текстгүй PDF-ийн оронд энэ файлыг уншиж, үеийг `extraction: "ocr"` гэж тэмдэглэнэ.

tesseract-ийн TSV гаралтаас үг бүрийн байрлалыг авч, том зайг 4 хоосон зай болгон мөрийг
сэргээнэ: pypdf-ийн layout горимтой ижил хэлбэр тул financial_reports.parse_lines шууд ажиллана.
OCR-ын тоо буруу уншигдах эрсдэлтэй тул баланс тэнцэх шалгалт (хөрөнгө ≈ өр + өмч, 1%) хамгаалалт болно.

Хэрэглээ:
  python3 scripts/py/ocr_reports.py               # бүх текстгүй PDF
  python3 scripts/py/ocr_reports.py APU --force   # дахин OCR
"""

from __future__ import annotations

import argparse
import csv
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIRS = (ROOT / ".cache" / "mse-reports", ROOT / "imports" / "financials")
MAX_PAGES = 14  # аудитын тайлантай бол санхүүгийн тайлангууд 5–12-р хуудсанд
DPI = 300

TAIL_RE = re.compile(r"(?:^|[\d,(])\d{1,3},?$|^\(?-?\d{1,3},?$")
CONT_RE = re.compile(r"^,?\d{3}(?:,\d{3})*(?:\.\d+)?\)?$")
THOUSANDS_DOT = re.compile(r"^\(?-?\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?\)?$")


def ocr_path(pdf: Path) -> Path:
    return pdf.with_name(pdf.name + ".ocr.txt")


def fix_token(t: str) -> str:
    """OCR-ын түгээмэл алдаа: тоон доторх O/о→0, l/I→1; 1.234.567 → 1,234,567."""
    if re.fullmatch(r"[\d,.:()\-OoОоlI|]+", t) and re.search(r"\d", t):
        t = t.translate(str.maketrans({"O": "0", "o": "0", "О": "0", "о": "0", "l": "1", "I": "1", "|": "1",
                                       ":": "."}))
    if re.search(r"\d", t) and re.fullmatch(r"[\d,.()\-]+", t):
        t = t.rstrip(".,").lstrip(".")
        # бутархайг таслалаар: "769,778,376,449,09" → "769,778,376,449.09"
        t = re.sub(r"^(\(?-?\d{1,3}(?:,\d{3})+),(\d{2}\)?)$", r"\1.\2", t)
        if t.startswith("(") and not t.endswith(")"):
            t += ")"  # хаалт = сөрөг дүн; OCR хаах хаалтыг гээдэг
        # нүдний хүрээний үлдэгдэл: "448,052,351,8171" → сүүлийн 4 оронтой бүлгийн "1"
        m = re.fullmatch(r"(\(?-?\d{1,3}(?:,\d{3})+)1(\)?)", t)
        if m:
            t = m[1] + m[2]
    if THOUSANDS_DOT.match(t):
        t = t.replace(",", "#").replace(".", ",").replace("#", ".")
    return t


def fix_line(line: str) -> str:
    """Хадгалсан OCR мөрийн тоон токенуудыг дахин засна (OCR-ыг дахин ажиллуулахгүй)."""
    return re.sub(r"\S+", lambda m: fix_token(m.group(0)), line)


def rebuild_lines(tsv: str) -> list[str]:
    """tesseract TSV → layout мөрүүд. Үгсийн зай тэмдэгтийн өргөнөөс 1.5 дахин их бол багана гэж үзнэ."""
    rows = [r for r in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE)
            if r.get("level") == "5" and (r.get("text") or "").strip()]
    lines: dict[tuple[str, str, str, str], list[dict]] = {}
    for r in rows:
        lines.setdefault((r["page_num"], r["block_num"], r["par_num"], r["line_num"]), []).append(r)
    ordered = sorted(lines.values(), key=lambda ws: (int(ws[0]["page_num"]), min(int(w["top"]) for w in ws)))
    out: list[str] = []
    for ws in ordered:
        ws.sort(key=lambda w: int(w["left"]))
        widths = [int(w["width"]) / max(len(w["text"]), 1) for w in ws]
        cw = sorted(widths)[len(widths) // 2] or 10
        parts: list[str] = []
        prev_end = None
        prev_tok = ""
        for w in ws:
            tok = fix_token(w["text"].strip())
            if tok in ("|", "||", "l|", "|l") or re.fullmatch(r"[^\w()]+", tok):
                continue  # хуудасны хүрээ, зураас, хашилт зэрэг хог тэмдэгт
            left = int(w["left"])
            if prev_end is None:
                parts.append(tok)
            else:
                gap = left - prev_end
                # "1,079 711,731" / "29 ,888" гэж тасарсан тоог нэгтгэнэ (багана хоорондын зай илүү том)
                if gap < cw * 1.5 and TAIL_RE.search(prev_tok) and CONT_RE.match(tok):
                    sep = "" if prev_tok.endswith(",") or tok.startswith(",") else ","
                    parts[-1] += sep + tok
                    tok = parts[-1].split()[-1]
                else:
                    parts.append(("    " if gap > cw * 1.5 else " ") + tok)
            prev_end = left + int(w["width"])
            prev_tok = tok
        out.append("".join(parts))
    return out


def _runs(dark, length: int):
    """Мөр бүрт (axis=1) дор хаяж `length` урттай тасралтгүй бараан пикселийн маск."""
    import numpy as np

    h, w = dark.shape
    if w <= length:
        return np.zeros_like(dark)
    c = np.concatenate([np.zeros((h, 1), np.int32), np.cumsum(dark, axis=1, dtype=np.int32)], axis=1)
    full = (c[:, length:] - c[:, :-length]) == length  # [i, i+length) бүгд бараан
    starts = np.concatenate([full.astype(np.int32), np.zeros((h, length), np.int32)], axis=1)
    cov = np.cumsum(starts, axis=1)
    cov[:, length:] -= cov[:, :-length].copy()
    return cov[:, :w] > 0


def remove_rules(png: Path, length: int = 90) -> None:
    """Хүснэгтийн хэвтээ/босоо шугамыг арилгана (tesseract нүдний хүрээг "1", "6", "|" гэж уншдаг).
    Цифрийн өндөр 300dpi-д ~35px тул 90px-ээс урт тасралтгүй шугам л устна."""
    import numpy as np
    from PIL import Image

    img = np.array(Image.open(png).convert("L"))
    dark = (img < 160).astype(np.int32)
    mask = _runs(dark, length) | _runs(dark.T, length).T
    img[mask] = 255
    Image.fromarray(img).save(png)


def ocr_pdf(pdf: Path) -> list[str]:
    with tempfile.TemporaryDirectory() as tmp:
        prefix = Path(tmp) / "p"
        subprocess.run(["pdftoppm", "-r", str(DPI), "-gray", "-png", "-f", "1", "-l", str(MAX_PAGES),
                        str(pdf), str(prefix)], check=True, capture_output=True, timeout=300)
        lines: list[str] = []
        for img in sorted(Path(tmp).glob("p-*.png")):
            remove_rules(img)
            r = subprocess.run(["tesseract", str(img), "-", "-l", "mon+eng", "--psm", "4", "tsv"],
                               check=True, capture_output=True, text=True, timeout=300,
                               env={**os.environ, "OMP_THREAD_LIMIT": "1"})
            lines += rebuild_lines(r.stdout)
        return lines


def needs_ocr(pdf: Path) -> bool:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import financial_reports as fr

    try:
        lines = fr.extract_lines(str(pdf))
    except Exception:
        return False  # нээгдэхгүй (нууц үгтэй) PDF-ийг OCR хийж чадахгүй
    return sum(len(l) for l in lines) < 200


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tickers", nargs="*")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--jobs", type=int, default=3)
    a = ap.parse_args(argv)
    for tool in ("tesseract", "pdftoppm"):
        if not shutil.which(tool):
            raise SystemExit(f"{tool} алга: brew install tesseract tesseract-lang poppler")

    pdfs = []
    for base in DIRS:
        for d in sorted(base.iterdir()) if base.is_dir() else []:
            if d.is_dir() and (not a.tickers or d.name in a.tickers):
                pdfs += sorted(p for p in d.glob("*.pdf") if not p.stem.endswith("_EN"))
    todo = [p for p in pdfs if (a.force or not ocr_path(p).exists()) and needs_ocr(p)]
    print(f"OCR хийх {len(todo)} PDF ({len(pdfs)}-ээс)", flush=True)

    def work(p: Path) -> str:
        try:
            lines = ocr_pdf(p)
        except Exception as e:  # эвдэрсэн PDF, timeout
            return f"  ! {p.parent.name}/{p.name}: {type(e).__name__}"
        ocr_path(p).write_text("\n".join(lines) + "\n", encoding="utf-8")
        return f"  {p.parent.name}/{p.name}: {len(lines)} мөр"

    with ThreadPoolExecutor(max_workers=a.jobs) as ex:
        for msg in ex.map(work, todo):
            print(msg, flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
