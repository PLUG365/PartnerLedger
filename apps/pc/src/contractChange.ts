import type { ContractReadItem } from './contractReadModel'

// 契約の登録・直接更新・更新申請で共通に使う規則（2026-12-03 擬似UATの改善）。
// - 今の値と比べて、変えた項目だけを送る（何も変えていない申請・更新を出さない）
// - 解約通知期限・更新判断期限は契約終了日より後にしない
// - 一覧で、過ぎた期限と近い期限を目立たせる

export const CONTRACT_STATUS_EXECUTED = 100000000
export const CONTRACT_STATUS_ENDED = 100000001

export type ContractChange = {attribute: string; value: unknown}

/** 契約に保存された日付・入力された日付を YYYY-MM-DD にそろえる。空なら空文字。 */
export function contractDateKey(value?: string | null): string {
  return typeof value === 'string' ? value.trim().slice(0, 10) : ''
}

function currentStatusCode(contract: ContractReadItem): number | null {
  return contract.status === '締結済み' ? CONTRACT_STATUS_EXECUTED : contract.status === '終了' ? CONTRACT_STATUS_ENDED : null
}

function currentLink(contract: ContractReadItem): string | null {
  const link = contract.link?.trim()
  return link && link !== '未登録' ? link : null
}

/**
 * 検証済みの新しい値（日付は保存形式、空は null）と今の契約を比べ、変わった項目だけを決まった順で返す。
 * 自動更新は、未設定（undefined）を「なし」と同じに扱う。
 */
export function diffContractChanges(contract: ContractReadItem, next: {
  name: string
  statusCode: number
  endDate: string | null
  noticeDate: string | null
  decisionDate: string | null
  autoRenew: boolean
  link: string | null
}): ContractChange[] {
  const changes: ContractChange[] = []
  if (next.name !== contract.name.trim()) changes.push({attribute: 'pl_name', value: next.name})
  if (next.statusCode !== currentStatusCode(contract)) changes.push({attribute: 'pl_contractstatuscode', value: next.statusCode})
  if (contractDateKey(next.endDate) !== contractDateKey(contract.endDate)) changes.push({attribute: 'pl_enddate', value: next.endDate})
  if (contractDateKey(next.noticeDate) !== contractDateKey(contract.noticeDate)) changes.push({attribute: 'pl_noticedate', value: next.noticeDate})
  if (contractDateKey(next.decisionDate) !== contractDateKey(contract.decisionDate)) changes.push({attribute: 'pl_decisiondate', value: next.decisionDate})
  if (next.autoRenew !== (contract.autoRenew ?? false)) changes.push({attribute: 'pl_autorenew', value: next.autoRenew})
  if ((next.link ?? null) !== currentLink(contract)) changes.push({attribute: 'pl_link', value: next.link})
  return changes
}

export const CONTRACT_NO_CHANGE_MESSAGE = '今の契約から変わった項目がありません。変える項目を入力してください。'

/** 期限の前後関係の誤りを返す。問題なければ undefined。日付は YYYY-MM-DD か保存形式。 */
export function contractDateOrderProblem(dates: {endDate?: string | null; noticeDate?: string | null; decisionDate?: string | null}): string | undefined {
  const end = contractDateKey(dates.endDate)
  if (!end) return undefined
  const notice = contractDateKey(dates.noticeDate)
  if (notice && notice > end) return '解約通知期限は、契約終了日以前の日付にしてください。'
  const decision = contractDateKey(dates.decisionDate)
  if (decision && decision > end) return '更新判断期限は、契約終了日以前の日付にしてください。'
  return undefined
}

/** 「更新」を選んだのに契約終了日が今のままのときの注意。保存は止めない（書き間違いの修正だけの場合があるため）。 */
export function renewalEndDateNotice(contract: ContractReadItem, decision: '更新' | '終了', endDate: string): string | undefined {
  if (decision !== '更新' || !contract.endDate) return undefined
  if (contractDateKey(endDate) !== contractDateKey(contract.endDate)) return undefined
  return '契約終了日が今のままです。契約を更新するときは、新しい契約終了日と期限を入れてください。書き間違いを直すだけなら、このまま保存できます。'
}

export type ContractDeadlineAlert = {label: string; tone: 'error' | 'warning'; text: string}

const deadlineFields: {key: 'endDate' | 'noticeDate' | 'decisionDate'; label: string}[] = [
  {key: 'noticeDate', label: '解約通知期限'},
  {key: 'decisionDate', label: '更新判断期限'},
  {key: 'endDate', label: '契約終了日'},
]

/** 今日の日付（端末のその日）を YYYY-MM-DD で返す。 */
export function localDateKey(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86_400_000)
}

/**
 * 締結済みの契約について、過ぎた期限と30日以内の期限を返す。終了した契約・未設定の期限は対象外。
 * 30日は契約終了日の通知メールに合わせた目安（解約通知期限・更新判断期限も同じ幅で知らせる）。
 */
export function contractDeadlineAlerts(contract: ContractReadItem, todayKey: string): ContractDeadlineAlert[] {
  if (contract.status !== '締結済み') return []
  const alerts: ContractDeadlineAlert[] = []
  for (const field of deadlineFields) {
    const key = contractDateKey(contract[field.key])
    if (!key) continue
    const days = daysBetween(todayKey, key)
    if (days < 0) alerts.push({label: field.label, tone: 'error', text: `${field.label}を過ぎています`})
    else if (days === 0) alerts.push({label: field.label, tone: 'warning', text: `今日が${field.label}です`})
    else if (days <= 30) alerts.push({label: field.label, tone: 'warning', text: `${field.label}まであと${days}日`})
  }
  return alerts
}
