import { getClient } from '@microsoft/power-apps/data'
import { useEffect, useState } from 'react'
import { isDataverseGuid } from './dataverseIds'
import { partnerLedgerDataSourcesInfo } from './dataverseRuntimeDataSourcesInfo'

type AccessTarget = 'pl_partner' | 'pl_contact' | 'pl_contract'
export type RecordWriteAccess = 'write' | 'read-only' | 'unknown'

function accessFlags(response: Record<string, unknown> | undefined): string[] | undefined {
  const rights = response?.AccessRights
  return typeof rights === 'string' && rights.trim() ? rights.split(',').map(flag => flag.trim()) : undefined
}

export function recordWriteAccess(response: Record<string, unknown> | undefined): RecordWriteAccess {
  const flags = accessFlags(response)
  if (!flags) return 'unknown'
  if (flags.includes('WriteAccess')) return 'write'
  if (flags.includes('ReadAccess')) return 'read-only'
  return 'unknown'
}

/** 現在の利用者の権限を表示するために使う。更新時の認可はサーバーが再評価する。 */
async function getRecordAccess(userId: string, entity: AccessTarget, recordId: string): Promise<Record<string, unknown> | undefined> {
  if (!isDataverseGuid(userId) || !isDataverseGuid(recordId)) return undefined
  try {
    // SDK 1.3.1 stringifies object-typed OData function parameters with String(value).
    // Supply the JSON literal so the SDK can encode it as the parameter alias.
    const result = await getClient(partnerLedgerDataSourcesInfo).executeAsync<{id: string; Target: string}, Record<string, unknown>>({
      dataverseRequest: {
        action: 'customapi',
        parameters: {
          tableName: 'retrieveprincipalaccess',
          operationName: 'RetrievePrincipalAccess',
          body: {id: userId, Target: JSON.stringify({'@odata.id': `${entity}s(${recordId})`})},
        },
      },
    })
    return result.success ? result.data : undefined
  } catch {
    return undefined
  }
}

export async function getRecordWriteAccess(userId: string, entity: AccessTarget, recordId: string): Promise<RecordWriteAccess> {
  return recordWriteAccess(await getRecordAccess(userId, entity, recordId))
}

function useRecordAccess(userId: string | undefined, entity: AccessTarget, recordId: string) {
  const [attempt, setAttempt] = useState(0)
  const key = userId && recordId ? `${userId}/${entity}/${recordId}/${attempt}` : undefined
  const [resolved, setResolved] = useState<{key: string; response: Record<string, unknown> | undefined}>()
  useEffect(() => {
    if (!key || !userId) return
    let current = true
    void getRecordAccess(userId, entity, recordId).then(response => {
      if (current) setResolved({key, response})
    })
    return () => { current = false }
  }, [key, userId, entity, recordId])
  return {checking: Boolean(key && resolved?.key !== key), response: key && resolved?.key === key ? resolved.response : undefined, retry: () => setAttempt(value => value + 1)}
}

export function useRecordWritePermission(userId: string | undefined, entity: AccessTarget, recordId: string) {
  const {checking, response, retry} = useRecordAccess(userId, entity, recordId)
  return {access: checking ? 'checking' as const : recordWriteAccess(response), canAppendTo: accessFlags(response)?.includes('AppendToAccess'), retry}
}

export function partnerRegistrationAccess(response: Record<string, unknown> | undefined) {
  const flags = accessFlags(response)
  if (!flags) return 'unknown'
  if (!flags.includes('ReadAccess') || !flags.includes('WriteAccess')) return 'denied'
  return flags.includes('AppendToAccess') ? 'allowed' : 'missing-link'
}

export function usePartnerRegistrationAccess(userId: string | undefined, partnerId: string, kind: 'contact' | 'contract') {
  const {checking, response, retry} = useRecordAccess(userId, 'pl_partner', partnerId)
  const access = checking ? 'checking' : partnerRegistrationAccess(response)
  const message = access === 'checking' ? '取引先の権限を確認しています…'
    : access === 'unknown' ? '登録に必要な権限を確認できませんでした。権限を再確認してください。'
      : access === 'denied' ? `${kind === 'contact' ? '担当者' : '契約'}の追加には、この取引先の編集権限が必要です。主担当またはシステム管理者に確認してください。`
        : access === 'missing-link' ? 'この取引先に紐づける権限がありません。システム管理者に確認してください。' : undefined
  return {access, message, retry}
}
