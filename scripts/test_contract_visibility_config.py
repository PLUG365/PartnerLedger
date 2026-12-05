"""契約・掲示板の見え方と期限通知の宛先の設定を検査する（2026-12-04、1回目）。

利用者の決定：契約は取引先と同じ見え方にする（閲覧は編集できないだけ）。承認グループも契約を閲覧できる。
期限の通知は取引先の主担当宛て。管理者（PL システム管理）は中身をすべて閲覧できる（編集はしない）。
検査するのは、配布するソリューションの定義（solutions/PartnerLedger）そのもの。
"""

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "solutions" / "PartnerLedger"
RELATIONSHIPS = ROOT / "Other" / "Relationships" / "pl_Partner.xml"
ROLES = ROOT / "Roles"
QUEUE_FLOW = next((ROOT / "Workflows").glob("PartnerLedger_NotificationDaily_v1_QueueStopped-*.json"))


def relationship(name: str) -> dict:
    text = RELATIONSHIPS.read_text(encoding="utf-8-sig")
    block = re.search(r'<EntityRelationship Name="' + re.escape(name) + r'">(.*?)</EntityRelationship>', text, re.S)
    if not block:
        raise AssertionError(f"関係 {name} が見つからない")
    return {key: value for key, value in re.findall(r"<(Cascade\w+)>(\w+)</", block.group(1))}


def privileges(role: str) -> dict:
    text = (ROLES / f"{role}.xml").read_text(encoding="utf-8-sig")
    return dict(re.findall(r'<RolePrivilege name="([^"]+)" level="([^"]+)"', text))


class ContractVisibilityConfigTests(unittest.TestCase):
    def test_contracts_follow_partner_sharing(self):
        cascade = relationship("pl_partner_pl_contract_pl_PartnerLookup")
        for action in ("CascadeShare", "CascadeUnshare", "CascadeReparent"):
            self.assertEqual("Cascade", cascade.get(action), action)

    def test_bulletin_posts_added_later_inherit_partner_access(self):
        cascade = relationship("pl_partner_pl_bulletinpost_pl_PartnerLookup")
        self.assertEqual("Cascade", cascade.get("CascadeReparent"))
        self.assertEqual("Cascade", cascade.get("CascadeShare"))

    def test_editors_can_link_requests_to_shared_contracts(self):
        # 契約の変更申請は契約へ関連付ける。編集できるかはプラグインが確認し、ここは部署全体にする。
        self.assertEqual("Local", privileges("PL 利用者").get("prvAppendTopl_Contract"))

    def test_approvers_can_read_all_contracts_through_the_role(self):
        # 2026-12-04 決定：承認者＝PL 承認を（直接またはチーム経由で）持つ人。保護された共有ではなくロールで全件を読む。
        self.assertEqual("Global", privileges("PL 承認").get("prvReadpl_Contract"))
        self.assertNotIn("prvWritepl_Contract", privileges("PL 承認"))

    def test_administrators_can_read_everything_but_not_edit_more(self):
        admin = privileges("PL システム管理")
        for table in ("pl_Partner", "pl_Contact", "pl_Contract", "pl_BulletinPost", "pl_SubmissionVersion", "pl_PartnerShareSetting"):
            self.assertEqual("Global", admin.get(f"prvRead{table}"), table)
        # 2026-12-05 決定：共有管理と掲示板論理削除を管理者へ許可（その他の業務データと提出版は書かない）。
        for table in ("pl_Partner", "pl_Contact", "pl_Contract", "pl_SubmissionVersion"):
            self.assertNotIn(f"prvWrite{table}", admin, table)
            self.assertNotIn(f"prvCreate{table}", admin, table)
        self.assertEqual("Global", admin.get("prvWritepl_BulletinPost"))
        self.assertNotIn("prvCreatepl_BulletinPost", admin)
        self.assertEqual("Global", admin.get("prvWritepl_PartnerShareSetting"))
        self.assertEqual("Basic", admin.get("prvCreatepl_PartnerShareSetting"))

    def test_deadline_mail_goes_to_partner_main_owner_first(self):
        actions = json.loads(QUEUE_FLOW.read_text(encoding="utf-8"))["properties"]["definition"]["actions"]
        loop = actions["ForEach_ContractCandidate"]["actions"]
        recipient = json.dumps(loop["Contract_Recipient"]["inputs"], ensure_ascii=False)
        main_owner = recipient.find("Contract_MainOwnerUser")
        owner_user = recipient.find("Contract_OwnerUser")
        owner_team = recipient.find("Contract_OwnerTeam")
        self.assertTrue(0 <= main_owner < owner_user < owner_team, recipient)
        self.assertIn("isdisabled eq false", json.dumps(loop["Contract_MainOwnerUser"], ensure_ascii=False))
        # 空文字・空白だけのメールは次の候補へ進む。種類と宛先は同じ候補から決める（2026-12-04 監査）。
        self.assertIn("trim(", recipient)
        self.assertIn("empty(", recipient)
        self.assertNotIn("coalesce(first(body('Contract_MainOwnerUser')?['value'])?['internalemailaddress'],first(", recipient)
        # 取引先が空の契約でも、取引先の検索で止まらず契約の所有者へ進む。
        partner_filter = loop["Contract_Partner"]["inputs"]["parameters"]["$filter"]
        self.assertIn("coalesce(items('ForEach_ContractCandidate')?['_pl_partnerlookup_value']", partner_filter)


if __name__ == "__main__":
    unittest.main()
