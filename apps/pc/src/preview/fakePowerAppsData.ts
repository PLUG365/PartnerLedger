// 見た目の確認用（開発専用）：@microsoft/power-apps/data の getClient の代わり。
// 読み取りは fixtures の表を返し、書き込みはメモリ上で成功したことにする（Dataverse には送らない）。
// 見本が無い表は空の一覧を返す。呼ばれた操作は console に出すので、足りない見本を見つけられる。
import { tables } from './fixtures'

type Result<T> = { success: boolean; data: T; error?: unknown }
const ok = <T>(data: T): Result<T> => ({ success: true, data })
const log = (...args: unknown[]) => console.info('[preview data]', ...args)
const newId = () => crypto.randomUUID()

const client = {
  async retrieveMultipleRecordsAsync(table: string): Promise<Result<unknown[]>> {
    log('list', table, tables[table] ? `${tables[table].length}件` : '見本なし（空）')
    return ok(structuredClone(tables[table] ?? []))
  },
  async retrieveRecordAsync(table: string, recordId: string): Promise<Result<unknown>> {
    const row = (tables[table] ?? []).find(r => Object.values(r).includes(recordId))
    log('get', table, recordId, row ? 'あり' : 'なし')
    return row ? ok(structuredClone(row)) : { success: false, data: undefined, error: new Error('preview: not found') }
  },
  async createRecordAsync(table: string, record: Record<string, unknown>): Promise<Result<unknown>> {
    const row = { ...record, [`${table.replace(/s$/, '')}id`]: newId() }
    ;(tables[table] ??= []).push(row)
    log('create', table, record)
    return ok(row)
  },
  async updateRecordAsync(table: string, recordId: string, changes: Record<string, unknown>): Promise<Result<unknown>> {
    log('update', table, recordId, changes)
    return ok({ ...changes })
  },
  async deleteRecordAsync(table: string, recordId: string): Promise<Result<void>> {
    log('delete', table, recordId)
    return ok(undefined)
  },
  async executeAsync(request: unknown): Promise<Result<unknown>> {
    log('execute', request)
    return ok({ partnerId: newId(), contactId: newId(), isReplay: false })
  },
}

export function getClient() {
  return client
}
