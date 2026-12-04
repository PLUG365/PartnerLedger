import { dataverseErrorSearchText } from './dataverseErrorMessage'
import { isDataverseGuid } from './dataverseIds'
import type { PartnerDirectoryItem } from './partnerDirectory'

export type PartnerEditTarget = 'companyName' | 'tradingStatus' | 'address' | 'phone' | 'mainOwner'

export function selectableMainOwners<T extends {id: string}>(owners: T[], currentMainOwnerId?: string): T[] {
  const current = currentMainOwnerId?.toLowerCase()
  return owners.filter(owner => owner.id.toLowerCase() !== current)
}

export type PartnerDirectUpdateInput = {
  partner: PartnerDirectoryItem
  target: PartnerEditTarget
  value: string
}

export type PartnerDirectUpdateService = {
  update: (partnerId: string, fields: Record<string, unknown>) => Promise<PartnerDirectUpdateOperationResult>
}

export type PartnerDirectUpdateOperationResult = {
  success: boolean
  data?: unknown
  error?: unknown
}

export type PartnerDirectUpdateApi = {
  updatePartner: (input: PartnerDirectUpdateInput) => Promise<{partnerId: string}>
}

export class PartnerDirectUpdateError extends Error {
  readonly code: 'required' | 'invalid-guid' | 'invalid-input' | 'too-long' | 'operation-rejected' | 'transport-error'

  constructor(message: string, code: PartnerDirectUpdateError['code']) {
    super(message)
    this.name = 'PartnerDirectUpdateError'
    this.code = code
  }
}

const tradingStatusCode: Record<string, number> = {
  '未承認': 100000000,
  '取引中': 100000001,
  '休止中': 100000002,
  '終了': 100000003,
}

function requiredPartnerId(partner: PartnerDirectoryItem): string {
  if (!isDataverseGuid(partner.id)) throw new PartnerDirectUpdateError('対象の取引先が正しくありません。', 'invalid-guid')
  return partner.id
}

function normalizedText(value: string, label: string, required: boolean): string | null {
  if (typeof value !== 'string') throw new PartnerDirectUpdateError(`${label}が不正です。`, 'invalid-input')
  const normalized = value.trim()
  if (required && !normalized) throw new PartnerDirectUpdateError(`${label}を指定してください。`, 'required')
  if (normalized.length > 200) throw new PartnerDirectUpdateError(`${label}は200文字以内で指定してください。`, 'too-long')
  return normalized || null
}

export function buildPartnerDirectUpdateFields(input: PartnerDirectUpdateInput): {partnerId: string; fields: Record<string, unknown>} {
  const partnerId = requiredPartnerId(input.partner)
  switch (input.target) {
    case 'companyName':
      return {partnerId, fields: {pl_name: normalizedText(input.value, '会社名', true)}}
    case 'tradingStatus': {
      const code = tradingStatusCode[input.value.trim()]
      if (code === undefined) throw new PartnerDirectUpdateError('取引状態が不正です。', 'invalid-input')
      return {partnerId, fields: {pl_tradingstatuscode: code}}
    }
    case 'address':
      return {partnerId, fields: {pl_address: normalizedText(input.value, '住所', false)}}
    case 'phone':
      return {partnerId, fields: {pl_phone: normalizedText(input.value, '代表電話', false)}}
    case 'mainOwner': {
      // 承認が不要な設定のときだけ使う。サーバー（PartnerStandardUpdate）が通常の利用者か・共有を確かめる。
      const owner = input.value.trim().toLowerCase()
      if (!isDataverseGuid(owner)) throw new PartnerDirectUpdateError('主担当を選択してください。', 'required')
      return {partnerId, fields: {'pl_MainOwnerLookup@odata.bind': `/systemusers(${owner})`}}
    }
    default:
      throw new PartnerDirectUpdateError('編集対象が不正です。', 'invalid-input')
  }
}

// 主担当の直接の変更でサーバー（PartnerStandardUpdatePlugin）が断った理由。利用者が直せるので、そのまま見せる（2026-12-04）。
const mainOwnerRejections = [
  '主担当はすでにその人です。',
  '主担当に選んだ人は PartnerLedger の利用者ではありません（PL 利用者のロールが無い、など）。主担当には PartnerLedger を使える人を選んでください。',
  '新しい主担当の共有を整えられないため、主担当を変えられません。共有設定を確認してください。',
  '取引先の登録者も新しい主担当も共有設定を使える状態でない（PartnerLedgerのロールが無い、など）ため、主担当を変えられません。新しい主担当にロールを割り当ててください。',
  '主担当に選んだユーザーには共有できません（無効なユーザーや、Microsoftのサポート用アカウントなど）。主担当には通常の利用者を選んでください。',
]

export function createPartnerDirectUpdateApi(service: PartnerDirectUpdateService): PartnerDirectUpdateApi {
  return {
    updatePartner: async input => {
      const {partnerId, fields} = buildPartnerDirectUpdateFields(input)
      let result: PartnerDirectUpdateOperationResult
      try {
        result = await service.update(partnerId, fields)
      } catch {
        throw new PartnerDirectUpdateError('保存結果を確認できませんでした。接続が戻ったら保存結果を確認してください。', 'transport-error')
      }
      if (!result.success && typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new PartnerDirectUpdateError('通信が切れています。接続が戻ったら保存結果を確認してください。', 'transport-error')
      }
      if (!result.success) {
        const text = dataverseErrorSearchText(result.error)
        const reason = mainOwnerRejections.find(message => text.includes(message))
        throw new PartnerDirectUpdateError(reason ?? '取引先を更新できませんでした。承認設定と権限を確認してください。', 'operation-rejected')
      }
      return {partnerId}
    },
  }
}
