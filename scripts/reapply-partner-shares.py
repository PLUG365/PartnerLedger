"""既存の契約・掲示板投稿へ、取引先の共有をかけ直す（2026-12-04、0.1.0.9 への更新時に1回実行）。

0.1.0.9 から、取引先→契約の共有が連鎖し（共有・共有解除・引き継ぎ）、掲示板投稿も後から追加した行が
取引先の権限を引き継ぐ。この設定は今ある行には自動で広がらないため、次の2つを行う。

1. 取引先ごとに、今ある直接の共有（ユーザー・チーム）を同じ権限で付け直す。共有の連鎖で、今ある契約・投稿・担当者にも付く。
2. 取引先の所有者（ユーザー）と所有者が違う契約に、取引先の所有者への共有（読む・書く）を付ける。
   取引先の所有者の権限は共有ではないため連鎖しない。こちらは直接の共有なので、取引先の共有を外しても残る。

使い方：
    python scripts/reapply-partner-shares.py --environment https://<org>.crm.dynamics.com/          # 計画だけ表示
    python scripts/reapply-partner-shares.py --environment https://<org>.crm.dynamics.com/ --apply  # 書き込む

認証は Azure CLI（az login 済みで、対象環境の管理者であること）。何度実行しても結果は同じ。
名前・メールアドレス・行のIDは表示しない（失敗時も処理の段階と HTTP の状態だけ）。

守ること（2026-12-04 監査を受けて）：
- 書き込む前に、対象環境の関係が連鎖の設定（0.1.0.9）になっていることを確かめる。なっていなければ何もしない。
- 対象は、契約か掲示板の投稿がある取引先だけ。
- 付け直すのはユーザーと、所有者チーム・グループチームの共有だけ（アクセスチームなど他の主体は除く）。
- 共有を変えている最中に実行しない（取り消した直後の共有を付け直さないよう、利用者が共有を操作しない時間帯に行う）。
- 書いた後に、付け直した主体が契約を読めることを読み戻して数える。
"""

import argparse
import json
import subprocess
import sys
import urllib.parse

import requests

READ_WRITE = "ReadAccess, WriteAccess"
GROUP_TEAM_TYPES = {0, 2, 3}  # 所有者チーム、Microsoft Entra のセキュリティグループ・Office グループ。1（アクセスチーム）は除く
REQUIRED_CASCADES = {
    "pl_partner_pl_contract_pl_PartnerLookup": ("Share", "Unshare", "Reparent"),
    "pl_partner_pl_bulletinpost_pl_PartnerLookup": ("Share", "Unshare", "Reparent"),
}


class StageError(Exception):
    """失敗した段階と HTTP の状態だけを持つ（URL や行のIDを出さない）。"""


def token(environment: str) -> str:
    command = ["az.cmd" if sys.platform == "win32" else "az", "account", "get-access-token",
               "--resource", environment.rstrip("/"), "--query", "accessToken", "-o", "tsv"]
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0 or not result.stdout.strip():
        raise SystemExit("Azure CLI でトークンを取得できませんでした。az login を確認してください。")
    return result.stdout.strip()


class Client:
    def __init__(self, environment: str):
        self.base = environment.rstrip("/") + "/api/data/v9.2/"
        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": "Bearer " + token(environment),
            "Accept": "application/json",
            "Content-Type": "application/json",
            "OData-MaxVersion": "4.0",
            "OData-Version": "4.0",
        })

    def _check(self, response, stage: str):
        if not response.ok:
            raise StageError(f"{stage} で失敗しました（HTTP {response.status_code}）")
        return response

    def get_all(self, path: str) -> list:
        rows, url = [], self.base + path
        prefer = 'odata.maxpagesize=500,odata.include-annotations="Microsoft.Dynamics.CRM.lookuplogicalname"'
        while url:
            response = self._check(self.session.get(url, headers={"Prefer": prefer}), "一覧の読み取り")
            body = response.json()
            rows.extend(body.get("value", []))
            url = body.get("@odata.nextLink")
        return rows

    def shared_principals(self, entity_set: str, record_id: str) -> list:
        target = urllib.parse.quote(json.dumps({"@odata.id": f"{entity_set}({record_id})"}))
        response = self._check(self.session.get(self.base + f"RetrieveSharedPrincipalsAndAccess(Target=@t)?@t={target}"), "共有の読み取り")
        return response.json().get("PrincipalAccesses", [])

    def grant(self, entity: str, record_id: str, principal: dict, mask: str) -> None:
        response = self.session.post(self.base + "GrantAccess", data=json.dumps({
            "Target": {"@odata.type": f"Microsoft.Dynamics.CRM.{entity}", f"{entity}id": record_id},
            "PrincipalAccess": {"Principal": principal, "AccessMask": mask},
        }))
        self._check(response, "共有の付け直し")

    def cascade(self, name: str) -> dict:
        response = self._check(self.session.get(
            self.base + f"RelationshipDefinitions(SchemaName='{name}')/Microsoft.Dynamics.CRM.OneToManyRelationshipMetadata?$select=CascadeConfiguration"),
            "関係の設定の読み取り")
        return response.json().get("CascadeConfiguration", {})

    def access(self, principal: dict, entity_set: str, record_id: str) -> str:
        key = "systemusers" if principal["@odata.type"].endswith("systemuser") else "teams"
        principal_id = principal.get("systemuserid") or principal.get("teamid")
        target = urllib.parse.quote(json.dumps({"@odata.id": f"{entity_set}({record_id})"}))
        response = self._check(self.session.get(
            self.base + f"{key}({principal_id})/Microsoft.Dynamics.CRM.RetrievePrincipalAccess(Target=@t)?@t={target}"), "読み戻し")
        return response.json().get("AccessRights", "")


