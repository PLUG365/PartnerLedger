import type { ContactDirectoryItem } from './contactDirectory'
import { isDataverseGuid } from './dataverseIds'
import { withDataverseErrorMessage } from './dataverseErrorMessage'

export type PartnerDuplicateReason = 'name' | 'phone'
export type ContactDuplicateReason = 'name' | 'email'

export type VisiblePartnerDuplicate = {
  partnerId: string
  partnerName: string
  mainOwnerId?: string
  mainOwnerName?: string
  reasons: PartnerDuplicateReason[]
}

export type HiddenOwnerContact = {
  mainOwnerName: string
  mainOwnerEmail: string
}

export type PartnerDuplicateCheckResult = {
  checkLogId: string
  visibleMatches: VisiblePartnerDuplicate[]
  hasHiddenMatch: boolean
  hiddenReasons: PartnerDuplicateReason[]
  contactsToRequestAccess: HiddenOwnerContact[]
}

export type ContactDuplicateCandidate = {
  contactId: string
  name: string
  departmentRole?: string
  email?: string
  reasons: ContactDuplicateReason[]
}

export type PartnerDuplicateCheckRequest = {
  companyName?: string
  phone?: string
}

export type PartnerDuplicateCheckApi = {
  checkPartner: (request: PartnerDuplicateCheckRequest) => Promise<PartnerDuplicateCheckResult>
}

export type ContactDuplicateCheckRequest = {
  partnerId: string
  name?: string
  email?: string
}

export type ContactDuplicateCheckApi = {
  checkContact: (request: ContactDuplicateCheckRequest) => Promise<ContactDuplicateCandidate[]>
}

export type PartnerDuplicateCheckErrorCode =
  | 'invalid-input'
  | 'rate-limited'
  | 'unauthorized'
  | 'invalid-response'
  | 'transport-error'

export class PartnerDuplicateCheckError extends Error {
  readonly code: PartnerDuplicateCheckErrorCode

  constructor(message: string, code: PartnerDuplicateCheckErrorCode) {
    super(message)
    this.name = 'PartnerDuplicateCheckError'
    this.code = code
  }
}

const edgeCorporateDesignators = [
  '特定非営利活動法人',
  '一般社団法人',
  '一般財団法人',
  '公益社団法人',
  '公益財団法人',
  '社会福祉法人',
  '独立行政法人',
  '株式会社',
  '有限会社',
  '合同会社',
  '合資会社',
  '合名会社',
  '医療法人',
  '学校法人',
  '宗教法人',
  '(株)',
  '(有)',
  'CORPORATION',
  'CO.,LTD.',
  'CO.,LTD',
  'CO.LTD.',
  'CO.LTD',
  'CORP.',
  'INC.',
  'LTD.',
  'K.K.',
  'G.K.',
  'LLC',
]

export const MIN_PARTNER_NAME_LENGTH = 2
export const MIN_PHONE_DIGITS = 6

export function normalizePartnerNameForCheck(input?: string): string {
  if (!input || !input.trim()) return ''
  let current = input.normalize('NFKC').replace(/\s+/g, '').toUpperCase()
  let changed = true
  while (changed && current.length > 0) {
    changed = false
    for (const designator of edgeCorporateDesignators) {
      if (current.startsWith(designator)) {
        current = current.slice(designator.length)
        changed = true
      }
      if (current.endsWith(designator)) {
        current = current.slice(0, current.length - designator.length)
        changed = true
      }
      if (!current) break
    }
  }
  return current
}

export function normalizePhoneDigits(input?: string): string {
  if (!input || !input.trim()) return ''
  const digits = input.normalize('NFKC').replace(/[^0-9]/g, '')
  return digits.length >= MIN_PHONE_DIGITS ? digits : ''
}

export function normalizeContactName(input?: string): string {
  if (!input || !input.trim()) return ''
  return input.normalize('NFKC').replace(/\s+/g, '').toLocaleLowerCase('ja-JP')
}

export function normalizeContactEmail(input?: string): string {
  if (!input || !input.trim()) return ''
  return input.normalize('NFKC').trim().toLowerCase()
}

export function hasAnyPartnerDuplicate(result: PartnerDuplicateCheckResult): boolean {
  return result.visibleMatches.length > 0 || result.hasHiddenMatch
}

/** サーバー（PartnerStandardCreateContract）と同じく、前後の空白を除いた保存名の完全一致で判定する。 */
export function hasExactNameMatch(result: PartnerDuplicateCheckResult, companyName: string | undefined): boolean {
  const name = companyName?.trim()
  return Boolean(name) && result.visibleMatches.some(match => match.partnerName.trim() === name)
}

export const exactNameRejectionMessage = '同じ会社名の取引先がすでに登録されているため、新しく登録できません。既存の取引先を確認してください。担当者を追加できないときは主担当に編集権限を依頼してください。'

