using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    public sealed class ContactDeletionTests
    {
        private static readonly Guid CreatorUserId = Guid.Parse("11111111-1111-4111-8111-111111111111");
        private static readonly Guid OtherUserId = Guid.Parse("22222222-2222-4222-8222-222222222222");
        private static readonly Guid AdminUserId = Guid.Parse("33333333-3333-4333-8333-333333333333");
        private static readonly DateTime NowUtc = new(2026, 11, 29, 1, 0, 0, DateTimeKind.Utc);

        private static FakeOrganizationService CreateService(bool seedAdminRole = true)
        {
            var service = new FakeOrganizationService();
            if (seedAdminRole)
            {
                var roleId = Guid.NewGuid();
                service.Seed(new Entity("role", roleId) { ["roleid"] = roleId, ["name"] = "PL システム管理" });
                service.Seed(new Entity("systemuserroles", Guid.NewGuid())
                {
                    ["roleid"] = roleId,
                    ["systemuserid"] = AdminUserId,
                });
            }
            return service;
        }

        private static List<Entity> GetOperationLogs(FakeOrganizationService service)
            => service.RetrieveMultiple(new QueryExpression("pl_operationlog") { ColumnSet = new ColumnSet(true) })
                .Entities
                .ToList();

        private static Entity ActiveContact(Guid contactId, int statusCode = ContactDeletionContract.ActiveContactStatus)
            => new("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(statusCode),
                ["statecode"] = new OptionSetValue(0),
                ["statuscode"] = new OptionSetValue(1),
                ["createdby"] = new EntityReference("systemuser", CreatorUserId),
            };

        private static Entity DeletedContact(Guid contactId)
            => new("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.DeletedContactStatus),
                ["statecode"] = new OptionSetValue(1),
                ["statuscode"] = new OptionSetValue(2),
                ["createdby"] = new EntityReference("systemuser", CreatorUserId),
            };

        private static Entity ValidDeleteTarget(Guid contactId, string reason = "誤って二重登録したため")
            => new("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.DeletedContactStatus),
                ["statecode"] = new OptionSetValue(1),
                ["statuscode"] = new OptionSetValue(2),
                ["pl_deletedreason"] = reason,
            };

        private static Entity ValidRestoreTarget(Guid contactId)
            => new("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.ActiveContactStatus),
                ["statecode"] = new OptionSetValue(0),
                ["statuscode"] = new OptionSetValue(1),
            };

        [Fact]
        public void 登録本人は理由付きで在籍担当者を削除できサーバー由来列と監査が記録される()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidDeleteTarget(contactId, "  誤登録の取り消し  ");

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                target, ActiveContact(contactId), CreatorUserId, NowUtc, service);

            Assert.Equal("誤登録の取り消し", target.GetAttributeValue<string>("pl_deletedreason"));
            Assert.Equal(NowUtc, target.GetAttributeValue<DateTime>("pl_deletedat"));
            Assert.Equal(CreatorUserId, target.GetAttributeValue<EntityReference>("pl_deletedbylookup")?.Id);

            var logs = GetOperationLogs(service).ToList();
            Assert.Single(logs);
            Assert.Equal(ContactDeletionContract.DeleteOperationCode, logs[0].GetAttributeValue<string>("pl_operationcode"));
            Assert.Equal("Success", logs[0].GetAttributeValue<string>("pl_resultcode"));
            Assert.Equal(CreatorUserId, logs[0].GetAttributeValue<EntityReference>("pl_initiatinguserlookup")?.Id);
            Assert.Contains("誤登録の取り消し", logs[0].GetAttributeValue<string>("pl_name"));
        }

        [Fact]
        public void システム管理者は他人が登録した担当者でも削除できる()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidDeleteTarget(contactId);

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                target, ActiveContact(contactId, ContactDeletionContract.OnLeaveContactStatus), AdminUserId, NowUtc, service);

            Assert.Equal(AdminUserId, target.GetAttributeValue<EntityReference>("pl_deletedbylookup")?.Id);
            Assert.Single(GetOperationLogs(service));
        }

        [Fact]
        public void 登録本人でも管理者でもない一般利用者の削除は拒否する()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidDeleteTarget(contactId);

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    target, ActiveContact(contactId), OtherUserId, NowUtc, service));

            Assert.Contains("登録した本人またはシステム管理者", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("   ")]
        public void 削除理由が空なら登録本人でも拒否する(string? reason)
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidDeleteTarget(contactId);
            if (reason == null) target.Attributes.Remove("pl_deletedreason");
            else target["pl_deletedreason"] = reason;

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    target, ActiveContact(contactId), CreatorUserId, NowUtc, service));

            Assert.Contains("削除理由", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 削除理由が500文字を超えたら拒否する()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidDeleteTarget(contactId, new string('あ', 501));

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    target, ActiveContact(contactId), CreatorUserId, NowUtc, service));

            Assert.Contains("500文字以内", ex.Message);
        }

        [Theory]
        [InlineData("下書き")]
        [InlineData("提出中")]
        [InlineData("差戻し")]
        public void 進行中の承認申請の対象になっている担当者は削除できない(string requestStatus)
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var requestId = Guid.NewGuid();
            service.Seed(new Entity("pl_request", requestId)
            {
                ["statecode"] = new OptionSetValue(0),
                ["pl_requeststatuscode"] = requestStatus,
            });
            service.Seed(new Entity("pl_submissionversion", Guid.NewGuid())
            {
                ["statecode"] = new OptionSetValue(0),
                ["pl_requestlookup"] = new EntityReference("pl_request", requestId),
                ["pl_changesetjson"] = $"{{\"schemaVersion\":1,\"target\":{{\"entity\":\"pl_contact\",\"id\":\"{contactId:D}\"}},\"changes\":[]}}",
            });

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidDeleteTarget(contactId), ActiveContact(contactId), AdminUserId, NowUtc, service));

            Assert.Contains("進行中の承認申請", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 完了済みの申請しか無い担当者は削除できる()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var requestId = Guid.NewGuid();
            service.Seed(new Entity("pl_request", requestId)
            {
                ["statecode"] = new OptionSetValue(0),
                ["pl_requeststatuscode"] = "反映済み",
            });
            service.Seed(new Entity("pl_submissionversion", Guid.NewGuid())
            {
                ["statecode"] = new OptionSetValue(0),
                ["pl_requestlookup"] = new EntityReference("pl_request", requestId),
                ["pl_changesetjson"] = $"{{\"schemaVersion\":1,\"target\":{{\"entity\":\"pl_contact\",\"id\":\"{contactId:D}\"}},\"changes\":[]}}",
            });

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                ValidDeleteTarget(contactId), ActiveContact(contactId), CreatorUserId, NowUtc, service);

            Assert.Single(GetOperationLogs(service));
        }

        [Fact]
        public void 退職済みや既に削除済みの担当者は削除できない()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var retired = new Entity("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.RetiredContactStatus),
                ["statecode"] = new OptionSetValue(1),
                ["statuscode"] = new OptionSetValue(2),
                ["createdby"] = new EntityReference("systemuser", CreatorUserId),
            };

            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidDeleteTarget(contactId), retired, AdminUserId, NowUtc, service));

            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidDeleteTarget(contactId), DeletedContact(contactId), AdminUserId, NowUtc, service));
        }

        [Fact]
        public void 削除時の状態不整合や他列混在や削除日時偽装は拒否する()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();

            var missingState = new Entity("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.DeletedContactStatus),
                ["pl_deletedreason"] = "理由",
            };
            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    missingState, ActiveContact(contactId), CreatorUserId, NowUtc, service));

            var mixedEdit = ValidDeleteTarget(contactId);
            mixedEdit["pl_name"] = "改ざん";
            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    mixedEdit, ActiveContact(contactId), CreatorUserId, NowUtc, service));

            var forgedDeletedAt = ValidDeleteTarget(contactId);
            forgedDeletedAt["pl_deletedat"] = NowUtc.AddDays(-10);
            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    forgedDeletedAt, ActiveContact(contactId), CreatorUserId, NowUtc, service));
        }

        [Fact]
        public void システム管理者は削除済み担当者を復元でき削除列クリアと監査記録が行われる()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var target = ValidRestoreTarget(contactId);

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                target, DeletedContact(contactId), AdminUserId, NowUtc, service);

            Assert.Null(target["pl_deletedreason"]);
            Assert.Null(target["pl_deletedat"]);
            Assert.Null(target["pl_deletedbylookup"]);
            var logs = GetOperationLogs(service).ToList();
            Assert.Single(logs);
            Assert.Equal(ContactDeletionContract.RestoreOperationCode, logs[0].GetAttributeValue<string>("pl_operationcode"));
            Assert.Equal(AdminUserId, logs[0].GetAttributeValue<EntityReference>("pl_initiatinguserlookup")?.Id);
        }

        [Theory]
        [InlineData("11111111-1111-4111-8111-111111111111")] // 登録本人（非管理者）
        [InlineData("22222222-2222-4222-8222-222222222222")] // 他人
        public void 管理者以外は登録本人であっても削除済み担当者を復元できない(string actorGuid)
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidRestoreTarget(contactId), DeletedContact(contactId), Guid.Parse(actorGuid), NowUtc, service));

            Assert.Contains("システム管理者のみ", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        // ---- 退職した担当者を在籍に戻す（復職、PL-036改訂 2026-11-29。管理者のみ） ----

        private static readonly Guid PartnerId = Guid.Parse("44444444-4444-4444-8444-444444444444");

        private static Entity RetiredContact(Guid contactId)
            => new("pl_contact", contactId)
            {
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.RetiredContactStatus),
                ["statecode"] = new OptionSetValue(1),
                ["statuscode"] = new OptionSetValue(2),
                ["createdby"] = new EntityReference("systemuser", CreatorUserId),
                ["pl_partnerlookup"] = new EntityReference("pl_partner", PartnerId),
            };

        private static void SeedPartner(FakeOrganizationService service, int tradingStatus = 100000001, int state = 0)
            => service.Seed(new Entity("pl_partner", PartnerId)
            {
                ["pl_tradingstatuscode"] = new OptionSetValue(tradingStatus),
                ["statecode"] = new OptionSetValue(state),
            });

        [Fact]
        public void システム管理者は退職した担当者を在籍に戻せて監査が1件記録される()
        {
            var service = CreateService();
            SeedPartner(service);
            var contactId = Guid.NewGuid();
            var target = ValidRestoreTarget(contactId);

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                target, RetiredContact(contactId), AdminUserId, NowUtc, service);

            var logs = GetOperationLogs(service);
            Assert.Single(logs);
            Assert.Equal(ContactDeletionContract.ReinstateOperationCode, logs[0].GetAttributeValue<string>("pl_operationcode"));
            Assert.Equal(AdminUserId, logs[0].GetAttributeValue<EntityReference>("pl_initiatinguserlookup")?.Id);
            // 削除記録の列には触れない（退職は削除とは別）
            Assert.False(target.Attributes.Contains("pl_deletedreason"));
        }

        [Theory]
        [InlineData("11111111-1111-4111-8111-111111111111")] // 登録本人（非管理者）
        [InlineData("22222222-2222-4222-8222-222222222222")] // 他人
        public void 管理者以外は退職した担当者を在籍に戻せない(string actorGuid)
        {
            var service = CreateService();
            SeedPartner(service);
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidRestoreTarget(contactId), RetiredContact(contactId), Guid.Parse(actorGuid), NowUtc, service));

            Assert.Contains("システム管理者のみ", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Theory]
        [InlineData(100000003, 0)] // 取引終了
        [InlineData(100000001, 1)] // 非アクティブ
        public void 所属の取引先が終了または無効なら管理者でも在籍に戻せない(int tradingStatus, int state)
        {
            var service = CreateService();
            SeedPartner(service, tradingStatus, state);
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidRestoreTarget(contactId), RetiredContact(contactId), AdminUserId, NowUtc, service));

            Assert.Contains("取引先", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 所属の取引先を読めないときは在籍に戻さない()
        {
            var service = CreateService();
            SeedPartner(service);
            service.BeforeRetrieve = (entityName, _) => entityName == "pl_partner" ? new InvalidOperationException("読取障害") : null;
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidRestoreTarget(contactId), RetiredContact(contactId), AdminUserId, NowUtc, service));
            Assert.Contains("取引終了または無効", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 所属の取引先が無いか見つからないときも在籍に戻さない()
        {
            var service = CreateService(); // 取引先を用意しない
            var contactId = Guid.NewGuid();
            var noPartnerRow = RetiredContact(contactId);

            var missing = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(ValidRestoreTarget(contactId), noPartnerRow, AdminUserId, NowUtc, service));
            Assert.Contains("取引終了または無効", missing.Message);

            noPartnerRow.Attributes.Remove("pl_partnerlookup");
            var noLookup = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(ValidRestoreTarget(contactId), noPartnerRow, AdminUserId, NowUtc, service));
            Assert.Contains("取引終了または無効", noLookup.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 在籍に戻すときに他の列や休職や不一致の状態を指定したら拒否する()
        {
            var service = CreateService();
            SeedPartner(service);
            var contactId = Guid.NewGuid();

            var withName = ValidRestoreTarget(contactId);
            withName["pl_name"] = "同時に書き換え";
            var toLeave = ValidRestoreTarget(contactId);
            toLeave["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.OnLeaveContactStatus);
            var statusOnly = new Entity("pl_contact", contactId) { ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.ActiveContactStatus) };
            var stateOnly = new Entity("pl_contact", contactId) { ["statecode"] = new OptionSetValue(0), ["statuscode"] = new OptionSetValue(1) };

            var withNameError = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(withName, RetiredContact(contactId), AdminUserId, NowUtc, service));
            Assert.Contains("ほかの項目を同時に変更できません", withNameError.Message);

            // 休職・在籍状態だけ・有効状態だけは、在籍・statecode(0)・statuscode(1)の組合せ違いとして拒否する
            foreach (var target in new[] { toLeave, statusOnly, stateOnly })
            {
                var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                    ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                        target, RetiredContact(contactId), AdminUserId, NowUtc, service));
                Assert.Contains("再有効化するには", error.Message);
            }
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 在籍に戻す監査の記録に失敗したら例外にして更新を通さない()
        {
            var service = CreateService();
            SeedPartner(service);
            service.BeforeCreate = entity => entity.LogicalName == "pl_operationlog" ? new InvalidPluginExecutionException("監査ログ書込障害") : null;
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidRestoreTarget(contactId), RetiredContact(contactId), AdminUserId, NowUtc, service));
            Assert.Contains("監査ログ書込障害", ex.Message);
        }

        [Fact]
        public void 退職した担当者の通常項目の編集は従来どおり通り在籍には戻らない()
        {
            var service = CreateService();
            SeedPartner(service);
            var contactId = Guid.NewGuid();
            var edit = new Entity("pl_contact", contactId) { ["pl_departmentrole"] = "元 営業部" };

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(edit, RetiredContact(contactId), CreatorUserId, NowUtc, service);

            Assert.False(edit.Attributes.Contains("statecode"));
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void 削除済み担当者の通常項目編集は拒否する()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var edit = new Entity("pl_contact", contactId) { ["pl_name"] = "書き換え" };

            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    edit, DeletedContact(contactId), AdminUserId, NowUtc, service));
        }

        [Fact]
        public void 新規作成時に削除済み状態や削除記録列を指定すると拒否する()
        {
            var withDeletedStatus = new Entity("pl_contact")
            {
                ["pl_name"] = "新規",
                ["pl_partnerlookup"] = new EntityReference("pl_partner", Guid.NewGuid()),
                ["pl_statuscode"] = new OptionSetValue(ContactDeletionContract.DeletedContactStatus),
                ["pl_registrationkey"] = "key-1",
            };
            var statusResult = ContactStandardCreateContract.Validate(withDeletedStatus, CreatorUserId, NowUtc);
            Assert.False(statusResult.IsValid);
            Assert.Equal(ContactStandardCreateValidationError.StatusInvalid, statusResult.Error);

            var withDeletedReason = new Entity("pl_contact")
            {
                ["pl_name"] = "新規",
                ["pl_partnerlookup"] = new EntityReference("pl_partner", Guid.NewGuid()),
                ["pl_registrationkey"] = "key-2",
                ["pl_deletedreason"] = "偽装",
            };
            var reasonResult = ContactStandardCreateContract.Validate(withDeletedReason, CreatorUserId, NowUtc);
            Assert.False(reasonResult.IsValid);
            Assert.Equal(ContactStandardCreateValidationError.ForbiddenAuthorityInput, reasonResult.Error);
        }

        [Fact]
        public void 進行中申請の確認に失敗した場合はFailClosedで削除を拒否する()
        {
            var service = CreateService();
            service.BeforeRetrieveMultiple = query =>
                query.EntityName == StandardApprovalCrudContract.RequestEntityName
                    ? new InvalidOperationException("一時的な読取障害")
                    : null;
            var contactId = Guid.NewGuid();

            var ex = Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidDeleteTarget(contactId), ActiveContact(contactId), AdminUserId, NowUtc, service));

            Assert.Contains("進行中の承認申請", ex.Message);
            Assert.Empty(GetOperationLogs(service));
        }

        [Fact]
        public void Stage20でDataverseが付与するmodified列を含む削除と復元を許可する()
        {
            var service = CreateService();
            var contactId = Guid.NewGuid();
            var deleteTarget = ValidDeleteTarget(contactId);
            deleteTarget["modifiedon"] = NowUtc;
            deleteTarget["modifiedby"] = new EntityReference("systemuser", CreatorUserId);

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                deleteTarget, ActiveContact(contactId), CreatorUserId, NowUtc, service);

            var restoreTarget = ValidRestoreTarget(contactId);
            restoreTarget["modifiedon"] = NowUtc;
            restoreTarget["modifiedby"] = new EntityReference("systemuser", AdminUserId);

            ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                restoreTarget, DeletedContact(contactId), AdminUserId, NowUtc, service);

            Assert.Equal(2, GetOperationLogs(service).Count);
        }

        [Fact]
        public void 監査ログの書き込みに失敗した場合は例外を返して削除を中断する()
        {
            var service = CreateService();
            service.BeforeCreate = entity =>
                entity.LogicalName == "pl_operationlog"
                    ? new InvalidPluginExecutionException("監査ログ書込障害")
                    : null;
            var contactId = Guid.NewGuid();

            Assert.Throws<InvalidPluginExecutionException>(() =>
                ContactStandardUpdateGuardPlugin.ValidateAndProcess(
                    ValidDeleteTarget(contactId), ActiveContact(contactId), CreatorUserId, NowUtc, service));
        }
    }
}
