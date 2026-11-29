import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages } from './dataversePaging'
import type { Pl_contracttypes } from './generated/models/Pl_contracttypesModel'
import { Pl_contracttypesService } from './generated/services/Pl_contracttypesService'
import { createContractTypeReadApi, type ContractTypeReadApi } from './contractTypeReadModel'

export const contractTypeReadSelect = ['pl_contracttypeid', 'pl_name', 'pl_displayorder', 'pl_selectable', 'statecode']

export const dataverseContractTypeReadApi: ContractTypeReadApi = createContractTypeReadApi({
  listSelectableContractTypes: async () => {
    const result = await retrieveAllPages<Pl_contracttypes>('契約種類', skipToken => Pl_contracttypesService.getAll(pageOptions({
      select: contractTypeReadSelect,
      filter: 'statecode eq 0 and pl_selectable eq true',
      orderBy: ['pl_displayorder asc', 'pl_name asc'],
    }, skipToken)))
    return {success: result.success, data: result.data, error: result.error}
  },
})