export function formatPartnerDuplicateReasons(reasons: readonly PartnerDuplicateReason[]): string {
  const labels: string[] = []
  if (reasons.includes('name')) labels.push('会社名が同じ')
  if (reasons.includes('phone')) labels.push('代表電話が同じ')
  return labels.join('・') || '登録内容が一致'
}

export function formatContactDuplicateReasons(reasons: readonly ContactDuplicateReason[]): string {
  const labels: string[] = []
  if (reasons.includes('name')) labels.push('氏名が同じ')
  if (reasons.includes('email')) labels.push('メールアドレスが同じ')
  return labels.join('・') || '登録内容が一致'
}

export type ContactDuplicatePageResult = {success: boolean; data: unknown; skipToken?: string}
/** 取引先1社の担当者を1ページ取得する。partnerId は検証済みのGUID。 */
export type ContactDuplicatePageFetcher = (partnerId: string, skipToken?: string) => Promise<ContactDuplicatePageResult>

/** 1社の担当者がこれを超えたら、照合しきれないので失敗にする（警告を出さずに通さない）。 */
export const CONTACT_DUPLICATE_MAX_PAGES = 20

/**
 * 担当者の重複照合。照合先の取引先に絞って問い合わせ、続きのページ（skipToken）を最後までたどる。
 * 一覧画面用の取得（1ページ分だけ）を流用すると、件数が多いときに照合から漏れるため分けている。
 */
export function createContactDuplicateCheckApi(
  fetchPage: ContactDuplicatePageFetcher,
  parseContacts: (data: unknown[]) => ContactDirectoryItem[],
): ContactDuplicateCheckApi {
  return {
    checkContact: async request => {
      const partnerId = request.partnerId.trim()
      if (!partnerId) return []
      if (!isDataverseGuid(partnerId)) throw new PartnerDuplicateCheckError('取引先の指定が不正です。', 'invalid-input')
      if (!normalizeContactName(request.name) && !normalizeContactEmail(request.email)) return []

      const rows: unknown[] = []
      let skipToken: string | undefined
      for (let page = 0; page < CONTACT_DUPLICATE_MAX_PAGES; page++) {
        const result = await fetchPage(partnerId, skipToken)
        if (!result.success) throw new PartnerDuplicateCheckError('担当者の重複チェックを実行できませんでした。', 'transport-error')
        if (!Array.isArray(result.data)) throw new PartnerDuplicateCheckError('担当者の重複チェックの応答形式が不正です。', 'invalid-response')
        rows.push(...result.data)
        skipToken = result.skipToken?.trim() || undefined
        if (!skipToken) return findDuplicateContacts(parseContacts(rows), {...request, partnerId})
      }
      throw new PartnerDuplicateCheckError('担当者が多すぎて重複チェックを終えられませんでした。', 'invalid-response')
    },
  }
}

