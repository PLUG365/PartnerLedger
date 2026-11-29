using System;
using Microsoft.Xrm.Sdk;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// Custom API (pl_CheckPartnerDuplicate) の同期プラグイン。
    /// 閲覧権限のある取引先と権限外の取引先をサーバー側で完全一致照合し、
    /// 権限外はホワイトリスト情報（存在の可能性・一致理由・主担当の氏名とメール）のみ返却する。
    /// </summary>
    public sealed class PartnerDuplicateCheckPlugin : PluginBase
    {
        public PartnerDuplicateCheckPlugin(string unsecureConfiguration, string secureConfiguration)
            : base(typeof(PartnerDuplicateCheckPlugin))
        {
        }

        protected override void ExecuteDataversePlugin(ILocalPluginContext localPluginContext)
        {
            if (localPluginContext == null) throw new ArgumentNullException(nameof(localPluginContext));
            var context = localPluginContext.PluginExecutionContext;
            if (!string.Equals(context.MessageName, PartnerDuplicateCheckContract.CustomApiName, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidPluginExecutionException("重複チェック Custom API の実行コンテキストが不正です。");
            }

            var companyName = context.InputParameters.Contains(PartnerDuplicateCheckContract.CompanyNameParameter)
                ? context.InputParameters[PartnerDuplicateCheckContract.CompanyNameParameter] as string
                : null;
            var phone = context.InputParameters.Contains(PartnerDuplicateCheckContract.PhoneParameter)
                ? context.InputParameters[PartnerDuplicateCheckContract.PhoneParameter] as string
                : null;

            var resultJson = PartnerDuplicateCheckContract.Execute(
                localPluginContext.InitiatingUserService,
                localPluginContext.SystemService,
                context.InitiatingUserId,
                companyName,
                phone,
                DateTime.UtcNow);

            context.OutputParameters[PartnerDuplicateCheckContract.ResultJsonParameter] = resultJson;
        }
    }
}
