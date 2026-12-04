// 見た目の確認用（開発専用）：@microsoft/power-apps/data の getClient の代わり。
// 読み取りは fixtures の表を返し、書き込みはメモリ上で成功したことにする（Dataverse には送らない）。
// 見本が無い表は空の一覧を返す。呼ばれた操作は console に出すので、足りない見本を見つけられる。
//
// 実機の Dataverse は filter で行を絞って返す。アプリ側のパーサーは「絞られている前提」で
// 矛盾する行（非Activeなど）を拒否するので、見本でも簡易な OData filter（eq / ne / and / or / contains）を評価する。
import { directContractUpdateSettings, PREVIEW_USER_ID, tables } from './fixtures'
import { normalizePartnerNameForCheck, normalizePhoneDigits } from '../partnerDuplicateCheck'

type Result<T> = { success: boolean; data: T; error?: unknown }
type Row = Record<string, unknown>
type Options = { filter?: string; top?: number } | undefined
const ok = <T>(data: T): Result<T> => ({ success: true, data })
const log = (...args: unknown[]) => console.info('[preview data]', ...args)
const newId = () => crypto.randomUUID()

// ---- 簡易 OData filter ----
const tokenPattern = /\s*('(?:[^']|'')*'|\(|\)|,|[^\s(),']+)/gy

function tokenize(source: string): string[] {
  const tokens: string[] = []
  tokenPattern.lastIndex = 0
  let match: RegExpExecArray | null
  while (tokenPattern.lastIndex < source.length && (match = tokenPattern.exec(source))) tokens.push(match[1])
  return tokens
}

function literalValue(token: string): unknown {
  if (token.startsWith("'")) return token.slice(1, -1).replace(/''/g, "'")
  if (token === 'true') return true
  if (token === 'false') return false
  if (token === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(token)) return Number(token)
  return token // GUID など
}

function sameValue(actual: unknown, expected: unknown): boolean {
  if (expected === null) return actual === null || actual === undefined
  if (actual === null || actual === undefined) return false
  if (typeof expected === 'boolean' || typeof actual === 'boolean') return actual === expected
  if (typeof expected === 'number' || typeof actual === 'number') return Number(actual) === Number(expected)
  return String(actual).toLowerCase() === String(expected).toLowerCase()
}

/** contains() の [x] エスケープ（Dataverse の LIKE ワイルドカード対策）を外す。 */
const unescapeLike = (text: string) => text.replace(/\[([[%_])\]/g, '$1')

function compileFilter(filter: string): (row: Row) => boolean {
  // ロールを持つか（直接・チーム経由、peopleDirectory の roleHolderFilter）は、見本では行の印の列で判定する。
  // PL 承認なら __approvalmember、それ以外（管理者のロール）なら __isadmin。
  // メールアドレスの有無とゲストの除外（承認者の一覧）は、見本では全員が条件を満たす扱いにする。
  const tokens = tokenize(filter
    .replace(/\(systemuserroles_association\/any\(r:([^)]*)\) or teammembership_association\/any\(t:t\/teamroles_association\/any\(r:[^)]*\)\)\)/g,
      (_match, names: string) => names.includes("'PL 承認'") ? '__approvalmember eq true' : '__isadmin eq true')
    .replace(/ and internalemailaddress ne null and not contains\(domainname,'#ext#'\)/g, ''))
  let position = 0
  const peek = () => tokens[position]
  const next = () => tokens[position++]
  const expect = (token: string) => { if (next() !== token) throw new Error(`filter: '${token}' が必要です`) }

  const parseOr = (): ((row: Row) => boolean) => {
    let left = parseAnd()
    while (peek() === 'or') { next(); const l = left; const r = parseAnd(); left = row => l(row) || r(row) }
    return left
  }
  const parseAnd = (): ((row: Row) => boolean) => {
    let left = parsePrimary()
    while (peek() === 'and') { next(); const l = left; const r = parsePrimary(); left = row => l(row) && r(row) }
    return left
  }
  const parsePrimary = (): ((row: Row) => boolean) => {
    if (peek() === '(') { next(); const inner = parseOr(); expect(')'); return inner }
    if (peek() === 'contains') {
      next(); expect('(')
      const field = next(); expect(',')
      const needle = String(literalValue(next())); expect(')')
      const text = unescapeLike(needle).toLowerCase()
      return row => String(row[field] ?? '').toLowerCase().includes(text)
    }
    const field = next()
    const operator = next()
    const expected = literalValue(next())
    if (operator === 'eq') return row => sameValue(row[field], expected)
    if (operator === 'ne') return row => !sameValue(row[field], expected)
    throw new Error(`filter: 演算子 '${operator}' は未対応です`)
  }
  const predicate = parseOr()
  if (position < tokens.length) throw new Error(`filter: 解釈できない部分があります（${tokens.slice(position).join(' ')}）`)
  return predicate
}

