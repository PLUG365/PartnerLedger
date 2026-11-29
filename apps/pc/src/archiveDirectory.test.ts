import { describe, expect, it } from 'vitest'
import { ArchiveDirectoryError, createArchiveDirectoryApi, mergeArchivedContacts, parseArchivedContacts, parseArchivedPartners, parseDeletedContacts, toEndedPartnerArchiveContact } from './archiveDirectory'

const partnerId = '11111111-1111-4111-8111-111111111111'
const contactId = '22222222-2222-4222-8222-222222222222'
const parentId = '33333333-3333-4333-8333-333333333333'

describe('archiveDirectory', () => {
  it('取引終了の担当者は状態を保ったまま理由「取引終了」で並べ、同じ人が退職にもいれば退職を優先する', () => {
    const ended = toEndedPartnerArchiveContact({id: contactId, name: '在籍のまま', partnerId, partnerName: '終了会社', status: '在籍'})
    expect(ended).toMatchObject({status: '在籍', archiveReason: '取引終了', state: 'Active'})
    const retired = {...ended, status: '退職' as const, archiveReason: '退職' as const, state: 'Inactive' as const}
    const other = {...ended, id: parentId}
    expect(mergeArchivedContacts([retired], [ended, other]).map(contact => [contact.id, contact.archiveReason])).toEqual([[contactId, '退職'], [parentId, '取引終了']])
  })

  it('終了取引先はActive行でもアーカイブ対象として解析する', () => {
    const items = parseArchivedPartners([{
      pl_partnerid: partnerId,
      pl_name: '終了会社',
      pl_tradingstatuscode: 100000003,
      pl_registeredat: '2026-09-19T00:00:00Z',
      statecode: 0,
    }])
    expect(items).toEqual([expect.objectContaining({id: partnerId, name: '終了会社', tradingStatus: '終了', state: 'Active'})])
  })

  it('退職担当者は親LookupとFormattedValueを保持する', () => {
    const items = parseArchivedContacts([{
      pl_contactid: contactId,
      pl_name: '退職担当者',
      _pl_partnerlookup_value: parentId,
      ['_pl_partnerlookup_value@OData.Community.Display.V1.FormattedValue']: '親会社',
      pl_statuscode: 100000002,
      statecode: 1,
    }])
    expect(items[0]).toEqual(expect.objectContaining({id: contactId, partnerId: parentId, partnerName: '親会社', status: '退職', state: 'Inactive'}))
  })

  it('終了取引先は主担当・登録者LookupのFormattedValueを表示名へ解決する', () => {
    const items = parseArchivedPartners([{
      pl_partnerid: partnerId,
      pl_name: '終了会社',
      pl_tradingstatuscode: 100000003,
      ['_pl_mainownerlookup_value@OData.Community.Display.V1.FormattedValue']: '主担当者',
      ['_pl_registeredbylookup_value@OData.Community.Display.V1.FormattedValue']: '登録者',
      ['_ownerid_value@OData.Community.Display.V1.FormattedValue']: '所有者',
      statecode: 1,
    }])
    expect(items[0]).toEqual(expect.objectContaining({mainOwnerName: '主担当者', ownerName: '所有者', registeredBy: '登録者'}))
  })

  it('通常状態の行や不正な行をアーカイブとして表示しない', () => {
    expect(() => parseArchivedPartners([{
      pl_partnerid: partnerId,
      pl_name: '取引中会社',
      pl_tradingstatuscode: 100000001,
      statecode: 0,
    }])).toThrowError(ArchiveDirectoryError)
    expect(() => parseArchivedContacts([{
      pl_contactid: contactId,
      pl_name: '担当者',
      _pl_partnerlookup_value: parentId,
      pl_statuscode: 100000000,
      statecode: 0,
    }])).toThrowError(/アーカイブ担当者/)
  })

  it('重複IDを全体エラーにし、通信失敗も成功扱いにしない', async () => {
    expect(() => parseArchivedPartners([
      {pl_partnerid: partnerId, pl_name: '終了会社', pl_tradingstatuscode: 100000003, statecode: 1},
      {pl_partnerid: partnerId, pl_name: '終了会社2', pl_tradingstatuscode: 100000003, statecode: 1},
    ])).toThrowError(/重複/)
    const api = createArchiveDirectoryApi({
      listArchivedPartners: async () => ({success: false, data: []}),
      listArchivedContacts: async () => { throw new Error('offline') },
    })
    await expect(api.listArchivedPartners()).rejects.toMatchObject({code: 'operation-rejected'})
    await expect(api.listArchivedContacts()).rejects.toMatchObject({code: 'transport-error'})
  })

  it('削除済み担当者は削除理由・削除日時・削除実行者を保持し、退職行とは分離する', () => {
    const items = parseDeletedContacts([{
      pl_contactid: contactId,
      pl_name: '誤登録 担当者',
      _pl_partnerlookup_value: parentId,
      ['_pl_partnerlookup_value@OData.Community.Display.V1.FormattedValue']: '親会社',
      pl_statuscode: 100000003,
      pl_deletedreason: '誤って二重登録したため',
      pl_deletedat: '2026-11-28T03:00:00Z',
      ['_pl_deletedbylookup_value@OData.Community.Display.V1.FormattedValue']: '管理 太郎',
      statecode: 1,
    }])
    expect(items[0]).toEqual(expect.objectContaining({
      id: contactId,
      partnerName: '親会社',
      status: '削除済み',
      deletedReason: '誤って二重登録したため',
      deletedAt: '2026-11-28T03:00:00Z',
      deletedByName: '管理 太郎',
      state: 'Inactive',
    }))
    // 退職行は削除済み一覧で拒否し、削除済み行は退職一覧で拒否する
    expect(() => parseDeletedContacts([{
      pl_contactid: contactId,
      pl_name: '退職者',
      _pl_partnerlookup_value: parentId,
      pl_statuscode: 100000002,
      statecode: 1,
    }])).toThrowError(/削除済み担当者/)
    expect(() => parseArchivedContacts([{
      pl_contactid: contactId,
      pl_name: '削除済み者',
      _pl_partnerlookup_value: parentId,
      pl_statuscode: 100000003,
      statecode: 1,
    }])).toThrowError(/アーカイブ担当者/)
  })
})
