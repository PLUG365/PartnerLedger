using System;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    public sealed class PartnerShareSettingAuthorizationResolverTests
    {
        private static readonly Guid PartnerId = Guid.Parse("11111111-1111-1111-1111-111111111111");
        private static readonly Guid UserId = Guid.Parse("22222222-2222-2222-2222-222222222222");
        private static readonly Guid TeamId = Guid.Parse("33333333-3333-3333-3333-333333333333");
        private static readonly Guid RoleId = Guid.Parse("55555555-5555-5555-5555-555555555555");

        // 2026-12-05 決定：どの取引先でも共有を管理できる例外は、管理者（PL システム管理／システム管理者）へ移管。
        [Fact]
        public void Write権限はWriteとして解決しPLシステム管理を持つ人を共有管理例外とする()
        {
            var initiating = new FakeOrganizationService
            {
                RetrievedPrincipalAccessRights = AccessRights.ReadAccess | AccessRights.WriteAccess,
            };
            var execution = new FakeOrganizationService();
            execution.Seed(new Entity("role", RoleId) { ["roleid"] = RoleId, ["name"] = "PL システム管理" });
            execution.Seed(new Entity("teamroles", Guid.NewGuid()) { ["roleid"] = RoleId, ["teamid"] = TeamId });
            execution.Seed(new Entity("teammembership")
            {
                ["teamid"] = TeamId,
                ["systemuserid"] = UserId,
            });

            var caller = PartnerShareSettingAuthorizationResolver.Resolve(
                initiating,
                execution,
                UserId,
                PartnerId);

            Assert.True(caller.IsApprover);
            Assert.Equal(PartnerShareAccessLevel.Write, caller.EffectiveAccess);
            // 管理者のときは、自分のチームへの付与を止めるために所属チームも解決する。
            Assert.Equal(new[] { TeamId }, caller.TeamIds);
            var request = Assert.IsType<RetrievePrincipalAccessRequest>(initiating.ExecutedRequests[0]);
            Assert.Equal(PartnerId, request.Target.Id);
            Assert.Equal(UserId, request.Principal.Id);
        }

        [Fact]
        public void PL承認だけでは共有管理の例外にならずReadだけを返す()
        {
            var initiating = new FakeOrganizationService
            {
                RetrievedPrincipalAccessRights = AccessRights.ReadAccess,
            };
            var execution = new FakeOrganizationService();
            execution.Seed(new Entity("role", RoleId) { ["roleid"] = RoleId, ["name"] = "PL 承認" });
            execution.Seed(new Entity("systemuserroles", Guid.NewGuid()) { ["roleid"] = RoleId, ["systemuserid"] = UserId });

            var caller = PartnerShareSettingAuthorizationResolver.Resolve(
                initiating,
                execution,
                UserId,
                PartnerId);

            Assert.False(caller.IsApprover);
            Assert.Equal(PartnerShareAccessLevel.Read, caller.EffectiveAccess);
        }

        [Fact]
        public void 読取り権限も無い場合はEffectiveAccessを返さない()
        {
            Assert.Null(PartnerShareSettingAuthorizationResolver.ToEffectiveAccess(AccessRights.None));
            Assert.Null(PartnerShareSettingAuthorizationResolver.ToEffectiveAccess(AccessRights.AppendAccess));
        }
    }
}
