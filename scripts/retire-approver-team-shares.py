"""承認チームへの保護された共有を外す（2026-12-04、3-B。承認グループ・承認チームを廃止する版への更新時に1回実行）。

3-A から、承認者は `PL 承認` のロール（直接またはチーム経由）で全件を読む。登録時に承認チームへ付けていた
取引先の「閲覧」（保護された共有）は要らなくなったので、既存の分を外す。

1. 有効な保護行（pl_isprotectedmanagementpath = はい）と、その相手のチームを読む。参照が欠けた保護行があれば止める。
2. 次のどれかに当たれば、理由を出して止める（`--apply` でも何も書かない）。
   - `PL 承認` のロールが、取引先・担当者・契約・投稿を組織全体で読めない（外すと承認者が見えなくなる）。
   - 承認チームに `PL 承認` が付いていない（これから環境を開くメンバーが見えなくなる）。チームに付けてから再実行する。
   - 承認チームの有効なメンバーに、`PL 承認` を持たない人がいる（その人の表示名を出す）。
   - 取引先・チームの組に、共有設定の行で説明できない権限（外部で付けた権限）が付いている。
3. `--apply` のときだけ、組ごとに次を行う。
   - 同じチームへの有効な通常の行が無ければ、取引先からチームへの共有を外す（担当者・契約・投稿の連鎖も外れる）。
   - 通常の行があれば、共有はそのまま残す（保護行が付けていたのは「閲覧」だけで、通常の行の権限に含まれる）。
   - 保護行を「取消済み」にする。etag 付きで、計画の後に変わっていたら失敗する。共有設定の投影プラグインだけを飛ばす。
4. 読み戻し：有効な保護行が0件か、外した組でチームへの共有が残っていないかを数える。残っていれば失敗で終わる。

途中で失敗しても、もう一度実行すれば続きから進む（共有が既に外れた組は、行の取消だけを行う）。
実行中は、承認チームの所属やロールを変えないこと。

使い方：
    python scripts/retire-approver-team-shares.py --environment https://<org>.crm.dynamics.com/          # 計画だけ表示
    python scripts/retire-approver-team-shares.py --environment https://<org>.crm.dynamics.com/ --apply  # 書き込む

認証は Azure CLI（az login 済みで、対象環境のシステム管理者であること）。
行のIDやメールアドレスは表示しない。止めるときだけ、読めなくなる人の表示名を出す。
"""

import argparse
import json
import subprocess
import sys
import urllib.parse

import requests

ACTIVE = 100000000
REVOKED = 100000001
WRITE_LEVEL = 100000001
APPROVER_ROLE = "PL 承認"
APPROVER_ROLE_FILTER = (
    "(systemuserroles_association/any(r:r/name eq 'PL 承認') or "
    "teammembership_association/any(t:t/teamroles_association/any(r:r/name eq 'PL 承認')))"
)
APPROVER_READ_TABLES = ("pl_Partner", "pl_Contact", "pl_Contract", "pl_BulletinPost")
# 共有設定の投影プラグイン（Update・PreOperation）。行の状態だけを変えるときに飛ばす。
PROJECTION_UPDATE_STEP_ID = "5ff0f894-15b0-f111-aaac-e4fb1eff79c7"
RIGHT_NAMES = {"Read": "ReadAccess", "Write": "WriteAccess"}


class StageError(Exception):
    """失敗した段階と HTTP の状態だけを持つ（URL や行のIDを出さない）。"""


def plan_retirement(rows: list) -> tuple:
    """有効な保護行を (行, 取引先, チーム) にする。参照が欠けた行は別に返す（止める理由にする）。"""
    plan, broken = [], []
    for r in rows:
        if r.get("_pl_teamprincipallookup_value") and r.get("_pl_partnerlookup_value"):
            plan.append((r["pl_partnersharesettingid"], r["_pl_partnerlookup_value"], r["_pl_teamprincipallookup_value"]))
        else:
            broken.append(r["pl_partnersharesettingid"])
    return plan, broken


def approver_role_reads_everything(privileges: dict) -> bool:
    """`PL 承認` のロールが、取引先・担当者・契約・投稿を組織全体で読めるか（権限名→深さ）。"""
    return all(privileges.get(f"prvRead{table}") == "Global" for table in APPROVER_READ_TABLES)


