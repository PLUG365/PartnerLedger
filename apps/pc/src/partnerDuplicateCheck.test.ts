import { describe, expect, it, vi } from 'vitest'
import {
  createPartnerDuplicateCheckApi,
  findDuplicateContacts,
  formatContactDuplicateReasons,
  formatPartnerDuplicateReasons,
  hasAnyPartnerDuplicate,
  normalizePartnerNameForCheck,
  normalizePhoneDigits,
  parsePartnerDuplicateCheckJson,
  PartnerDuplicateCheckError,
} from './partnerDuplicateCheck'
import type { ContactDirectoryItem } from './contactDirectory'

const partnerA = '11111111-1111-4111-8111-111111111111'
const partnerB = '22222222-2222-4222-8222-222222222222'
const checkLogId = '99999999-9999-4999-8999-999999999999'

describe('取引先・担当者の重複チェック契約', () => {
  it('会社名の全角半角・空白・日英法人格と電話番号のハイフンを正規化する', () => {
    expect(normalizePartnerNameForCheck(' 株式会社　青空商事 ')).toBe('青空商事')
    expect(normalizePartnerNameForCheck('NIKKO SEKKEI CO.,LTD.')).toBe('NIKKOSEKKEI')
    expect(normalizePartnerNameForCheck('ＮＩＫＫＯ　ＳＥＫＫＥＩ')).toBe('NIKKOSEKKEI')
    expect(normalizePhoneDigits('０３－１２３４－５６７８')).toBe('0312345678')
    expect(normalizePhoneDigits('12345')).toBe('')
  })

  it('サーバー応答JSONから可視候補とU3権限外候補を厳密に解析する', () => {
    const parsed = parsePartnerDuplicateCheckJson(JSON.stringify({
      checkLogId,
      visibleMatches: [{partnerId: partnerA, partnerName: '株式会社テスト', mainOwnerName: '田中 健一', reasons: ['name']}],
      hasHiddenMatch: true,
      hiddenReasons: ['phone'],
      contactsToRequestAccess: [{mainOwnerName: '見本 花子', mainOwnerEmail: 'hanako@example.invalid'}],
    }))
    expect(hasAnyPartnerDuplicate(parsed)).toBe(true)
    expect(parsed.visibleMatches[0].partnerId).toBe(partnerA)
    expect(parsed.contactsToRequestAccess[0]).toEqual({mainOwnerName: '見本 花子', mainOwnerEmail: 'hanako@example.invalid'})
    expect(formatPartnerDuplicateReasons(['name', 'phone'])).toBe('会社名が同じ・代表電話が同じ')
  })

  it('不正なJSONや照合ID欠落はfail-closedで拒否する', () => {
    expect(() => parsePartnerDuplicateCheckJson('')).toThrow(PartnerDuplicateCheckError)
    expect(() => parsePartnerDuplicateCheckJson('{')).toThrow(PartnerDuplicateCheckError)
    expect(() => parsePartnerDuplicateCheckJson(JSON.stringify({
      checkLogId: 'invalid',
      visibleMatches: [],
      hasHiddenMatch: false,
      hiddenReasons: [],
      contactsToRequestAccess: [],
    }))).toThrow(PartnerDuplicateCheckError)
  })

  it('短すぎる入力ではサーバー照会を行わず、レート制限・権限エラーを日本語へ変換する', async () => {
    const invoker = vi.fn()
    const api = createPartnerDuplicateCheckApi(invoker)
    const empty = await api.checkPartner({companyName: 'A', phone: '12345'})
    expect(hasAnyPartnerDuplicate(empty)).toBe(false)
    expect(invoker).not.toHaveBeenCalled()

    const rateLimitedApi = createPartnerDuplicateCheckApi(async () => ({
      success: false,
      error: new Error('短時間に重複チェックが集中したため一時的に制限しています。'),
    }))
    await expect(rateLimitedApi.checkPartner({companyName: 'テスト株式会社'}))
      .rejects.toMatchObject<Partial<PartnerDuplicateCheckError>>({code: 'rate-limited'})
  })

  it('同一取引先の在籍・休職担当者から氏名・メール一致を抽出し退職者と他社は除外する', () => {
    const contacts: ContactDirectoryItem[] = [
      {id: '33333333-3333-4333-8333-333333333333', name: '山田 太郎', partnerId: partnerA, partnerName: 'A社', email: 'taro@example.invalid', status: '在籍'},
      {id: '44444444-4444-4444-8444-444444444444', name: '山田 太郎', partnerId: partnerA, partnerName: 'A社', email: 'old@example.invalid', status: '退職'},
      {id: '55555555-5555-4555-8555-555555555555', name: '山田 太郎', partnerId: partnerB, partnerName: 'B社', email: 'taro@example.invalid', status: '在籍'},
    ]
    const dupes = findDuplicateContacts(contacts, {partnerId: partnerA, name: '山田　太郎', email: ' TARO@EXAMPLE.INVALID '})
    expect(dupes).toHaveLength(1)
    expect(dupes[0].contactId).toBe('33333333-3333-4333-8333-333333333333')
    expect(dupes[0].reasons).toEqual(['name', 'email'])
    expect(formatContactDuplicateReasons(dupes[0].reasons)).toBe('氏名が同じ・メールアドレスが同じ')
  })
})
