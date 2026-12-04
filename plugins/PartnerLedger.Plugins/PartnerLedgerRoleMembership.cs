using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 利用者がロールを持つかを、ユーザーへの直接割り当てと、メンバーであるチームへの割り当ての両方で調べる
    /// （2026-12-04 決定：3つのロールは直接でもチーム経由でも同じに扱う）。
    /// ロールは名前で照合するので、部署ごとのロールの写しも同じロールとして数える。
    /// 呼出者の読取り権限に左右されないよう、システム権限のサービスで呼ぶ。
    /// </summary>
    public static class PartnerLedgerRoleMembership
    {
        public const string ApproverRoleName = "PL 承認";

        /// <summary>PL 承認を直接またはチーム経由で持つか。読めないときは持たない側に倒す。</summary>
        public static bool IsApprover(IOrganizationService service, Guid userId)
            => HoldsAnyRoleOrFalse(service, userId, name => string.Equals(name, ApproverRoleName, StringComparison.Ordinal));

        /// <summary>条件に合うロールを直接またはチーム経由で持つか。読めないときは false（認可は閉じる側に倒す）。</summary>
        public static bool HoldsAnyRoleOrFalse(IOrganizationService service, Guid userId, Func<string?, bool> isMatch)
        {
            try
            {
                return HoldsAnyRole(service, userId, isMatch);
            }
            catch (Exception)
            {
                return false;
            }
        }

        public static bool HoldsAnyRole(IOrganizationService service, Guid userId, Func<string?, bool> isMatch)
        {
            if (service == null) throw new ArgumentNullException(nameof(service));
            if (isMatch == null) throw new ArgumentNullException(nameof(isMatch));
            if (userId == Guid.Empty) return false;

            var direct = new QueryExpression("role") { ColumnSet = new ColumnSet("name") };
            var userRole = direct.AddLink("systemuserroles", "roleid", "roleid");
            userRole.LinkCriteria.AddCondition("systemuserid", ConditionOperator.Equal, userId);
            if (RoleNames(service, direct).Any(isMatch)) return true;

            foreach (var teamId in TeamIds(service, userId))
            {
                var viaTeam = new QueryExpression("role") { ColumnSet = new ColumnSet("name") };
                var teamRole = viaTeam.AddLink("teamroles", "roleid", "roleid");
                teamRole.LinkCriteria.AddCondition("teamid", ConditionOperator.Equal, teamId);
                if (RoleNames(service, viaTeam).Any(isMatch)) return true;
            }
            return false;
        }

        private static IEnumerable<string?> RoleNames(IOrganizationService service, QueryExpression query)
            => service.RetrieveMultiple(query).Entities.Select(role => role.GetAttributeValue<string>("name"));

        /// <summary>利用者がメンバーであるチーム（読めなければ例外。呼出し側で閉じる側に倒す）。</summary>
        public static IReadOnlyCollection<Guid> TeamIds(IOrganizationService service, Guid userId)
        {
            var query = new QueryExpression("teammembership") { ColumnSet = new ColumnSet("teamid") };
            query.Criteria.AddCondition("systemuserid", ConditionOperator.Equal, userId);
            return service.RetrieveMultiple(query).Entities
                .Select(row => row.GetAttributeValue<Guid>("teamid"))
                .Where(id => id != Guid.Empty)
                .Distinct()
                .ToList();
        }
    }
}