function select(table: string, options: Options): Row[] {
  let rows = tables[table] ?? []
  if (table === 'pl_settingses' && new URLSearchParams(window.location.search).has('contractUpdateDirect')) rows = directContractUpdateSettings
  if (table === 'pl_settingses' && new URLSearchParams(window.location.search).has('tradeDirect')) {
    rows = rows.map(row => ({...row, pl_policyjson: JSON.stringify({...JSON.parse(String(row.pl_policyjson)), tradingStatus: false})}))
  }
  if (options?.filter) {
    try {
      rows = rows.filter(compileFilter(options.filter))
    } catch (error) {
      log('filter を評価できないので絞り込まずに返す', table, options.filter, String(error))
    }
  }
  if (typeof options?.top === 'number') rows = rows.slice(0, options.top)
  return structuredClone(rows)
}

const primaryKey = (table: string) => `${table.replace(/s$/, '')}id`
const boundRecord = (value: unknown) => typeof value === 'string' ? value.match(/\(([^)]+)\)$/)?.[1] : undefined

const client = {
  async retrieveMultipleRecordsAsync(table: string, options?: Options): Promise<Result<unknown[]>> {
    const rows = select(table, options)
    log('list', table, tables[table] ? `${rows.length}件` : '見本なし（空）')
    return ok(rows)
  },
  async retrieveRecordAsync(table: string, recordId: string): Promise<Result<unknown>> {
    const key = primaryKey(table)
    const row = (tables[table] ?? []).find(r => String(r[key] ?? '').toLowerCase() === recordId.toLowerCase())
    log('get', table, recordId, row ? 'あり' : tables[table] ? 'なし' : '見本なし')
    return row ? ok(structuredClone(row)) : { success: false, data: undefined, error: new Error('preview: not found') }
  },
  async createRecordAsync(table: string, record: Record<string, unknown>): Promise<Result<unknown>> {
    const row: Row = { ...record, [primaryKey(table)]: newId() }
    if (table === 'pl_requests') {
      row._pl_partnerlookup_value = boundRecord(record['pl_PartnerLookup@odata.bind'])
      row._pl_contractlookup_value = boundRecord(record['pl_ContractLookup@odata.bind'])
      row._pl_requestinguserlookup_value = PREVIEW_USER_ID
      row.pl_requeststatuscode = '下書き'
      row.statecode = 0
    }
    if (table === 'pl_submissionversions') {
      row._pl_requestlookup_value = boundRecord(record['pl_RequestLookup@odata.bind'])
      row.pl_submissionstatuscode = '下書き'
      row.statecode = 0
    }
    ;(tables[table] ??= []).push(row)
    log('create', table, record)
    return ok(row)
  },
  async updateRecordAsync(table: string, recordId: string, changes: Record<string, unknown>): Promise<Result<unknown>> {
    const key = primaryKey(table)
    const row = (tables[table] ?? []).find(r => String(r[key] ?? '').toLowerCase() === recordId.toLowerCase())
    if (row) {
      Object.assign(row, changes)
      if (table === 'pl_requests' && changes.pl_requeststatuscode === '提出中') {
        row.pl_requestedat = new Date().toISOString()
        const draft = tables.pl_submissionversions.find(version => version._pl_requestlookup_value === recordId && version.pl_submissionstatuscode === '下書き')
        if (draft) Object.assign(draft, {pl_submissionstatuscode: '提出済み', pl_submittedat: row.pl_requestedat, pl_versionnumber: 1})
      }
      if (table === 'pl_partners' && typeof changes.pl_tradingstatuscode === 'number') {
        const labels: Record<number, string> = {100000000: '未承認', 100000001: '取引中', 100000002: '休止中', 100000003: '終了'}
        const label = labels[changes.pl_tradingstatuscode]
        row.pl_tradingstatuscodename = label
        row['pl_tradingstatuscode@OData.Community.Display.V1.FormattedValue'] = label
      }
      if (table === 'pl_contacts' && typeof changes.pl_statuscode === 'number') {
        const label = changes.pl_statuscode === 100000000 ? '在籍'
          : changes.pl_statuscode === 100000001 ? '休職'
            : changes.pl_statuscode === 100000002 ? '退職'
              : changes.pl_statuscode === 100000003 ? '削除済み'
                : undefined
        if (label) {
          row.pl_statuscodename = label
          row['pl_statuscode@OData.Community.Display.V1.FormattedValue'] = label
        }
        if (changes.pl_statuscode === 100000003) {
          row.pl_deletedat = new Date().toISOString()
          row.pl_deletedbylookupname = '確認 太郎'
        } else if (changes.pl_statuscode === 100000000) {
          row.pl_deletedreason = null
          row.pl_deletedat = null
          row.pl_deletedbylookupname = null
        }
      }
    }
    log('update', table, recordId, changes)
    return ok({ ...changes })
  },
  async deleteRecordAsync(table: string, recordId: string): Promise<Result<void>> {
    log('delete', table, recordId)
    return ok(undefined)
  },
  async executeAsync(request: unknown): Promise<Result<unknown>> {
    log('execute', request)
    const dvReq = (request as {dataverseRequest?: {action?: string; parameters?: {operationName?: string; body?: Record<string, unknown>}}})?.dataverseRequest
    if (dvReq?.action === 'customapi' && dvReq.parameters?.operationName === 'RetrievePrincipalAccess') {
      const target = dvReq.parameters.body?.Target
      const readOnly = target === JSON.stringify({'@odata.id': `pl_partners(${tables.pl_partners?.[1]?.pl_partnerid})`})
      return ok({AccessRights: readOnly ? 'ReadAccess, AppendToAccess' : 'ReadAccess, WriteAccess, AppendToAccess'})
    }
    if (dvReq?.action === 'customapi' && dvReq.parameters?.operationName === 'pl_CheckPartnerDuplicate') {
      const body = dvReq.parameters.body ?? {}
      const targetName = normalizePartnerNameForCheck(typeof body.pl_companyname === 'string' ? body.pl_companyname : '')
      const targetPhone = normalizePhoneDigits(typeof body.pl_phone === 'string' ? body.pl_phone : '')
      const visibleMatches: Array<{partnerId: string; partnerName: string; mainOwnerId?: string; mainOwnerName?: string; reasons: string[]}> = []

      for (const row of tables.pl_partners ?? []) {
        if (row.statecode !== 0 || row.pl_tradingstatuscode === 100000003) continue
        const reasons: string[] = []
        if (targetName && normalizePartnerNameForCheck(String(row.pl_name ?? '')) === targetName) reasons.push('name')
        if (targetPhone && normalizePhoneDigits(String(row.pl_phone ?? '')) === targetPhone) reasons.push('phone')
        if (reasons.length > 0) {
          visibleMatches.push({
            partnerId: String(row.pl_partnerid),
            partnerName: String(row.pl_name),
            mainOwnerId: typeof row._pl_mainownerlookup_value === 'string' ? row._pl_mainownerlookup_value : undefined,
            mainOwnerName: typeof row.pl_mainownerlookupname === 'string' ? row.pl_mainownerlookupname : undefined,
            reasons,
          })
        }
      }

      // プレビュー用の閲覧権限外サンプル取引先（U3 確認用）
      const hiddenReasons: string[] = []
      if (targetName && targetName === normalizePartnerNameForCheck('非公開テスト株式会社')) hiddenReasons.push('name')
      if (targetPhone && targetPhone === normalizePhoneDigits('03-9999-8888')) hiddenReasons.push('phone')
      const hasHiddenMatch = hiddenReasons.length > 0

      return ok({
        pl_resultjson: JSON.stringify({
          checkLogId: newId(),
          visibleMatches,
          hasHiddenMatch,
          hiddenReasons,
          contactsToRequestAccess: hasHiddenMatch
            ? [{mainOwnerName: '見本 花子', mainOwnerEmail: 'user2@example.invalid'}]
            : [],
        }),
      })
    }
    return ok({ partnerId: newId(), contactId: newId(), isReplay: false })
  },
}

export function getClient() {
  return client
}
