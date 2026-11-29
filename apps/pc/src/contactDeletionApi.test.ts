import { describe, expect, it, vi } from 'vitest'
import {
  buildContactDeleteFields,
  buildContactRestoreFields,
  canDeleteContact,
  CONTACT_ACTIVE_STATUS_CODE,
  CONTACT_DELETE_REASON_MAX_LENGTH,
  CONTACT_DELETED_STATUS_CODE,
  ContactDeletionApiError,
  createContactDeletionApi,
} from './contactDeletionApi'

const contactId = '33333333-3333-4333-8333-333333333333'
const creatorId = '11111111-1111-4111-8111-111111111111'
const otherId = '22222222-2222-4222-8222-222222222222'

describe('担当者の論理削除・復元API契約', () => {
  it('登録本人とシステム管理者は削除可能、他人と退職済みは不可と判定する', () => {
    expect(canDeleteContact({status: '在籍', createdById: creatorId}, creatorId, false)).toBe(true)
    expect(canDeleteContact({status: '休職', createdById: creatorId.toUpperCase()}, creatorId, false)).toBe(true)
    expect(canDeleteContact({status: '在籍', createdById: creatorId}, otherId, false)).toBe(false)
    expect(canDeleteContact({status: '在籍', createdById: creatorId}, otherId, true)).toBe(true)
    expect(canDeleteContact({status: '在籍', createdById: undefined}, otherId, false)).toBe(false)
    expect(canDeleteContact({status: '退職', createdById: creatorId}, creatorId, true)).toBe(false)
  })

  it('削除ペイロードに削除済み状態・非アクティブ状態・トリム済み理由だけを含める', () => {
    expect(buildContactDeleteFields({contactId, reason: '  誤って二重登録したため  '})).toEqual({
      pl_statuscode: CONTACT_DELETED_STATUS_CODE,
      statecode: 1,
      statuscode: 2,
      pl_deletedreason: '誤って二重登録したため',
    })
  })

  it('復元ペイロードに在籍状態とアクティブ状態だけを含める', () => {
    expect(buildContactRestoreFields({contactId})).toEqual({
      pl_statuscode: CONTACT_ACTIVE_STATUS_CODE,
      statecode: 0,
      statuscode: 1,
    })
  })

  it('空の削除理由・500文字超・不正GUIDは送信前に拒否する', async () => {
    const invoker = vi.fn()
    const api = createContactDeletionApi(invoker)

    await expect(api.deleteContact({contactId, reason: '   '})).rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'required'})
    await expect(api.deleteContact({contactId, reason: 'あ'.repeat(CONTACT_DELETE_REASON_MAX_LENGTH + 1)})).rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'too-long'})
    await expect(api.deleteContact({contactId: 'not-a-guid', reason: '誤登録'})).rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'invalid-guid'})
    await expect(api.restoreContact({contactId: 'not-a-guid'})).rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'invalid-guid'})
    expect(invoker).not.toHaveBeenCalled()
  })

  it('サーバー側の進行中申請拒否や権限不足を分かりやすいエラーへ変換する', async () => {
    const activeApprovalApi = createContactDeletionApi(async () => ({
      success: false,
      error: new Error('進行中の承認申請の対象になっているため、この担当者は削除できません。'),
    }))
    await expect(activeApprovalApi.deleteContact({contactId, reason: '誤登録'}))
      .rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'active-approval'})

    const unauthorizedDeleteApi = createContactDeletionApi(async () => ({
      success: false,
      error: new Error('担当者の削除は登録した本人またはシステム管理者のみ実行できます。'),
    }))
    await expect(unauthorizedDeleteApi.deleteContact({contactId, reason: '誤登録'}))
      .rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'unauthorized'})

    const unauthorizedRestoreApi = createContactDeletionApi(async () => ({
      success: false,
      error: new Error('削除済み担当者の復元はシステム管理者のみ実行できます。'),
    }))
    await expect(unauthorizedRestoreApi.restoreContact({contactId}))
      .rejects.toMatchObject<Partial<ContactDeletionApiError>>({code: 'unauthorized'})
  })

  it('退職した担当者を在籍に戻すのは、在籍・有効の3列だけを送り、拒否理由を利用者向けに変換する', async () => {
    const calls: Array<[string, Record<string, unknown>]> = []
    const api = createContactDeletionApi(async (id, fields) => { calls.push([id, fields]); return {success: true} })
    await expect(api.reinstateContact({contactId})).resolves.toEqual({contactId})
    expect(calls).toEqual([[contactId, {pl_statuscode: 100000000, statecode: 0, statuscode: 1}]])
    await expect(api.reinstateContact({contactId: 'not-a-guid'})).rejects.toMatchObject({code: 'invalid-guid'})

    const rejectedBy = (message: string) => createContactDeletionApi(async () => ({success: false, error: new Error(message)}))
    await expect(rejectedBy('退職済み担当者を在籍に戻せるのはシステム管理者のみです。').reinstateContact({contactId}))
      .rejects.toMatchObject({code: 'unauthorized'})
    await expect(rejectedBy('所属の取引先が取引終了または無効のため、在籍に戻せません。').reinstateContact({contactId}))
      .rejects.toMatchObject({code: 'partner-closed'})
    await expect(createContactDeletionApi(async () => { throw new Error('offline') }).reinstateContact({contactId}))
      .rejects.toMatchObject({code: 'transport-error'})
  })
})
