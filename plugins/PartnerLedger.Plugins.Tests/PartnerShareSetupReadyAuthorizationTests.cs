using System;
using System.Reflection;
using Microsoft.Xrm.Sdk;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    /// <summary>
    /// 2026-12-04（3-B）：承認者はロールで全件を読むので、「設定完了」への遷移に承認者Teamの保護行・直接共有を求めない。
    /// 初期設定中から一度だけ、同期トランザクションの中で、状態の列だけを変える更新を許す。
    /// </summary>
    public sealed class PartnerShareSetupReadyAuthorizationTests
    {
        private static readonly Guid PartnerId = Guid.Parse("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");

        [Fact]
        public void 保護行が無くても初期設定中からの同期内部更新を許可する()
        {
            PartnerShareSetupReadyAuthorization.Validate(Context(), InitialService(), Target());
        }

        [Fact]
        public void 直接Updateも初期設定中からなら許可する()
        {
            PartnerShareSetupReadyAuthorization.Validate(Context(depth: 1), InitialService(), Target());
        }

        [Fact]
        public void トランザクション外は拒否する()
        {
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerShareSetupReadyAuthorization.Validate(Context(inTransaction: false), InitialService(), Target()));
        }

        [Fact]
        public void Ready後の再送は拒否する()
        {
            var service = InitialService();
            service.Update(new Entity("pl_partner", PartnerId)
            {
                [PartnerStandardCreateContract.ShareSetupStatusAttribute] =
                    new OptionSetValue(PartnerStandardCreateContract.ReadyShareSetupStatusCode),
            });
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerShareSetupReadyAuthorization.Validate(Context(), service, Target()));
        }

        [Fact]
        public void 状態と業務列の同時変更は拒否する()
        {
            var target = Target();
            target[PartnerStandardCreateContract.NameAttribute] = "forged";
            Assert.Throws<InvalidPluginExecutionException>(() =>
                PartnerShareSetupReadyAuthorization.Validate(Context(), InitialService(), target));
        }

        private static FakeOrganizationService InitialService()
        {
            var service = new FakeOrganizationService();
            service.Seed(new Entity("pl_partner", PartnerId)
            {
                [PartnerStandardCreateContract.ShareSetupStatusAttribute] =
                    new OptionSetValue(PartnerStandardCreateContract.InitialShareSetupStatusCode),
            });
            return service;
        }

        private static Entity Target() => new Entity("pl_partner", PartnerId)
        {
            [PartnerStandardCreateContract.ShareSetupStatusAttribute] =
                new OptionSetValue(PartnerStandardCreateContract.ReadyShareSetupStatusCode),
        };

        private static IPluginExecutionContext Context(int depth = 2, bool inTransaction = true)
        {
            var context = DispatchProxy.Create<IPluginExecutionContext,
                PartnerShareSetupStatusGuardTests.PropertyProxy>();
            var values = ((PartnerShareSetupStatusGuardTests.PropertyProxy)context).Values;
            values[nameof(IPluginExecutionContext.PrimaryEntityName)] = "pl_partner";
            values[nameof(IPluginExecutionContext.Depth)] = depth;
            values[nameof(IPluginExecutionContext.IsInTransaction)] = inTransaction;
            return context;
        }
    }
}
