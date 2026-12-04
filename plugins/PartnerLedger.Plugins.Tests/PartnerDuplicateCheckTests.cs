using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    public sealed class PartnerDuplicateCheckTests
    {
        private static readonly Guid CallerId = Guid.Parse("11111111-1111-4111-8111-111111111111");
        private static readonly Guid OtherUserId = Guid.Parse("22222222-2222-4222-8222-222222222222");
        private static readonly Guid HiddenOwnerId = Guid.Parse("33333333-3333-4333-8333-333333333333");
        private static readonly DateTime NowUtc = new(2026, 11, 29, 2, 0, 0, DateTimeKind.Utc);

        private static (FakeOrganizationService UserService, FakeOrganizationService SystemService) CreateServices(bool grantRole = true)
        {
            var userService = new FakeOrganizationService();
            var systemService = new FakeOrganizationService();

            if (grantRole)
            {
                var roleId = Guid.NewGuid();
                systemService.Seed(new Entity("role", roleId) { ["roleid"] = roleId, ["name"] = "PL 利用者" });
                systemService.Seed(new Entity("systemuserroles", Guid.NewGuid())
                {
                    ["roleid"] = roleId,
                    ["systemuserid"] = CallerId,
                });
            }

            systemService.Seed(new Entity("systemuser", HiddenOwnerId)
            {
                ["fullname"] = "非公開 主担当",
                ["internalemailaddress"] = "hidden-owner@example.invalid",
                ["isdisabled"] = false,
            });

            return (userService, systemService);
        }

        private static Entity Partner(
            Guid id,
            string name,
            string? phone = null,
            int tradingStatus = 100000001,
            int stateCode = 0,
            Guid? mainOwnerId = null,
            string? mainOwnerName = null,
            bool setNormalizedPhone = true)
        {
            Assert.True(PartnerNameNormalizer.TryNormalize(name, out var normalizedName, out _));
            var entity = new Entity("pl_partner", id)
            {
                ["pl_partnerid"] = id,
                ["pl_name"] = name,
                ["pl_normalizedname"] = normalizedName,
                ["pl_address"] = "東京都秘密区非公開1-2-3",
                ["pl_industry"] = "秘密業種",
                ["pl_tradingstatuscode"] = new OptionSetValue(tradingStatus),
                ["statecode"] = new OptionSetValue(stateCode),
            };
            if (phone != null)
            {
                entity["pl_phone"] = phone;
                if (setNormalizedPhone)
                {
                    var normalizedPhone = PhoneNormalizer.Normalize(phone);
                    if (normalizedPhone != null) entity["pl_normalizedphone"] = normalizedPhone;
                }
            }
            if (mainOwnerId.HasValue)
            {
                entity["pl_mainownerlookup"] = new EntityReference("systemuser", mainOwnerId.Value) { Name = mainOwnerName ?? "主担当" };
            }
            return entity;
        }

        private static List<Entity> GetOperationLogs(FakeOrganizationService service)
            => service.RetrieveMultiple(new QueryExpression("pl_operationlog") { ColumnSet = new ColumnSet(true) })
                .Entities
                .ToList();

        [Fact]
        public void 英語法人格と電話番号ハイフンと全角半角の正規化が機能する()
        {
            Assert.True(PartnerNameNormalizer.TryNormalize("NIKKO SEKKEI CO.,LTD.", out var n1, out _));
            Assert.True(PartnerNameNormalizer.TryNormalize("ＮＩＫＫＯ　ＳＥＫＫＥＩ", out var n2, out _));
            Assert.Equal(n1, n2);

            Assert.Equal("0312345678", PhoneNormalizer.Normalize("０３－１２３４－５６７８"));
            Assert.Null(PhoneNormalizer.Normalize("12345"));
            Assert.Null(PhoneNormalizer.Normalize("   "));
        }

        [Fact]
        public void 閲覧権限のある取引先と会社名または電話番号で完全一致すると可視候補を返す()
        {
            var (userService, systemService) = CreateServices();
            var visibleId = Guid.NewGuid();
            var partner = Partner(visibleId, "株式会社 青空商事", "03-1234-5678", mainOwnerId: CallerId, mainOwnerName: "田中 健一");
            userService.Seed(partner);
            systemService.Seed(partner);

            var json = PartnerDuplicateCheckContract.Execute(
                userService, systemService, CallerId, "青空商事（株）", "０３１２３４５６７８", NowUtc);

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            Assert.False(root.GetProperty("hasHiddenMatch").GetBoolean());
            Assert.Equal(0, root.GetProperty("contactsToRequestAccess").GetArrayLength());
            var visible = root.GetProperty("visibleMatches");
            Assert.Equal(1, visible.GetArrayLength());
            Assert.Equal(visibleId.ToString("D"), visible[0].GetProperty("partnerId").GetString());
            Assert.Equal("株式会社 青空商事", visible[0].GetProperty("partnerName").GetString());
            Assert.Equal(CallerId.ToString("D"), visible[0].GetProperty("mainOwnerId").GetString());
            Assert.Equal("田中 健一", visible[0].GetProperty("mainOwnerName").GetString());
            var reasons = visible[0].GetProperty("reasons").EnumerateArray().Select(e => e.GetString()).ToArray();
            Assert.Equal(new[] { "name", "phone" }, reasons);

            var logs = GetOperationLogs(systemService);
            Assert.Single(logs);
            Assert.Equal(PartnerDuplicateCheckContract.OperationCode, logs[0].GetAttributeValue<string>("pl_operationcode"));
            Assert.Equal(logs[0].Id.ToString("D"), root.GetProperty("checkLogId").GetString());
        }

        [Fact]
        public void U3_閲覧権限外の取引先に一致したときは主担当の氏名とメールだけ返し機密詳細は一切漏らさない()
        {
            var (userService, systemService) = CreateServices();
            var hiddenId = Guid.NewGuid();
            // userService には入れない（閲覧権限外）
            systemService.Seed(Partner(
                hiddenId,
                "極秘プロジェクト株式会社",
                "03-9999-8888",
                mainOwnerId: HiddenOwnerId,
                mainOwnerName: "非公開 主担当"));

            var json = PartnerDuplicateCheckContract.Execute(
                userService, systemService, CallerId, "株式会社極秘プロジェクト", "03-9999-8888", NowUtc);

            // ホワイトリスト外の機密情報がレスポンス文字列のどこにも含まれないことを明示検証
            Assert.DoesNotContain(hiddenId.ToString("D"), json, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("極秘プロジェクト", json);
            Assert.DoesNotContain(HiddenOwnerId.ToString("D"), json, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("東京都秘密区非公開", json);
            Assert.DoesNotContain("03-9999-8888", json);
            Assert.DoesNotContain("秘密業種", json);

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            Assert.Equal(0, root.GetProperty("visibleMatches").GetArrayLength());
            Assert.True(root.GetProperty("hasHiddenMatch").GetBoolean());
            Assert.Equal(new[] { "name", "phone" }, root.GetProperty("hiddenReasons").EnumerateArray().Select(e => e.GetString()).ToArray());

            var contacts = root.GetProperty("contactsToRequestAccess");
            Assert.Equal(1, contacts.GetArrayLength());
            Assert.Equal("非公開 主担当", contacts[0].GetProperty("mainOwnerName").GetString());
            Assert.Equal("hidden-owner@example.invalid", contacts[0].GetProperty("mainOwnerEmail").GetString());

            // 監査ログにも権限外の社名を残さない
            var log = Assert.Single(GetOperationLogs(systemService));
            Assert.DoesNotContain("極秘プロジェクト", log.GetAttributeValue<string>("pl_name"));
            Assert.Contains("hidden=yes", log.GetAttributeValue<string>("pl_name"));
        }

        [Fact]
        public void U3_正規化電話列が未バックフィルの既存行でも電話番号完全一致を検出できる()
        {
            var (userService, systemService) = CreateServices();
            systemService.Seed(Partner(
                Guid.NewGuid(),
                "レガシー会社",
                "06-5555-4444",
                mainOwnerId: HiddenOwnerId,
                setNormalizedPhone: false));

            var json = PartnerDuplicateCheckContract.Execute(
                userService, systemService, CallerId, "別会社名", "0655554444", NowUtc);

            using var doc = JsonDocument.Parse(json);
            Assert.True(doc.RootElement.GetProperty("hasHiddenMatch").GetBoolean());
            Assert.Equal(new[] { "phone" }, doc.RootElement.GetProperty("hiddenReasons").EnumerateArray().Select(e => e.GetString()).ToArray());
        }

        [Fact]
        public void U3_権限外一致で主担当メールが空ならフォールバックとして連絡先空配列を返す()
        {
            var (userService, systemService) = CreateServices();
            var noEmailOwner = Guid.NewGuid();
            systemService.Seed(new Entity("systemuser", noEmailOwner)
            {
                ["fullname"] = "メール未設定",
                ["internalemailaddress"] = "",
                ["isdisabled"] = false,
            });
            systemService.Seed(Partner(Guid.NewGuid(), "メール無し主担当株式会社", mainOwnerId: noEmailOwner));

            var json = PartnerDuplicateCheckContract.Execute(
                userService, systemService, CallerId, "メール無し主担当", null, NowUtc);

            using var doc = JsonDocument.Parse(json);
            Assert.True(doc.RootElement.GetProperty("hasHiddenMatch").GetBoolean());
            Assert.Equal(0, doc.RootElement.GetProperty("contactsToRequestAccess").GetArrayLength());
        }

        [Fact]
        public void 取引終了または非アクティブな取引先は重複照合の対象外にする()
        {
            var (userService, systemService) = CreateServices();
            systemService.Seed(Partner(Guid.NewGuid(), "終了商事株式会社", "03-1111-2222", tradingStatus: 100000003, stateCode: 0, mainOwnerId: HiddenOwnerId));
            systemService.Seed(Partner(Guid.NewGuid(), "非アクティブ株式会社", "03-3333-4444", tradingStatus: 100000001, stateCode: 1, mainOwnerId: HiddenOwnerId));

            var json1 = PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "終了商事", "03-1111-2222", NowUtc);
            var json2 = PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "非アクティブ", "03-3333-4444", NowUtc);

            Assert.False(JsonDocument.Parse(json1).RootElement.GetProperty("hasHiddenMatch").GetBoolean());
            Assert.False(JsonDocument.Parse(json2).RootElement.GetProperty("hasHiddenMatch").GetBoolean());
        }

        [Fact]
        public void PLロールを持たない利用者の照会は拒否する()
        {
            var (userService, systemService) = CreateServices(grantRole: false);

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "テスト株式会社", null, NowUtc));

            Assert.Contains("権限がありません", ex.Message);
            Assert.Empty(GetOperationLogs(systemService));
        }

        [Fact]
        public void 廃止されたPLシステム保守のみを持つ利用者はIsAuthorizedCallerがfalseで拒否される()
        {
            var (userService, systemService) = CreateServices(grantRole: false);
            var retiredRoleId = Guid.NewGuid();
            systemService.Seed(new Entity("role", retiredRoleId) { ["roleid"] = retiredRoleId, ["name"] = "PL システム保守" });
            systemService.Seed(new Entity("systemuserroles", Guid.NewGuid())
            {
                ["roleid"] = retiredRoleId,
                ["systemuserid"] = CallerId,
            });

            Assert.False(PartnerDuplicateCheckContract.IsAuthorizedCaller(systemService, CallerId));
            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "テスト株式会社", null, NowUtc));
            Assert.Contains("権限がありません", ex.Message);
            Assert.Empty(GetOperationLogs(systemService));
        }

        [Fact]
        public void PL利用者をチーム経由で持つ利用者も照会できる()
        {
            // 2026-12-04 決定：ロールは直接でもチーム経由でも同じに扱う。
            var (_, systemService) = CreateServices(grantRole: false);
            var roleId = Guid.NewGuid();
            var teamId = Guid.NewGuid();
            systemService.Seed(new Entity("role", roleId) { ["roleid"] = roleId, ["name"] = "PL 利用者" });
            systemService.Seed(new Entity("teamroles", Guid.NewGuid()) { ["roleid"] = roleId, ["teamid"] = teamId });
            systemService.Seed(new Entity("teammembership", Guid.NewGuid()) { ["teamid"] = teamId, ["systemuserid"] = CallerId });

            Assert.True(PartnerDuplicateCheckContract.IsAuthorizedCaller(systemService, CallerId));
        }

        [Fact]
        public void 短すぎる入力や空入力は列挙対策として拒否する()
        {
            var (userService, systemService) = CreateServices();

            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "A", "12345", NowUtc));
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "株式会社", "", NowUtc));
        }

        [Fact]
        public void 短時間の大量照会はレート制限で拒否しRateLimited監査を残す()
        {
            var (userService, systemService) = CreateServices();
            for (var i = 0; i < PartnerDuplicateCheckContract.RateLimitPerMinute; i++)
            {
                systemService.Seed(new Entity("pl_operationlog", Guid.NewGuid())
                {
                    ["pl_operationcode"] = PartnerDuplicateCheckContract.OperationCode,
                    ["pl_resultcode"] = "Success",
                    ["pl_recordedat"] = NowUtc.AddSeconds(-10),
                    ["pl_initiatinguserlookup"] = new EntityReference("systemuser", CallerId),
                });
            }

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "レート確認株式会社", null, NowUtc));

            Assert.Contains("制限", ex.Message);
            var rateLimitedLogs = GetOperationLogs(systemService)
                .Where(e => e.GetAttributeValue<string>("pl_resultcode") == "RateLimited")
                .ToList();
            Assert.Single(rateLimitedLogs);
        }

        [Fact]
        public void 過去1時間の照会上限を超えた場合もレート制限で拒否する()
        {
            var (userService, systemService) = CreateServices();
            for (var i = 0; i < PartnerDuplicateCheckContract.RateLimitPerHour; i++)
            {
                systemService.Seed(new Entity("pl_operationlog", Guid.NewGuid())
                {
                    ["pl_operationcode"] = PartnerDuplicateCheckContract.OperationCode,
                    ["pl_resultcode"] = "Success",
                    ["pl_recordedat"] = NowUtc.AddMinutes(-10),
                    ["pl_initiatinguserlookup"] = new EntityReference("systemuser", CallerId),
                });
            }

            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "時間制限確認株式会社", null, NowUtc));
        }

        [Fact]
        public void ロール取得に失敗した場合はFailClosedで照会を拒否する()
        {
            var (userService, systemService) = CreateServices();
            systemService.BeforeRetrieveMultiple = query =>
                query.EntityName == "role" ? new InvalidOperationException("ロール読取障害") : null;

            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "障害確認株式会社", null, NowUtc));
        }

        [Fact]
        public void 監査ログ書き込みに失敗した場合はFailClosedで結果を返さない()
        {
            var (userService, systemService) = CreateServices();
            systemService.BeforeCreate = entity =>
                entity.LogicalName == "pl_operationlog"
                    ? new InvalidPluginExecutionException("監査ログ障害")
                    : null;

            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "テスト株式会社", null, NowUtc));
        }

        [Fact]
        public void U4_本人の照合ログID付きで取引先を作成すると重複確認済み登録の監査が記録され他人や偽装IDは拒否する()
        {
            var (userService, systemService) = CreateServices();
            var json = PartnerDuplicateCheckContract.Execute(userService, systemService, CallerId, "新規株式会社", "03-1111-9999", NowUtc);
            var checkLogId = JsonDocument.Parse(json).RootElement.GetProperty("checkLogId").GetString()!;

            // 正常系：PreValidation で入力検証 + 照合ID検証（Stage 10 では書込みせず）、
            // PostOperation のトランザクション内で作成済み partnerId 付きで監査記録が書かれる。
            var partnerId = Guid.NewGuid();
            var target = new Entity("pl_partner", partnerId)
            {
                ["pl_name"] = "新規株式会社",
                ["pl_phone"] = "03-1111-9999",
                ["pl_mainownerlookup"] = new EntityReference("systemuser", CallerId),
                ["pl_registrationkey"] = "dup-override-key-1",
                ["pl_duplicatechecklogid"] = checkLogId,
            };
            PartnerStandardCreateContract.ValidateAndApply(target, CallerId, NowUtc, systemService);

            Assert.Equal("0311119999", target.GetAttributeValue<string>("pl_normalizedphone"));
            Assert.DoesNotContain(
                GetOperationLogs(systemService),
                e => e.GetAttributeValue<string>("pl_operationcode") == PartnerDuplicateCheckContract.OverrideOperationCode);

            PartnerDuplicateCheckContract.ValidateAndRecordOverride(
                systemService, CallerId, partnerId, checkLogId, "dup-override-key-1");

            var overrideLogs = GetOperationLogs(systemService)
                .Where(e => e.GetAttributeValue<string>("pl_operationcode") == PartnerDuplicateCheckContract.OverrideOperationCode)
                .ToList();
            Assert.Single(overrideLogs);
            Assert.Contains(partnerId.ToString("D"), overrideLogs[0].GetAttributeValue<string>("pl_name"));
            Assert.Contains(checkLogId, overrideLogs[0].GetAttributeValue<string>("pl_name"));

            // 拒否1：他人が CallerId の checkLogId を流用
            var stolenTarget = new Entity("pl_partner", Guid.NewGuid())
            {
                ["pl_name"] = "新規株式会社",
                ["pl_mainownerlookup"] = new EntityReference("systemuser", OtherUserId),
                ["pl_registrationkey"] = "dup-override-key-2",
                ["pl_duplicatechecklogid"] = checkLogId,
            };
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerStandardCreateContract.ValidateAndApply(stolenTarget, OtherUserId, NowUtc, systemService));

            // 拒否2：存在しない偽装 checkLogId
            var forgedTarget = new Entity("pl_partner", Guid.NewGuid())
            {
                ["pl_name"] = "新規株式会社",
                ["pl_mainownerlookup"] = new EntityReference("systemuser", CallerId),
                ["pl_registrationkey"] = "dup-override-key-3",
                ["pl_duplicatechecklogid"] = Guid.NewGuid().ToString("D"),
            };
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerStandardCreateContract.ValidateAndApply(forgedTarget, CallerId, NowUtc, systemService));

            // 拒否3：クライアントが pl_normalizedphone を直接指定
            var directPhoneNormTarget = new Entity("pl_partner")
            {
                ["pl_name"] = "新規株式会社",
                ["pl_mainownerlookup"] = new EntityReference("systemuser", CallerId),
                ["pl_registrationkey"] = "dup-override-key-4",
                ["pl_normalizedphone"] = "0311119999",
            };
            var validation = PartnerStandardCreateContract.Validate(directPhoneNormTarget, CallerId, NowUtc);
            Assert.False(validation.IsValid);
            Assert.Equal(PartnerStandardCreateValidationError.ForbiddenAuthorityInput, validation.Error);

            // 拒否4：標準Updateでも pl_normalizedphone や pl_duplicatechecklogid の直接指定は禁止
            Assert.True(PartnerStandardUpdateContract.IsForbiddenAuthorityAttribute("pl_normalizedphone"));
            Assert.True(PartnerStandardUpdateContract.IsForbiddenAuthorityAttribute("pl_duplicatechecklogid"));
        }
    }
}
