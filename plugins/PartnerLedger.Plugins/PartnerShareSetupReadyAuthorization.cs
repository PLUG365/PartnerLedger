using System;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// InitialSetupからReadyへの更新を検証する。遷移は初期設定中から一度だけで、同期トランザクションの中に限る。
    /// 2026-12-04（3-B）：承認者はロールで全件を読むので、承認者Teamの保護共有行・直接共有は求めない。
    /// Depth/ParentContext/SharedVariablesは認可根拠にしない。
    /// </summary>
    public static class PartnerShareSetupReadyAuthorization
    {
        public static void Validate(
            IPluginExecutionContext context,
            IOrganizationService service,
            Entity? target)
        {
            if (context == null) throw new ArgumentNullException(nameof(context));
            if (service == null) throw new ArgumentNullException(nameof(service));
            PartnerShareSetupStatusGuardPlugin.ValidateReadyTransition(target, context.PrimaryEntityName);
            if (!context.IsInTransaction)
            {
                throw new InvalidPluginExecutionException(
                    "共有設定状態の更新に必要な同期トランザクションを確認できません。");
            }

            var partner = service.Retrieve(
                PartnerStandardCreateContract.EntityName,
                target!.Id,
                new ColumnSet(PartnerStandardCreateContract.ShareSetupStatusAttribute));
            var status = partner.GetAttributeValue<OptionSetValue>(
                PartnerStandardCreateContract.ShareSetupStatusAttribute);
            if (status == null
                || status.Value != PartnerStandardCreateContract.InitialShareSetupStatusCode)
            {
                throw new InvalidPluginExecutionException(
                    "共有設定状態は初期設定中から設定完了へ一度だけ遷移できます。");
            }
        }
    }
}
