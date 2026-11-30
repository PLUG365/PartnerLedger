import { expect, it, vi } from 'vitest'
import { dataversePartnerDuplicateCheckApi } from './dataversePartnerDuplicateCheckApi'
import { Pl_partnersService } from './generated/services/Pl_partnersService'

vi.mock('@microsoft/power-apps/data', () => {
  type DataSources = Record<string, {apis: Record<string, unknown>}>
  let initialSources: DataSources | undefined

  return {
    getClient: (sources: DataSources) => ({
      retrieveMultipleRecordsAsync: async () => {
        initialSources ??= sources
        return {success: true, data: []}
      },
      executeAsync: async ({dataverseRequest}: {
        dataverseRequest: {parameters: {tableName: string; operationName: string}}
      }) => {
        initialSources ??= sources
        const {tableName, operationName} = dataverseRequest.parameters
        if (!initialSources[tableName]?.apis[operationName]) {
          return {success: false, error: {message: 'API missing from the initial data sources'}}
        }
        return {
          success: true,
          data: {
            pl_resultjson: JSON.stringify({
              checkLogId: '99999999-9999-4999-8999-999999999999',
              visibleMatches: [],
              hasHiddenMatch: false,
              hiddenReasons: [],
              contactsToRequestAccess: [],
            }),
          },
        }
      },
    }),
  }
})

it('取引先一覧でSDKを初期化した後も重複チェックを呼べる', async () => {
  await Pl_partnersService.getAll()

  const result = await dataversePartnerDuplicateCheckApi.checkPartner({companyName: '青灯検証商会'})

  expect(result.checkLogId).toBe('99999999-9999-4999-8999-999999999999')
})
