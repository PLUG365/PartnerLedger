using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    public sealed class BulletinPostAppendOnlyGuardPluginTests
    {
        private static readonly Guid PostId = Guid.Parse("11111111-1111-4111-8111-111111111111");
        private static readonly Guid PartnerId = Guid.Parse("22222222-2222-4222-8222-222222222222");
        private static readonly Guid AuthorId = Guid.Parse("33333333-3333-4333-8333-333333333333");
        private static readonly Guid OtherUserId = Guid.Parse("44444444-4444-4444-8444-444444444444");
        private static readonly Guid AdminId = Guid.Parse("55555555-5555-4555-8555-555555555555");

        private static FakeOrganizationService SeedActivePost(int partnerTradingStatus = 100000001, int postState = 0)
        {
            var service = new FakeOrganizationService();
            service.Seed(new Entity("pl_partner", PartnerId)
            {
                ["statecode"] = new OptionSetValue(0),
                ["pl_tradingstatuscode"] = new OptionSetValue(partnerTradingStatus),
            });
            service.Seed(new Entity("pl_bulletinpost", PostId)
            {
                ["statecode"] = new OptionSetValue(postState),
                ["createdby"] = new EntityReference("systemuser", AuthorId),
                ["pl_partnerlookup"] = new EntityReference("pl_partner", PartnerId),
            });
            var adminRoleId = Guid.NewGuid();
            service.Seed(new Entity("role", adminRoleId) { ["roleid"] = adminRoleId, ["name"] = "PL システム管理" });
            service.Seed(new Entity("systemuserroles", Guid.NewGuid()) { ["roleid"] = adminRoleId, ["systemuserid"] = AdminId });
            return service;
        }

        private static Entity LogicalDeleteTarget()
            => new Entity("pl_bulletinpost", PostId)
            {
                ["statecode"] = new OptionSetValue(1),
                ["statuscode"] = new OptionSetValue(2),
            };

        [Fact]
        public void 物理Deleteは常に拒否する()
        {
            var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                BulletinPostAppendOnlyGuardPlugin.RejectMutation("Delete"));
            Assert.Contains("物理削除は許可されていません", error.Message);
        }

        [Fact]
        public void 本文の編集を含むUpdateは拒否する()
        {
            var service = SeedActivePost();
            var target = LogicalDeleteTarget();
            target["pl_body"] = "書き換え";

            var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(target, AuthorId, service));
            Assert.Contains("本文や属性は編集できません", error.Message);
        }

        [Fact]
        public void 再有効化Updateは拒否する()
        {
            var service = SeedActivePost(postState: 1);
            var target = new Entity("pl_bulletinpost", PostId)
            {
                ["statecode"] = new OptionSetValue(0),
                ["statuscode"] = new OptionSetValue(1),
            };

            var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(target, AdminId, service));
            Assert.Contains("論理削除", error.Message);
        }

        [Fact]
        public void 投稿者本人による論理削除を許可し監査を記録する()
        {
            var service = SeedActivePost();

            BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(LogicalDeleteTarget(), AuthorId, service);

            var logs = service.RetrieveMultiple(new Microsoft.Xrm.Sdk.Query.QueryExpression("pl_operationlog")).Entities;
            Assert.Single(logs);
        }

        [Fact]
        public void システム管理者による他人の投稿の論理削除を許可する()
        {
            var service = SeedActivePost();

            BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(LogicalDeleteTarget(), AdminId, service);

            var logs = service.RetrieveMultiple(new Microsoft.Xrm.Sdk.Query.QueryExpression("pl_operationlog")).Entities;
            Assert.Single(logs);
        }

        [Fact]
        public void 他人の一般利用者による論理削除は拒否する()
        {
            var service = SeedActivePost();

            var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(LogicalDeleteTarget(), OtherUserId, service));
            Assert.Contains("投稿した本人またはシステム管理者のみ", error.Message);
        }

        [Fact]
        public void 取引終了した取引先の投稿は削除できない()
        {
            var service = SeedActivePost(partnerTradingStatus: PartnerStandardUpdateContract.EndedTradingStatusCode);

            var error = Assert.Throws<InvalidPluginExecutionException>(() =>
                BulletinPostAppendOnlyGuardPlugin.ValidateAndAuditLogicalDelete(LogicalDeleteTarget(), AuthorId, service));
            Assert.Contains("取引終了または無効", error.Message);
        }
    }
}