def find_blockers(role_reads_everything: bool, team_has_role: dict, members_without_role: dict) -> list:
    """外すと読めなくなる人がいれば、その理由を返す（空なら外してよい）。"""
    problems = []
    if not role_reads_everything:
        problems.append(f"「{APPROVER_ROLE}」のロールが、取引先・担当者・契約・投稿を組織全体で読めません。ロールを最新の版にしてから再実行してください。")
    for team_id, has_role in team_has_role.items():
        if not has_role:
            problems.append(f"承認チームに「{APPROVER_ROLE}」が付いていません。外すと、これから環境を開くメンバーが取引先を見られなくなります。チームに付けてから再実行してください。")
        names = members_without_role.get(team_id, [])
        if names:
            problems.append(f"承認チームのメンバーで「{APPROVER_ROLE}」を持たない人がいます（外すと取引先が見えなくなります）：" + "、".join(names))
    return problems


def decide_action(current_mask: str, kept_levels: set) -> tuple:
    """取引先・チームの組で、何をするかを決める。
    current_mask：今チームに付いている直接の共有（"ReadAccess, WriteAccess" など。無ければ空）。
    kept_levels：保護行以外の有効な行が求める権限（{"Read"}・{"Read", "Write"}・空）。
    戻り値は ("revoke" | "none" | "block", 理由)。"""
    current = {part.strip() for part in current_mask.split(",") if part.strip()}
    allowed = {"ReadAccess"} | {RIGHT_NAMES[level] for level in kept_levels}
    unknown = current - allowed
    if unknown:
        return "block", "共有設定の行で説明できない権限が付いています（外部で付けた共有）：" + "、".join(sorted(unknown))
    if not current:
        return "none", None
    if kept_levels:
        return "none", None
    return "revoke", None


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
        while url:
            body = self._check(self.session.get(url, headers={"Prefer": "odata.maxpagesize=500"}), "一覧の読み取り").json()
            rows.extend(body.get("value", []))
            url = body.get("@odata.nextLink")
        return rows

    def role_privileges(self, role: str) -> dict:
        roles = self.get_all("roles?$select=roleid&$filter=" + urllib.parse.quote(f"name eq '{role}'"))
        depths = {}
        for found in roles:
            body = self._check(self.session.get(self.base + f"RetrieveRolePrivilegesRole(RoleId={found['roleid']})"), "ロールの読み取り").json()
            ids = {p["PrivilegeId"]: p["Depth"] for p in body.get("RolePrivileges", [])}
            for start in range(0, len(ids), 15):
                chunk = list(ids)[start:start + 15]
                filt = urllib.parse.quote(" or ".join(f"privilegeid eq {pid}" for pid in chunk))
                for privilege in self.get_all(f"privileges?$select=privilegeid,name&$filter={filt}"):
                    depths[privilege["name"]] = ids[privilege["privilegeid"]]
        return depths

    def team_has_role(self, team_id: str, role: str) -> bool:
        roles = self.get_all(f"teams({team_id})/teamroles_association?$select=name")
        return any(r.get("name") == role for r in roles)

    def members_without_approver_role(self, team_id: str) -> list:
        members = self.get_all(f"teams({team_id})/teammembership_association?$select=systemuserid,fullname,isdisabled")
        names = []
        for member in members:
            if member.get("isdisabled"):
                continue
            filt = urllib.parse.quote(f"systemuserid eq {member['systemuserid']} and {APPROVER_ROLE_FILTER}")
            if not self.get_all(f"systemusers?$select=systemuserid&$filter={filt}"):
                names.append(member.get("fullname") or "（名前なし）")
        return names

    def team_share_mask(self, partner_id: str, team_id: str) -> str:
        target = urllib.parse.quote(json.dumps({"@odata.id": f"pl_partners({partner_id})"}))
        body = self._check(self.session.get(self.base + f"RetrieveSharedPrincipalsAndAccess(Target=@t)?@t={target}"), "共有の読み取り").json()
        for access in body.get("PrincipalAccesses", []):
            if access.get("Principal", {}).get("ownerid") == team_id:
                return access.get("AccessMask") or ""
        return ""

    def kept_levels(self, partner_id: str, team_id: str) -> set:
        rows = self.get_all(
            "pl_partnersharesettings?$select=pl_accesslevelcode"
            f"&$filter=_pl_partnerlookup_value eq {partner_id} and _pl_teamprincipallookup_value eq {team_id}"
            f" and pl_settingstatuscode eq {ACTIVE} and pl_isprotectedmanagementpath ne true")
        levels = set()
        for r in rows:
            levels.add("Read")
            if r.get("pl_accesslevelcode") == WRITE_LEVEL:
                levels.add("Write")
        return levels

    def etag(self, row_id: str) -> str:
        body = self._check(self.session.get(self.base + f"pl_partnersharesettings({row_id})?$select=pl_settingstatuscode"), "共有設定の行の読み取り").json()
        return body.get("@odata.etag", "")

    def revoke(self, partner_id: str, team_id: str) -> None:
        response = self.session.post(self.base + "RevokeAccess", data=json.dumps({
            "Target": {"@odata.type": "Microsoft.Dynamics.CRM.pl_partner", "pl_partnerid": partner_id},
            "Revokee": {"@odata.type": "Microsoft.Dynamics.CRM.team", "teamid": team_id},
        }))
        self._check(response, "共有の取り消し")

    def mark_revoked(self, row_id: str, etag: str) -> None:
        response = self.session.patch(
            self.base + f"pl_partnersharesettings({row_id})",
            headers={"MSCRM.BypassBusinessLogicExecutionStepIds": PROJECTION_UPDATE_STEP_ID, "If-Match": etag},
            data=json.dumps({"pl_settingstatuscode": REVOKED}))
        self._check(response, "共有設定の行の取消（計画の後に行が変わった場合も失敗します）")


