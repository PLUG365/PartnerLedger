using System;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    /// <summary>
    /// 2026-12-04 決定：3つのロールは、ユーザーへ直接付けてもチーム経由でも同じに扱う。
    /// 承認者＝PL 承認を持つ人、管理者＝PL システム管理（または環境のシステム管理者）を持つ人。
    /// </summary>
    public sealed class PartnerLedgerRoleMembershipTests
    {
        private static readonly Guid UserId = Guid.Parse("22222222-2222-2222-2222-222222222222");
        private static readonly Guid OtherUserId = Guid.Parse("44444444-4444-4444-4444-444444444444");
        private static readonly Guid TeamId = Guid.Parse("33333333-3333-3333-3333-333333333333");
        private static readonly Guid PartnerId = Guid.Parse("11111111-1111-1111-1111-111111111111");

        private static Guid SeedRole(FakeOrganizationService service, string name)
        {
            var roleId = Guid.NewGuid();
            service.Seed(new Entity("role", roleId) { ["roleid"] = roleId, ["name"] = name });
            return roleId;
        }

        private static void AssignToUser(FakeOrganizationService service, Guid roleId, Guid userId)
            => service.Seed(new Entity("systemuserroles", Guid.NewGuid()) { ["roleid"] = roleId, ["systemuserid"] = userId });

        private static void AssignToTeam(FakeOrganizationService service, Guid roleId, Guid teamId)
            => service.Seed(new Entity("teamroles", Guid.NewGuid()) { ["roleid"] = roleId, ["teamid"] = teamId });

        private static void AddMember(FakeOrganizationService service, Guid teamId, Guid userId)
            => service.Seed(new Entity("teammembership", Guid.NewGuid()) { ["teamid"] = teamId, ["systemuserid"] = userId });

        [Fact]
        public void PL承認をユーザーへ直接持つ人は承認者()
        {
            var service = new FakeOrganizationService();
            AssignToUser(service, SeedRole(service, "PL 承認"), UserId);

            Assert.True(PartnerLedgerRoleMembership.IsApprover(service, UserId));
        }

        [Fact]
        public void PL承認をチーム経由で持つ人は承認者()
        {
            var service = new FakeOrganizationService();
            AssignToTeam(service, SeedRole(service, "PL 承認"), TeamId);
            AddMember(service, TeamId, UserId);

            Assert.True(PartnerLedgerRoleMembership.IsApprover(service, UserId));
        }

        [Fact]
        public void 部署ごとのロールの写しも名前で判定する()
        {
            var service = new FakeOrganizationService();
            SeedRole(service, "PL 承認");
            AssignToTeam(service, SeedRole(service, "PL 承認"), TeamId);
            AddMember(service, TeamId, UserId);

            Assert.True(PartnerLedgerRoleMembership.IsApprover(service, UserId));
        }

        [Fact]
        public void PL承認を持たない人や別のチームのメンバーは承認者ではない()
        {
            var service = new FakeOrganizationService();
            var approver = SeedRole(service, "PL 承認");
            AssignToUser(service, approver, OtherUserId);
            AssignToTeam(service, approver, TeamId);
            AddMember(service, TeamId, OtherUserId);
            AssignToUser(service, SeedRole(service, "PL 利用者"), UserId);

            Assert.False(PartnerLedgerRoleMembership.IsApprover(service, UserId));
        }

        [Fact]
        public void ロールを読めないときは承認者ではない側に倒す()
        {
            var service = new FakeOrganizationService
            {
                BeforeRetrieveMultiple = _ => new InvalidOperationException("read failed"),
            };

            Assert.False(PartnerLedgerRoleMembership.IsApprover(service, UserId));
        }

        [Fact]
        public void PLシステム管理をチーム経由で持つ人は管理者()
        {
            var service = new FakeOrganizationService();
            AssignToTeam(service, SeedRole(service, "PL システム管理"), TeamId);
            AddMember(service, TeamId, UserId);

            Assert.True(ApprovalCancellationService.IsAdministrator(service, UserId));
        }

        [Fact]
        public void システム管理者をチーム経由で持つ人も管理者()
        {
            var service = new FakeOrganizationService();
            AssignToTeam(service, SeedRole(service, "System Administrator"), TeamId);
            AddMember(service, TeamId, UserId);

            Assert.True(ApprovalCancellationService.IsAdministrator(service, UserId));
        }

        [Fact]
        public void PL承認だけをチーム経由で持つ人は管理者ではない()
        {
            var service = new FakeOrganizationService();
            AssignToTeam(service, SeedRole(service, "PL 承認"), TeamId);
            AddMember(service, TeamId, UserId);

            Assert.False(ApprovalCancellationService.IsAdministrator(service, UserId));
        }

        [Fact]
        public void 共有設定の承認者判定はPL承認を直接持つ人に効く()
        {
            var execution = new FakeOrganizationService();
            AssignToUser(execution, SeedRole(execution, "PL 承認"), UserId);
            var initiating = new FakeOrganizationService { RetrievedPrincipalAccessRights = AccessRights.ReadAccess };

            var caller = PartnerShareSettingAuthorizationResolver.Resolve(initiating, execution, UserId, PartnerId);

            Assert.True(caller.IsApprover);
            Assert.Equal(PartnerShareAccessLevel.Read, caller.EffectiveAccess);
        }

        [Fact]
        public void 共有設定の承認者判定はPL承認の無いチームのメンバーには効かない()
        {
            var execution = new FakeOrganizationService();
            AddMember(execution, TeamId, UserId);
            var initiating = new FakeOrganizationService { RetrievedPrincipalAccessRights = AccessRights.ReadAccess };

            var caller = PartnerShareSettingAuthorizationResolver.Resolve(initiating, execution, UserId, PartnerId);

            Assert.False(caller.IsApprover);
        }
    }
}
