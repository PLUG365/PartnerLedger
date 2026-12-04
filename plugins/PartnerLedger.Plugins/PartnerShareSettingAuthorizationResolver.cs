using System;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 標準共有設定CRUDの呼出者を、Dataverseの実際の主体・行権限から解決する。
    /// 共有管理の例外判定は、管理者（PL システム管理または環境のシステム管理者）を直接またはチーム経由で持つかをサーバーで調べる（2026-12-05 決定）。
    /// クライアント入力は認可根拠にしない。
    /// </summary>
    public static class PartnerShareSettingAuthorizationResolver
    {
        public static PartnerShareCaller Resolve(
            IOrganizationService initiatingUserService,
            IOrganizationService executionService,
            Guid initiatingUserId,
            Guid partnerId)
        {
            if (initiatingUserService == null) throw new ArgumentNullException(nameof(initiatingUserService));
            if (executionService == null) throw new ArgumentNullException(nameof(executionService));
            if (initiatingUserId == Guid.Empty) throw new InvalidPluginExecutionException("共有設定のInitiatingUserがありません。");
            if (partnerId == Guid.Empty) throw new InvalidPluginExecutionException("共有設定の取引先がありません。");

            var isAdministrator = ApprovalCancellationService.IsAdministrator(executionService, initiatingUserId);
            var rights = RetrievePrincipalAccess(initiatingUserService, partnerId, initiatingUserId);

            return new PartnerShareCaller
            {
                UserId = initiatingUserId,
                IsApprover = isAdministrator,
                EffectiveAccess = ToEffectiveAccess(rights),
                // 管理者が自分のチームへ共有を付けるのを止めるため（2026-12-05）。読めなければ例外で保存を止める。
                TeamIds = isAdministrator
                    ? PartnerLedgerRoleMembership.TeamIds(executionService, initiatingUserId)
                    : Array.Empty<Guid>(),
            };
        }

        public static AccessRights RetrievePrincipalAccess(
            IOrganizationService service,
            Guid partnerId,
            Guid userId)
            => RetrievePrincipalAccess(
                service, new EntityReference(PartnerStandardCreateContract.EntityName, partnerId), userId);

        internal static AccessRights RetrievePrincipalAccess(
            IOrganizationService service,
            EntityReference target,
            Guid userId)
        {
            if (service == null) throw new ArgumentNullException(nameof(service));
            if (target == null || target.Id == Guid.Empty) throw new ArgumentException("対象レコードが必要です。", nameof(target));
            if (userId == Guid.Empty) throw new ArgumentException("ユーザーIDが必要です。", nameof(userId));

            var response = (RetrievePrincipalAccessResponse)service.Execute(
                new RetrievePrincipalAccessRequest
                {
                    Target = target,
                    Principal = new EntityReference("systemuser", userId),
                });
            return response.AccessRights;
        }

        public static PartnerShareAccessLevel? ToEffectiveAccess(AccessRights rights)
        {
            if ((rights & AccessRights.WriteAccess) != AccessRights.None)
            {
                return PartnerShareAccessLevel.Write;
            }

            if ((rights & AccessRights.ReadAccess) != AccessRights.None)
            {
                return PartnerShareAccessLevel.Read;
            }

            return null;
        }
    }
}
