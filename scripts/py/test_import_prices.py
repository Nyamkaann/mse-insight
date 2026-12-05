"""python3 -m unittest discover -s scripts/py"""

import json
import tempfile
import unittest
from pathlib import Path

import import_prices as ip


class ParseTests(unittest.TestCase):
    def test_numbers_and_dates(self):
        self.assertEqual(ip.parse_number("1,234.5 ₮", line=2, col="c"), 1234.5)
        self.assertEqual(ip.parse_date("2026.12.04", line=2), "2026-12-04")
        self.assertEqual(ip.parse_date("2026/1/5", line=2), "2026-01-05")
        with self.assertRaises(ip.ImportError_):
            ip.parse_date("04.12.2026", line=2)
        with self.assertRaises(ip.ImportError_):
            ip.parse_number("abc", line=2, col="c")

    def test_long_format_with_mongolian_headers(self):
        text = (
            "Тикер;Огноо;Нээлт;Дээд;Доод;Хаалт;Тоо ширхэг;Үнийн дүн\n"
            "apu;2026-12-04;5,699;5,733;5,658;5,690;19,890;113,174,100\n"
            "APU;2026-12-03;5,700;5,750;5,650;5,700;100;\n"
            "TDB;2026-12-04;1,360;1,370;1,350;1,363;50;68,150\n"
        )
        bars, warns = ip.parse_price_csv(text, None)
        self.assertEqual(sorted(bars), ["APU", "TDB"])
        self.assertEqual([b["d"] for b in bars["APU"]], ["2026-12-03", "2026-12-04"])
        self.assertEqual(bars["APU"][1], {"d": "2026-12-04", "o": 5699, "h": 5733, "l": 5658,
                                          "c": 5690, "v": 19890, "val": 113174100})
        self.assertEqual(bars["APU"][0]["val"], 570000)  # 5700 × 100
        self.assertTrue(any("ойролцоолсон" in w for w in warns))

    def test_single_ticker_file_and_errors(self):
        bars, _ = ip.parse_price_csv("date,open,high,low,close,volume\n2026-12-04,10,11,9,10.5,3\n", "XAC")
        self.assertEqual(bars["XAC"][0]["c"], 10.5)
        with self.assertRaisesRegex(ip.ImportError_, "OHLC"):
            ip.parse_price_csv("date,open,high,low,close,volume\n2026-12-04,10,9,8,10,1\n", "XAC")
        with self.assertRaisesRegex(ip.ImportError_, "дутуу багана"):
            ip.parse_price_csv("date,close\n2026-12-04,10\n", "XAC")
        with self.assertRaisesRegex(ip.ImportError_, "ticker"):
            ip.parse_price_csv("date,open,high,low,close,volume\n2026-12-04,1,1,1,1,1\n", None)


class ImportTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.prices = self.tmp / "prices"
        self.prices.mkdir()

    def write_csv(self, name, text):
        p = self.tmp / name
        p.write_text(text, encoding="utf-8")
        return p

    def test_replaces_sample_and_merges_real(self):
        (self.prices / "APU.json").write_text(json.dumps({
            "ticker": "APU", "sample": True, "source": "x", "sourceUrl": "https://x", "fetchedAt": "2026-01-01T00:00:00.000Z",
            "bars": [{"d": "2021-01-04", "o": 1, "h": 1, "l": 1, "c": 1, "v": 1, "val": 1}],
        }), encoding="utf-8")
        f1 = self.write_csv("APU.csv", "date,open,high,low,close,volume,value\n2026-12-03,10,11,9,10,5,50\n")
        r = ip.import_prices([f1], dry_run=False, allow_unknown=False, prices_dir=self.prices, equities={"APU"})
        self.assertEqual(r.errors, [])
        out = json.loads((self.prices / "APU.json").read_text())
        self.assertFalse(out["sample"])
        self.assertEqual([b["d"] for b in out["bars"]], ["2026-12-03"])  # жишээ мөр арилсан

        f2 = self.write_csv("APU.csv", "date,open,high,low,close,volume,value\n2026-12-04,10,12,10,12,1,12\n2026-12-03,10,11,9,11,5,55\n")
        r = ip.import_prices([f2], dry_run=False, allow_unknown=False, prices_dir=self.prices, equities={"APU"})
        out = json.loads((self.prices / "APU.json").read_text())
        self.assertEqual([b["d"] for b in out["bars"]], ["2026-12-03", "2026-12-04"])
        self.assertEqual(out["bars"][0]["c"], 11)
        self.assertTrue(any("дарав" in w for w in r.warnings))

    def test_bad_file_not_written_and_unknown_skipped(self):
        bad = self.write_csv("APU.csv", "date,open,high,low,close,volume\n2026-12-04,10,9,8,10,1\n")
        r = ip.import_prices([bad], dry_run=False, allow_unknown=False, prices_dir=self.prices, equities={"APU"})
        self.assertTrue(r.errors)
        self.assertFalse((self.prices / "APU.json").exists())
        unk = self.write_csv("ZZZ.csv", "date,open,high,low,close,volume\n2026-12-04,1,1,1,1,1\n")
        r = ip.import_prices([unk], dry_run=False, allow_unknown=False, prices_dir=self.prices, equities={"APU"})
        self.assertEqual(len(r.skipped), 1)
        self.assertFalse((self.prices / "ZZZ.json").exists())

    def test_dry_run_and_index(self):
        f = self.write_csv("APU.csv", "date,open,high,low,close,volume\n2026-12-04,1,1,1,1,1\n")
        r = ip.import_prices([f], dry_run=True, allow_unknown=False, prices_dir=self.prices, equities={"APU"})
        self.assertEqual(len(r.written), 1)
        self.assertFalse((self.prices / "APU.json").exists())
        idx = self.tmp / "top20.json"
        fi = self.write_csv("top20.csv", "Огноо,value\n2026-12-04,\"50,870.86\"\n")
        r = ip.import_index(fi, dry_run=False, index_file=idx)
        self.assertEqual(r.errors, [])
        out = json.loads(idx.read_text())
        self.assertEqual(out["series"], [{"d": "2026-12-04", "value": 50870.86}])
        self.assertFalse(out["sample"])


if __name__ == "__main__":
    unittest.main()
