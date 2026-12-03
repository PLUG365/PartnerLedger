"""reapply-partner-shares.py の計画部分の検査（通信しない部分だけ）。"""

import importlib.util
import unittest
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("reapply", Path(__file__).resolve().parent / "reapply-partner-shares.py")
reapply = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(reapply)

USER = "systemuser"


def partner(pid, owner, kind=USER):
    return {"pl_partnerid": pid, "_ownerid_value": owner, "_ownerid_value@Microsoft.Dynamics.CRM.lookuplogicalname": kind}


class ReapplyPartnerSharesTests(unittest.TestCase):
    def test_only_contracts_owned_by_someone_else_get_the_partner_owner(self):
        partners = [partner("p1", "u1"), partner("p2", "t1", kind="team")]
        contracts = [
            {"pl_contractid": "c1", "_ownerid_value": "u1", "_pl_partnerlookup_value": "p1"},
            {"pl_contractid": "c2", "_ownerid_value": "u2", "_pl_partnerlookup_value": "p1"},
            {"pl_contractid": "c3", "_ownerid_value": "u2", "_pl_partnerlookup_value": "p2"},
        ]
        self.assertEqual([("c2", "u1")], reapply.plan_owner_grants(partners, contracts))

    def test_principals_become_grant_references_and_others_are_skipped(self):
        self.assertEqual({"@odata.type": "Microsoft.Dynamics.CRM.team", "teamid": "t1"},
                         reapply.principal_ref({"@odata.type": "#Microsoft.Dynamics.CRM.team", "ownerid": "t1"}))
        self.assertEqual({"@odata.type": "Microsoft.Dynamics.CRM.systemuser", "systemuserid": "u1"},
                         reapply.principal_ref({"@odata.type": "#Microsoft.Dynamics.CRM.systemuser", "ownerid": "u1"}))
        self.assertIsNone(reapply.principal_ref({"@odata.type": "#Microsoft.Dynamics.CRM.organization", "ownerid": "o1"}))

    def test_access_teams_and_unknown_teams_are_skipped(self):
        team = {"@odata.type": "#Microsoft.Dynamics.CRM.team", "ownerid": "t1"}
        self.assertIsNone(reapply.principal_ref(team, {"t1": 1}))
        self.assertIsNone(reapply.principal_ref(team, {}))
        for team_type in (0, 2, 3):
            self.assertIsNotNone(reapply.principal_ref(team, {"t1": team_type}))

    def test_only_partners_with_contracts_or_posts_are_targets(self):
        partners = [partner("p1", "u1"), partner("p2", "u1"), partner("p3", "u1")]
        contracts = [{"pl_contractid": "c1", "_ownerid_value": "u1", "_pl_partnerlookup_value": "p1"}]
        posts = [{"pl_bulletinpostid": "b1", "_pl_partnerlookup_value": "p3"}]
        self.assertEqual(["p1", "p3"], [p["pl_partnerid"] for p in reapply.partners_with_children(partners, contracts, posts)])


if __name__ == "__main__":
    unittest.main()
