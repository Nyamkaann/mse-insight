"""Санхүүгийн тайлан задлагчийн тест (pypdf шаардахгүй, layout мөрийг шууд өгнө)."""

import unittest

import build_financials as bf
import financial_reports as fr

MOF = """
                         АПУ ХК
            Нэгтгэсэн санхүү байдлын тайлан
                                   Тайлант үе:  2024.01.01-2024.12.31
                                                       /төгрөгөөр/
Мөрийн      Балансын зүйл                       Эхний үлдэгдэл         Эцсийн үлдэгдэл
1           ХӨРӨНГӨ
1.1.9       Борлуулах зорилгоор эзэмшиж буй эргэлтийн бус хөрөнгө (борлуулах
         бүлэг хөрөнгө)                            642,000,000             411,000,000
1.3         НИЙТ ХӨРӨНГИЙН ДҮН                   1,018,481,298,817       1,079,711,731,273
2.1.1.5     Богино хугацаат зээл                   40,000,000,000          16,908,013,783
2.1.2.1     Урт хугацаат  зээл                    107,392,420,000          66,980,700,000
2.2         Өр төлбөрийн нийт дүн                  337,905,642,504         284,655,411,578
2.3.7       Гадаад валютын хөрвүүлэлтийн нөөц          (56,565,000)            (457,545,104)
2.3.20      Эздийн өмчийн дүн                      680,575,656,313         795,056,319,694
2.4         ӨР ТӨЛБӨР БА ЭЗДИЙН ӨМЧ               1,018,481,298,817       1,079,711,731,273
            Нэгтгэсэн орлогын дэлгэрэнгүй тайлан
  1         Борлуулалтын орлого ( цэвэр )        1,105,352,126,000       1,332,679,936,212
  b         Нийт ашиг ( алдагдал )                 479,401,934,817         645,363,342,456
 22         Тайлант үеийн цэвэр ашиг ( алдагдал )  117,058,100,644         192,947,672,085
 25         Нэгж хувьцаанд ноогдох суурь ашиг ( алдагдал )      -               -
            Өмчийн өөрчлөлтийн тайлан
  1         2023 оны 1-р сарын 1-ний үлдэгдэл           999                     999
""".strip("\n").split("\n")

BOM = """
KHAN BANK BALANCE SHEET (in compliance with IFRS)
in MNT thousands
1.12   Total assets                        20,302,724,608.11      19,813,213,584.00
2.10   Total liabilities                   17,838,066,360.76      17,174,417,394.29
3.7    Total equity                         2,464,658,247.35       2,638,796,189.71
INCOME STATEMENT
in MNT thousands
1      Interest income                      2,553,680,935.64         676,302,936.01
6      Other income                           464,947,315.34         164,560,909.42
12     Net profit and loss of the reporting period (10+11)   638,514,456.61   178,360,841.51
CASH FLOW
1      Cash flow of the main business activities:   1   2
""".strip("\n").split("\n")


