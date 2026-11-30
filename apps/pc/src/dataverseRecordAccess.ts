import { getClient } from '@microsoft/power-apps/data'
import { useEffect, useState } from 'react'
import { isDataverseGuid } from './dataverseIds'
import { partnerLedgerDataSourcesInfo } from './dataverseRuntimeDataSourcesInfo'

type AccessTarget = 'pl_partner' | 'pl_contact'
export type RecordWriteAccess = 'write' | 'read-only' | 'unknown'

export function recordWriteAccess(response: Record<string, unknown> | undefined): RecordWriteAccess {
  const rights = response?.AccessRights
  if (typeof rights !== 'string' || !rights.trim()) return 'unknown'
  const flags = rights.split(',').map(flag => flag.trim())
  if (flags.includes('WriteAccess')) return 'write'
  if (flags.includes('ReadAccess')) return 'read-only'
  return 'unknown'
}

/** 現在の利用者の権限を表示するために使う。更新時の認可はサーバーが再評価する。 */
export async function getRecordWriteAccess(userId: string, entity: AccessTarget, recordId: string): Promise<RecordWriteAccess> {
  if (!isDataverseGuid(userId) || !isDataverseGuid(recordId)) return 'unknown'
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
    return result.success ? recordWriteAccess(result.data) : 'unknown'
  } catch {
    return 'unknown'
  }
}

export function useRecordWriteAccess(userId: string | undefined, entity: AccessTarget, recordId: string): RecordWriteAccess | 'checking' {
  const key = userId ? `${userId}/${entity}/${recordId}` : undefined
  const [resolved, setResolved] = useState<{key: string; access: RecordWriteAccess}>()
  useEffect(() => {
    if (!key || !userId) return
    let current = true
    void getRecordWriteAccess(userId, entity, recordId).then(access => {
      if (current) setResolved({key, access})
    })
    return () => { current = false }
  }, [key, userId, entity, recordId])
  if (!key) return 'unknown'
  return resolved?.key === key ? resolved.access : 'checking'
}
