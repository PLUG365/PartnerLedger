import { describe, expect, it, vi } from 'vitest'
import { getRecordWriteAccess, partnerRegistrationAccess, recordWriteAccess } from './dataverseRecordAccess'

const {executeAsync} = vi.hoisted(() => ({executeAsync: vi.fn()}))
vi.mock('@microsoft/power-apps/data', () => ({getClient: () => ({executeAsync})}))

describe('実効権限の表示', () => {
  it('閲覧、編集、紐づけを操作ごとに判定する', () => {
    expect(partnerRegistrationAccess({AccessRights: 'ReadAccess, AppendToAccess'})).toBe('denied')
    expect(partnerRegistrationAccess({AccessRights: 'ReadAccess, WriteAccess'})).toBe('missing-link')
    expect(partnerRegistrationAccess({AccessRights: 'ReadAccess, WriteAccess, AppendToAccess'})).toBe('allowed')
    expect(partnerRegistrationAccess({AccessRights: 'ReadAccess, AppendToAccess'})).toBe('denied')
    expect(partnerRegistrationAccess(undefined)).toBe('unknown')
  })
  it('共有・ロールの由来にかかわらず WriteAccess を編集許可として扱う', () => {
    expect(recordWriteAccess({AccessRights: 'ReadAccess, WriteAccess, AppendToAccess'})).toBe('write')
  })

  it('閲覧だけが判明した場合に限って閲覧専用にする', () => {
    expect(recordWriteAccess({AccessRights: 'ReadAccess, AppendToAccess'})).toBe('read-only')
    expect(recordWriteAccess({AccessRights: 'None'})).toBe('unknown')
    expect(recordWriteAccess(undefined)).toBe('unknown')
  })

  it('本人にバインドした権限照会へ OData 別名用の JSON リテラルを渡す', async () => {
    const user = '11111111-1111-4111-8111-111111111111'
    const partner = '22222222-2222-4222-8222-222222222222'
    executeAsync.mockResolvedValueOnce({success: true, data: {AccessRights: 'ReadAccess'}})
    expect(await getRecordWriteAccess(user, 'pl_partner', partner)).toBe('read-only')
    expect(executeAsync).toHaveBeenCalledWith({dataverseRequest: {
      action: 'customapi',
      parameters: {
        operationName: 'RetrievePrincipalAccess',
        tableName: 'retrieveprincipalaccess',
        body: {id: user, Target: JSON.stringify({'@odata.id': `pl_partners(${partner})`})},
      },
    }})
  })
})
