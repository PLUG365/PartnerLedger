import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages, type AllPagesResult } from './dataversePaging'
import type { Pl_partnersharesettings } from './generated/models/Pl_partnersharesettingsModel'
import { Pl_partnersharesettingsService } from './generated/services/Pl_partnersharesettingsService'
import { createPartnerShareSettingReadApi, type PartnerShareSettingReadApi, type PartnerShareSettingReadInvoker, type PartnerShareSettingReadOperationResult } from './partnerShareSettingReadModel'

export const partnerShareSettingSelect = [
  'pl_partnersharesettingid',
  '_pl_partnerlookup_value',
  'pl_principalkindcode',
  '_pl_userprincipallookup_value',
  '_pl_teamprincipallookup_value',
  'pl_accesslevelcode',
  'pl_settingstatuscode',
  'pl_requestkey',
  'pl_isprotectedmanagementpath',
  'pl_ismanagedprojection',
]

export type PartnerShareSettingReadService = Pick<typeof Pl_partnersharesettingsService, 'getAll'>

function asOperationResult(result: AllPagesResult<Pl_partnersharesettings>): PartnerShareSettingReadOperationResult {
  return {success: result.success, data: result.data ?? [], error: result.error}
}

export function createDataversePartnerShareSettingReadApi(
  service: PartnerShareSettingReadService,
): PartnerShareSettingReadApi {
  const invoker: PartnerShareSettingReadInvoker = {
    list: async partnerId => asOperationResult(await retrieveAllPages('共有設定', skipToken => service.getAll(pageOptions({
      select: partnerShareSettingSelect,
      filter: `_pl_partnerlookup_value eq ${partnerId} and statecode eq 0`,
      orderBy: ['createdon asc'],
    }, skipToken)))),
  }
  return createPartnerShareSettingReadApi(invoker)
}

export const dataversePartnerShareSettingReadApi = createDataversePartnerShareSettingReadApi(
  Pl_partnersharesettingsService,
)
