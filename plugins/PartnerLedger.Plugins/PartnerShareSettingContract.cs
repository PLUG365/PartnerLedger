using System;
using System.Collections.Generic;
using System.Linq;

namespace PartnerLedger.Plugins
{
    /// <summary>
    /// Custom APIを入口にせず、標準の共有設定行Create／Updateから同期処理が検査する
    /// PL-030の純粋な認可契約。DataverseのSecurity Role・行共有そのものを代替しない。
    ///
    /// 共有設定行は「現在の直接共有意図」の正本であり、DataverseのGrantAccess等による
    /// 実共有は同期プラグインが投影する。グループ本体やメンバーシップはこの契約の対象外。
    /// </summary>
    public enum PartnerSharePhase
    {
        InitialSetup,
        Ready,
    }

    public enum PartnerSharePrincipalKind
    {
        User,
        Team,
    }

    public enum PartnerShareAccessLevel
    {
        Read = 1,
        Write = 2,
    }

    public enum PartnerShareSettingState
    {
        Active,
        Revoked,
    }

    public enum PartnerShareSettingError
    {
        None,
        PartnerRequired,
        PrincipalKindRequired,
        PrincipalKindInvalid,
        PrincipalRequired,
        PrincipalExclusive,
        AccessLevelRequired,
        AccessLevelInvalid,
        RequestKeyRequired,
        RequestKeyTooLong,
        CallerRequired,
        CallerUserRequired,
        InitialSetupApproverRequired,
        CompanyAccessRequired,
        CompanyEditRequired,
        SettingRequired,
        SettingIdRequired,
        SettingNotActive,
        ImmutableTarget,
        ProtectedManagementPath,
        LastManagementPath,
        ApproverSelfGrant,
    }

    public sealed class PartnerShareSettingInput
    {
        public Guid PartnerId { get; set; }
        public PartnerSharePrincipalKind? PrincipalKind { get; set; }
        public Guid? UserId { get; set; }
        public Guid? TeamId { get; set; }
        public PartnerShareAccessLevel? AccessLevel { get; set; }
        public string RequestKey { get; set; } = string.Empty;
    }

    public sealed class PartnerShareSettingRecord
    {
        public Guid Id { get; set; }
        public Guid PartnerId { get; set; }
        public PartnerSharePrincipalKind PrincipalKind { get; set; }
        public Guid PrincipalId { get; set; }
        public PartnerShareAccessLevel AccessLevel { get; set; }
        public PartnerShareSettingState State { get; set; }
        public Guid CreatedByUserId { get; set; }
        public bool IsProtectedManagementPath { get; set; }
        /// <summary>
        /// この設定行の保存処理が直接共有を投影したことをサーバーが確認できたか。
        /// 旧経路・外部操作の共有はfalseのままにし、取消で勝手に剥がさない。
        /// </summary>
        public bool IsManagedProjection { get; set; }
        public string RequestKey { get; set; } = string.Empty;
        public string ContentHash { get; set; } = string.Empty;
    }

    /// <summary>
    /// 呼出者情報は、実際のUser／Team所属とSecurity Roleをサーバー側で解決した後に渡す。
    /// クライアント入力をそのままこの値へ変換してはならない。
    /// </summary>
    public sealed class PartnerShareCaller
    {
        public Guid UserId { get; set; }
        public bool IsApprover { get; set; }
        public PartnerShareAccessLevel? EffectiveAccess { get; set; }
        /// <summary>呼出者がメンバーであるチーム。承認者の例外で自分のチームへ共有を付けるのを止めるために使う。</summary>
        public IReadOnlyCollection<Guid> TeamIds { get; set; } = Array.Empty<Guid>();
    }

    public sealed class PartnerShareSettingDecision
    {
        private PartnerShareSettingDecision(bool isAllowed, PartnerShareSettingError error)
        {
            IsAllowed = isAllowed;
            Error = error;
        }

        public bool IsAllowed { get; }
        public PartnerShareSettingError Error { get; }

        public static PartnerShareSettingDecision Allow()
            => new PartnerShareSettingDecision(true, PartnerShareSettingError.None);

