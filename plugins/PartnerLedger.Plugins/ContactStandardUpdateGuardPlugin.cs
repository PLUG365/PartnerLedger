using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 担当者の標準Updateで、作成時の所属・登録日・再送キー・実行主体を不変にし、
    /// 退職（100000002）・論理削除（100000003）・管理者による復元をサーバー側で強制する。
    /// 画面の表示制御だけに依存しない。
    /// </summary>
    public sealed class ContactStandardUpdateGuardPlugin : PluginBase
    {
        public ContactStandardUpdateGuardPlugin(string unsecureConfiguration, string secureConfiguration)
            : base(typeof(ContactStandardUpdateGuardPlugin))
        {
        }

        protected override void ExecuteDataversePlugin(ILocalPluginContext localPluginContext)
        {
            if (localPluginContext == null) throw new ArgumentNullException(nameof(localPluginContext));
            var context = localPluginContext.PluginExecutionContext;
            if (!string.Equals(context.MessageName, "Update", StringComparison.OrdinalIgnoreCase)
                || !string.Equals(context.PrimaryEntityName, ContactStandardCreateContract.EntityName, StringComparison.Ordinal))
            {
                throw new InvalidPluginExecutionException("標準担当者Updateの実行コンテキストが不正です。");
            }

            var target = context.InputParameters.Contains("Target")
                ? context.InputParameters["Target"] as Entity
                : null;
            Entity? existing = null;
            if (target != null && target.Id != Guid.Empty)
            {
                var preImage = context.PreEntityImages != null && context.PreEntityImages.Contains(PreImageAlias)
                    ? context.PreEntityImages[PreImageAlias]
                    : null;

                // 削除・復元・削除済み行の改ざん防止では createdby と現在状態の両方が必要。
                // PreImage が無い場合も SystemService で最新行を取得して Fail-Closed にする。
                // 退職者の行は、在籍に戻す判定で所属取引先（pl_partnerlookup）が要る。PreImageには含まれないため、
                // 状態を変えようとしているときは必ず最新行を取り直す（IsRestoreRequestの判定に頼らない）。
                var requiresFullExisting = preImage == null
                    || IsDeleteRequest(target)
                    || IsRestoreRequest(target, preImage)
                    || IsDeletedExisting(preImage)
                    || IsReinstateRequest(target, preImage)
                    || target.Attributes.Contains(ContactDeletionContract.DeletedReasonAttribute);

                if (requiresFullExisting)
                {
                    existing = localPluginContext.SystemService.Retrieve(
                        ContactStandardCreateContract.EntityName,
                        target.Id,
                        new ColumnSet(
                            StateAttribute,
                            StatusReasonAttribute,
                            ContactStandardCreateContract.StatusAttribute,
                            "createdby",
                            ContactStandardCreateContract.PartnerLookupAttribute));
                }
                else if (target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute))
                {
                    if (preImage == null)
                    {
                        throw new InvalidPluginExecutionException(
                            "担当者の現在状態を確認できるPre Imageがないため、在籍状態を変更できません。");
                    }

                    existing = preImage;
                }
                else
                {
                    existing = preImage;
                }
            }
            else if (target != null && target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute))
            {
                throw new InvalidPluginExecutionException("標準担当者Updateの対象IDがありません。");
            }

            ValidateAndProcess(
                target,
                existing,
                context.InitiatingUserId,
                DateTime.UtcNow,
                localPluginContext.SystemService);
        }

        public static void Validate(Entity? target)
            => Validate(target, null);

        public static void Validate(Entity? target, Entity? existing)
            => ValidateAndProcess(target, existing, Guid.Empty, DateTime.UtcNow, null);

        /// <summary>
        /// 担当者の標準Update・退職・論理削除・復元を一貫して検証し、
        /// 削除／復元時はサーバー由来属性（日時・実行者）の設定と監査ログ記録を行う。
        /// </summary>
        public static void ValidateAndProcess(
            Entity? target,
            Entity? existing,
            Guid initiatingUserId,
            DateTime nowUtc,
            IOrganizationService? systemService)
        {
            if (target == null)
            {
                throw new InvalidPluginExecutionException("標準担当者UpdateのTargetがありません。");
            }

            if (!string.Equals(target.LogicalName, ContactStandardCreateContract.EntityName, StringComparison.Ordinal))
            {
                throw new InvalidPluginExecutionException("標準担当者Updateの対象テーブルが不正です。");
            }

            foreach (var attributeName in target.Attributes.Keys)
            {
                if (attributeName == ContactStandardCreateContract.PrimaryIdAttribute)
                {
                    if (!(target[attributeName] is Guid))
                    {
                        throw new InvalidPluginExecutionException(
                            "標準担当者Updateの主キー属性の型が不正です: " + attributeName);
                    }

                    continue;
                }

                if (attributeName == StateAttribute || attributeName == StatusReasonAttribute)
                {
                    continue;
                }

                if (AllowedUpdateAttributes.Contains(attributeName)
                    || PlatformManagedAttributes.Contains(attributeName)
                    || attributeName == ContactDeletionContract.DeletedReasonAttribute)
                {
                    continue;
                }

                if (ImmutableAttributes.Contains(attributeName))
                {
                    throw new InvalidPluginExecutionException(
                        "担当者の所属・登録日・登録要求キー・実行主体・削除記録列は直接変更できません: " + attributeName);
                }

                throw new InvalidPluginExecutionException(
                    "標準担当者Updateで許可されていない列です: " + attributeName);
            }

            // 削除遷移（→ 削除済み 100000003）
            if (IsDeleteRequest(target))
            {
                ProcessDelete(target, existing, initiatingUserId, nowUtc, systemService);
                return;
            }

            // 既に削除済みの行に対する操作（復元のみ管理者へ許可、それ以外は拒否）
            if (IsDeletedExisting(existing))
            {
                ProcessRestore(target, existing!, initiatingUserId, systemService);
                return;
            }

            // 退職した行を在籍に戻す（復職）。管理者だけ。状態を変えない通常項目の編集は下の通常経路のまま。
            if (IsReinstateRequest(target, existing))
            {
                ProcessReinstate(target, existing!, initiatingUserId, systemService);
                return;
            }

            // 通常更新・退職更新で pl_deletedreason を指定するのは禁止
            if (target.Attributes.Contains(ContactDeletionContract.DeletedReasonAttribute))
            {
                throw new InvalidPluginExecutionException(
                    "削除理由は担当者の削除時にのみ指定できます。");
            }

            ValidateEditableValue(target, ContactStandardCreateContract.NameAttribute, required: true, maxLength: 850);
            ValidateStandardStatus(target);
            ValidateEditableValue(target, ContactStandardCreateContract.DepartmentRoleAttribute, required: false, maxLength: 200);
            ValidateEditableValue(target, ContactStandardCreateContract.EmailAttribute, required: false, maxLength: 200);
            ValidateEditableValue(target, ContactStandardCreateContract.PhoneAttribute, required: false, maxLength: 200);
            ValidateRetirementTransition(target, existing);
        }

        private static void ProcessDelete(
            Entity target,
            Entity? existing,
            Guid initiatingUserId,
            DateTime nowUtc,
            IOrganizationService? systemService)
        {
            if (target.Id == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("削除対象の担当者IDがありません。");
            }

            if (existing == null || systemService == null || initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("担当者の削除を実行できる権限・現在状態を確認できませんでした。");
            }

            // 削除時は専用列以外の同時更新を禁止する（Stage 20 PreOperation でプラットフォームが付与する modified* は除く）
            foreach (var attributeName in target.Attributes.Keys)
            {
                if (!AllowedDeleteAttributes.Contains(attributeName)
                    && !PlatformManagedAttributes.Contains(attributeName))
                {
                    throw new InvalidPluginExecutionException(
                        "担当者の削除と同時に他の項目を変更できません: " + attributeName);
                }
            }

            if (GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.DeletedContactStatus
                || GetOptionValue(target, StateAttribute) != InactiveState
                || GetOptionValue(target, StatusReasonAttribute) != InactiveStatusReason)
            {
                throw new InvalidPluginExecutionException(
                    "担当者を削除する場合は削除済み状態・statecode(1)・statuscode(2)を同時に指定してください。");
            }

            var currentStatus = GetOptionValue(existing, ContactStandardCreateContract.StatusAttribute);
            var currentState = GetOptionValue(existing, StateAttribute);
            if (currentStatus == ContactDeletionContract.RetiredContactStatus
                || currentStatus == ContactDeletionContract.DeletedContactStatus
                || (currentState.HasValue && currentState.Value != ActiveState))
            {
                throw new InvalidPluginExecutionException("退職済み・削除済みの担当者は削除できません。");
            }

            var createdById = existing.GetAttributeValue<EntityReference>("createdby")?.Id;
            var isAdministrator = ApprovalCancellationService.IsAdministrator(systemService, initiatingUserId);
            if (!ContactDeletionContract.CanDelete(createdById, initiatingUserId, isAdministrator))
            {
                throw new InvalidPluginExecutionException(
                    "担当者の削除は登録した本人またはシステム管理者のみ実行できます。");
            }

            var rawReason = target.Attributes.Contains(ContactDeletionContract.DeletedReasonAttribute)
                ? target[ContactDeletionContract.DeletedReasonAttribute]
                : null;
            var normalizedReason = ContactDeletionContract.ValidateAndNormalizeReason(rawReason);

            if (ContactDeletionContract.HasActiveApprovalForContact(systemService, target.Id))
            {
                throw new InvalidPluginExecutionException(
                    "進行中の承認申請の対象になっているため、この担当者は削除できません。");
            }

            var normalizedUtc = nowUtc.Kind == DateTimeKind.Utc ? nowUtc : nowUtc.ToUniversalTime();
            target[ContactDeletionContract.DeletedReasonAttribute] = normalizedReason;
            target[ContactDeletionContract.DeletedAtAttribute] = normalizedUtc;
            target[ContactDeletionContract.DeletedByLookupAttribute] = new EntityReference("systemuser", initiatingUserId);

            OperationLogRepository.Record(
                systemService,
                ContactDeletionContract.DeleteOperationCode,
                "Success",
                null,
                initiatingUserId,
                ContactDeletionContract.BuildDeleteAuditName(target.Id, normalizedReason));
        }

        private static void ProcessRestore(
            Entity target,
            Entity existing,
            Guid initiatingUserId,
            IOrganizationService? systemService)
        {
            if (target.Id == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("復元対象の担当者IDがありません。");
            }

            // 削除済み行に対して復元以外の列編集を試みた場合も明確に拒否する（Stage 20 の modified* は除く）
            foreach (var attributeName in target.Attributes.Keys)
            {
                if (!AllowedRestoreAttributes.Contains(attributeName)
                    && !PlatformManagedAttributes.Contains(attributeName))
                {
                    throw new InvalidPluginExecutionException(
                        "削除済み担当者の項目は変更できません。復元してから編集してください: " + attributeName);
                }
            }

            if (GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.ActiveContactStatus
                || GetOptionValue(target, StateAttribute) != ActiveState
                || GetOptionValue(target, StatusReasonAttribute) != ActiveStatusReason)
            {
                throw new InvalidPluginExecutionException(
                    "削除済み担当者を復元する場合は在籍状態・statecode(0)・statuscode(1)を同時に指定してください。");
            }

            if (systemService == null || initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("担当者の復元を実行できる権限を確認できませんでした。");
            }

            var isAdministrator = ApprovalCancellationService.IsAdministrator(systemService, initiatingUserId);
            if (!ContactDeletionContract.CanRestore(initiatingUserId, isAdministrator))
            {
                throw new InvalidPluginExecutionException(
                    "削除済み担当者の復元はシステム管理者のみ実行できます。");
            }

            // 復元時は削除記録列をクリアし、履歴は OperationLog に永久保持する
            target[ContactDeletionContract.DeletedReasonAttribute] = null;
            target[ContactDeletionContract.DeletedAtAttribute] = null;
            target[ContactDeletionContract.DeletedByLookupAttribute] = null;

            OperationLogRepository.Record(
                systemService,
                ContactDeletionContract.RestoreOperationCode,
                "Success",
                null,
                initiatingUserId,
                ContactDeletionContract.BuildRestoreAuditName(target.Id));
        }

        private static void ProcessReinstate(
            Entity target,
            Entity existing,
            Guid initiatingUserId,
            IOrganizationService? systemService)
        {
            if (target.Id == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("在籍に戻す担当者のIDがありません。");
            }

            foreach (var attributeName in target.Attributes.Keys)
            {
                if (!AllowedRestoreAttributes.Contains(attributeName)
                    && !PlatformManagedAttributes.Contains(attributeName))
                {
                    throw new InvalidPluginExecutionException(
                        "退職済み担当者を在籍に戻すときは、ほかの項目を同時に変更できません: " + attributeName);
                }
            }

            if (GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.ActiveContactStatus
                || GetOptionValue(target, StateAttribute) != ActiveState
                || GetOptionValue(target, StatusReasonAttribute) != ActiveStatusReason)
            {
                throw new InvalidPluginExecutionException(
                    "退職済み担当者を再有効化するには、在籍状態・statecode(0)・statuscode(1)を同時に指定してください。");
            }

            if (systemService == null || initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("担当者を在籍に戻せる権限を確認できませんでした。");
            }

            var isAdministrator = ApprovalCancellationService.IsAdministrator(systemService, initiatingUserId);
            if (!ContactDeletionContract.CanRestore(initiatingUserId, isAdministrator))
            {
                throw new InvalidPluginExecutionException(
                    "退職済み担当者を在籍に戻せるのはシステム管理者のみです。");
            }

            var partnerId = existing.GetAttributeValue<EntityReference>(ContactStandardCreateContract.PartnerLookupAttribute)?.Id ?? Guid.Empty;
            if (!ContactDeletionContract.IsPartnerOpenForReinstatement(systemService, partnerId))
            {
                throw new InvalidPluginExecutionException(
                    "所属の取引先が取引終了または無効のため、在籍に戻せません。先に取引先の取引を再開してください。");
            }

            OperationLogRepository.Record(
                systemService,
                ContactDeletionContract.ReinstateOperationCode,
                "Success",
                null,
                initiatingUserId,
                ContactDeletionContract.BuildReinstateAuditName(target.Id));
        }

        /// <summary>退職した行に対して、在籍状態か有効状態（statecode）を変えようとしている。</summary>
        private static bool IsReinstateRequest(Entity target, Entity? existing)
            => existing != null
               && GetOptionValue(existing, ContactStandardCreateContract.StatusAttribute) == ContactDeletionContract.RetiredContactStatus
               && ((target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute)
                    && GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.RetiredContactStatus)
                   || (target.Attributes.Contains(StateAttribute)
                    && GetOptionValue(target, StateAttribute) != InactiveState));

        private static bool IsDeleteRequest(Entity target)
            => target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute)
               && GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) == ContactDeletionContract.DeletedContactStatus;

        private static bool IsDeletedExisting(Entity? existing)
            => existing != null
               && GetOptionValue(existing, ContactStandardCreateContract.StatusAttribute) == ContactDeletionContract.DeletedContactStatus;

        private static bool IsRestoreRequest(Entity target, Entity? preImage)
            => IsDeletedExisting(preImage)
               || (GetOptionValue(target, StateAttribute) == ActiveState
                   && GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) == ContactDeletionContract.ActiveContactStatus);

        private static void ValidateEditableValue(Entity target, string attributeName, bool required, int maxLength)
        {
            if (!target.Attributes.Contains(attributeName)) return;
            var value = target[attributeName];
            if (value == null)
            {
                if (required)
                {
                    throw new InvalidPluginExecutionException(attributeName + "は空にできません。");
                }

                return;
            }

            if (!(value is string stringValue))
            {
                throw new InvalidPluginExecutionException(attributeName + "の型が不正です。");
            }

            var normalized = stringValue.Trim();
            if (required && normalized.Length == 0)
            {
                throw new InvalidPluginExecutionException(attributeName + "は空にできません。");
            }

            if (normalized.Length > maxLength)
            {
                throw new InvalidPluginExecutionException(attributeName + "が長すぎます。");
            }

            target[attributeName] = required || normalized.Length > 0 ? normalized : null;
        }

        private static void ValidateStandardStatus(Entity target)
        {
            if (!target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute)) return;
            if (!(target[ContactStandardCreateContract.StatusAttribute] is OptionSetValue status)
                || (status.Value != ContactDeletionContract.ActiveContactStatus
                    && status.Value != ContactDeletionContract.OnLeaveContactStatus
                    && status.Value != ContactDeletionContract.RetiredContactStatus))
            {
                throw new InvalidPluginExecutionException("担当者の在籍状態が不正です。");
            }
        }

        private static void ValidateRetirementTransition(Entity target, Entity? existing)
        {
            var hasContactStatus = target.Attributes.Contains(ContactStandardCreateContract.StatusAttribute);
            var hasState = target.Attributes.Contains(StateAttribute);
            var hasStatusReason = target.Attributes.Contains(StatusReasonAttribute);

            if (!hasState && !hasStatusReason)
            {
                if (hasContactStatus
                    && GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) == ContactDeletionContract.RetiredContactStatus)
                {
                    throw new InvalidPluginExecutionException(
                        "退職へ変更する場合はDataverseの非アクティブ状態も同時に指定してください。");
                }

                if (existing != null
                    && GetOptionValue(existing, StateAttribute) == InactiveState
                    && hasContactStatus
                    && GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.RetiredContactStatus)
                {
                    throw new InvalidPluginExecutionException("退職済み担当者を再有効化できません。");
                }

                return;
            }

            if (!hasContactStatus || !hasState || !hasStatusReason)
            {
                throw new InvalidPluginExecutionException(
                    "担当者を退職にする場合は在籍状態・statecode・statuscodeを同時に指定してください。");
            }

            if (GetOptionValue(target, ContactStandardCreateContract.StatusAttribute) != ContactDeletionContract.RetiredContactStatus
                || GetOptionValue(target, StateAttribute) != InactiveState
                || GetOptionValue(target, StatusReasonAttribute) != InactiveStatusReason)
            {
                throw new InvalidPluginExecutionException(
                    "退職時のDataverse状態の組合せが不正です。");
            }
        }

        private static int? GetOptionValue(Entity entity, string attributeName)
            => entity.GetAttributeValue<OptionSetValue>(attributeName)?.Value;

        private static readonly HashSet<string> AllowedUpdateAttributes = new HashSet<string>(StringComparer.Ordinal)
        {
            ContactStandardCreateContract.NameAttribute,
            ContactStandardCreateContract.StatusAttribute,
            ContactStandardCreateContract.DepartmentRoleAttribute,
            ContactStandardCreateContract.EmailAttribute,
            ContactStandardCreateContract.PhoneAttribute,
        };

        private static readonly HashSet<string> AllowedDeleteAttributes = new HashSet<string>(StringComparer.Ordinal)
        {
            ContactStandardCreateContract.PrimaryIdAttribute,
            ContactStandardCreateContract.StatusAttribute,
            StateAttribute,
            StatusReasonAttribute,
            ContactDeletionContract.DeletedReasonAttribute,
        };

        private static readonly HashSet<string> AllowedRestoreAttributes = new HashSet<string>(StringComparer.Ordinal)
        {
            ContactStandardCreateContract.PrimaryIdAttribute,
            ContactStandardCreateContract.StatusAttribute,
            StateAttribute,
            StatusReasonAttribute,
        };

        private static readonly HashSet<string> PlatformManagedAttributes = new HashSet<string>(StringComparer.Ordinal)
        {
            "modifiedby",
            "modifiedon",
            "modifiedonbehalfby",
        };

        private static readonly HashSet<string> ImmutableAttributes = new HashSet<string>(StringComparer.Ordinal)
        {
            ContactStandardCreateContract.PartnerLookupAttribute,
            ContactStandardCreateContract.RegisteredAtAttribute,
            ContactStandardCreateContract.RegistrationKeyAttribute,
            ContactDeletionContract.DeletedAtAttribute,
            ContactDeletionContract.DeletedByLookupAttribute,
            "ownerid",
            "createdby",
            "createdon",
            "createdonbehalfby",
            "owningbusinessunit",
            "owningteam",
            "owninguser",
        };

        private const string StateAttribute = "statecode";
        private const string StatusReasonAttribute = "statuscode";
        private const int ActiveState = 0;
        private const int ActiveStatusReason = 1;
        private const int InactiveState = 1;
        private const int InactiveStatusReason = 2;
        public const string PreImageAlias = "ContactStandardUpdateGuardPreImage";
    }
}
