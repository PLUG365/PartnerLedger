import { getClient } from '@microsoft/power-apps/data'
import { dataSourcesInfo } from '../.power/schemas/appschemas/dataSourcesInfo'
import { parseContactDirectory } from './contactDirectory'
import { contactDirectoryActiveFilter, contactDirectorySelect } from './dataverseContactDirectoryApi'
import { Pl_contactsService } from './generated/services/Pl_contactsService'
import {
  createContactDuplicateCheckApi,
  createPartnerDuplicateCheckApi,
  type ContactDuplicateCheckApi,
  type PartnerDuplicateCheckApi,
} from './partnerDuplicateCheck'

export const CHECK_PARTNER_DUPLICATE_API_NAME = 'pl_CheckPartnerDuplicate'

const duplicateCheckDataSourcesInfo = {
  ...dataSourcesInfo,
  pl_partners: {
    ...dataSourcesInfo.pl_partners,
    apis: {
      ...dataSourcesInfo.pl_partners.apis,
      [CHECK_PARTNER_DUPLICATE_API_NAME]: {
        path: `/api/data/v9.0/${CHECK_PARTNER_DUPLICATE_API_NAME}`,
        method: 'POST',
        parameters: [
          {name: 'pl_companyname', in: 'body', required: false, type: 'string'},
          {name: 'pl_phone', in: 'body', required: false, type: 'string'},
        ],
      },
    },
  },
}

const duplicateCheckClient = getClient(duplicateCheckDataSourcesInfo)

export const dataversePartnerDuplicateCheckApi: PartnerDuplicateCheckApi = createPartnerDuplicateCheckApi(async input => {
  const result = await duplicateCheckClient.executeAsync({
    dataverseRequest: {
      action: 'customapi',
      parameters: {
        tableName: 'pl_partners',
        operationName: CHECK_PARTNER_DUPLICATE_API_NAME,
        body: input,
      },
    },
  } as Parameters<typeof duplicateCheckClient.executeAsync>[0])
  return {success: result.success, data: result.data, error: result.error}
})

/** 照合先の取引先に属する、在籍・休職の担当者（退職・削除済みと非アクティブを除く）。partnerId は検証済みGUID。 */
export function contactDuplicateCheckFilter(partnerId: string): string {
  return `${contactDirectoryActiveFilter} and _pl_partnerlookup_value eq ${partnerId}`
}

export const dataverseContactDuplicateCheckApi: ContactDuplicateCheckApi = createContactDuplicateCheckApi(
  async (partnerId, skipToken) => {
    const result = await Pl_contactsService.getAll({
      select: contactDirectorySelect,
      filter: contactDuplicateCheckFilter(partnerId),
      maxPageSize: 500,
      ...(skipToken ? {skipToken} : {}),
    })
    return {success: result.success, data: result.data, skipToken: result.skipToken}
  },
  parseContactDirectory,
)
