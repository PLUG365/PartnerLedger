import { describe, expect, it } from 'vitest'
import { contractDateOrderProblem, contractDeadlineAlerts, diffContractChanges, localDateKey, renewalEndDateNotice } from './contractChange'

const contract = {
  id: '11111111-1111-4111-8111-111111111111',
  name: '基本取引契約',
  partnerId: '22222222-2222-4222-8222-222222222222',
  status: '締結済み' as const,
  endDate: '2027-03-31',
  noticeDate: '2027-01-31',
  decisionDate: '2027-01-15',
  autoRenew: true,
  link: 'https://example.test/contracts/1',
}

const same = {
  name: '基本取引契約', statusCode: 100000000, endDate: '2027-03-31T00:00:00.000Z', noticeDate: '2027-01-31T00:00:00.000Z',
  decisionDate: '2027-01-15T00:00:00.000Z', autoRenew: true, link: 'https://example.test/contracts/1',
}

describe('契約の変更点', () => {
  it('今の値と同じなら変更なし', () => {
    expect(diffContractChanges(contract, same)).toEqual([])
  })

  it('変えた項目だけを決まった順で返す', () => {
    expect(diffContractChanges(contract, {...same, link: null, endDate: '2028-03-31T00:00:00.000Z', statusCode: 100000001})).toEqual([
      {attribute: 'pl_contractstatuscode', value: 100000001},
      {attribute: 'pl_enddate', value: '2028-03-31T00:00:00.000Z'},
      {attribute: 'pl_link', value: null},
    ])
  })

  it('自動更新の未設定は「なし」と同じに扱い、リンクの「未登録」は空と同じに扱う', () => {
    const blank = {...contract, autoRenew: undefined, link: '未登録'}
    expect(diffContractChanges(blank, {...same, autoRenew: false, link: null})).toEqual([])
  })
})

describe('期限の前後関係', () => {
  it('解約通知期限・更新判断期限が契約終了日より後なら誤り', () => {
    expect(contractDateOrderProblem({endDate: '2027-03-31', noticeDate: '2027-04-01'})).toMatch(/解約通知期限/)
    expect(contractDateOrderProblem({endDate: '2027-03-31', decisionDate: '2027-04-01'})).toMatch(/更新判断期限/)
  })

  it('同じ日・前の日・終了日なしは問題なし', () => {
    expect(contractDateOrderProblem({endDate: '2027-03-31', noticeDate: '2027-03-31', decisionDate: '2027-01-01'})).toBeUndefined()
    expect(contractDateOrderProblem({noticeDate: '2030-01-01'})).toBeUndefined()
  })
})

describe('更新で終了日が今のまま', () => {
  it('更新で終了日が同じなら注意を出し、終了や日付の変更では出さない', () => {
    expect(renewalEndDateNotice(contract, '更新', '2027-03-31')).toMatch(/新しい契約終了日/)
    expect(renewalEndDateNotice(contract, '更新', '2028-03-31')).toBeUndefined()
    expect(renewalEndDateNotice(contract, '終了', '2027-03-31')).toBeUndefined()
  })
})

describe('期限の目立たせ', () => {
  it('過ぎた期限・当日・30日以内を返し、31日以上先は返さない', () => {
    expect(contractDeadlineAlerts(contract, '2027-01-20')).toEqual([
      {label: '解約通知期限', tone: 'warning', text: '解約通知期限まであと11日'},
      {label: '更新判断期限', tone: 'error', text: '更新判断期限を過ぎています'},
    ])
    expect(contractDeadlineAlerts(contract, '2027-03-31')).toContainEqual({label: '契約終了日', tone: 'warning', text: '今日が契約終了日です'})
    expect(contractDeadlineAlerts(contract, '2026-11-01')).toEqual([])
  })

  it('終了した契約には出さない', () => {
    expect(contractDeadlineAlerts({...contract, status: '終了'}, '2028-01-01')).toEqual([])
  })

  it('端末の日付を YYYY-MM-DD にする', () => {
    expect(localDateKey(new Date(2026, 11, 3, 23, 59))).toBe('2026-12-03')
  })
})
