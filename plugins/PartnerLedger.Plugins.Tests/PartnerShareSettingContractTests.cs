using System;
using System.Collections.Generic;
using PartnerLedger.Plugins;
using Xunit;

namespace PartnerLedger.Plugins.Tests
{
    public sealed class PartnerShareSettingContractTests
    {
        private static readonly Guid PartnerId = Guid.Parse("11111111-1111-1111-1111-111111111111");
        private static readonly Guid UserA = Guid.Parse("22222222-2222-2222-2222-222222222222");
        private static readonly Guid UserB = Guid.Parse("33333333-3333-3333-3333-333333333333");
        private static readonly Guid TeamA = Guid.Parse("44444444-4444-4444-4444-444444444444");

        private static PartnerShareCaller Approver(Guid userId = default)
            => new PartnerShareCaller {UserId = userId == Guid.Empty ? UserA : userId, IsApprover = true};

        private static PartnerShareSettingInput UserInput(
            Guid userId = default,
            PartnerShareAccessLevel access = PartnerShareAccessLevel.Read,
            string key = "share-1")
            => new PartnerShareSettingInput
            {
                PartnerId = PartnerId,
                PrincipalKind = PartnerSharePrincipalKind.User,
                UserId = userId == Guid.Empty ? UserB : userId,
                AccessLevel = access,
                RequestKey = key,
            };

        private static PartnerShareSettingRecord Record(
            Guid id,
            Guid principalId,
            Guid createdBy,
            bool protectedPath = false,
            PartnerShareAccessLevel access = PartnerShareAccessLevel.Read)
            => new PartnerShareSettingRecord
            {
                Id = id,
                PartnerId = PartnerId,
                PrincipalKind = PartnerSharePrincipalKind.User,
                PrincipalId = principalId,
                AccessLevel = access,
                State = PartnerShareSettingState.Active,
                CreatedByUserId = createdBy,
                IsProtectedManagementPath = protectedPath,
                RequestKey = "existing-" + id,
                ContentHash = PartnerShareSettingFingerprint.Compute(new PartnerShareSettingInput
                {
                    PartnerId = PartnerId,
                    PrincipalKind = PartnerSharePrincipalKind.User,
                    UserId = principalId,
                    AccessLevel = access,
                    RequestKey = "not-part-of-hash",
                }),
            };

