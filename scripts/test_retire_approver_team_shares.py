"""retire-approver-team-shares.py の計画部分の検査（通信しない部分だけ）。"""

import importlib.util
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("retire", ROOT / "scripts" / "retire-approver-team-shares.py")
retire = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(retire)


def row(rid, partner, team):
    return {"pl_partnersharesettingid": rid, "_pl_partnerlookup_value": partner, "_pl_teamprincipallookup_value": team}


class RetireApproverTeamSharesTests(unittest.TestCase):
    def test_plan_lists_each_active_protected_team_row_and_reports_broken_rows(self):
        rows = [row("s1", "p1", "t1"), row("s2", "p2", "t1"), row("s3", "p3", None)]
        plan, broken = retire.plan_retirement(rows)
        self.assertEqual([("s1", "p1", "t1"), ("s2", "p2", "t1")], plan)
        self.assertEqual(["s3"], broken)

    def test_blocks_when_the_team_lacks_the_approver_role(self):
        problems = retire.find_blockers(True, {"t1": False}, {"t1": []})
        self.assertEqual(1, len(problems))
        self.assertIn("チームに", problems[0])

    def test_blocks_and_names_members_who_would_lose_access(self):
        problems = retire.find_blockers(True, {"t1": True}, {"t1": ["見本 花子"]})
        self.assertEqual(1, len(problems))
        self.assertIn("見本 花子", problems[0])

    def test_blocks_when_the_approver_role_cannot_read_everything(self):
        problems = retire.find_blockers(False, {"t1": True}, {"t1": []})
        self.assertEqual(1, len(problems))
        self.assertIn("組織全体", problems[0])

    def test_no_blockers_when_every_member_holds_the_role(self):
        self.assertEqual([], retire.find_blockers(True, {"t1": True}, {"t1": []}))

    def test_role_read_check_requires_global_read_on_the_four_tables(self):
        full = {f"prvRead{t}": "Global" for t in retire.APPROVER_READ_TABLES}
        self.assertTrue(retire.approver_role_reads_everything(full))
        self.assertFalse(retire.approver_role_reads_everything({**full, "prvReadpl_Contract": "Basic"}))
        self.assertFalse(retire.approver_role_reads_everything({k: v for k, v in full.items() if k != "prvReadpl_Contact"}))

    def test_action_revokes_when_nothing_else_needs_the_share(self):
        self.assertEqual(("revoke", None), retire.decide_action("ReadAccess", set()))

    def test_action_keeps_rights_from_other_active_rows_for_the_same_team(self):
        # 監査 高2：同じチームへの通常の共有（編集）があるなら、その権限を残す。
        # 保護行は「閲覧」だけなので、残す行がある組では共有をそのまま残し、行の取消だけ行う。
        self.assertEqual(("none", None), retire.decide_action("ReadAccess, WriteAccess", {"Read", "Write"}))
        self.assertEqual(("none", None), retire.decide_action("ReadAccess", {"Read"}))
        # 行で説明できない権限（閲覧の行しか無いのに編集が付いている）は外部の由来なので止める。
        self.assertEqual("block", retire.decide_action("ReadAccess, WriteAccess", {"Read"})[0])

    def test_action_blocks_when_unknown_rights_are_present(self):
        self.assertEqual("block", retire.decide_action("ReadAccess, DeleteAccess", set())[0])

    def test_action_does_nothing_when_the_share_is_already_gone(self):
        # 途中失敗のあとの再実行：共有は外れていて、行の取消だけが残っている。
        self.assertEqual(("none", None), retire.decide_action("", set()))

    def test_approver_filter_matches_the_app_definition(self):
        # ヘルプの承認者一覧・承認フローと同じ「ロールを直接またはチーム経由で持つ」条件で数える。
        source = (ROOT / "apps" / "pc" / "src" / "peopleDirectory.ts").read_text(encoding="utf-8")
        self.assertIn("systemuserroles_association/any(r:${names}) or teammembership_association/any(t:t/teamroles_association/any(r:${names}))", source)
        self.assertEqual(
            "(systemuserroles_association/any(r:r/name eq 'PL 承認') or teammembership_association/any(t:t/teamroles_association/any(r:r/name eq 'PL 承認')))",
            retire.APPROVER_ROLE_FILTER)

    def test_bypassed_step_is_the_share_setting_update_projection(self):
        step = ROOT / "solutions" / "PartnerLedger" / "SdkMessageProcessingSteps" / ("{" + retire.PROJECTION_UPDATE_STEP_ID + "}.xml")
        text = step.read_text(encoding="utf-8")
        self.assertIn("PartnerLedger.Plugins.PartnerShareSettingProjectionPlugin", text)
        self.assertIn("<PrimaryEntity>pl_partnersharesetting</PrimaryEntity>", text)
        self.assertRegex(text, re.compile(r"<SdkMessageId>20bebb1b-ea3e-db11-86a7-000a3a5473e8</SdkMessageId>"))


if __name__ == "__main__":
    unittest.main()
