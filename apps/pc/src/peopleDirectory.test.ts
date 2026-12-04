import { describe, expect, it, vi } from 'vitest'
import { administratorListFilter, approverListFilter, createPeopleApi, parsePerson, partnerLedgerUserFilter, PeopleDirectoryError, roleHolderFilter, teamsChatLink } from './peopleDirectory'

const userA = '11111111-1111-4111-8111-111111111111'
const userB = '22222222-2222-4222-8222-222222222222'
const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({systemuserid: id, fullname: name, ...extra})

describe('社内の人の情報（人物カード・ヘルプの一覧）', () => {
  it('表示名・メール・役職だけを取り出し、IDや名前が無い行は拒否する', () => {
    expect(parsePerson(row(userA, ' 見本 花子 ', {internalemailaddress: 'hanako@example.invalid', jobtitle: '課長', other: 'x'})))
      .toEqual({id: userA, name: '見本 花子', email: 'hanako@example.invalid', jobTitle: '課長'})
    expect(parsePerson(row(userA, '見本 花子', {internalemailaddress: ''}))).toEqual({id: userA, name: '見本 花子', email: undefined, jobTitle: undefined})
    expect(() => parsePerson(row('not-a-guid', 'x'))).toThrow(PeopleDirectoryError)
    expect(() => parsePerson(row(userA, ' '))).toThrow(PeopleDirectoryError)
  })

  // 2026-12-04 決定：ロールは直接でもチーム経由でも同じに扱う。承認依頼の宛先（承認のフロー）と同じ条件で一覧にする。
  it('ロールは、ユーザーへの直接割り当てとメンバーであるチームへの割り当ての両方で探す', () => {
    expect(roleHolderFilter(['PL 承認'])).toBe("(systemuserroles_association/any(r:r/name eq 'PL 承認') or teammembership_association/any(t:t/teamroles_association/any(r:r/name eq 'PL 承認')))")
    expect(roleHolderFilter(["a'b", 'c'])).toBe("(systemuserroles_association/any(r:r/name eq 'a''b' or r/name eq 'c') or teammembership_association/any(t:t/teamroles_association/any(r:r/name eq 'a''b' or r/name eq 'c')))")
    expect(administratorListFilter()).toBe(`isdisabled eq false and accessmode eq 0 and applicationid eq null and ${roleHolderFilter(['PL システム管理'])}`)
    expect(approverListFilter()).toBe(`isdisabled eq false and accessmode eq 0 and applicationid eq null and internalemailaddress ne null and not contains(domainname,'#ext#') and ${roleHolderFilter(['PL 承認'])}`)
    expect(partnerLedgerUserFilter()).toBe(`isdisabled eq false and accessmode eq 0 and applicationid eq null and ${roleHolderFilter(['PL 利用者', 'システム管理者', 'System Administrator'])}`)
  })

  it('同じ人は一度だけ読み、失敗したら次は読み直す', async () => {
    const getUser = vi.fn()
      .mockResolvedValueOnce({success: false})
      .mockResolvedValueOnce({success: true, data: row(userA, '見本 花子')})
    const api = createPeopleApi({getUser, listUsers: vi.fn()})
    await expect(api.getPerson(userA)).rejects.toBeInstanceOf(PeopleDirectoryError)
    await expect(api.getPerson(userA.toUpperCase())).resolves.toMatchObject({name: '見本 花子'})
    await api.getPerson(userA)
    expect(getUser).toHaveBeenCalledTimes(2)
    await expect(api.getPerson('bad')).rejects.toBeInstanceOf(PeopleDirectoryError)
  })

  it('承認者は PL 承認を持つ人を名前順・重複なしで返す', async () => {
    const listUsers = vi.fn(async () => ({success: true, data: [row(userB, '見本 花子'), row(userA, 'サンプル 一郎'), row(userB, '見本 花子')]}))
    const api = createPeopleApi({getUser: vi.fn(), listUsers})
    await expect(api.listApprovers()).resolves.toEqual([
      {id: userA, name: 'サンプル 一郎', email: undefined, jobTitle: undefined},
      {id: userB, name: '見本 花子', email: undefined, jobTitle: undefined},
    ])
    expect(listUsers).toHaveBeenCalledWith(approverListFilter())
  })

  it('読み込みに失敗したら、空の一覧ではなく失敗として返す', async () => {
    const api = createPeopleApi({getUser: vi.fn(), listUsers: async () => ({success: false})})
    await expect(api.listAdministrators()).rejects.toThrow(/管理者の一覧/)
    await expect(api.listApprovers()).rejects.toThrow(/承認者の一覧/)
  })

  it('Teams のチャットのリンクはメールアドレスを符号化して作る', () => {
    expect(teamsChatLink('a+b@example.invalid')).toBe('https://teams.microsoft.com/l/chat/0/0?users=a%2Bb%40example.invalid')
  })
})
