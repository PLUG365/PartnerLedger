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
    /// 取引先登録時の重複チェック（U1〜U5、特に閲覧権限外照合 U3）の契約・認可・レート制限・監査。
    /// 権限外レコードは完全一致したときのみ「存在の可能性」「一致理由」「主担当の氏名・メール」だけを
    /// ホワイトリスト返却し、会社ID・社名・住所・電話・件数などは一切返さない。
    /// </summary>
    public static class PartnerDuplicateCheckContract
    {
        public const string CustomApiName = "pl_CheckPartnerDuplicate";
        public const string CompanyNameParameter = "pl_companyname";
        public const string PhoneParameter = "pl_phone";
        public const string ResultJsonParameter = "pl_resultjson";

        public const string OperationCode = "PartnerDuplicateCheck";
        public const string OverrideOperationCode = "PartnerRegisterWithDuplicateOverride";
        public const string NormalizedPhoneAttribute = "pl_normalizedphone";
        public const string DuplicateCheckLogIdAttribute = "pl_duplicatechecklogid";

        public const int EndedTradingStatusCode = 100000003;
        public const int MinNormalizedNameLength = 2;
        public const int RateLimitPerMinute = 20;
        public const int RateLimitPerHour = 100;
        public const int MaxHiddenContacts = 5;

        private static readonly HashSet<string> AllowedCallerRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "PL 利用者",
            "PL 承認",
            "PL システム管理",
            "PL システム保守",
            "システム管理者",
            "System Administrator",
        };

        public static bool IsAuthorizedCaller(IOrganizationService systemService, Guid userId)
        {
            if (systemService == null || userId == Guid.Empty) return false;
            try
            {
                var query = new QueryExpression("role")
                {
                    ColumnSet = new ColumnSet("name"),
                };
                var link = query.AddLink("systemuserroles", "roleid", "roleid");
                link.LinkCriteria.AddCondition("systemuserid", ConditionOperator.Equal, userId);
                return systemService.RetrieveMultiple(query)
                    .Entities
                    .Select(role => role.GetAttributeValue<string>("name"))
                    .Any(name => !string.IsNullOrWhiteSpace(name) && AllowedCallerRoles.Contains(name!.Trim()));
            }
            catch (Exception)
            {
                // Fail-Closed: ロール確認に失敗した場合は照会を許可しない。
                return false;
            }
        }

        public static string Execute(
            IOrganizationService initiatingUserService,
            IOrganizationService systemService,
            Guid initiatingUserId,
            string? companyName,
            string? phone,
            DateTime nowUtc)
        {
            if (initiatingUserService == null) throw new ArgumentNullException(nameof(initiatingUserService));
            if (systemService == null) throw new ArgumentNullException(nameof(systemService));
            if (initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("実行ユーザーを確認できないため重複チェックを実行できません。");
            }

            if (!IsAuthorizedCaller(systemService, initiatingUserId))
            {
                throw new InvalidPluginExecutionException("重複チェックを実行する権限がありません。");
            }

            string? normalizedName = null;
            if (!string.IsNullOrWhiteSpace(companyName))
            {
                if (PartnerNameNormalizer.TryNormalize(companyName, out var candidateName, out _)
                    && candidateName.Length >= MinNormalizedNameLength)
                {
                    normalizedName = candidateName;
                }
            }

            var normalizedPhone = PhoneNormalizer.Normalize(phone);
            if (normalizedName == null && normalizedPhone == null)
            {
                throw new InvalidPluginExecutionException(
                    "会社名（2文字以上）または代表電話（数字6桁以上）を入力してください。");
            }

            var normalizedUtc = nowUtc.Kind == DateTimeKind.Utc ? nowUtc : nowUtc.ToUniversalTime();
            EnsureWithinRateLimit(systemService, initiatingUserId, normalizedUtc);

            // 1. 呼び出し元本人の権限で閲覧可能な一致候補を取得
            var visibleMap = FindExactMatches(initiatingUserService, normalizedName, normalizedPhone);
            var visibleIds = new HashSet<Guid>(visibleMap.Keys);

            // 2. SYSTEM 権限で全アクティブ取引先と完全一致照合し、閲覧権限外のみ抽出（U3）
            var allMap = FindExactMatches(systemService, normalizedName, normalizedPhone);
            var hiddenMatches = allMap
                .Where(pair => !visibleIds.Contains(pair.Key))
                .Select(pair => pair.Value)
                .ToList();

            var visibleResults = visibleMap.Values
                .OrderBy(item => item.PartnerName, StringComparer.Ordinal)
                .Select(item => new VisibleMatchDto
                {
                    PartnerId = item.PartnerId.ToString("D"),
                    PartnerName = item.PartnerName,
                    MainOwnerId = item.MainOwnerId?.ToString("D"),
                    MainOwnerName = item.MainOwnerName,
                    Reasons = item.Reasons.OrderBy(r => r, StringComparer.Ordinal).ToArray(),
                })
                .ToArray();

            var hiddenReasons = new HashSet<string>(StringComparer.Ordinal);
            var hiddenOwnerIds = new HashSet<Guid>();
            foreach (var hidden in hiddenMatches)
            {
                foreach (var reason in hidden.Reasons) hiddenReasons.Add(reason);
                if (hidden.MainOwnerId.HasValue && hidden.MainOwnerId.Value != Guid.Empty)
                {
                    hiddenOwnerIds.Add(hidden.MainOwnerId.Value);
                }
            }

            var hiddenContacts = ResolveOwnerContacts(systemService, hiddenOwnerIds);
            var hasHiddenMatch = hiddenMatches.Count > 0;

            // 3. Fail-Closed 監査ログ記録（権限外の社名・IDは監査名にも残さず、件数・理由のみ記録）
            var auditName = BuildCheckAuditName(
                normalizedName != null,
                normalizedPhone != null,
                visibleResults.Length,
                hasHiddenMatch,
                hiddenReasons);
            var checkLogId = OperationLogRepository.Record(
                systemService,
                OperationCode,
                "Success",
                null,
                initiatingUserId,
                auditName);

            var response = new DuplicateCheckResponseDto
            {
                CheckLogId = checkLogId.ToString("D"),
                VisibleMatches = visibleResults,
                HasHiddenMatch = hasHiddenMatch,
                HiddenReasons = hiddenReasons.OrderBy(r => r, StringComparer.Ordinal).ToArray(),
                ContactsToRequestAccess = hiddenContacts,
            };

            return SerializeResponse(response);
        }

        /// <summary>
        /// U4: 取引先作成時に渡された pl_duplicatechecklogid が、実行者本人の
        /// PartnerDuplicateCheck 監査ログであることを読み取り専用で検証する（Stage 10 PreValidation 用）。
        /// </summary>
        public static Guid ValidateOverrideCheckLog(
            IOrganizationService systemService,
            Guid initiatingUserId,
            string? rawCheckLogId)
        {
            if (systemService == null || initiatingUserId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("重複確認の記録を検証できませんでした。");
            }

            if (string.IsNullOrWhiteSpace(rawCheckLogId)
                || !Guid.TryParse(rawCheckLogId!.Trim(), out var checkLogId)
                || checkLogId == Guid.Empty)
            {
                throw new InvalidPluginExecutionException("重複確認の照合IDの形式が不正です。");
            }

            Entity log;
            try
            {
                log = systemService.Retrieve(
                    OperationLogRepository.EntityName,
                    checkLogId,
                    new ColumnSet("pl_operationcode", "pl_resultcode", "pl_initiatinguserlookup", "pl_name"));
            }
            catch (Exception)
            {
                throw new InvalidPluginExecutionException("指定された重複確認の照合記録が見つかりません。");
            }

            var opCode = log.GetAttributeValue<string>("pl_operationcode");
            var resultCode = log.GetAttributeValue<string>("pl_resultcode");
            var logUserId = log.GetAttributeValue<EntityReference>("pl_initiatinguserlookup")?.Id;

            if (!string.Equals(opCode, OperationCode, StringComparison.Ordinal)
                || !string.Equals(resultCode, "Success", StringComparison.Ordinal)
                || !logUserId.HasValue
                || logUserId.Value != initiatingUserId)
            {
                throw new InvalidPluginExecutionException("この重複確認の照合記録は登録に使用できません。");
            }

            return checkLogId;
        }

        /// <summary>
        /// U4: 取引先作成のトランザクション内（Stage 40 PostOperation）で、
        /// 作成済み取引先 ID と照合ログ ID を結び付けた監査行を記録する。
        /// </summary>
        public static void ValidateAndRecordOverride(
            IOrganizationService systemService,
            Guid initiatingUserId,
            Guid partnerId,
            string? rawCheckLogId,
            string? registrationKey = null)
        {
            if (string.IsNullOrWhiteSpace(rawCheckLogId)) return;
            var checkLogId = ValidateOverrideCheckLog(systemService, initiatingUserId, rawCheckLogId);

            var partnerSegment = partnerId != Guid.Empty ? partnerId.ToString("D") : "pending";
            var keySegment = string.IsNullOrWhiteSpace(registrationKey) ? string.Empty : $":regKey:{registrationKey!.Trim()}";
            var auditName = $"partner:{partnerSegment}:duplicate-override:checkLog:{checkLogId:D}{keySegment}";
            OperationLogRepository.Record(
                systemService,
                OverrideOperationCode,
                "Success",
                null,
                initiatingUserId,
                auditName);
        }

        private static void EnsureWithinRateLimit(
            IOrganizationService systemService,
            Guid initiatingUserId,
            DateTime nowUtc)
        {
            var query = new QueryExpression(OperationLogRepository.EntityName)
            {
                ColumnSet = new ColumnSet("pl_recordedat", "pl_resultcode"),
                TopCount = RateLimitPerHour + 5,
            };
            query.Criteria.AddCondition("pl_initiatinguserlookup", ConditionOperator.Equal, initiatingUserId);
            query.Criteria.AddCondition("pl_operationcode", ConditionOperator.Equal, OperationCode);
            query.AddOrder("pl_recordedat", OrderType.Descending);

            EntityCollection recent;
            try
            {
                recent = systemService.RetrieveMultiple(query);
            }
            catch (Exception)
            {
                // Fail-Closed: レート制限を確認できない場合は照会を許可しない。
                throw new InvalidPluginExecutionException("重複チェックの利用状況を確認できないため、一時的に実行できません。");
            }

            var oneMinuteAgo = nowUtc.AddMinutes(-1);
            var oneHourAgo = nowUtc.AddHours(-1);
            var countLastMinute = 0;
            var countLastHour = 0;

            foreach (var row in recent.Entities)
            {
                var recordedAt = row.GetAttributeValue<DateTime?>("pl_recordedat");
                if (!recordedAt.HasValue) continue;
                var utc = recordedAt.Value.Kind == DateTimeKind.Utc
                    ? recordedAt.Value
                    : recordedAt.Value.ToUniversalTime();
                if (utc >= oneHourAgo)
                {
                    countLastHour++;
                    if (utc >= oneMinuteAgo) countLastMinute++;
                }
            }

            if (countLastMinute >= RateLimitPerMinute || countLastHour >= RateLimitPerHour)
            {
                OperationLogRepository.Record(
                    systemService,
                    OperationCode,
                    "RateLimited",
                    "RATE_LIMIT_EXCEEDED",
                    initiatingUserId,
                    $"dupcheck:rate-limited:1m={countLastMinute}:1h={countLastHour}");
                throw new InvalidPluginExecutionException(
                    "短時間に重複チェックが集中したため一時的に制限しています。少し待ってからもう一度お試しください。");
            }
        }

        private static Dictionary<Guid, MatchedPartner> FindExactMatches(
            IOrganizationService service,
            string? normalizedName,
            string? normalizedPhone)
        {
            var matches = new Dictionary<Guid, MatchedPartner>();

            if (normalizedName != null)
            {
                var nameQuery = new QueryExpression(PartnerStandardCreateContract.EntityName)
                {
                    ColumnSet = new ColumnSet(
                        "pl_partnerid",
                        "pl_name",
                        "pl_tradingstatuscode",
                        "pl_mainownerlookup",
                        "statecode"),
                };
                nameQuery.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
                nameQuery.Criteria.AddCondition(
                    PartnerStandardCreateContract.NormalizedNameAttribute,
                    ConditionOperator.Equal,
                    normalizedName);

                foreach (var entity in service.RetrieveMultiple(nameQuery).Entities)
                {
                    if (!IsActivePartnerForDuplicateCheck(entity)) continue;
                    AddMatch(matches, entity, "name");
                }
            }

            if (normalizedPhone != null)
            {
                // 1) 正規化電話列での完全一致（インデックス対象）
                var phoneQuery = new QueryExpression(PartnerStandardCreateContract.EntityName)
                {
                    ColumnSet = new ColumnSet(
                        "pl_partnerid",
                        "pl_name",
                        "pl_tradingstatuscode",
                        "pl_mainownerlookup",
                        "statecode"),
                };
                phoneQuery.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
                phoneQuery.Criteria.AddCondition(NormalizedPhoneAttribute, ConditionOperator.Equal, normalizedPhone);

                foreach (var entity in service.RetrieveMultiple(phoneQuery).Entities)
                {
                    if (!IsActivePartnerForDuplicateCheck(entity)) continue;
                    AddMatch(matches, entity, "phone");
                }

                // 2) 未バックフィル行（pl_normalizedphone が null で pl_phone に値がある行）へのフォールバック完全一致
                var legacyPhoneQuery = new QueryExpression(PartnerStandardCreateContract.EntityName)
                {
                    ColumnSet = new ColumnSet(
                        "pl_partnerid",
                        "pl_name",
                        "pl_phone",
                        "pl_tradingstatuscode",
                        "pl_mainownerlookup",
                        "statecode"),
                };
                legacyPhoneQuery.Criteria.AddCondition("statecode", ConditionOperator.Equal, 0);
                legacyPhoneQuery.Criteria.AddCondition(NormalizedPhoneAttribute, ConditionOperator.Null);
                legacyPhoneQuery.Criteria.AddCondition("pl_phone", ConditionOperator.NotNull);

                foreach (var entity in service.RetrieveMultiple(legacyPhoneQuery).Entities)
                {
                    if (!IsActivePartnerForDuplicateCheck(entity)) continue;
                    var rawPhone = entity.GetAttributeValue<string>("pl_phone");
                    if (string.Equals(PhoneNormalizer.Normalize(rawPhone), normalizedPhone, StringComparison.Ordinal))
                    {
                        AddMatch(matches, entity, "phone");
                    }
                }
            }

            return matches;
        }

        private static bool IsActivePartnerForDuplicateCheck(Entity entity)
        {
            var state = entity.GetAttributeValue<OptionSetValue>("statecode")?.Value;
            if (state.HasValue && state.Value != 0) return false;
            var tradingStatus = entity.GetAttributeValue<OptionSetValue>("pl_tradingstatuscode")?.Value;
            return tradingStatus != EndedTradingStatusCode;
        }

        private static void AddMatch(Dictionary<Guid, MatchedPartner> matches, Entity entity, string reason)
        {
            var id = entity.Id;
            if (id == Guid.Empty) return;

            if (!matches.TryGetValue(id, out var existing))
            {
                var ownerRef = entity.GetAttributeValue<EntityReference>("pl_mainownerlookup");
                existing = new MatchedPartner
                {
                    PartnerId = id,
                    PartnerName = entity.GetAttributeValue<string>("pl_name") ?? string.Empty,
                    MainOwnerId = ownerRef?.Id,
                    MainOwnerName = ownerRef?.Name,
                };
                matches[id] = existing;
            }

            existing.Reasons.Add(reason);
        }

        private static HiddenOwnerContactDto[] ResolveOwnerContacts(
            IOrganizationService systemService,
            HashSet<Guid> ownerIds)
        {
            if (ownerIds.Count == 0) return Array.Empty<HiddenOwnerContactDto>();
            var results = new List<HiddenOwnerContactDto>();
            var dedupe = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (var ownerId in ownerIds.OrderBy(id => id))
            {
                if (results.Count >= MaxHiddenContacts) break;
                try
                {
                    var user = systemService.Retrieve(
                        "systemuser",
                        ownerId,
                        new ColumnSet("fullname", "internalemailaddress", "isdisabled"));
                    if (user.GetAttributeValue<bool?>("isdisabled") == true) continue;
                    var name = (user.GetAttributeValue<string>("fullname") ?? string.Empty).Trim();
                    var email = (user.GetAttributeValue<string>("internalemailaddress") ?? string.Empty).Trim();
                    if (string.IsNullOrEmpty(name) || string.IsNullOrEmpty(email)) continue;

                    var key = $"{name}|{email}";
                    if (!dedupe.Add(key)) continue;

                    results.Add(new HiddenOwnerContactDto
                    {
                        MainOwnerName = name,
                        MainOwnerEmail = email,
                    });
                }
                catch (Exception)
                {
                    // 主担当が取得できない場合はフォールバック（連絡先なしで管理者案内）
                }
            }

            return results.ToArray();
        }

        private static string BuildCheckAuditName(
            bool checkedName,
            bool checkedPhone,
            int visibleCount,
            bool hasHiddenMatch,
            HashSet<string> hiddenReasons)
        {
            var inputs = new List<string>();
            if (checkedName) inputs.Add("name");
            if (checkedPhone) inputs.Add("phone");
            var hiddenReasonText = hiddenReasons.Count > 0
                ? string.Join(",", hiddenReasons.OrderBy(r => r, StringComparer.Ordinal))
                : "none";
            return $"dupcheck:in={string.Join(",", inputs)}:visible={visibleCount}:hidden={(hasHiddenMatch ? "yes" : "no")}:hiddenReasons={hiddenReasonText}";
        }

        private static string SerializeResponse(DuplicateCheckResponseDto dto)
        {
            var serializer = new DataContractJsonSerializer(typeof(DuplicateCheckResponseDto));
            using (var stream = new MemoryStream())
            {
                serializer.WriteObject(stream, dto);
                return Encoding.UTF8.GetString(stream.ToArray());
            }
        }

        private sealed class MatchedPartner
        {
            public Guid PartnerId { get; set; }
            public string PartnerName { get; set; } = string.Empty;
            public Guid? MainOwnerId { get; set; }
            public string? MainOwnerName { get; set; }
            public HashSet<string> Reasons { get; } = new HashSet<string>(StringComparer.Ordinal);
        }

        [DataContract]
        private sealed class DuplicateCheckResponseDto
        {
            [DataMember(Name = "checkLogId")]
            public string CheckLogId { get; set; } = string.Empty;

            [DataMember(Name = "visibleMatches")]
            public VisibleMatchDto[] VisibleMatches { get; set; } = Array.Empty<VisibleMatchDto>();

            [DataMember(Name = "hasHiddenMatch")]
            public bool HasHiddenMatch { get; set; }

            [DataMember(Name = "hiddenReasons")]
            public string[] HiddenReasons { get; set; } = Array.Empty<string>();

            [DataMember(Name = "contactsToRequestAccess")]
            public HiddenOwnerContactDto[] ContactsToRequestAccess { get; set; } = Array.Empty<HiddenOwnerContactDto>();
        }

        [DataContract]
        private sealed class VisibleMatchDto
        {
            [DataMember(Name = "partnerId")]
            public string PartnerId { get; set; } = string.Empty;

            [DataMember(Name = "partnerName")]
            public string PartnerName { get; set; } = string.Empty;

            // 閲覧できる取引先の主担当。名前と同じく画面の人物カード（PersonName）に使う。
            [DataMember(Name = "mainOwnerId", EmitDefaultValue = false)]
            public string? MainOwnerId { get; set; }

            [DataMember(Name = "mainOwnerName")]
            public string? MainOwnerName { get; set; }

            [DataMember(Name = "reasons")]
            public string[] Reasons { get; set; } = Array.Empty<string>();
        }

        [DataContract]
        private sealed class HiddenOwnerContactDto
        {
            [DataMember(Name = "mainOwnerName")]
            public string MainOwnerName { get; set; } = string.Empty;

            [DataMember(Name = "mainOwnerEmail")]
            public string MainOwnerEmail { get; set; } = string.Empty;
        }
    }
}
