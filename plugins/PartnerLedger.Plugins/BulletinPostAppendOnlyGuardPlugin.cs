using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 掲示板投稿のUpdate/Deleteガード。
    /// 本文・属性の編集と物理削除は常に禁止し、投稿者本人または管理者による
    /// 論理削除（statecode=1, statuscode=2 のみのUpdate）だけを許可して監査を残す（2026-12-05）。
    /// </summary>
    public sealed class BulletinPostAppendOnlyGuardPlugin : PluginBase
    {
        public const string DeleteOperationCode = "BulletinPostDelete";
        private const int ActiveStateCode = 0;
        private const int InactiveStateCode = 1;
        private const int InactiveStatusCode = 2;

        private static readonly HashSet<string> AllowedLogicalDeleteAttributes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "statecode",
            "statuscode",
            "pl_bulletinpostid",
        };

        public BulletinPostAppendOnlyGuardPlugin(string unsecureConfiguration, string secureConfiguration)
            : base(typeof(BulletinPostAppendOnlyGuardPlugin))
        {
        }

        protected override void ExecuteDataversePlugin(ILocalPluginContext localPluginContext)
        {
            if (localPluginContext == null) throw new ArgumentNullException(nameof(localPluginContext));
            var context = localPluginContext.PluginExecutionContext;
            if (!string.Equals(context.PrimaryEntityName, BulletinPostStandardCreateContract.EntityName, StringComparison.Ordinal)
                || (!string.Equals(context.MessageName, "Update", StringComparison.OrdinalIgnoreCase)
                    && !string.Equals(context.MessageName, "Delete", StringComparison.OrdinalIgnoreCase)))
            {
                throw new InvalidPluginExecutionException("掲示板投稿ガードの実行コンテキストが不正です。");
            }

            if (string.Equals(context.MessageName, "Delete", StringComparison.OrdinalIgnoreCase))
            {
                RejectMutation(context.MessageName);
                return;
            }

            var target = context.InputParameters.Contains("Target")
                ? context.InputParameters["Target"] as Entity
                : null;
            ValidateAndAuditLogicalDelete(
                target,
                context.InitiatingUserId,
                localPluginContext.SystemService);
        }

        public static void RejectMutation(string messageName)
        {
            throw new InvalidPluginExecutionException(
                "掲示板投稿の本文編集・物理削除は許可されていません。"
                + " message=" + (messageName ?? ""));
        }

        public static void ValidateAndAuditLogicalDelete(
            Entity? target,
            Guid initiatingUserId,
            IOrganizationService systemService)
        {
            if (systemService == null) throw new ArgumentNullException(nameof(systemService));
            if (target == null || target.Id == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("掲示板投稿の更新対象が不正です。");
            }
            if (initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("掲示板投稿の操作ユーザーを解決できません。");
            }

            foreach (var attributeName in target.Attributes.Keys)
            {
                if (!AllowedLogicalDeleteAttributes.Contains(attributeName))
                {
                    throw new InvalidPluginExecutionException("掲示板投稿の本文や属性は編集できません。削除のみ可能です。");
                }
            }

            var nextState = target.GetAttributeValue<OptionSetValue>("statecode");
            var nextStatus = target.GetAttributeValue<OptionSetValue>("statuscode");
            if (nextState == null || nextState.Value != InactiveStateCode
                || nextStatus == null || nextStatus.Value != InactiveStatusCode)
            {
                throw new InvalidPluginExecutionException("掲示板投稿は論理削除（非アクティブ化）のみ許可されています。");
            }

            Entity existing;
            try
            {
                existing = systemService.Retrieve(
                    BulletinPostStandardCreateContract.EntityName,
                    target.Id,
                    new ColumnSet("statecode", "createdby", BulletinPostStandardCreateContract.PartnerLookupAttribute));
            }
            catch (Exception exception)
            {
                throw new InvalidPluginExecutionException("対象の掲示板投稿を読み取れないため、削除できません。", exception);
            }

            var currentState = existing.GetAttributeValue<OptionSetValue>("statecode");
            if (currentState == null || currentState.Value != ActiveStateCode)
            {
                throw new InvalidPluginExecutionException("この投稿はすでに削除されています。");
            }

            var partnerRef = existing.GetAttributeValue<EntityReference>(BulletinPostStandardCreateContract.PartnerLookupAttribute);
            if (partnerRef == null || partnerRef.Id == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("親取引先を確認できないため、投稿を削除できません。");
            }

            Entity partner;
            try
            {
                partner = systemService.Retrieve(
                    "pl_partner",
                    partnerRef.Id,
                    new ColumnSet("statecode", PartnerStandardUpdateContract.TradingStatusAttribute));
            }
            catch (Exception exception)
            {
                throw new InvalidPluginExecutionException("親取引先を読み取れないため、投稿を削除できません。", exception);
            }

            var partnerState = partner.GetAttributeValue<OptionSetValue>("statecode");
            var tradingStatus = partner.GetAttributeValue<OptionSetValue>(PartnerStandardUpdateContract.TradingStatusAttribute);
            if (partnerState == null || partnerState.Value != ActiveStateCode
                || (tradingStatus != null && tradingStatus.Value == PartnerStandardUpdateContract.EndedTradingStatusCode))
            {
                throw new InvalidPluginExecutionException("取引終了または無効の取引先の投稿は削除できません。");
            }

            var createdBy = existing.GetAttributeValue<EntityReference>("createdby");
            var isAuthor = createdBy != null && createdBy.Id == initiatingUserId;
            var isAdministrator = isAuthor || ApprovalCancellationService.IsAdministrator(systemService, initiatingUserId);
            if (!isAuthor && !isAdministrator)
            {
                throw new InvalidPluginExecutionException("掲示板投稿を削除できるのは投稿した本人またはシステム管理者のみです。");
            }

            OperationLogRepository.Record(
                systemService,
                DeleteOperationCode,
                "Success",
                null,
                initiatingUserId,
                "BulletinPostDelete:" + target.Id.ToString("D"));
        }
    }
}
