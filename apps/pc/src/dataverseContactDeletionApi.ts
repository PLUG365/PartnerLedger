import type { IOperationResult } from '@microsoft/power-apps/data'
import './dataverseRuntimeDataSourcesInfo'
import type { Pl_contacts } from './generated/models/Pl_contactsModel'
import { Pl_contactsService } from './generated/services/Pl_contactsService'
import { createContactDeletionApi, type ContactDeletionApi, type ContactDeletionInvoker } from './contactDeletionApi'

export type StandardContactDeletionService = {
  update: (id: string, changedFields: Record<string, unknown>) => Promise<IOperationResult<Pl_contacts>>
}

export function createDataverseContactDeletionApi(service: StandardContactDeletionService): ContactDeletionApi {
  const invoker: ContactDeletionInvoker = async (contactId, fields) => {
    try {
      const result = await service.update(contactId, fields)
      return {success: result.success, error: result.error}
    } catch (error) {
      return {success: false, error}
    }
  }
  return createContactDeletionApi(invoker)
}

const generatedStandardContactDeletionService: StandardContactDeletionService = {
  update: (id, changedFields) => Pl_contactsService.update(
    id,
    changedFields as Parameters<typeof Pl_contactsService.update>[1],
  ),
}

export const dataverseContactDeletionApi = createDataverseContactDeletionApi(generatedStandardContactDeletionService)
