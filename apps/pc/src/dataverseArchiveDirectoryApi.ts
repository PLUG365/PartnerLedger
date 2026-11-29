import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages, type AllPagesResult } from './dataversePaging'
import type { Pl_contacts } from './generated/models/Pl_contactsModel'
import type { Pl_partners } from './generated/models/Pl_partnersModel'
import { Pl_contactsService } from './generated/services/Pl_contactsService'
import { Pl_partnersService } from './generated/services/Pl_partnersService'
import { createArchiveDirectoryApi, type ArchiveDirectoryApi, type ArchiveDirectoryOperationResult } from './archiveDirectory'

export const archivePartnerSelect = [
  'pl_partnerid',
  'pl_name',
  'pl_tradingstatuscode',
  'pl_registeredat',
  '_pl_mainownerlookup_value',
  '_pl_registeredbylookup_value',
  '_ownerid_value',
  '_createdby_value',
  'statecode',
]

export const archiveContactSelect = [
  'pl_contactid',
  'pl_name',
  '_pl_partnerlookup_value',
  'pl_departmentrole',
  'pl_statuscode',
  'pl_registeredat',
  'statecode',
]

export const deletedContactSelect = [
  'pl_contactid',
  'pl_name',
  '_pl_partnerlookup_value',
  'pl_departmentrole',
  'pl_statuscode',
  'pl_deletedreason',
  'pl_deletedat',
  '_pl_deletedbylookup_value',
  'statecode',
]

function asPartnerResult(result: AllPagesResult<Pl_partners>): ArchiveDirectoryOperationResult {
  return {success: result.success, data: result.data, error: result.error}
}

function asContactResult(result: AllPagesResult<Pl_contacts>): ArchiveDirectoryOperationResult {
  return {success: result.success, data: result.data, error: result.error}
}

/** アーカイブに入る取引先（取引終了、または非アクティブ）。担当者の一覧もこの条件で分ける。 */
export const archivedPartnerFilter = 'statecode eq 1 or pl_tradingstatuscode eq 100000003'

const generatedArchiveDirectoryApi: ArchiveDirectoryApi = createArchiveDirectoryApi({
  listArchivedPartners: async () => asPartnerResult(await retrieveAllPages('アーカイブの取引先', skipToken => Pl_partnersService.getAll(pageOptions({
    select: archivePartnerSelect,
    filter: archivedPartnerFilter,
    orderBy: ['pl_name asc'],
  }, skipToken)))),
  listArchivedContacts: async () => asContactResult(await retrieveAllPages('アーカイブの退職した担当者', skipToken => Pl_contactsService.getAll(pageOptions({
    select: archiveContactSelect,
    filter: 'pl_statuscode eq 100000002',
    orderBy: ['pl_name asc'],
  }, skipToken)))),
  listDeletedContacts: async () => asContactResult(await retrieveAllPages('アーカイブの削除した担当者', skipToken => Pl_contactsService.getAll(pageOptions({
    select: deletedContactSelect,
    filter: 'pl_statuscode eq 100000003',
    orderBy: ['pl_deletedat desc', 'pl_name asc'],
  }, skipToken)))),
})

export const dataverseArchiveDirectoryApi = generatedArchiveDirectoryApi
