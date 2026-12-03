"""日次通知のキュー作成フローが、対象日を日本時間で数えることを検査する（2026-09-30）。

フローは7:00（日本時間）に動く。その時点のUTCは前日の22:00なので、utcNow()の日付で数えると
「30日前・7日前・1日前」が29日前・6日前・当日に、「確認待ち3日」が4日後にずれていた。
契約の日付はアプリが「その日のUTC 0時」で保存し、UTCの日付として読むので、記録の側はそのまま比べる。
"""

import json
import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
QUEUE_FLOW = next((REPO_ROOT / "solutions" / "PartnerLedger" / "Workflows").glob(
    "PartnerLedger_NotificationDaily_v1_QueueStopped-*.json"))
TOKYO_TODAY = "convertFromUtc(utcNow(),'Tokyo Standard Time')"


def definition_text() -> str:
    data = json.loads(QUEUE_FLOW.read_text(encoding="utf-8"))
    return json.dumps(data["properties"]["definition"], ensure_ascii=False)


class NotificationQueueDateTests(unittest.TestCase):
    def test_contract_targets_count_days_from_today_in_tokyo(self):
        text = definition_text()
        for days in (30, 7, 1):
            self.assertIn(f"formatDateTime(addDays({TOKYO_TODAY},{days}),'yyyy-MM-dd')", text)

    def test_card_backlog_compares_tokyo_dates(self):
        text = definition_text()
        self.assertIn(f"formatDateTime(addDays({TOKYO_TODAY},-3),'yyyy-MM-dd')", text)
        self.assertIn("formatDateTime(convertFromUtc(items('ForEach_CardCandidate')?['createdon'],'Tokyo Standard Time'),'yyyy-MM-dd')", text)
        # 候補の読み出しは、日本時間で3日前の0時〜2日前の0時（UTCへ変換）に作られた名刺だけにする。
        for days in (-3, -2):
            self.assertIn(
                f"convertToUtc(concat(formatDateTime(addDays({TOKYO_TODAY},{days}),'yyyy-MM-dd'),'T00:00:00'),"
                "'Tokyo Standard Time','yyyy-MM-ddTHH:mm:ssZ')", text)
        self.assertNotIn("addDays(utcNow(), -2)", text)

    def test_contract_candidates_are_filtered_by_target_day_on_the_server(self):
        # 2026-12-01：全契約を5000件まで読んでから絞ると、大きな会社で対象が漏れる。
        # 対象日（UTC 0時保存）の1日幅だけをサーバーで読み出す。
        text = definition_text()
        for column, days in (("pl_enddate", 30), ("pl_noticedate", 7), ("pl_decisiondate", 1)):
            start = f"formatDateTime(addDays({TOKYO_TODAY},{days}),'yyyy-MM-dd')"
            end = f"formatDateTime(addDays({TOKYO_TODAY},{days + 1}),'yyyy-MM-dd')"
            self.assertIn(f"{column} ge @{{{start}}}T00:00:00Z and {column} lt @{{{end}}}T00:00:00Z", text)

    def test_contract_candidates_exclude_ended_contracts(self):
        # 2026-12-03 擬似UAT：「終了」にした契約にも期限通知が届いていた。締結済み（100000000）だけを読む。
        actions = json.loads(QUEUE_FLOW.read_text(encoding="utf-8"))["properties"]["definition"]["actions"]
        flt = actions["List_Contract_DeadlineCandidates"]["inputs"]["parameters"]["$filter"]
        self.assertTrue(flt.startswith("statecode eq 0 and pl_contractstatuscode eq 100000000 and ("), flt[:80])

    def test_candidate_lists_page_through_all_rows(self):
        for flow in QUEUE_FLOW.parent.glob("PartnerLedger_NotificationDaily_v1_*.json"):
            actions = json.loads(flow.read_text(encoding="utf-8"))["properties"]["definition"]["actions"]
            for name, action in actions.items():
                if not (name.startswith("List_") and "Candidates" in name):
                    continue
                with self.subTest(flow=flow.name, action=name):
                    self.assertNotIn("$top", action["inputs"]["parameters"])
                    self.assertEqual(100000, action["runtimeConfiguration"]["paginationPolicy"]["minimumItemCount"])

    def test_idempotency_keys_use_the_tokyo_date(self):
        text = definition_text()
        self.assertEqual(4, text.count(f"formatDateTime({TOKYO_TODAY},'yyyy-MM-dd')"))

    def test_no_date_is_counted_from_utc_today(self):
        text = definition_text()
        self.assertIsNone(re.search(r"addDays\(utcNow\(\),\s*-?\d+\),'yyyy-MM-dd'", text))
        self.assertNotIn("formatDateTime(utcNow(),'yyyy-MM-dd')", text)


if __name__ == "__main__":
    unittest.main()