export function findDuplicateContacts(
  contacts: readonly ContactDirectoryItem[],
  request: ContactDuplicateCheckRequest,
): ContactDuplicateCandidate[] {
  const partnerId = request.partnerId.trim().toLowerCase()
  if (!partnerId) return []
  const normalizedName = normalizeContactName(request.name)
  const normalizedEmail = normalizeContactEmail(request.email)
  if (!normalizedName && !normalizedEmail) return []

  const results: ContactDuplicateCandidate[] = []
  for (const contact of contacts) {
    if (contact.partnerId.toLowerCase() !== partnerId) continue
    if (contact.status === '退職') continue
    const reasons: ContactDuplicateReason[] = []
    if (normalizedName && normalizeContactName(contact.name) === normalizedName) {
      reasons.push('name')
    }
    if (normalizedEmail && normalizeContactEmail(contact.email) === normalizedEmail) {
      reasons.push('email')
    }
    if (reasons.length > 0) {
      results.push({
        contactId: contact.id,
        name: contact.name,
        departmentRole: contact.departmentRole,
        email: contact.email,
        reasons,
      })
    }
  }
  return results
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseReasons(raw: unknown): PartnerDuplicateReason[] {
  if (!Array.isArray(raw)) throw new PartnerDuplicateCheckError('重複チェックの応答形式が不正です。', 'invalid-response')
  const reasons: PartnerDuplicateReason[] = []
  for (const item of raw) {
    if (item === 'name' || item === 'phone') {
      if (!reasons.includes(item)) reasons.push(item)
    } else {
      throw new PartnerDuplicateCheckError('重複チェックの一致理由が不正です。', 'invalid-response')
    }
  }
  return reasons
}

export function parsePartnerDuplicateCheckJson(rawJson: unknown): PartnerDuplicateCheckResult {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    throw new PartnerDuplicateCheckError('重複チェックの応答が空です。', 'invalid-response')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new PartnerDuplicateCheckError('重複チェックの応答を読み取れませんでした。', 'invalid-response')
  }
  if (!isRecord(parsed)) {
    throw new PartnerDuplicateCheckError('重複チェックの応答形式が不正です。', 'invalid-response')
  }

  const checkLogId = typeof parsed.checkLogId === 'string' ? parsed.checkLogId.trim() : ''
  if (!isDataverseGuid(checkLogId)) {
    throw new PartnerDuplicateCheckError('重複チェックの照合記録を確認できませんでした。', 'invalid-response')
  }

  if (!Array.isArray(parsed.visibleMatches) || typeof parsed.hasHiddenMatch !== 'boolean' || !Array.isArray(parsed.contactsToRequestAccess)) {
    throw new PartnerDuplicateCheckError('重複チェックの応答形式が不正です。', 'invalid-response')
  }

  const visibleMatches: VisiblePartnerDuplicate[] = parsed.visibleMatches.map(entry => {
    if (!isRecord(entry)) throw new PartnerDuplicateCheckError('重複候補の形式が不正です。', 'invalid-response')
    const partnerId = typeof entry.partnerId === 'string' ? entry.partnerId.trim() : ''
    const partnerName = typeof entry.partnerName === 'string' ? entry.partnerName.trim() : ''
    if (!isDataverseGuid(partnerId) || !partnerName) {
      throw new PartnerDuplicateCheckError('重複候補の情報が不足しています。', 'invalid-response')
    }
    const mainOwnerName = typeof entry.mainOwnerName === 'string' && entry.mainOwnerName.trim()
      ? entry.mainOwnerName.trim()
      : undefined
    const mainOwnerId = typeof entry.mainOwnerId === 'string' && isDataverseGuid(entry.mainOwnerId) ? entry.mainOwnerId : undefined
    return {
      partnerId,
      partnerName,
      ...(mainOwnerId ? {mainOwnerId} : {}),
      mainOwnerName,
      reasons: parseReasons(entry.reasons),
    }
  })

  const hiddenReasons = parseReasons(parsed.hiddenReasons)
  const contactsToRequestAccess: HiddenOwnerContact[] = parsed.contactsToRequestAccess.map(entry => {
    if (!isRecord(entry)) throw new PartnerDuplicateCheckError('主担当連絡先の形式が不正です。', 'invalid-response')
    const mainOwnerName = typeof entry.mainOwnerName === 'string' ? entry.mainOwnerName.trim() : ''
    const mainOwnerEmail = typeof entry.mainOwnerEmail === 'string' ? entry.mainOwnerEmail.trim() : ''
    if (!mainOwnerName || !mainOwnerEmail) {
      throw new PartnerDuplicateCheckError('主担当連絡先の情報が不足しています。', 'invalid-response')
    }
    return {mainOwnerName, mainOwnerEmail}
  })

  return {
    checkLogId,
    visibleMatches,
    hasHiddenMatch: parsed.hasHiddenMatch,
    hiddenReasons,
    contactsToRequestAccess,
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) return withDataverseErrorMessage(error.message)
  if (typeof error === 'string') return withDataverseErrorMessage(error)
  const message = error && typeof error === 'object' ? (error as {message?: unknown}).message : undefined
  const direct = typeof message === 'string' ? withDataverseErrorMessage(message) : ''
  try {
    return `${direct} ${JSON.stringify(error ?? '')}`.trim()
  } catch {
    return direct
  }
}

export type PartnerDuplicateCheckInvoker = (input: {
  pl_companyname: string
  pl_phone: string
}) => Promise<{success: boolean; data?: unknown; error?: unknown}>

export function createPartnerDuplicateCheckApi(invoker: PartnerDuplicateCheckInvoker): PartnerDuplicateCheckApi {
  return {
    checkPartner: async request => {
      const normalizedName = normalizePartnerNameForCheck(request.companyName)
      const normalizedPhone = normalizePhoneDigits(request.phone)
      if (normalizedName.length < MIN_PARTNER_NAME_LENGTH && !normalizedPhone) {
        return {
          checkLogId: '',
          visibleMatches: [],
          hasHiddenMatch: false,
          hiddenReasons: [],
          contactsToRequestAccess: [],
        }
      }

      let result: {success: boolean; data?: unknown; error?: unknown}
      try {
        result = await invoker({
          pl_companyname: (request.companyName ?? '').trim(),
          pl_phone: (request.phone ?? '').trim(),
        })
      } catch (error) {
        throw mapCheckFailure(error)
      }

      if (!result.success) {
        throw mapCheckFailure(result.error)
      }

      const payload = isRecord(result.data) ? result.data.pl_resultjson : undefined
      return parsePartnerDuplicateCheckJson(payload)
    },
  }
}

function mapCheckFailure(error: unknown): PartnerDuplicateCheckError {
  const text = errorText(error)
  if (text.includes('制限') || text.includes('RATE_LIMIT')) {
    return new PartnerDuplicateCheckError('短時間に重複チェックが集中したため一時的に制限しています。少し待ってからもう一度お試しください。', 'rate-limited')
  }
  if (text.includes('権限がありません')) {
    return new PartnerDuplicateCheckError('重複チェックを実行する権限がありません。', 'unauthorized')
  }
  return new PartnerDuplicateCheckError('重複チェックを実行できませんでした。通信状況を確認してもう一度お試しください。', 'transport-error')
}