        public static PartnerShareSettingDecision Deny(PartnerShareSettingError error)
            => new PartnerShareSettingDecision(false, error);
    }

    public static class PartnerShareSettingContract
    {
        internal const string ApproverSelfGrantMessage = "承認者は、編集できない取引先で自分自身や自分が入っているチームに共有を付けられません。この取引先を編集できる人（主担当など）に依頼してください。";
        internal const string CompanyEditRequiredMessage = "閲覧権限では共有設定を変更できません。共有が必要な場合は、この取引先の主担当に依頼してください。";

        public const int RequestKeyMaxLength = 200;
        public static PartnerShareSettingDecision Validate(PartnerShareSettingInput input)
        {
            if (input == null) throw new ArgumentNullException(nameof(input));
            if (input.PartnerId == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PartnerRequired);
            if (!input.PrincipalKind.HasValue) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalKindRequired);
            if (input.PrincipalKind.Value != PartnerSharePrincipalKind.User
                && input.PrincipalKind.Value != PartnerSharePrincipalKind.Team)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalKindInvalid);
            }
            if (!input.AccessLevel.HasValue) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.AccessLevelRequired);
            if (input.AccessLevel.Value != PartnerShareAccessLevel.Read
                && input.AccessLevel.Value != PartnerShareAccessLevel.Write)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.AccessLevelInvalid);
            }
            if (string.IsNullOrWhiteSpace(input.RequestKey)) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.RequestKeyRequired);
            if (input.RequestKey.Trim().Length > RequestKeyMaxLength) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.RequestKeyTooLong);

            var hasUser = input.UserId.HasValue;
            var hasTeam = input.TeamId.HasValue;
            if (hasUser && hasTeam) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalExclusive);

            if (input.PrincipalKind == PartnerSharePrincipalKind.User)
            {
                if (!hasUser || input.UserId == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalRequired);
                if (hasTeam) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalExclusive);
            }
            else
            {
                if (!hasTeam || input.TeamId == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalRequired);
                if (hasUser) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.PrincipalExclusive);
            }

            return PartnerShareSettingDecision.Allow();
        }

        public static PartnerShareSettingDecision AuthorizeCreate(
            PartnerSharePhase phase,
            PartnerShareCaller caller,
            PartnerShareSettingInput input)
        {
            var callerValidation = ValidateCaller(caller);
            if (!callerValidation.IsAllowed) return callerValidation;
            var validation = Validate(input);
            if (!validation.IsAllowed) return validation;
            if (IsApproverSelfGrant(phase, caller, input)) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.ApproverSelfGrant);
            return AuthorizeManagement(phase, caller);
        }

        public static PartnerShareSettingDecision AuthorizeUpdate(
            PartnerSharePhase phase,
            PartnerShareCaller caller,
            PartnerShareSettingRecord current,
            PartnerShareSettingInput desired)
        {
            if (current == null) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingRequired);
            if (current.Id == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingIdRequired);
            var callerValidation = ValidateCaller(caller);
            if (!callerValidation.IsAllowed) return callerValidation;
            var validation = Validate(desired);
            if (!validation.IsAllowed) return validation;
            if (current.State != PartnerShareSettingState.Active) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingNotActive);
            if (current.PartnerId != desired.PartnerId || current.PrincipalKind != desired.PrincipalKind ||
                current.PrincipalId != PrincipalId(desired))
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.ImmutableTarget);
            }
            // 保護された管理経路は、通常の段階では誰も変更できない（画面と同じ。2026-12-04 監査 高1）。
            if (current.IsProtectedManagementPath && (!caller.IsApprover || phase == PartnerSharePhase.Ready))
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.ProtectedManagementPath);
            }
            if (IsApproverSelfGrant(phase, caller, desired)) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.ApproverSelfGrant);
            return AuthorizeManagement(phase, caller);
        }

        public static PartnerShareSettingDecision AuthorizeRevoke(
            PartnerSharePhase phase,
            PartnerShareCaller caller,
            PartnerShareSettingRecord target,
            IEnumerable<PartnerShareSettingRecord> existing)
        {
            if (target == null) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingRequired);
            if (target.Id == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingIdRequired);
            var callerValidation = ValidateCaller(caller);
            if (!callerValidation.IsAllowed) return callerValidation;
            if (target.State != PartnerShareSettingState.Active) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.SettingNotActive);
            if (!caller.IsApprover && target.IsProtectedManagementPath)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.ProtectedManagementPath);
            }
            if (target.IsProtectedManagementPath && !HasOtherProtectedPath(existing, target))
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.LastManagementPath);
            }
            return AuthorizeManagement(phase, caller);
        }

        public static bool IsSameRequest(PartnerShareSettingRecord existing, PartnerShareSettingInput input)
        {
            if (existing == null || input == null) return false;
            if (!Validate(input).IsAllowed) return false;
            if (existing.Id == Guid.Empty || existing.State != PartnerShareSettingState.Active) return false;
            return string.Equals(existing.RequestKey, input.RequestKey.Trim(), StringComparison.Ordinal) &&
                   string.Equals(existing.ContentHash, PartnerShareSettingFingerprint.Compute(input), StringComparison.Ordinal) &&
                   existing.PartnerId == input.PartnerId &&
                   existing.PrincipalKind == input.PrincipalKind &&
                   existing.PrincipalId == PrincipalId(input) &&
                   existing.AccessLevel == input.AccessLevel!.Value;
        }

        public static Guid PrincipalId(PartnerShareSettingInput input)
        {
            if (input == null) throw new ArgumentNullException(nameof(input));
            return input.PrincipalKind == PartnerSharePrincipalKind.User
                ? input.UserId ?? Guid.Empty
                : input.TeamId ?? Guid.Empty;
        }

        private static PartnerShareSettingDecision AuthorizeManagement(
            PartnerSharePhase phase,
            PartnerShareCaller caller)
        {
            if (caller == null) throw new ArgumentNullException(nameof(caller));
            if (phase == PartnerSharePhase.InitialSetup && !caller.IsApprover)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.InitialSetupApproverRequired);
            }
            if (caller.IsApprover) return PartnerShareSettingDecision.Allow();
            if (!caller.EffectiveAccess.HasValue)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.CompanyAccessRequired);
            }
            if (caller.EffectiveAccess.Value != PartnerShareAccessLevel.Write)
            {
                return PartnerShareSettingDecision.Deny(PartnerShareSettingError.CompanyEditRequired);
            }
            return PartnerShareSettingDecision.Allow();
        }

        /// <summary>
        /// 承認者の例外（その取引先を編集できなくても共有を管理できる）で、自分本人や自分が入っているチームへ
        /// 共有を付けるか（2026-12-04 利用者決定：禁止）。取引先を編集できる人は通常の規則で扱い、
        /// 初期設定の段階（登録時の初期共有）は対象外。
        /// </summary>
        private static bool IsApproverSelfGrant(PartnerSharePhase phase, PartnerShareCaller caller, PartnerShareSettingInput target)
        {
            if (phase != PartnerSharePhase.Ready || !caller.IsApprover) return false;
            if (caller.EffectiveAccess == PartnerShareAccessLevel.Write) return false;
            var principalId = PrincipalId(target);
            if (target.PrincipalKind == PartnerSharePrincipalKind.User) return principalId == caller.UserId;
            return caller.TeamIds != null && caller.TeamIds.Contains(principalId);
        }

        private static PartnerShareSettingDecision ValidateCaller(PartnerShareCaller caller)
        {
            if (caller == null) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.CallerRequired);
            if (caller.UserId == Guid.Empty) return PartnerShareSettingDecision.Deny(PartnerShareSettingError.CallerUserRequired);
            return PartnerShareSettingDecision.Allow();
        }

        private static bool HasOtherProtectedPath(
            IEnumerable<PartnerShareSettingRecord> existing,
            PartnerShareSettingRecord target)
        {
            if (existing == null) return false;
            foreach (var setting in existing)
            {
                if (setting.Id != target.Id &&
                    setting.PartnerId == target.PartnerId &&
                    setting.State == PartnerShareSettingState.Active &&
                    setting.IsProtectedManagementPath)
                {
                    return true;
                }
            }
            return false;
        }
    }
}
