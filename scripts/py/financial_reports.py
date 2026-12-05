"""
MSE-д өгсөн санхүүгийн тайлангийн PDF-ийг задлах (pure функцууд + pypdf-ээр текст гаргах).

Компанийн төрлөөс (үйлдвэр/худалдаа, даатгал, ББСБ, банк) болон оноос хамаарч мөрийн код
өөр өөр байдаг тул **нийт дүнгийн мөрийн нэрээр** (label) таньж авна. Тайлангийн үндсэн
хүснэгтүүд тэмдэглэлээс өмнө байдаг тул нэр бүрийн **эхний** таарсан мөрийг авна.
Мөр бүрийн хамгийн сүүлийн тоо = тайлант үеийн (эцсийн) дүн.
Нэгж: "/Мянган төгрөг/", "in MNT thousands" гэх мэт толгойгоос.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

CODE_RE = re.compile(r"^(?:№|\d+|b)(?:\.\d+)*\.?$")
NUM_RE = re.compile(r"^\(?-?[\d,]+(?:\.\d+)?\)?$")
DASH = {"-", "—", "–"}

# (талбар, таарах regex-ууд, хасах regex-ууд). Нэрийг жижиг үсэг, нэг хоосон зайтай болгож харьцуулна.
RULES: list[tuple[str, list[str], list[str]]] = [
    ("totalAssets", [r"нийт хөрөнгийн дүн", r"^нийт актив", r"активын нийт дүн", r"^total assets",
                     r"^нийт хөрөнгө$", r"^хөрөнгийн нийт дүн"], []),
    ("totalLiabilities", [r"өр төлбөрийн нийт дүн", r"нийт өр төлбөрийн дүн", r"^нийт өр төлбөр$",
                          r"^total liabilities"], [r"өмч"]),
    ("totalEquity", [r"^эздийн өмчийн дүн", r"^эзэмшигчдийн өмчийн дүн", r"^өөрийн хөрөнгийн дүн",
                     r"^нийт өөрийн хөрөнгө", r"^total equity$", r"^эздийн өмчийн нийт дүн",
                     r"^нийт эзэмшигчдийн өмч", r"^нийт эздийн өмч", r"^нийт өмч$",
                     r"^эзэмшигчдийн өмчийн нийт дүн"],
     [r"өр төлбөр", r"liabilities", r"ногдох"]),
    ("netIncome", [r"тайлант үеийн цэвэр ашиг", r"^цэвэр ашиг", r"^net profit", r"тайлант хугацааны цэвэр ашиг",
                   r"^тайлант жилийн (цэвэр )?(ашиг|алдагдал)", r"^тайлант үеийн (ашиг|алдагдал)",
                   r"^жилийн (цэвэр )?(ашиг|алдагдал)"],
     [r"ногдох", r"хувьцаа", r"зогсоосон", r"бусад", r"дэлгэрэнгүй"]),
    ("sales", [r"^борлуулалтын орлого", r"^нийт борлуулалтын орлого"], [r"өртөг"]),
    ("premiums", [r"даатгалын хураамжийн нийт орлого", r"даатгалын хураамжийн орлого"], [r"цэвэр"]),
    ("interestIncome", [r"^хүүгийн орлого", r"^хүүний орлого$", r"^interest income"], []),
    ("otherIncome", [r"^хүүгийн бус орлого", r"^бусад орлого", r"^other income"], []),
    ("shortLoans", [r"^богино хугацаат зээл"], [r"хүү"]),
    ("longLoans", [r"^урт хугацаат +зээл"], [r"хүү"]),
]


@dataclass
class Parsed:
    unit: int = 1
    period: str | None = None
    raw: dict[str, float | None] = field(default_factory=dict)
    kind: str | None = None  # sales | insurance | finance


def parse_num(tok: str) -> float | None:
    t = tok.strip()
    if t in DASH:
        return None
    neg = t.startswith("(") and t.endswith(")")
    t = t.strip("()").replace(",", "")
    try:
        v = float(t)
    except ValueError:
        return None
    return -v if neg else v


def is_value(tok: str) -> bool:
    t = tok.strip()
    return t in DASH or bool(NUM_RE.match(t))


def detect_unit(text: str) -> int:
    low = text.lower()
    if "сая төгрөг" in low or "in mnt millions" in low or "in millions" in low:
        return 1_000_000
    if "мянган төгрөг" in low or "мян.төг" in low or "thousand" in low:
        return 1_000
    return 1


def norm_label(s: str) -> str:
    s = s.lower().replace("(", " (").replace(")", ") ")
    s = re.sub(r"[\s ]+", " ", s).strip()
    return re.sub(r"\( ", "(", re.sub(r" \)", ")", s))


def split_line(line: str) -> tuple[str | None, list[str]]:
    """(шошго, утгууд). Баганууд 3+ хоосон зайгаар тусгаарлагдсан."""
    parts = [p.strip() for p in re.split(r"\s{3,}", line.strip()) if p.strip()]
    if parts and CODE_RE.match(parts[0]):
        parts = parts[1:]
    values: list[str] = []
    while parts and is_value(parts[-1]):
        values.insert(0, parts.pop())
    return (" ".join(parts) if parts else None), values


def parse_lines(lines: list[str]) -> Parsed:
    out = Parsed()
    text = "\n".join(lines)
    out.unit = detect_unit("\n".join(lines[:400]))
    m = re.search(r"Тайлант үе:\s*(\d{4}\.\d{2}\.\d{2})\s*-\s*(\d{4}\.\d{2}\.\d{2})", text)
    if m:
        out.period = f"{m[1]}-{m[2]}"
    pending_label: str | None = None
    for line in lines:
        label, values = split_line(line)
        if label and not values:
            pending_label = label  # нэр дараагийн мөрөнд үргэлжилж, тоо тэнд байж болно
            continue
        if not label and values and pending_label:
            label = pending_label
        pending_label = None
        if not label or not values:
            continue
        nl = norm_label(label)
        for key, pats, excl in RULES:
            if key in out.raw:
                continue
            if any(re.search(p, nl) for p in pats) and not any(re.search(x, nl) for x in excl):
                v = parse_num(values[-1])
                out.raw[key] = v * out.unit if v is not None else None
                break
    r = out.raw
    out.kind = "sales" if "sales" in r else "insurance" if "premiums" in r else "finance" if "interestIncome" in r else None
    return out


def _sum(*vals: float | None) -> float | None:
    known = [v for v in vals if v is not None]
    return sum(known) if known else None


def to_fields(p: Parsed) -> dict[str, float | None]:
    r = p.raw
    if p.kind == "sales":
        revenue = r.get("sales")
    elif p.kind == "insurance":
        revenue = r.get("premiums")
    elif p.kind == "finance":
        revenue = _sum(r.get("interestIncome"), r.get("otherIncome"))
    else:
        revenue = None
    debt = None
    if p.kind == "sales" and ("shortLoans" in r or "longLoans" in r):
        debt = _sum(r.get("shortLoans"), r.get("longLoans")) or 0.0
    equity = r.get("totalEquity")
    if equity is None and r.get("totalAssets") is not None and r.get("totalLiabilities") is not None:
        equity = r["totalAssets"] - r["totalLiabilities"]  # өмчийн мөр олдоогүй (сөрөг өмчтэй үед түгээмэл)
    return {"revenue": revenue, "netIncome": r.get("netIncome"), "totalAssets": r.get("totalAssets"),
            "totalEquity": equity, "totalDebt": debt,
            "totalLiabilities": r.get("totalLiabilities")}


def check(fields: dict[str, float | None]) -> list[str]:
    """Баланс тэнцэх эсэх (хөрөнгө ≈ өр + өмч), гол талбар бүрэн эсэх."""
    a, l, e = fields.get("totalAssets"), fields.get("totalLiabilities"), fields.get("totalEquity")
    problems = []
    if a is None or e is None:
        problems.append("нийт хөрөнгө эсвэл өмч олдсонгүй")
    elif l is not None and a > 0 and abs(a - (l + e)) / a > 0.01:
        problems.append(f"баланс тэнцэхгүй: хөрөнгө {a:,.0f} ≠ өр {l:,.0f} + өмч {e:,.0f}")
    if fields.get("netIncome") is None:
        problems.append("цэвэр ашиг олдсонгүй")
    return problems


def extract_lines(path: str) -> list[str]:
    import logging

    from pypdf import PdfReader  # зөвхөн PDF уншихад хэрэгтэй

    logging.getLogger("pypdf").setLevel(logging.ERROR)
    lines: list[str] = []
    for page in PdfReader(path).pages:
        try:
            txt = page.extract_text(extraction_mode="layout") or ""
        except Exception:  # эвдэрсэн хуудас
            txt = ""
        lines += [l for l in txt.split("\n") if l.strip()]
    return lines