def principal_ref(principal: dict, team_types: dict | None = None) -> dict | None:
    """RetrieveSharedPrincipalsAndAccess の主体を GrantAccess の形にする。
    ユーザーと、所有者チーム・グループチームだけを扱う（アクセスチームや種類の分からないチームは除く）。"""
    kind = principal.get("@odata.type", "")
    if kind.endswith("systemuser") and principal.get("ownerid"):
        return {"@odata.type": "Microsoft.Dynamics.CRM.systemuser", "systemuserid": principal["ownerid"]}
    if kind.endswith("team") and principal.get("ownerid"):
        if team_types is not None and team_types.get(principal["ownerid"]) not in GROUP_TEAM_TYPES:
            return None
        return {"@odata.type": "Microsoft.Dynamics.CRM.team", "teamid": principal["ownerid"]}
    return None


def partners_with_children(partners: list, contracts: list, posts: list) -> list:
    """契約か掲示板の投稿がある取引先だけを返す。"""
    with_children = {row.get("_pl_partnerlookup_value") for row in contracts + posts}
    return [partner for partner in partners if partner["pl_partnerid"] in with_children]


def plan_owner_grants(partners: list, contracts: list) -> list:
    """取引先の所有者（ユーザー）と所有者が違う契約に、取引先の所有者への読む・書くの共有を付ける計画。"""
    owners = {
        partner["pl_partnerid"]: partner.get("_ownerid_value")
        for partner in partners
        if partner.get("_ownerid_value@Microsoft.Dynamics.CRM.lookuplogicalname") == "systemuser"
    }
    plan = []
    for contract in contracts:
        partner_owner = owners.get(contract.get("_pl_partnerlookup_value"))
        if partner_owner and partner_owner != contract.get("_ownerid_value"):
            plan.append((contract["pl_contractid"], partner_owner))
    return plan


def main() -> None:
    parser = argparse.ArgumentParser(description="既存の契約・投稿へ取引先の共有をかけ直す")
    parser.add_argument("--environment", required=True)
    parser.add_argument("--apply", action="store_true", help="指定したときだけ書き込む")
    args = parser.parse_args()
    try:
        run(Client(args.environment), args.apply)
    except StageError as error:
        raise SystemExit(str(error))


def run(client: "Client", apply: bool) -> None:
    for name, actions in REQUIRED_CASCADES.items():
        cascade = client.cascade(name)
        if any(cascade.get(action) != "Cascade" for action in actions):
            raise SystemExit("この環境の関係はまだ連鎖の設定になっていません。0.1.0.9 をインポートしてから実行してください。何も書き込んでいません。")

    partners = client.get_all("pl_partners?$select=pl_partnerid,_ownerid_value")
    contracts = client.get_all("pl_contracts?$select=pl_contractid,_ownerid_value,_pl_partnerlookup_value")
    posts = client.get_all("pl_bulletinposts?$select=pl_bulletinpostid,_pl_partnerlookup_value")
    team_types = {team["teamid"]: team.get("teamtype") for team in client.get_all("teams?$select=teamid,teamtype")}
    targets = partners_with_children(partners, contracts, posts)

    grants = []
    for partner in targets:
        for access in client.shared_principals("pl_partners", partner["pl_partnerid"]):
            principal = principal_ref(access.get("Principal", {}), team_types)
            mask = access.get("AccessMask")
            if principal is not None and mask:
                grants.append((partner["pl_partnerid"], principal, mask))
    owner_plan = plan_owner_grants(partners, contracts)

    if apply:
        for partner_id, principal, mask in grants:
            client.grant("pl_partner", partner_id, principal, mask)
        for contract_id, owner_id in owner_plan:
            client.grant("pl_contract", contract_id,
                         {"@odata.type": "Microsoft.Dynamics.CRM.systemuser", "systemuserid": owner_id}, READ_WRITE)
        # 読み戻し：付け直した主体が、その取引先の契約を読めるか。
        missing = 0
        contracts_by_partner = {}
        for contract in contracts:
            contracts_by_partner.setdefault(contract.get("_pl_partnerlookup_value"), []).append(contract["pl_contractid"])
        for partner_id, principal, _mask in grants:
            for contract_id in contracts_by_partner.get(partner_id, []):
                if "ReadAccess" not in client.access(principal, "pl_contracts", contract_id):
                    missing += 1
        print(f"読み戻し：共有先が読めない契約 {missing} 件")

    mode = "書き込みました" if apply else "計画（--apply で書き込みます）"
    print(f"{mode}：対象の取引先 {len(targets)} 件（全 {len(partners)} 件）、付け直す共有 {len(grants)} 件、"
          f"取引先の所有者へ共有する契約 {len(owner_plan)} 件（契約は全 {len(contracts)} 件）")


if __name__ == "__main__":
    main()