def protected_rows(client: "Client") -> list:
    return client.get_all(
        "pl_partnersharesettings?$select=pl_partnersharesettingid,_pl_partnerlookup_value,_pl_teamprincipallookup_value"
        f"&$filter=pl_isprotectedmanagementpath eq true and pl_settingstatuscode eq {ACTIVE}")


def run(client: "Client", apply: bool) -> int:
    plan, broken = plan_retirement(protected_rows(client))
    teams = sorted({team for _row, _partner, team in plan})
    initial = client.get_all("pl_partners?$select=pl_partnerid&$filter=pl_sharesetupstatuscode eq 100000000")

    problems = find_blockers(
        approver_role_reads_everything(client.role_privileges(APPROVER_ROLE)),
        {team: client.team_has_role(team, APPROVER_ROLE) for team in teams},
        {team: client.members_without_approver_role(team) for team in teams})
    if broken:
        problems.append(f"取引先かチームの参照が欠けた保護行が {len(broken)} 件あります。原因を確かめてから再実行してください。")

    actions = []
    for row_id, partner_id, team_id in plan:
        action, reason = decide_action(client.team_share_mask(partner_id, team_id), client.kept_levels(partner_id, team_id))
        if action == "block":
            problems.append(reason)
        actions.append((row_id, partner_id, team_id, action, client.etag(row_id)))

    revokes = sum(1 for a in actions if a[3] == "revoke")
    print(f"保護された共有：{len(plan)} 件（相手のチーム {len(teams)} 個。うち共有を外す {revokes} 件、"
          f"同じチームへの通常の共有があるので残す・既に外れている {len(plan) - revokes} 件）。初期設定中のままの取引先：{len(initial)} 件")
    if problems:
        for problem in problems:
            print("止めました：" + problem)
        print("何も書き込んでいません。")
        return 1

    if not apply:
        print("計画です（--apply で書き込みます）。外しても、承認者が見えるものは変わりません。")
        return 0

    for row_id, partner_id, team_id, action, etag in actions:
        if action == "revoke":
            client.revoke(partner_id, team_id)
        client.mark_revoked(row_id, etag)

    left_rows = protected_rows(client)
    left_shares = sum(1 for _row, partner_id, team_id, action, _etag in actions
                      if action == "revoke" and client.team_share_mask(partner_id, team_id))
    print(f"書き込みました：{len(actions)} 件。読み戻し：有効な保護行 {len(left_rows)} 件、チームへの共有が残る取引先 {left_shares} 件")
    return 0 if not left_rows and not left_shares else 1


def main() -> None:
    parser = argparse.ArgumentParser(description="承認チームへの保護された共有を外す")
    parser.add_argument("--environment", required=True)
    parser.add_argument("--apply", action="store_true", help="指定したときだけ書き込む")
    args = parser.parse_args()
    try:
        code = run(Client(args.environment), args.apply)
    except StageError as error:
        raise SystemExit(str(error))
    raise SystemExit(code)


if __name__ == "__main__":
    main()