class ParseTests(unittest.TestCase):
    def test_numbers(self):
        self.assertEqual(fr.parse_num("(56,565,000)"), -56565000)
        self.assertEqual(fr.parse_num("392,539,459,904.85"), 392539459904.85)
        self.assertIsNone(fr.parse_num("-"))

    def test_mof_template(self):
        p = fr.parse_lines(MOF)
        self.assertEqual(p.kind, "sales")
        self.assertEqual(p.period, "2024.01.01-2024.12.31")
        f = fr.to_fields(p)
        self.assertEqual(f["revenue"], 1_332_679_936_212)
        self.assertEqual(f["totalAssets"], 1_079_711_731_273)
        self.assertEqual(f["totalEquity"], 795_056_319_694)  # "ӨР ТӨЛБӨР БА ЭЗДИЙН ӨМЧ"-өөр андуурахгүй
        self.assertEqual(f["netIncome"], 192_947_672_085)
        self.assertEqual(f["totalDebt"], 16_908_013_783 + 66_980_700_000)
        self.assertEqual(fr.check(f), [])

    def test_old_finance_template_thousands(self):
        lines = """
САНХҮҮ БАЙДЛЫН ТАЙЛАН
/Мянган төгрөг/
13   НИЙТ ХӨРӨНГИЙН ДҮН                      29,655,027.2      77,916,555.2
19   Нийт өр төлбөрийн дүн                    18,401,757.7      51,168,051.8
22   Эзэмшигчдийн өмчийн дүн                  11,253,269.5      26,748,503.4
23   ӨР ТӨЛБӨР БА ЭЗЭМШИГЧДИЙН ӨМЧИЙН ДҮН     29,655,027.2      77,916,555.2
1    Хүүгийн орлого                            6,333,651.9       7,768,611.4
4    Хүүгийн бус орлого  (4.1+4.2+4.3)          2,048,922.1       7,683,566.6
17   ЦЭВЭР АШИГ (15-16)                        1,240,774         4,193,159.8
""".strip().split("\n")
        p = fr.parse_lines(lines)
        self.assertEqual((p.kind, p.unit), ("finance", 1000))
        f = fr.to_fields(p)
        self.assertAlmostEqual(f["totalAssets"], 77_916_555_200, places=0)
        self.assertAlmostEqual(f["revenue"], (7_768_611.4 + 7_683_566.6) * 1000, places=0)
        self.assertAlmostEqual(f["netIncome"], 4_193_159_800, places=0)
        self.assertIsNone(f["totalDebt"])
        self.assertEqual(fr.check(f), [])

    def test_bom_template_thousands(self):
        f = fr.to_fields(fr.parse_lines(BOM))
        self.assertAlmostEqual(f["totalAssets"], 19_813_213_584_000, places=0)
        self.assertAlmostEqual(f["revenue"], (676_302_936.01 + 164_560_909.42) * 1000, places=0)
        self.assertAlmostEqual(f["netIncome"], 178_360_841_510, places=0)
        self.assertEqual(fr.check(f), [])

    def test_check_flags_unbalanced(self):
        f = {"totalAssets": 100.0, "totalLiabilities": 10.0, "totalEquity": 10.0, "netIncome": 1.0}
        self.assertTrue(any("тэнцэхгүй" in x for x in fr.check(f)))
        self.assertTrue(fr.check({"totalAssets": None, "netIncome": None}))


class BuildTests(unittest.TestCase):
    def test_published_at(self):
        self.assertEqual(bf.published_at(["2024-02-27", "2024-07-21", "2025-02-20"], "2024-06-30"),
                         ("2024-07-21", True))
        self.assertEqual(bf.published_at([], "2024-12-31"), ("2025-03-31", False))

    def test_shares(self):
        divs = [
            {"ticker": "APU", "totalAmount": 1000, "dps": 10, "announcedAt": "2024-01-01"},
            {"ticker": "APU", "totalAmount": 3000, "dps": 10, "announcedAt": "2025-01-01"},
            {"ticker": "APU", "totalAmount": None, "dps": 10, "announcedAt": "2026-01-01"},
        ]
        self.assertEqual(bf.shares_for("APU", {}, divs)[0], 300)
        self.assertEqual(bf.shares_for("APU", {"APU": {"shares": 5, "source": "x"}}, divs)[0], 5)
        self.assertIsNone(bf.shares_for("TDB", {}, divs)[0])

    def test_manual_csv(self):
        import tempfile
        from pathlib import Path

        tmp = Path(tempfile.mkdtemp())
        (tmp / "manual.csv").write_text(
            "ticker,period,revenue,netIncome,totalAssets,totalEquity,totalDebt,unit,source\n"
            "apu,FY2025,\"1,000\",100,5000,3000,,1000,https://x\n", encoding="utf-8")
        old, bf.IMPORTS = bf.IMPORTS, tmp
        try:
            rows = bf.manual_rows()
            self.assertEqual(rows[("APU", "FY2025")]["netIncome"], 100_000)
            self.assertEqual(rows[("APU", "FY2025")]["revenue"], 1_000_000)
            self.assertIsNone(rows[("APU", "FY2025")]["totalDebt"])
            (tmp / "manual.csv").write_text("ticker,period,netIncome\nAPU,2025Q3,1\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                bf.manual_rows()
        finally:
            bf.IMPORTS = old

    def test_drop_outliers(self):
        ps = [{"period": f"FY{y}", "totalAssets": a} for y, a in
              [(2016, 4e8), (2017, 4.1e11), (2018, 4.2e11), (2019, 4.5e11), (2020, 9e12)]]
        keep, dropped = bf.drop_outliers(ps)
        self.assertEqual(dropped, ["FY2016"])  # ×1000 → нэгжийн алдаа
        self.assertIn("FY2020", [p["period"] for p in keep])  # ×20 → бодит өсөлт байж болно

    def test_period_info(self):
        self.assertEqual(bf.period_info(2024, 2), ("2024H1", "2024-06-30"))
        self.assertEqual(bf.period_info(2024, 4), ("FY2024", "2024-12-31"))


if __name__ == "__main__":
    unittest.main()
