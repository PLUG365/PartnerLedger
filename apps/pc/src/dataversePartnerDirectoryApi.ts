import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages, type AllPagesResult } from './dataversePaging'
import type { Pl_partners } from './generated/models/Pl_partnersModel'
import { Pl_partnersService } from './generated/services/Pl_partnersService'
import { createPartnerDirectoryApi, parsePartnerDirectory, type PartnerDirectoryItem, type PartnerDirectoryOperationResult, type PartnerDirectoryApi } from './partnerDirectory'
import { isDataverseGuid } from './dataverseIds'

/**
 * 画面に必要な最小列だけを取得する。行の可視性はDataverseの通常Read権限に委ね、
 * UIのフィルターで隠す方式にはしない。
 */
export const partnerDirectorySelect = [
  'pl_partnerid',
  'pl_name',
  'pl_industry',
  'pl_address',
  'pl_phone',
  'pl_tradingstatuscode',
  'pl_aclversion',
  'pl_registeredat',
  '_pl_mainownerlookup_value',
  '_pl_registeredbylookup_value',
  '_ownerid_value',
  '_createdby_value',
  'statecode',
]

export const partnerDirectoryActiveFilter = 'statecode eq 0 and pl_tradingstatuscode ne 100000003'

function asOperationResult(result: AllPagesResult<Pl_partners>): PartnerDirectoryOperationResult {
  return {success: result.success, data: result.data, error: result.error}
}

/**
 * 取引を再開する前に、終了した取引先を1件読み直す（取引状態の変更に必要な列をそろえるため）。
 * アクティブで、いまも「終了」のときだけ返す。それ以外は書かずに失敗させる。
 */
export async function getActivePartner(partnerId: string): Promise<PartnerDirectoryItem> {
  if (!isDataverseGuid(partnerId)) throw new Error('取引先の指定が不正です。')
  const result = await Pl_partnersService.getAll({
    select: partnerDirectorySelect,
    filter: `pl_partnerid eq ${partnerId} and statecode eq 0`,
    top: 2,
  })
  if (!result.success) throw new Error('取引先を読み込めませんでした。')
  const partners = parsePartnerDirectory(result.data ?? [])
  if (partners.length !== 1) throw new Error('取引先が見つからないか、閲覧できる権限がありません。')
  return partners[0]
}

/**
 * アーカイブからの閲覧専用表示や、通知リンクの個別取得で使う（I-07・I-09）。
 * 終了・無効の取引先も、Dataverse の閲覧権限があれば返す。
 */
export async function getPartnerById(partnerId: string): Promise<PartnerDirectoryItem> {
  if (!isDataverseGuid(partnerId)) throw new Error('取引先の指定が不正です。')
  const result = await Pl_partnersService.getAll({
    select: partnerDirectorySelect,
    filter: `pl_partnerid eq ${partnerId}`,
    top: 2,
  })
  if (!result.success) throw new Error('取引先を読み込めませんでした。')
  const partners = parsePartnerDirectory(result.data ?? [], {allowInactive: true})
  if (partners.length !== 1) throw new Error('取引先が見つからないか、閲覧できる権限がありません。')
  return partners[0]
}

export async function getEndedPartnerForReopen(partnerId: string): Promise<PartnerDirectoryItem> {
  const partner = await getActivePartner(partnerId)
  if (partner.tradingStatus !== '終了') throw new Error('この取引先はすでに取引が再開されています。アーカイブを再読み込みしてください。')
  return partner
}

export const dataversePartnerDirectoryApi: PartnerDirectoryApi = createPartnerDirectoryApi({
  listPartners: async () => asOperationResult(await retrieveAllPages('取引先リスト', skipToken => Pl_partnersService.getAll(pageOptions({
    select: partnerDirectorySelect,
    filter: partnerDirectoryActiveFilter,
    orderBy: ['pl_name asc'],
  }, skipToken)))),
})
