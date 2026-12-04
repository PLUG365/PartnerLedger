using System;
using System.IO;
using System.Linq;
using System.Xml.Linq;
using Microsoft.Crm.Sdk.Messages;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    /// <summary>
    /// 新規取引先の初期共有を、登録と同時に完了する（2026-09-28ユーザー決定）。
    /// 2026-12-04（3-B）：承認者はロールで全件を読むので、承認チームへの保護された共有は作らない。
    /// 主担当が登録者と別なら主担当の行を作って編集を共有し、共有設定状態を「設定完了」にする。
    /// </summary>
    public class PartnerAccessBootstrapPluginTests
    {
        private const string BypassParameterName = "BypassBusinessLogicExecutionStepIds";
        private const string ProjectionCreatePreStepId = "5df0f894-15b0-f111-aaac-e4fb1eff79c7";
        private const string ProjectionCreatePostStepId = "a3fd50d3-20b0-f111-aaac-e4fb1eff79c7";

        private static readonly Guid PartnerId = Guid.Parse("10000000-0000-0000-0000-000000000001");
        private static readonly Guid RegistrantId = Guid.Parse("20000000-0000-0000-0000-000000000002");
        private static readonly Guid MainOwnerId = Guid.Parse("30000000-0000-0000-0000-000000000003");

        [Fact]
        public void 主担当の行を作ってから共有し_最後に設定完了にする_承認チームには何も作らない()
        {
            var service = SeededService();
            var executedBeforeStatusUpdate = -1;
            service.BeforeUpdate = entity =>
            {
                if (entity.LogicalName == "pl_partner") executedBeforeStatusUpdate = Writes(service).Count;
            };

            Complete(service, MainOwnerId);

            var kinds = Writes(service).Select(Describe).ToList();
            Assert.Equal(new[] { "Create:User", "Grant:systemuser" }, kinds);
            Assert.Equal(2, executedBeforeStatusUpdate);
            Assert.Equal(
                PartnerStandardCreateContract.ReadyShareSetupStatusCode,
                service.Retrieve("pl_partner", PartnerId, new Microsoft.Xrm.Sdk.Query.ColumnSet(true))
                    .GetAttributeValue<OptionSetValue>(PartnerStandardCreateContract.ShareSetupStatusAttribute)!.Value);
            Assert.DoesNotContain(service.ExecutedRequests.OfType<GrantAccessRequest>(), g => g.PrincipalAccess.Principal.LogicalName == "team");
        }

        [Fact]
        public void 主担当の行は保護しない編集の共有で_投影の2つのStepだけを飛ばして作る()
        {
            var service = SeededService();

            Complete(service, MainOwnerId);

            var request = CreateRequests(service).Single();
            Assert.Equal(ProjectionCreatePreStepId + "," + ProjectionCreatePostStepId, request.Parameters[BypassParameterName]);
            var row = request.Target;
            Assert.Equal(MainOwnerId, row.GetAttributeValue<EntityReference>("pl_userprincipallookup")!.Id);
            Assert.Equal(PartnerShareSettingRecordFactory.PrincipalKindUserOption, row.GetAttributeValue<OptionSetValue>("pl_principalkindcode")!.Value);
            Assert.Equal(PartnerShareSettingRecordFactory.AccessLevelWriteOption, row.GetAttributeValue<OptionSetValue>("pl_accesslevelcode")!.Value);
            Assert.False(row.GetAttributeValue<bool>("pl_isprotectedmanagementpath"));
            Assert.True(row.GetAttributeValue<bool>("pl_ismanagedprojection"));
            AssertBootstrapKey("PartnerLedger-Bootstrap-MainOwner-", row.GetAttributeValue<string>("pl_requestkey"));
            Assert.Equal(RegistrantId, row.GetAttributeValue<EntityReference>("ownerid")!.Id);

            var grant = service.ExecutedRequests.OfType<GrantAccessRequest>().Single();
            Assert.Equal(MainOwnerId, grant.PrincipalAccess.Principal.Id);
            Assert.Equal(AccessRights.ReadAccess | AccessRights.WriteAccess, grant.PrincipalAccess.AccessMask);
        }

        [Fact]
        public void 主担当が登録者本人なら行も共有も作らず_設定完了にだけする()
        {
            var service = SeededService();

            Complete(service, RegistrantId);

            Assert.Empty(Writes(service));
            Assert.Equal(
                PartnerStandardCreateContract.ReadyShareSetupStatusCode,
                service.Retrieve("pl_partner", PartnerId, new Microsoft.Xrm.Sdk.Query.ColumnSet(true))
                    .GetAttributeValue<OptionSetValue>(PartnerStandardCreateContract.ShareSetupStatusAttribute)!.Value);
        }

        [Fact]
        public void 設定完了への更新にはバイパスを付けず_状態の列だけを送る()
        {
            var service = SeededService();
            Entity? statusUpdate = null;
            service.BeforeUpdate = entity =>
            {
                if (entity.LogicalName == "pl_partner") statusUpdate = entity;
            };

            Complete(service, MainOwnerId);

            Assert.DoesNotContain(service.ExecutedRequests, r => r is UpdateRequest);
            Assert.NotNull(statusUpdate);
            Assert.Equal(new[] { PartnerStandardCreateContract.ShareSetupStatusAttribute }, statusUpdate!.Attributes.Keys.ToArray());
            Assert.Equal(PartnerId, statusUpdate.Id);
        }

        [Fact]
        public void 要求キーは毎回違い_他の人が先に取って登録を妨害できない()
        {
            var first = SeededService();
            var second = SeededService();

            Complete(first, MainOwnerId);
            Complete(second, MainOwnerId);

            var firstKeys = CreateRequests(first).Select(r => r.Target.GetAttributeValue<string>("pl_requestkey")).ToArray();
            var secondKeys = CreateRequests(second).Select(r => r.Target.GetAttributeValue<string>("pl_requestkey")).ToArray();
            Assert.Empty(firstKeys.Intersect(secondKeys));
            Assert.All(firstKeys.Concat(secondKeys), key => Assert.True(key.Length <= PartnerShareSettingContract.RequestKeyMaxLength));
        }

        [Theory]
        [InlineData(3, false, false)]  // Microsoftのサポート用アカウント
        [InlineData(4, false, false)]  // 非対話型
        [InlineData(0, true, false)]   // 無効
        [InlineData(0, false, true)]   // アプリケーションユーザー
        public void 主担当が通常の有効な利用者でなければ_何も書かずに分かる文言で拒否する(int accessMode, bool disabled, bool application)
        {
            var service = SeededService();
            var user = service.Retrieve("systemuser", MainOwnerId, new Microsoft.Xrm.Sdk.Query.ColumnSet(true));
            user["accessmode"] = new OptionSetValue(accessMode);
            user["isdisabled"] = disabled;
            if (application) user["applicationid"] = Guid.NewGuid();

            var error = Assert.Throws<InvalidPluginExecutionException>(() => Complete(service, MainOwnerId));

            Assert.Contains("主担当", error.Message);
            Assert.Empty(service.ExecutedRequests);
        }

        [Fact]
        public void 主担当がPartnerLedgerの利用者でなければ_何も書かずに分かる文言で拒否する()
        {
            var service = SeededService();
            service.UserHasPrivilege = (userId, privilege) => !(userId == MainOwnerId && (privilege == "prvWritepl_Partner" || privilege == "prvWritepl_Contract"));

            var error = Assert.Throws<InvalidPluginExecutionException>(() => Complete(service, MainOwnerId));

            Assert.Contains("PartnerLedger", error.Message);
            Assert.DoesNotContain(service.ExecutedRequests, r => r is Microsoft.Xrm.Sdk.Messages.CreateRequest || r is Microsoft.Crm.Sdk.Messages.GrantAccessRequest);
        }

        [Fact]
        public void 入口では承認チームの設定が無くても登録でき_登録者は呼び出した人_主担当は保存済みの行から取る()
        {
            var service = SeededService();
            service.Retrieve("pl_partner", PartnerId, new Microsoft.Xrm.Sdk.Query.ColumnSet(true))
                [PartnerStandardCreateContract.MainOwnerAttribute] = new EntityReference("systemuser", MainOwnerId);

            Execute(service, RegistrantId, PartnerId);

            var row = CreateRequests(service).Single().Target;
            Assert.Equal(RegistrantId, row.GetAttributeValue<EntityReference>("ownerid")!.Id);
            Assert.Equal(MainOwnerId, row.GetAttributeValue<EntityReference>("pl_userprincipallookup")!.Id);
            Assert.DoesNotContain(service.ExecutedRequests, r => r is RetrieveRequest req && req.Target.LogicalName == "team");
        }

        [Fact]
        public void 入口で作成したIDが無ければ何も書かない()
        {
            var service = SeededService();

            Assert.Throws<InvalidPluginExecutionException>(() => Execute(service, RegistrantId, partnerId: null));

            Assert.Empty(service.ExecutedRequests);
        }

        [Theory]
        [InlineData("partner")]
        [InlineData("registrant")]
        [InlineData("mainOwner")]
        public void IDが欠けていれば何も書かない(string missing)
        {
            var service = SeededService();

            Assert.Throws<InvalidPluginExecutionException>(() => PartnerAccessBootstrapPlugin.CompleteInitialShareSetup(
                service,
                missing == "partner" ? Guid.Empty : PartnerId,
                missing == "registrant" ? Guid.Empty : RegistrantId,
                missing == "mainOwner" ? Guid.Empty : MainOwnerId));

            Assert.Empty(service.ExecutedRequests);
        }

        [Fact]
        public void 重複確認の照合ログIDがある取引先はPostOperationトランザクション内で作成済みPartnerId付きの監査ログを記録する()
        {
            var service = SeededService();
            var checkLogId = Guid.NewGuid();
            service.Seed(new Entity("pl_operationlog", checkLogId)
            {
                ["pl_operationcode"] = PartnerDuplicateCheckContract.OperationCode,
                ["pl_resultcode"] = "Success",
                ["pl_initiatinguserlookup"] = new EntityReference("systemuser", RegistrantId),
            });
            var partner = service.Retrieve("pl_partner", PartnerId, new Microsoft.Xrm.Sdk.Query.ColumnSet(true));
            partner[PartnerStandardCreateContract.MainOwnerAttribute] = new EntityReference("systemuser", MainOwnerId);
            partner[PartnerStandardCreateContract.DuplicateCheckLogIdAttribute] = checkLogId.ToString("D");
            partner[PartnerStandardCreateContract.RegistrationKeyAttribute] = "override-key-1";

            Execute(service, RegistrantId, PartnerId);

            var logs = service.RetrieveMultiple(new Microsoft.Xrm.Sdk.Query.QueryExpression("pl_operationlog")
                {
                    ColumnSet = new Microsoft.Xrm.Sdk.Query.ColumnSet(true),
                }).Entities
                .Where(e => e.GetAttributeValue<string>("pl_operationcode") == PartnerDuplicateCheckContract.OverrideOperationCode)
                .ToList();
            var overrideLog = Assert.Single(logs);
            Assert.Contains(PartnerId.ToString("D"), overrideLog.GetAttributeValue<string>("pl_name"));
            Assert.Contains(checkLogId.ToString("D"), overrideLog.GetAttributeValue<string>("pl_name"));
            Assert.Contains("override-key-1", overrideLog.GetAttributeValue<string>("pl_name"));
        }

        [Theory]
        [InlineData(ProjectionCreatePreStepId)]
        [InlineData(ProjectionCreatePostStepId)]
        public void 飛ばすStep_IDはSolution内の共有設定投影のCreate_Stepと一致する(string stepId)
        {
            const string createMessageId = "9ebdbb1b-ea3e-db11-86a7-000a3a5473e8";
            var path = Path.Combine(FindRepositoryRoot(), "solutions", "PartnerLedger", "SdkMessageProcessingSteps", "{" + stepId + "}.xml");
            Assert.True(File.Exists(path), "Solution内にStepが無い: " + stepId);

            var step = XDocument.Load(path).Root!;
            Assert.Equal(createMessageId, step.Element("SdkMessageId")!.Value);
            Assert.StartsWith("PartnerLedger.Plugins.PartnerShareSettingProjectionPlugin,", step.Element("PluginTypeName")!.Value);
            Assert.Equal("pl_partnersharesetting", step.Element("PrimaryEntity")!.Value);
            Assert.Contains(stepId, PartnerAccessBootstrapPlugin.ProjectionCreateStepIds);
        }

        private static FakeOrganizationService SeededService()
        {
            var service = new FakeOrganizationService();
            service.Seed(new Entity("pl_partner", PartnerId)
            {
                [PartnerStandardCreateContract.ShareSetupStatusAttribute] =
                    new OptionSetValue(PartnerStandardCreateContract.InitialShareSetupStatusCode),
            });
            service.Seed(new Entity("systemuser", MainOwnerId)
            {
                ["accessmode"] = new OptionSetValue(0),
                ["isdisabled"] = false,
            });
            return service;
        }

        private static void AssertBootstrapKey(string prefix, string? key)
        {
            Assert.NotNull(key);
            var fixedPart = prefix + PartnerId.ToString("D") + "-";
            Assert.StartsWith(fixedPart, key);
            Assert.True(key!.Length > fixedPart.Length);
            Assert.True(key.Length <= PartnerShareSettingContract.RequestKeyMaxLength);
        }

        private static void Execute(FakeOrganizationService service, Guid initiatingUserId, Guid? partnerId)
        {
            var context = System.Reflection.DispatchProxy.Create<IPluginExecutionContext, PartnerShareSetupStatusGuardTests.PropertyProxy>();
            var contextValues = ((PartnerShareSetupStatusGuardTests.PropertyProxy)context).Values;
            contextValues[nameof(IPluginExecutionContext.MessageName)] = "Create";
            contextValues[nameof(IPluginExecutionContext.PrimaryEntityName)] = PartnerStandardCreateContract.EntityName;
            contextValues[nameof(IPluginExecutionContext.Stage)] = 40;
            contextValues[nameof(IPluginExecutionContext.InitiatingUserId)] = initiatingUserId;
            var outputs = new ParameterCollection();
            if (partnerId.HasValue) outputs["id"] = partnerId.Value;
            contextValues[nameof(IPluginExecutionContext.OutputParameters)] = outputs;

            var local = System.Reflection.DispatchProxy.Create<ILocalPluginContext, PartnerShareSetupStatusGuardTests.PropertyProxy>();
            var localValues = ((PartnerShareSetupStatusGuardTests.PropertyProxy)local).Values;
            localValues[nameof(ILocalPluginContext.PluginExecutionContext)] = context;
            localValues[nameof(ILocalPluginContext.SystemService)] = service;

            var method = typeof(PartnerAccessBootstrapPlugin).GetMethod(
                "ExecuteDataversePlugin",
                System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.NonPublic);
            Assert.NotNull(method);
            try
            {
                method!.Invoke(new PartnerAccessBootstrapPlugin("", ""), new object[] { local });
            }
            catch (System.Reflection.TargetInvocationException error) when (error.InnerException != null)
            {
                System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(error.InnerException).Throw();
            }
        }

        private static void Complete(FakeOrganizationService service, Guid mainOwnerId)
            => PartnerAccessBootstrapPlugin.CompleteInitialShareSetup(service, PartnerId, RegistrantId, mainOwnerId);

        private static CreateRequest[] CreateRequests(FakeOrganizationService service)
            => service.ExecutedRequests.OfType<CreateRequest>().ToArray();

        private static string Describe(OrganizationRequest request) => request switch
        {
            CreateRequest create => "Create:" + (create.Target.Contains("pl_teamprincipallookup") ? "Team" : "User"),
            GrantAccessRequest grant => "Grant:" + grant.PrincipalAccess.Principal.LogicalName,
            _ => request.GetType().Name,
        };

        private static string FindRepositoryRoot()
        {
            var directory = new DirectoryInfo(System.AppContext.BaseDirectory);
            while (directory != null && !Directory.Exists(Path.Combine(directory.FullName, "solutions", "PartnerLedger")))
            {
                directory = directory.Parent;
            }

            return directory?.FullName ?? throw new InvalidOperationException("リポジトリのルートが見つからない。");
        }

        // 権限の読み取り（主担当が PartnerLedger の利用者か）は書き込みの順番に数えない（2026-12-04）。
        private static System.Collections.Generic.List<OrganizationRequest> Writes(FakeOrganizationService service)
            => service.ExecutedRequests.Where(request => !(request is Microsoft.Crm.Sdk.Messages.RetrieveUserPrivilegeByPrivilegeNameRequest)).ToList();
    }
}
