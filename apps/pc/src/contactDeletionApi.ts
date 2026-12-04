import { type ContactDirectoryItem } from './contactDirectory'
import { isDataverseGuid } from './dataverseIds'
import { withDataverseErrorMessage } from './dataverseErrorMessage'

export const CONTACT_DELETED_STATUS_CODE = 100000003
export const CONTACT_ACTIVE_STATUS_CODE = 100000000
export const CONTACT_DELETE_REASON_MAX_LENGTH = 500

export type ContactDeleteRequest = {
  contactId: string
  reason: string
}

export type ContactRestoreRequest = {
  contactId: string
}

export type ContactDeletionOperationResult = {
  success: boolean
  error?: unknown
}

export type ContactDeletionInvoker = (
  contactId: string,
  fields: Record<string, unknown>,
) => Promise<ContactDeletionOperationResult>

export type ContactDeletionApi = {
  deleteContact: (request: ContactDeleteRequest) => Promise<{contactId: string}>
  restoreContact: (request: ContactRestoreRequest) => Promise<{contactId: string}>
  /** 退職した担当者を在籍に戻す（復職）。システム管理者のみ。サーバーが権限・所属取引先を検査し監査を残す。 */
  reinstateContact: (request: ContactRestoreRequest) => Promise<{contactId: string}>
}

export type ContactDeletionApiErrorCode =
  | 'required'
  | 'invalid-guid'
  | 'too-long'
  | 'active-approval'
  | 'unauthorized'
  | 'partner-closed'
  | 'transport-error'

export class ContactDeletionApiError extends Error {
  readonly code: ContactDeletionApiErrorCode

  constructor(message: string, code: ContactDeletionApiErrorCode) {
    super(message)
    this.name = 'ContactDeletionApiError'
    this.code = code
  }
}

/**
 * 画面上の削除ボタン表示判定（D2）。
 * 実権威はサーバー側 Plugin（ContactStandardUpdateGuardPlugin）が強制する。
 */
export function canDeleteContact(
  contact: Pick<ContactDirectoryItem, 'status' | 'createdById'>,
  currentUserId?: string,
  isAdministrator = false,
): boolean {
  if (contact.status === '退職') return false
  if (isAdministrator) return true
  if (!currentUserId || !contact.createdById) return false
  return currentUserId.trim().toLowerCase() === contact.createdById.trim().toLowerCase()
}

function requireGuid(value: string, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new ContactDeletionApiError(`${fieldName}を指定してください。`, 'required')
  }
  const normalized = value.trim()
  if (!isDataverseGuid(normalized)) {
    throw new ContactDeletionApiError(`${fieldName}が正しくありません。`, 'invalid-guid')
  }
  return normalized
}

export function normalizeDeleteReason(reason: string): string {
  if (typeof reason !== 'string' || !reason.trim()) {
    throw new ContactDeletionApiError('削除理由を入力してください。', 'required')
  }
  const normalized = reason.trim()
  if (normalized.length > CONTACT_DELETE_REASON_MAX_LENGTH) {
    throw new ContactDeletionApiError(`削除理由は${CONTACT_DELETE_REASON_MAX_LENGTH}文字以内で入力してください。`, 'too-long')
  }
  return normalized
}

export function buildContactDeleteFields(request: ContactDeleteRequest): Record<string, unknown> {
  requireGuid(request.contactId, '担当者')
  const reason = normalizeDeleteReason(request.reason)
  return {
    pl_statuscode: CONTACT_DELETED_STATUS_CODE,
    statecode: 1,
    statuscode: 2,
    pl_deletedreason: reason,
  }
}

export function buildContactRestoreFields(request: ContactRestoreRequest): Record<string, unknown> {
  requireGuid(request.contactId, '担当者')
  return {
    pl_statuscode: CONTACT_ACTIVE_STATUS_CODE,
    statecode: 0,
    statuscode: 1,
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

function mapDeleteFailure(error: unknown): ContactDeletionApiError {
  const text = errorText(error)
  if (text.includes('進行中の承認申請')) {
    return new ContactDeletionApiError('進行中の承認申請の対象になっているため、この担当者は削除できません。', 'active-approval')
  }
  if (text.includes('登録した本人またはシステム管理者')) {
    return new ContactDeletionApiError('担当者の削除は登録した本人またはシステム管理者のみ実行できます。', 'unauthorized')
  }
  return new ContactDeletionApiError('担当者を削除できませんでした。権限と接続を確認してもう一度お試しください。', 'transport-error')
}

function mapRestoreFailure(error: unknown): ContactDeletionApiError {
  const text = errorText(error)
  if (text.includes('システム管理者のみ')) {
    return new ContactDeletionApiError('削除済み担当者の復元はシステム管理者のみ実行できます。', 'unauthorized')
  }
  return new ContactDeletionApiError('担当者を復元できませんでした。権限と接続を確認してもう一度お試しください。', 'transport-error')
}

function mapReinstateFailure(error: unknown): ContactDeletionApiError {
  const text = errorText(error)
  if (text.includes('システム管理者のみ')) {
    return new ContactDeletionApiError('退職した担当者を在籍に戻せるのはシステム管理者のみです。', 'unauthorized')
  }
  if (text.includes('取引終了または無効')) {
    return new ContactDeletionApiError('所属の取引先が取引終了または無効のため、在籍に戻せません。取引終了の場合は先に取引を再開してください。', 'partner-closed')
  }
  return new ContactDeletionApiError('在籍に戻せませんでした。権限と接続を確認してもう一度お試しください。', 'transport-error')
}

export function createContactDeletionApi(invoker: ContactDeletionInvoker): ContactDeletionApi {
  return {
    reinstateContact: async request => {
      const contactId = requireGuid(request.contactId, '担当者')
      const fields = buildContactRestoreFields(request)
      let result: ContactDeletionOperationResult
      try {
        result = await invoker(contactId, fields)
      } catch (error) {
        throw mapReinstateFailure(error)
      }
      if (!result.success) {
        throw mapReinstateFailure(result.error)
      }
      return {contactId}
    },
    deleteContact: async request => {
      const contactId = requireGuid(request.contactId, '担当者')
      const fields = buildContactDeleteFields(request)
      let result: ContactDeletionOperationResult
      try {
        result = await invoker(contactId, fields)
      } catch (error) {
        throw mapDeleteFailure(error)
      }
      if (!result.success) {
        throw mapDeleteFailure(result.error)
      }
      return {contactId}
    },
    restoreContact: async request => {
      const contactId = requireGuid(request.contactId, '担当者')
      const fields = buildContactRestoreFields(request)
      let result: ContactDeletionOperationResult
      try {
        result = await invoker(contactId, fields)
      } catch (error) {
        throw mapRestoreFailure(error)
      }
      if (!result.success) {
        throw mapRestoreFailure(result.error)
      }
      return {contactId}
    },
  }
}
