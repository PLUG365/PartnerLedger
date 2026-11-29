import { describe, expect, it, vi } from 'vitest'
import { administratorListFilter, approvalTeamFilter, createPeopleApi, parsePerson, PeopleDirectoryError, teamMemberFilter, teamsChatLink } from './peopleDirectory'

const userA = '11111111-1111-4111-8111-111111111111'
const userB = '22222222-2222-4222-8222-222222222222'
const teamId = '33333333-3333-4333-8333-333333333333'
const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({systemuserid: id, fullname: name, ...extra})

describe('社内の人の情報（人物カード・ヘルプの一覧）', () => {
  it('表示名・メール・役職だけを取り出し、IDや名前が無い行は拒否する', () => {
    expect(parsePerson(row(userA, ' 見本 花子 ', {internalemailaddress: 'hanako@example.invalid', jobtitle: '課長', other: 'x'})))
      .toEqual({id: userA, name: '見本 花子', email: 'hanako@example.invalid', jobTitle: '課長'})
    expect(parsePerson(row(userA, '見本 花子', {internalemailaddress: ''}))).toEqual({id: userA, name: '見本 花子', email: undefined, jobTitle: undefined})
    expect(() => parsePerson(row('not-a-guid', 'x'))).toThrow(PeopleDirectoryError)
    expect(() => parsePerson(row(userA, ' '))).toThrow(PeopleDirectoryError)
  })

  it('管理者は PL システム管理 を直接持つ有効な人、承認グループは PL 承認 を持つチームで探す', () => {
    expect(administratorListFilter()).toBe("isdisabled eq false and accessmode eq 0 and applicationid eq null and systemuserroles_association/any(r:r/name eq 'PL システム管理')")
    expect(approvalTeamFilter()).toBe("teamroles_association/any(r:r/name eq 'PL 承認')")
    expect(teamMemberFilter(teamId)).toContain(`teammembership_association/any(t:t/teamid eq ${teamId})`)
    expect(() => teamMemberFilter("x' or 1 eq 1")).toThrow(PeopleDirectoryError)
  })

  it('同じ人は一度だけ読み、失敗したら次は読み直す', async () => {
    const getUser = vi.fn()
      .mockResolvedValueOnce({success: false})
      .mockResolvedValueOnce({success: true, data: row(userA, '見本 花子')})
    const api = createPeopleApi({getUser, listUsers: vi.fn(), listTeams: vi.fn()})
    await expect(api.getPerson(userA)).rejects.toBeInstanceOf(PeopleDirectoryError)
    await expect(api.getPerson(userA.toUpperCase())).resolves.toMatchObject({name: '見本 花子'})
    await api.getPerson(userA)
    expect(getUser).toHaveBeenCalledTimes(2)
    await expect(api.getPerson('bad')).rejects.toBeInstanceOf(PeopleDirectoryError)
  })

  it('承認グループごとにメンバーを読み、名前順・重複なしで返す', async () => {
    const listUsers = vi.fn(async () => ({success: true, data: [row(userB, '見本 花子'), row(userA, 'サンプル 一郎'), row(userB, '見本 花子')]}))
    const api = createPeopleApi({
      getUser: vi.fn(),
      listUsers,
      listTeams: async () => ({success: true, data: [{teamid: teamId, name: '承認グループ'}]}),
    })
    const groups = await api.listApprovalGroups()
    expect(groups).toEqual([{teamId, name: '承認グループ', members: [
      {id: userA, name: 'サンプル 一郎', email: undefined, jobTitle: undefined},
      {id: userB, name: '見本 花子', email: undefined, jobTitle: undefined},
    ]}])
    expect(listUsers).toHaveBeenCalledWith(teamMemberFilter(teamId))
  })

  it('読み込みに失敗したら、空の一覧ではなく失敗として返す', async () => {
    const api = createPeopleApi({getUser: vi.fn(), listUsers: async () => ({success: false}), listTeams: async () => ({success: false})})
    await expect(api.listAdministrators()).rejects.toThrow(/管理者の一覧/)
    await expect(api.listApprovalGroups()).rejects.toThrow(/承認グループ/)
  })

  it('Teams のチャットのリンクはメールアドレスを符号化して作る', () => {
    expect(teamsChatLink('a+b@example.invalid')).toBe('https://teams.microsoft.com/l/chat/0/0?users=a%2Bb%40example.invalid')
  })
})
