import { describe, expect, it } from 'vitest'
import { createStandardContactRegistrationApi } from './standardContactRegistrationApi'

const partnerId = '22222222-2222-4222-8222-222222222222'
const contactId = '33333333-3333-4333-8333-333333333333'

describe('生成pl_contactsServiceを使う担当者登録アダプター', () => {
  it.each([
    [{response: {status: 403}}, 'authorization-denied'],
    [{code: '0x80040220', message: 'Principal is missing prvCreatepl_Contact privilege'}, 'authorization-denied'],
    [{code: '0x80048306'}, 'authorization-denied'],
    [new Error('この取引先に担当者を追加する権限が不足しています。'), 'authorization-denied'],
    [{response: {data: {error: {message: 'Principal does not have AppendToAccess right(s) for record'}}}}, 'authorization-denied'],
    [{status: 401}, 'transport-error'],
    [new Error('connection reset'), 'transport-error'],
  ])('Createの拒否理由を照合後に分類する (%j)', async (error, code) => {
    const api = createStandardContactRegistrationApi({
      findByRegistrationKey: async () => ({success: true, data: []}),
      create: async () => ({success: false, data: {} as never, error: error as Error}),
    })
    await expect(api.registerContact({partnerId, name: '見本 太郎'})).rejects.toMatchObject({code})
  })

  it('拒否応答の後に同じ要求キーの登録が見つかれば既存結果を返す', async () => {
    let reads = 0
    const api = createStandardContactRegistrationApi({
      findByRegistrationKey: async () => ({success: true, data: reads++ ? [{pl_contactid: contactId, pl_name: '見本 太郎', _pl_partnerlookup_value: partnerId, pl_statuscode: 100000000}] as never : []}),
      create: async () => { throw Object.assign(new Error('Forbidden'), {status: 403}) },
    })
    await expect(api.registerContact({partnerId, name: '見本 太郎'})).resolves.toEqual({contactId, isReplay: true})
  })

  it('Lookup bind、Choice、要求キーを標準Createへ渡す', async () => {
    const calls: Record<string, unknown>[] = []
    const api = createStandardContactRegistrationApi({
      findByRegistrationKey: async () => ({success: true, data: []}),
      create: async record => {
        calls.push(record)
        return {success: true, data: {pl_contactid: contactId}}
      },
    })

    await expect(api.registerContact({
      partnerId,
      name: '井上 真帆',
      statusCode: 100000001,
      departmentRole: '営業部',
      email: 'm.inoue@example.com',
      phone: '03-1234-5678',
      idempotencyKey: 'standard-contact-1',
    })).resolves.toEqual({contactId, isReplay: false})

    expect(calls).toEqual([{
      pl_name: '井上 真帆',
      'pl_PartnerLookup@odata.bind': `/pl_partners(${partnerId})`,
      pl_statuscode: 100000001,
      pl_departmentrole: '営業部',
      pl_email: 'm.inoue@example.com',
      pl_phone: '03-1234-5678',
      pl_registrationkey: 'standard-contact-1',
    }])
    expect(calls[0]).not.toHaveProperty('pl_registeredat')
    expect(calls[0]).not.toHaveProperty('createdby')
  })
})
