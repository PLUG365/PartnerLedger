import { isDataverseGuid } from './dataverseIds'

/** 社内の人（Dataverse の利用者。Entra から同期された表示名・既定のメールアドレス）。顔写真は扱わない（2026-11-29 決定）。 */
export type PersonSummary = {
  id: string
  name: string
  email?: string
  jobTitle?: string
}

export type ApprovalGroupSummary = {
  teamId: string
  name: string
  /** 一度でも環境を開いた承認者だけ（Dataverse のチームの仕様）。グループの全員ではない。 */
  members: PersonSummary[]
}

export type PeopleOperationResult = {success: boolean; data?: unknown; error?: unknown}

export type PeopleInvoker = {
  getUser: (systemUserId: string) => Promise<PeopleOperationResult>
  listUsers: (filter: string) => Promise<PeopleOperationResult>
  listTeams: (filter: string) => Promise<PeopleOperationResult>
}

export type PeopleApi = {
  getPerson: (systemUserId: string) => Promise<PersonSummary>
  /** `PL システム管理` をユーザーへ直接持つ、有効な人。 */
  listAdministrators: () => Promise<PersonSummary[]>
  /** `PL 承認` を持つチーム（承認グループ）と、そのメンバー。 */
  listApprovalGroups: () => Promise<ApprovalGroupSummary[]>
}

export class PeopleDirectoryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PeopleDirectoryError'
  }
}

export const ADMINISTRATOR_ROLE_NAME = 'PL システム管理'
export const APPROVER_ROLE_NAME = 'PL 承認'
export const PERSON_SELECT = ['systemuserid', 'fullname', 'internalemailaddress', 'jobtitle']

const odataText = (text: string) => `'${text.replace(/'/g, "''")}'`

/** 有効な通常の利用者（アプリ用のアカウントや無効の人を除く）。 */
const activeHumanFilter = 'isdisabled eq false and accessmode eq 0 and applicationid eq null'

export function administratorListFilter(): string {
  return `${activeHumanFilter} and systemuserroles_association/any(r:r/name eq ${odataText(ADMINISTRATOR_ROLE_NAME)})`
}

export function approvalTeamFilter(): string {
  return `teamroles_association/any(r:r/name eq ${odataText(APPROVER_ROLE_NAME)})`
}

export function teamMemberFilter(teamId: string): string {
  if (!isDataverseGuid(teamId)) throw new PeopleDirectoryError('チームの指定が不正です。')
  return `${activeHumanFilter} and teammembership_association/any(t:t/teamid eq ${teamId})`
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
    listApprovalGroups: async () => {
      const teams = requireSuccess(await invoker.listTeams(approvalTeamFilter()), '承認グループ')
      if (!Array.isArray(teams)) throw new PeopleDirectoryError('承認グループの応答が不正です。')
      const groups: ApprovalGroupSummary[] = []
      for (const team of teams) {
        if (!isRecord(team)) continue
        const teamId = optionalText(team.teamid)
        const name = optionalText(team.name)
        if (!teamId || !isDataverseGuid(teamId) || !name) throw new PeopleDirectoryError('承認グループの応答が不正です。')
        const members = parsePeople(requireSuccess(await invoker.listUsers(teamMemberFilter(teamId)), '承認グループのメンバー'))
        groups.push({teamId, name, members})
      }
      return groups
    },
  }
}

/** Teams のチャットを開くリンク（メールアドレスがある人だけ）。 */
export function teamsChatLink(email: string): string {
  return `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(email)}`
}
