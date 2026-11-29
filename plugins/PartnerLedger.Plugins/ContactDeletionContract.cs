using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Text;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// 担当者の論理削除（D1〜D5）およびシステム管理者による復元に関する契約・認可・監査。
    /// 退職（100000002）とは明確に分離し、削除済み（100000003）のみ復元を許可する。
    /// </summary>
    public static class ContactDeletionContract
    {
        public const int ActiveContactStatus = 100000000;
        public const int OnLeaveContactStatus = 100000001;
        public const int RetiredContactStatus = 100000002;
        public const int DeletedContactStatus = 100000003;

        public const string DeletedReasonAttribute = "pl_deletedreason";
        public const string DeletedAtAttribute = "pl_deletedat";
        public const string DeletedByLookupAttribute = "pl_deletedbylookup";

        public const string DeleteOperationCode = "ContactDelete";
        public const string RestoreOperationCode = "ContactRestore";
        /// <summary>退職した担当者を在籍に戻した（復職、PL-036改訂 2026-11-29）。</summary>
        public const string ReinstateOperationCode = "ContactReinstate";
        public const string PartnerEntityName = "pl_partner";
        public const string PartnerTradingStatusAttribute = "pl_tradingstatuscode";
        public const int EndedTradingStatus = 100000003;
        public const int ReasonMaxLength = 500;
        private const int AuditNameMaxLength = 850;
        private const string RequestStatusAttribute = "pl_requeststatuscode";
        private const string SubmissionVersionRequestLookupAttribute = "pl_requestlookup";
        private const string SubmissionVersionChangeSetAttribute = "pl_changesetjson";

        private static readonly HashSet<string> ActiveRequestStatuses = new HashSet<string>(StringComparer.Ordinal)
        {
            ApprovalRequestStatus.下書き.ToString(),
            ApprovalRequestStatus.提出中.ToString(),
            ApprovalRequestStatus.差戻し.ToString(),
        };

        public static bool CanDelete(Guid? createdById, Guid initiatingUserId, bool isAdministrator)
        {
            if (initiatingUserId == Guid.Empty) return false;
            if (isAdministrator) return true;
            return createdById.HasValue && createdById.Value == initiatingUserId;
        }

        public static bool CanRestore(Guid initiatingUserId, bool isAdministrator)
            => initiatingUserId != Guid.Empty && isAdministrator;

        public static string ValidateAndNormalizeReason(object? rawReason)
        {
            if (rawReason == null)
            {
                throw new InvalidPluginExecutionException("削除理由を入力してください。");
            }

            if (!(rawReason is string text))
            {
                throw new InvalidPluginExecutionException("削除理由の形式が不正です。");
            }

            var normalized = text.Trim();
            if (normalized.Length == 0)
            {
                throw new InvalidPluginExecutionException("削除理由を入力してください。");
            }

            if (normalized.Length > ReasonMaxLength)
            {
                throw new InvalidPluginExecutionException($"削除理由は{ReasonMaxLength}文字以内で入力してください。");
            }

            return normalized;
        }

        /// <summary>
        /// ChangeSet JSON が指定の担当者（pl_contact）を対象としているかを判定する。
        /// </summary>
        public static bool IsContactReferencedInChangeSet(Guid contactId, string? changeSetJson)
        {
            if (contactId == Guid.Empty || string.IsNullOrWhiteSpace(changeSetJson)) return false;
            try
            {
                var serializer = new DataContractJsonSerializer(typeof(ChangeSetTargetEnvelope));
                using (var stream = new MemoryStream(Encoding.UTF8.GetBytes(changeSetJson!)))
                {
                    var parsed = serializer.ReadObject(stream) as ChangeSetTargetEnvelope;
                    if (parsed?.Target == null) return false;
                    if (!string.Equals(parsed.Target.Entity, ContactStandardCreateContract.EntityName, StringComparison.OrdinalIgnoreCase))
                    {
                        return false;
                    }

                    return Guid.TryParse(parsed.Target.Id, out var parsedId) && parsedId == contactId;
                }
            }
            catch (Exception)
            {
                return false;
            }
        }

        /// <summary>
        /// D5: 進行中の承認申請（下書き・提出中・差戻し）の対象になっている担当者は削除できない。
        /// 読取失敗時は Fail-Closed として true（削除不可）を返す。
        /// </summary>
        public static bool HasActiveApprovalForContact(IOrganizationService service, Guid contactId)
        {
            if (service == null || contactId == Guid.Empty) return true;
            try
            {
                var requestQuery = new QueryExpression(StandardApprovalCrudContract.RequestEntityName)
                {
                    ColumnSet = new ColumnSet(
                        StandardApprovalCrudContract.RequestPrimaryIdAttribute,
                        RequestStatusAttribute),
                };
                requestQuery.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
                var activeRequestIds = new HashSet<Guid>(
                    service.RetrieveMultiple(requestQuery)
                        .Entities
                        .Where(r => ActiveRequestStatuses.Contains(
                            r.GetAttributeValue<string>(RequestStatusAttribute) ?? string.Empty))
                        .Select(r => r.Id));

                if (activeRequestIds.Count == 0) return false;

                var versionQuery = new QueryExpression(StandardApprovalCrudContract.SubmissionVersionEntityName)
                {
                    ColumnSet = new ColumnSet(
                        SubmissionVersionRequestLookupAttribute,
                        SubmissionVersionChangeSetAttribute),
                };
                versionQuery.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
                foreach (var version in service.RetrieveMultiple(versionQuery).Entities)
                {
                    var requestRef = version.GetAttributeValue<EntityReference>(
                        SubmissionVersionRequestLookupAttribute);
                    if (requestRef == null || !activeRequestIds.Contains(requestRef.Id)) continue;

                    var json = version.GetAttributeValue<string>(
                        SubmissionVersionChangeSetAttribute);
                    if (IsContactReferencedInChangeSet(contactId, json))
                    {
                        return true;
                    }
                }

                return false;
            }
            catch (Exception)
            {
                // Fail-Closed: 進行中申請の確認に失敗した場合は削除を許可しない。
                return true;
            }
        }

        public static string BuildDeleteAuditName(Guid contactId, string normalizedReason)
        {
            var text = $"contact:{contactId:D}:delete:reason:{normalizedReason}";
            return text.Length <= AuditNameMaxLength ? text : text.Substring(0, AuditNameMaxLength - 3) + "...";
        }

        public static string BuildRestoreAuditName(Guid contactId)
            => $"contact:{contactId:D}:restore";

        public static string BuildReinstateAuditName(Guid contactId)
            => $"contact:{contactId:D}:reinstate";

        /// <summary>
        /// 退職者を在籍に戻してよい取引先か。取引中などアクティブで、取引終了でないこと。
        /// 読めない・見つからないときは戻さない（Fail-Closed）。
        /// </summary>
        public static bool IsPartnerOpenForReinstatement(IOrganizationService service, Guid partnerId)
        {
            if (service == null || partnerId == Guid.Empty) return false;
            try
            {
                var partner = service.Retrieve(PartnerEntityName, partnerId, new ColumnSet("statecode", PartnerTradingStatusAttribute));
                var state = partner.GetAttributeValue<OptionSetValue>("statecode")?.Value;
                var trading = partner.GetAttributeValue<OptionSetValue>(PartnerTradingStatusAttribute)?.Value;
                return state == 0 && trading.HasValue && trading.Value != EndedTradingStatus;
            }
            catch (Exception)
            {
                return false;
            }
        }

        [DataContract]
        private sealed class ChangeSetTargetEnvelope
        {
            [DataMember(Name = "target")]
            public ChangeSetTargetDto? Target { get; set; }
        }

        [DataContract]
        private sealed class ChangeSetTargetDto
        {
            [DataMember(Name = "entity")]
            public string? Entity { get; set; }

            [DataMember(Name = "id")]
            public string? Id { get; set; }
        }
    }
}
