import { getClient } from '@microsoft/power-apps/data'
import { dataSourcesInfo } from '../.power/schemas/appschemas/dataSourcesInfo'
import { dataverseContactDirectoryApi } from './dataverseContactDirectoryApi'
import {
  createPartnerDuplicateCheckApi,
  findDuplicateContacts,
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

export const dataverseContactDuplicateCheckApi: ContactDuplicateCheckApi = {
  checkContact: async request => {
    const contacts = await dataverseContactDirectoryApi.listContacts()
    return findDuplicateContacts(contacts, request)
  },
}