        [Fact]
        public void 初期設定中の旧取引先でも設定完了と同じ規則で共有を管理する()
        {
            // 2026-12-04（3-B、監査 中4）：共有の認可は共有設定状態に依存しない。
            var input = UserInput();

            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.InitialSetup, Approver(), input).IsAllowed);
            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.InitialSetup, Member(UserA, PartnerShareAccessLevel.Write), input).IsAllowed);
            Assert.Equal(PartnerShareSettingError.CompanyEditRequired,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.InitialSetup, Member(UserA, PartnerShareAccessLevel.Read), input).Error);
        }

        [Theory]
        [InlineData(PartnerShareAccessLevel.Read)]
        [InlineData(PartnerShareAccessLevel.Write)]
        public void 閲覧者は共有を作成できず編集者と承認者は作成できる(PartnerShareAccessLevel level)
        {
            var reader = Member(UserA, PartnerShareAccessLevel.Read);
            var input = UserInput(access: level);
            Assert.Equal(PartnerShareSettingError.CompanyEditRequired,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, reader, input).Error);
            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready,
                Member(UserA, PartnerShareAccessLevel.Write), input).IsAllowed);
            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, Approver(), input).IsAllowed);
        }

        [Fact]
        public void 会社アクセスが無い呼出者は登録後の共有設定を作成できない()
        {
            Assert.Equal(PartnerShareSettingError.CompanyAccessRequired,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready,
                    Member(UserA, access: null), UserInput()).Error);
        }

        [Fact]
        public void UserとTeamの参照は排他的に指定する()
        {
            var both = UserInput();
            both.TeamId = TeamA;
            Assert.Equal(PartnerShareSettingError.PrincipalExclusive, PartnerShareSettingContract.Validate(both).Error);

            var team = new PartnerShareSettingInput
            {
                PartnerId = PartnerId,
                PrincipalKind = PartnerSharePrincipalKind.Team,
                TeamId = TeamA,
                AccessLevel = PartnerShareAccessLevel.Read,
                RequestKey = "team-1",
            };
            Assert.True(PartnerShareSettingContract.Validate(team).IsAllowed);
            Assert.Equal(PartnerShareSettingError.PrincipalRequired,
                PartnerShareSettingContract.Validate(new PartnerShareSettingInput
                {
                    PartnerId = PartnerId,
                    PrincipalKind = PartnerSharePrincipalKind.Team,
                    AccessLevel = PartnerShareAccessLevel.Read,
                    RequestKey = "team-2",
                }).Error);
        }

        [Theory]
        [InlineData(PartnerShareSettingError.PartnerRequired)]
        [InlineData(PartnerShareSettingError.PrincipalKindRequired)]
        [InlineData(PartnerShareSettingError.AccessLevelRequired)]
        [InlineData(PartnerShareSettingError.RequestKeyRequired)]
        public void 共有設定に必要な入力を欠かせない(PartnerShareSettingError expected)
        {
            var input = UserInput();
            switch (expected)
            {
                case PartnerShareSettingError.PartnerRequired: input.PartnerId = Guid.Empty; break;
                case PartnerShareSettingError.PrincipalKindRequired: input.PrincipalKind = null; break;
                case PartnerShareSettingError.AccessLevelRequired: input.AccessLevel = null; break;
                case PartnerShareSettingError.RequestKeyRequired: input.RequestKey = " "; break;
            }

            Assert.Equal(expected, PartnerShareSettingContract.Validate(input).Error);
        }

        [Fact]
        public void 共有設定の変更は対象会社とprincipalを固定し編集者または承認者に許可する()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            var desired = UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "update-1");

            Assert.True(PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Member(UserA, PartnerShareAccessLevel.Write), current, desired).IsAllowed);
            Assert.True(PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Member(UserB, PartnerShareAccessLevel.Write), current, desired).IsAllowed);
            Assert.True(PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Approver(), current, desired).IsAllowed);

            desired.UserId = UserA;
            Assert.Equal(PartnerShareSettingError.ImmutableTarget,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Approver(), current, desired).Error);
        }

        [Fact]
        public void 会社アクセスが無い呼出者は既存設定の変更と取消ができない()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            var noAccess = Member(UserA, access: null);

            Assert.Equal(PartnerShareSettingError.CompanyAccessRequired,
                PartnerShareSettingContract.AuthorizeUpdate(
                    PartnerSharePhase.Ready,
                    noAccess,
                    current,
                    UserInput(userId: UserB, key: "no-access-update")).Error);
            Assert.Equal(PartnerShareSettingError.CompanyAccessRequired,
                PartnerShareSettingContract.AuthorizeRevoke(
                    PartnerSharePhase.Ready,
                    noAccess,
                    current,
                    new[] { current }).Error);
        }

        [Fact]
        public void 登録後の編集者は作成者でなくても通常設定を取消できる()
        {
            var current = Record(Guid.NewGuid(), UserA, UserB, access: PartnerShareAccessLevel.Read);

            Assert.True(PartnerShareSettingContract.AuthorizeRevoke(
                PartnerSharePhase.Ready,
                Member(UserA, PartnerShareAccessLevel.Write),
                current,
                new[] { current }).IsAllowed);
        }

        [Theory]
        [InlineData(PartnerShareAccessLevel.Read, PartnerShareAccessLevel.Read)]
        [InlineData(PartnerShareAccessLevel.Read, PartnerShareAccessLevel.Write)]
        [InlineData(PartnerShareAccessLevel.Write, PartnerShareAccessLevel.Read)]
        [InlineData(PartnerShareAccessLevel.Write, PartnerShareAccessLevel.Write)]
        public void 閲覧者は以前自分で設定した共有も変更や取消ができない(PartnerShareAccessLevel currentLevel, PartnerShareAccessLevel nextLevel)
        {
            var current = Record(Guid.NewGuid(), UserB, UserA, access: currentLevel);
            var reader = Member(UserA, PartnerShareAccessLevel.Read);

            Assert.Equal(PartnerShareSettingError.CompanyEditRequired,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, reader, current, new[] { current }).Error);
            Assert.Equal(PartnerShareSettingError.CompanyEditRequired,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, reader, current,
                    UserInput(userId: UserB, access: nextLevel, key: "update-1")).Error);
        }

        [Fact]
        public void 編集を持つ人と承認者は編集の共有を取消も閲覧への変更もできる()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Write);

            foreach (var caller in new[] { Member(UserA, PartnerShareAccessLevel.Write), Approver() })
            {
                Assert.True(PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, caller, current, new[] { current }).IsAllowed);
                Assert.True(PartnerShareSettingContract.AuthorizeUpdate(
                    PartnerSharePhase.Ready,
                    caller,
                    current,
                    UserInput(userId: UserB, access: PartnerShareAccessLevel.Read, key: "downgrade-2")).IsAllowed);
            }
        }

        [Fact]
        public void 取消済みの共有設定は再変更再取消できない()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA);
            current.State = PartnerShareSettingState.Revoked;

            Assert.Equal(PartnerShareSettingError.SettingNotActive,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Approver(), current, UserInput(userId: UserB, key: "update-2")).Error);
            Assert.Equal(PartnerShareSettingError.SettingNotActive,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, Approver(), current, new[] {current}).Error);
        }

        [Fact]
        public void 非承認者は保護された管理経路を変更取消できない()
        {
            var current = Record(Guid.NewGuid(), UserA, UserA, protectedPath: true, access: PartnerShareAccessLevel.Write);
            var desired = UserInput(userId: UserA, access: PartnerShareAccessLevel.Read, key: "protected-update");

            Assert.Equal(PartnerShareSettingError.ProtectedManagementPath,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Member(UserA, PartnerShareAccessLevel.Write), current, desired).Error);
            Assert.Equal(PartnerShareSettingError.ProtectedManagementPath,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, Member(UserA, PartnerShareAccessLevel.Write), current, new[] {current}).Error);
        }

        [Fact]
        public void 保護された管理経路は承認者でも取消できない()
        {
            // 2026-12-04（3-B）：旧・承認者Teamの初期共有は、アプリ・API からは誰も外せない（移行スクリプトだけ）。
            var current = Record(Guid.NewGuid(), UserA, UserA, protectedPath: true);

            Assert.Equal(PartnerShareSettingError.ProtectedManagementPath,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, Approver(), current, new[] {current}).Error);
        }

        [Fact]
        public void 保護された管理経路が別に残っていても承認者は取消できない()
        {
            var current = Record(Guid.NewGuid(), UserA, UserA, protectedPath: true);
            var other = Record(Guid.NewGuid(), UserB, UserA, protectedPath: true);

            Assert.Equal(PartnerShareSettingError.ProtectedManagementPath,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, Approver(), current, new[] {current, other }).Error);
        }

        [Fact]
        public void 同じ要求の再送は同じ内容だけ再利用できる()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            current.RequestKey = "share-1";
            current.ContentHash = PartnerShareSettingFingerprint.Compute(UserInput());

            Assert.True(PartnerShareSettingContract.IsSameRequest(current, UserInput()));
            Assert.False(PartnerShareSettingContract.IsSameRequest(current, UserInput(access: PartnerShareAccessLevel.Write)));
        }

        [Fact]
        public void 要求キーとハッシュの上限超過を拒否する()
        {
            Assert.Equal(PartnerShareSettingError.RequestKeyTooLong,
                PartnerShareSettingContract.Validate(UserInput(key: new string('x', PartnerShareSettingContract.RequestKeyMaxLength + 1))).Error);
            Assert.Equal(PartnerShareSettingFingerprint.HashLength, PartnerShareSettingFingerprint.Compute(UserInput()).Length);
            Assert.False(PartnerShareSettingFingerprint.IsValid("not-a-hash"));
        }

        [Fact]
        public void 未定義のprincipal種別とアクセス種別は拒否する()
        {
            var principal = UserInput();
            principal.PrincipalKind = (PartnerSharePrincipalKind)999;
            Assert.Equal(PartnerShareSettingError.PrincipalKindInvalid,
                PartnerShareSettingContract.Validate(principal).Error);

            var access = UserInput();
            access.AccessLevel = (PartnerShareAccessLevel)999;
            Assert.Equal(PartnerShareSettingError.AccessLevelInvalid,
                PartnerShareSettingContract.Validate(access).Error);
        }

        [Fact]
        public void 呼出者のUserIdが未解決なら認可しない()
        {
            Assert.Equal(PartnerShareSettingError.CallerUserRequired,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready,
                    new PartnerShareCaller { EffectiveAccess = PartnerShareAccessLevel.Write }, UserInput()).Error);
        }

        [Fact]
        public void 空IDの共有設定行は変更や取消の対象にしない()
        {
            var current = Record(Guid.Empty, UserB, UserA);
            var caller = Member(UserA, PartnerShareAccessLevel.Write);

            Assert.Equal(PartnerShareSettingError.SettingIdRequired,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, caller, current,
                    UserInput(userId: UserB, key: "update-empty-id")).Error);
            Assert.Equal(PartnerShareSettingError.SettingIdRequired,
                PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, caller, current, new[] { current }).Error);
        }

        [Fact]
        public void 取消済みの共有設定は同一要求の再送として扱わない()
        {
            var current = Record(Guid.NewGuid(), UserB, UserA);
            current.RequestKey = "share-1";
            current.ContentHash = PartnerShareSettingFingerprint.Compute(UserInput());
            current.State = PartnerShareSettingState.Revoked;

            Assert.False(PartnerShareSettingContract.IsSameRequest(current, UserInput()));
        }

        // 2026-12-04 利用者決定：承認者の例外で、自分本人・自分が入っているチームへ共有を付けることは禁止。
        private static PartnerShareSettingInput TeamInput(Guid teamId, PartnerShareAccessLevel access, string key)
            => new PartnerShareSettingInput
            {
                PartnerId = PartnerId,
                PrincipalKind = PartnerSharePrincipalKind.Team,
                TeamId = teamId,
                AccessLevel = access,
                RequestKey = key,
            };

        private static PartnerShareCaller ReadOnlyApprover(params Guid[] teamIds)
            => new PartnerShareCaller { UserId = UserA, IsApprover = true, EffectiveAccess = PartnerShareAccessLevel.Read, TeamIds = teamIds };

        [Fact]
        public void 閲覧だけの承認者は自分本人に共有を追加できない()
        {
            foreach (var access in new[] { PartnerShareAccessLevel.Write, PartnerShareAccessLevel.Read })
            {
                Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                    PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, ReadOnlyApprover(), UserInput(userId: UserA, access: access, key: "self")).Error);
            }
            // 共有されていない（実効権限なし）承認者も同じ。
            var noAccess = new PartnerShareCaller { UserId = UserA, IsApprover = true };
            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, noAccess, UserInput(userId: UserA, access: PartnerShareAccessLevel.Write, key: "self")).Error);
        }

        [Fact]
        public void 閲覧だけの承認者は自分が入っているチームに共有を追加できない()
        {
            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, ReadOnlyApprover(TeamA), TeamInput(TeamA, PartnerShareAccessLevel.Write, "own-team")).Error);
            // 入っていないチームへは付けられる。
            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, ReadOnlyApprover(), TeamInput(TeamA, PartnerShareAccessLevel.Write, "other-team")).IsAllowed);
        }

        [Fact]
        public void 閲覧だけの承認者は自分の閲覧の共有を編集へ上げられない()
        {
            var own = Record(Guid.NewGuid(), UserA, UserB, access: PartnerShareAccessLevel.Read);

            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, ReadOnlyApprover(), own, UserInput(userId: UserA, access: PartnerShareAccessLevel.Write, key: "self-up")).Error);
        }

        [Fact]
        public void 閲覧だけの承認者もほかの人への編集の共有は付けられる()
        {
            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, ReadOnlyApprover(TeamA), UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "other")).IsAllowed);
            var other = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            Assert.True(PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, ReadOnlyApprover(), other, UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "other-up")).IsAllowed);
        }

        [Fact]
        public void 閲覧だけの承認者も自分の共有の取消はできる()
        {
            var own = Record(Guid.NewGuid(), UserA, UserB, access: PartnerShareAccessLevel.Read);

            Assert.True(PartnerShareSettingContract.AuthorizeRevoke(PartnerSharePhase.Ready, ReadOnlyApprover(), own, new[] { own }).IsAllowed);
        }

        [Fact]
        public void 取引先を編集できる人は承認者でも自分への共有の規則が今までどおり()
        {
            var editorApprover = new PartnerShareCaller { UserId = UserA, IsApprover = true, EffectiveAccess = PartnerShareAccessLevel.Write, TeamIds = new[] { TeamA } };

            Assert.True(PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.Ready, editorApprover, TeamInput(TeamA, PartnerShareAccessLevel.Write, "editor-team")).IsAllowed);
        }

        [Fact]
        public void 初期設定中の旧取引先でも承認者は自分や自分のチームへ付けられない()
        {
            // 2026-12-04（3-B、監査 高1）：自分への付与の禁止は状態にかかわらず効く（登録時の初期共有はこの検査を通らない）。
            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.InitialSetup, ReadOnlyApprover(TeamA), TeamInput(TeamA, PartnerShareAccessLevel.Read, "initial")).Error);
            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeCreate(PartnerSharePhase.InitialSetup, ReadOnlyApprover(), UserInput(userId: UserA, access: PartnerShareAccessLevel.Write, key: "initial-self")).Error);
            var own = Record(Guid.NewGuid(), UserA, UserB, access: PartnerShareAccessLevel.Read);
            Assert.Equal(PartnerShareSettingError.ApproverSelfGrant,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.InitialSetup, ReadOnlyApprover(), own, UserInput(userId: UserA, access: PartnerShareAccessLevel.Write, key: "initial-self-up")).Error);
        }

        [Fact]
        public void 通常の段階では保護された管理経路を承認者も変更できない()
        {
            // 画面では変更できない共有。承認者が API から編集へ上げる経路を塞ぐ（2026-12-04 監査 高1）。
            var current = Record(Guid.NewGuid(), UserB, UserB, protectedPath: true, access: PartnerShareAccessLevel.Read);

            Assert.Equal(PartnerShareSettingError.ProtectedManagementPath,
                PartnerShareSettingContract.AuthorizeUpdate(PartnerSharePhase.Ready, Approver(), current, UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "protected-up")).Error);
        }

        [Fact]
        public void 取引先の所有者への共有の追加と変更は拒否する()
        {
            // I-13: 所有者への共有は Dataverse が RevokeAccess を拒否するため、新規追加・変更を止める。
            var editor = Member(UserA, PartnerShareAccessLevel.Write);
            Assert.Equal(PartnerShareSettingError.TargetIsPartnerOwner,
                PartnerShareSettingContract.AuthorizeCreate(
                    PartnerSharePhase.Ready,
                    editor,
                    UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "owner-create"),
                    isTargetPartnerOwner: true).Error);

            var existing = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            Assert.Equal(PartnerShareSettingError.TargetIsPartnerOwner,
                PartnerShareSettingContract.AuthorizeUpdate(
                    PartnerSharePhase.Ready,
                    editor,
                    existing,
                    UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "owner-update"),
                    isTargetPartnerOwner: true).Error);
        }

        [Fact]
        public void 取引先の所有者への既存共有の取消は許可する()
        {
            var editor = Member(UserA, PartnerShareAccessLevel.Write);
            var existing = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            Assert.True(PartnerShareSettingContract.AuthorizeRevoke(
                PartnerSharePhase.Ready,
                editor,
                existing,
                new[] { existing }).IsAllowed);
        }

        [Fact]
        public void 取引終了した取引先では共有の追加と変更を拒否する()
        {
            var editor = Member(UserA, PartnerShareAccessLevel.Write);
            Assert.Equal(PartnerShareSettingError.PartnerEnded,
                PartnerShareSettingContract.AuthorizeCreate(
                    PartnerSharePhase.Ready,
                    editor,
                    UserInput(userId: UserB, access: PartnerShareAccessLevel.Read, key: "ended-create"),
                    isPartnerEnded: true).Error);

            var existing = Record(Guid.NewGuid(), UserB, UserA, access: PartnerShareAccessLevel.Read);
            Assert.Equal(PartnerShareSettingError.PartnerEnded,
                PartnerShareSettingContract.AuthorizeUpdate(
                    PartnerSharePhase.Ready,
                    editor,
                    existing,
                    UserInput(userId: UserB, access: PartnerShareAccessLevel.Write, key: "ended-update"),
                    isPartnerEnded: true).Error);
        }

        [Fact]
        public void 所有者判定は種別とIDの両方が一致するときだけ真になる()
        {
            var ctx = new PartnerShareSettingRepository.PartnerContext
            {
                Phase = PartnerSharePhase.Ready,
                Owner = new Microsoft.Xrm.Sdk.EntityReference("team", TeamA),
            };
            Assert.True(ctx.IsOwner(PartnerSharePrincipalKind.Team, TeamA));
            Assert.False(ctx.IsOwner(PartnerSharePrincipalKind.User, TeamA));
            Assert.False(ctx.IsOwner(PartnerSharePrincipalKind.Team, UserA));
        }

        private static PartnerShareCaller Member(Guid userId, PartnerShareAccessLevel? access)
            => new PartnerShareCaller { UserId = userId, EffectiveAccess = access };
    }
}
