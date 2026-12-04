import { isDataverseGuid } from './dataverseIds'

/** 社内の人（Dataverse の利用者。Entra から同期された表示名・既定のメールアドレス）。顔写真は扱わない（2026-11-29 決定）。 */
export type PersonSummary = {
  id: string
  name: string
  email?: string
  jobTitle?: string
}

export type PeopleOperationResult = {success: boolean; data?: unknown; error?: unknown}

export type PeopleInvoker = {
  getUser: (systemUserId: string) => Promise<PeopleOperationResult>
  listUsers: (filter: string) => Promise<PeopleOperationResult>
}

export type PeopleApi = {
  getPerson: (systemUserId: string) => Promise<PersonSummary>
  /** `PL システム管理` を直接またはチーム経由で持つ、有効な人。 */
  listAdministrators: () => Promise<PersonSummary[]>
  /** `PL 承認` を直接またはチーム経由で持ち、承認依頼を受け取れる人（承認のフローの宛先と同じ条件）。 */
  listApprovers: () => Promise<PersonSummary[]>
}

export class PeopleDirectoryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PeopleDirectoryError'
  }
}

export const ADMINISTRATOR_ROLE_NAME = 'PL システム管理'
export const APPROVER_ROLE_NAME = 'PL 承認'
export const USER_ROLE_NAME = 'PL 利用者'
export const SYSTEM_ADMIN_ROLE_NAMES = ['システム管理者', 'System Administrator'] as const
export const PERSON_SELECT = ['systemuserid', 'fullname', 'internalemailaddress', 'jobtitle']

const odataText = (text: string) => `'${text.replace(/'/g, "''")}'`

/** 有効な通常の利用者（アプリ用のアカウントや無効の人を除く）。 */
const activeHumanFilter = 'isdisabled eq false and accessmode eq 0 and applicationid eq null'

/**
 * ロールを、ユーザーへの直接割り当てか、メンバーであるチームへの割り当てで持つ人（2026-12-04 決定）。
 * チーム経由は、Dataverse のチームのメンバーとして登録済みの人だけ（Entra のグループのチームは、一度でも環境を開いた人）。
 */
export function roleHolderFilter(roleNames: readonly string[]): string {
  const names = roleNames.map(name => `r/name eq ${odataText(name)}`).join(' or ')
  return `(systemuserroles_association/any(r:${names}) or teammembership_association/any(t:t/teamroles_association/any(r:${names})))`
}

export function administratorListFilter(): string {
  return `${activeHumanFilter} and ${roleHolderFilter([ADMINISTRATOR_ROLE_NAME])}`
}

/**
 * 承認依頼の宛先。承認のフロー（PartnerLedger_ApprovalGroupBridge_v1 の List_approvers）と同じ文字列を使う。
 * 変えるときはフローも同時に変える（定義の検査 approvalFlowRecipients.test.ts が食い違いを検出する）。
 * メールアドレスの無い人とゲストには承認依頼を送れないので、一覧にも出さない。
 */
export function approverListFilter(): string {
  return `${activeHumanFilter} and internalemailaddress ne null and not contains(domainname,'#ext#') and ${roleHolderFilter([APPROVER_ROLE_NAME])}`
}

/**
 * 主担当に選べる PartnerLedger の利用者（I-12）。
 * PL 利用者または環境のシステム管理者（直接・チーム経由）に絞る。最終判定はサーバーが行う。
 */
export function partnerLedgerUserFilter(): string {
  return `${activeHumanFilter} and ${roleHolderFilter([USER_ROLE_NAME, ...SYSTEM_ADMIN_ROLE_NAMES])}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

const optionalText = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined

export function parsePerson(value: unknown): PersonSummary {
  if (!isRecord(value)) throw new PeopleDirectoryError('利用者の応答が不正です。')
  const id = optionalText(value.systemuserid)
  const name = optionalText(value.fullname)
  if (!id || !isDataverseGuid(id) || !name) throw new PeopleDirectoryError('利用者の応答が不正です。')
  return {id, name, email: optionalText(value.internalemailaddress), jobTitle: optionalText(value.jobtitle)}
}

function parsePeople(data: unknown): PersonSummary[] {
  if (!Array.isArray(data)) throw new PeopleDirectoryError('利用者一覧の応答が不正です。')
  const seen = new Set<string>()
  return data.map(parsePerson)
    .filter(person => { const key = person.id.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true })
    .sort((a, b) => a.name.localeCompare(b.name, 'ja'))
}

function requireSuccess(result: PeopleOperationResult, label: string): unknown {
  if (!result.success) throw new PeopleDirectoryError(`${label}を読み込めませんでした。`)
  return result.data
}

/** 人物カードは同じ人を何度も開くので、読み取り結果を覚えておく（失敗は覚えない）。 */
export function createPeopleApi(invoker: PeopleInvoker): PeopleApi {
  const cache = new Map<string, Promise<PersonSummary>>()
  return {
    getPerson: systemUserId => {
      const key = systemUserId.trim().toLowerCase()
      if (!isDataverseGuid(key)) return Promise.reject(new PeopleDirectoryError('利用者の指定が不正です。'))
      const cached = cache.get(key)
      if (cached) return cached
      const loading = invoker.getUser(key)
        .then(result => parsePerson(requireSuccess(result, '利用者')))
      cache.set(key, loading)
      loading.catch(() => cache.delete(key))
      return loading
    },
    listAdministrators: async () => parsePeople(requireSuccess(await invoker.listUsers(administratorListFilter()), '管理者の一覧')),
    listApprovers: async () => parsePeople(requireSuccess(await invoker.listUsers(approverListFilter()), '承認者の一覧')),
  }
}

/** Teams のチャットを開くリンク（メールアドレスがある人だけ）。 */
export function teamsChatLink(email: string): string {
  return `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(email)}`
}
