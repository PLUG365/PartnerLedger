import type { IOperationResult } from '@microsoft/power-apps/data'
import './dataverseRuntimeDataSourcesInfo'
import { boundId, lookupByKey, withCreatedRow } from './createdRecordId'
import { Pl_capturebatchsService } from './generated/services/Pl_capturebatchsService'
import { Pl_cardcapturesService } from './generated/services/Pl_cardcapturesService'
import { Pl_cardinputversionsService } from './generated/services/Pl_cardinputversionsService'
import { createBusinessCardCaptureApi, type BusinessCardCaptureApi, type BusinessCardCaptureInvoker, type BusinessCardCaptureOperationResult } from './businessCardCapture'

const UPLOAD_FILE_NAME_FALLBACK = 'business-card'
const UPLOAD_FILE_BASE_MAX_LENGTH = 80
const MIME_TYPE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
}

/**
 * Dataverse の File カラムアップロードは `x-ms-file-name` HTTP ヘッダーにファイル名を載せる。
 * 非 ASCII（日本語など）や制御文字が含まれると fetch / ホスト境界で失敗するため、
 * ヘッダー安全な ASCII ファイル名へ正規化する（元のファイル名は pl_name に保持される）。
 */
export function sanitizeDataverseUploadFileName(fileName: string, mimeType?: string): string {
  const leaf = fileName.split(/[\\/]/).pop()?.trim() ?? ''
  const lastDot = leaf.lastIndexOf('.')
  const rawBase = lastDot > 0 ? leaf.slice(0, lastDot) : leaf
  const rawExt = lastDot > 0 ? leaf.slice(lastDot + 1) : ''

  const asciiExt = rawExt.replace(/[^A-Za-z0-9]/g, '').slice(0, 10)
  const fallbackExt = mimeType ? MIME_TYPE_EXTENSIONS[mimeType.toLowerCase().split(';')[0].trim()] ?? '' : ''
  const ext = asciiExt || fallbackExt

  const sanitizedBase = rawBase
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
    .slice(0, UPLOAD_FILE_BASE_MAX_LENGTH)
    .replace(/[^A-Za-z0-9]+$/g, '')

  const base = sanitizedBase || UPLOAD_FILE_NAME_FALLBACK
  return ext ? `${base}.${ext}` : base
}

function asOperationResult<T>(result: IOperationResult<T>): BusinessCardCaptureOperationResult<T> {
  return {success: result.success, data: result.data, error: result.error}
}

/**
 * 標準Create→File Uploadの接続だけを提供する。Appへ接続するのは、
 * R11-Cのサーバー側キー／認可境界を適用した後とする。
 */
export const dataverseBusinessCardCaptureInvoker: BusinessCardCaptureInvoker = {
  // 作成結果にIDが返らないとき（Power Appsモバイルアプリ）は、アプリが付けた取込キーで読み直す。
  createBatch: async record => asOperationResult(await withCreatedRow(
    await Pl_capturebatchsService.create(record as Parameters<typeof Pl_capturebatchsService.create>[0]),
    'pl_capturebatchid',
    lookupByKey(options => Pl_capturebatchsService.getAll(options), 'pl_capturebatchid', 'pl_batchkey', record.pl_batchkey),
  )),
  createCapture: async record => asOperationResult(await withCreatedRow(
    await Pl_cardcapturesService.create(record as Parameters<typeof Pl_cardcapturesService.create>[0]),
    'pl_cardcaptureid',
    lookupByKey(options => Pl_cardcapturesService.getAll(options), 'pl_cardcaptureid', 'pl_capturekey', record.pl_capturekey),
  )),
  uploadImage: async (captureId, file, fileDisplayName) => asOperationResult(await Pl_cardcapturesService.upload(
    captureId,
    'pl_imagefile',
    file,
    sanitizeDataverseUploadFileName(fileDisplayName, file.type),
  )),
  // 入力版にはキーが無い。版番号はサーバーが取込ごとに増やすため、取込の最新の入力版を読み直す。
  createInputVersion: async record => asOperationResult(await withCreatedRow(
    await Pl_cardinputversionsService.create(record as Parameters<typeof Pl_cardinputversionsService.create>[0]),
    'pl_cardinputversionid',
    async () => {
      const captureId = boundId(record['pl_CardCaptureLookup@odata.bind'])
      if (!captureId) return {success: true, data: []}
      return Pl_cardinputversionsService.getAll({select: ['pl_cardinputversionid'], filter: `_pl_cardcapturelookup_value eq ${captureId}`, orderBy: ['pl_versionnumber desc'], top: 1})
    },
  )),
}

export const dataverseBusinessCardCaptureApi: BusinessCardCaptureApi = createBusinessCardCaptureApi(dataverseBusinessCardCaptureInvoker)
