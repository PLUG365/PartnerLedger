import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages, type AllPagesResult } from './dataversePaging'
import { Pl_capturebatchsService } from './generated/services/Pl_capturebatchsService'
import { Pl_cardcapturesService } from './generated/services/Pl_cardcapturesService'
import { createBusinessCardQueueApi, type BusinessCardQueueApi, type BusinessCardQueueOperationResult } from './businessCardQueue'

export const businessCardQueueBatchSelect = [
  'pl_capturebatchid',
  'pl_batchkey',
  'pl_batchstatuscode',
  'statecode',
]

export const businessCardQueueCaptureSelect = [
  'pl_cardcaptureid',
  'pl_capturekey',
  'pl_capturestatuscode',
  '_pl_capturebatchlookup_value',
  'pl_currentversionnumber',
  'pl_receivedat',
  'pl_registeredat',
  '_createdby_value',
  'statecode',
]

function asOperationResult<T>(result: AllPagesResult<T>): BusinessCardQueueOperationResult {
  return {success: result.success, data: result.data, error: result.error}
}

/**
 * 名刺処理待ちのオンラインReadだけを公開する。ファイル・OCR・状態更新は
 * このアダプターから呼び出さず、行の可視性はDataverseのRead権限へ委ねる。
 */
export const dataverseBusinessCardQueueApi: BusinessCardQueueApi = createBusinessCardQueueApi({
  listBatches: async () => asOperationResult(await retrieveAllPages('名刺の取込バッチ', skipToken => Pl_capturebatchsService.getAll(pageOptions({
    select: businessCardQueueBatchSelect,
    filter: 'statecode eq 0',
    orderBy: ['pl_registeredat desc'],
  }, skipToken)))),
  listCaptures: async () => asOperationResult(await retrieveAllPages('処理待ちの名刺', skipToken => Pl_cardcapturesService.getAll(pageOptions({
    select: businessCardQueueCaptureSelect,
    filter: 'statecode eq 0',
    orderBy: ['pl_registeredat desc', 'pl_receivedat desc'],
  }, skipToken)))),
})
