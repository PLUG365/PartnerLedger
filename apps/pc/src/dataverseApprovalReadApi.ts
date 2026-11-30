import './dataverseRuntimeDataSourcesInfo'
import { pageOptions, retrieveAllPages, type AllPagesResult } from './dataversePaging'
import { Pl_requestsService } from './generated/services/Pl_requestsService'
import { Pl_submissionversionsService } from './generated/services/Pl_submissionversionsService'
import { createApprovalReadApi, type ApprovalReadApi, type ApprovalReadOperationResult } from './approvalReadModel'
import type { Pl_requests } from './generated/models/Pl_requestsModel'
import type { Pl_submissionversions } from './generated/models/Pl_submissionversionsModel'
import { isDataverseGuid } from './dataverseIds'

export type OpenApprovalRequest = {id: string; partnerId: string; status: string}

const openRequestStates = "pl_requeststatuscode eq '下書き' or pl_requeststatuscode eq '提出中' or pl_requeststatuscode eq '差戻し' or pl_requeststatuscode eq '承認済み' or pl_requeststatuscode eq '反映待ち'"

export async function listOpenApprovalRequests(requestType: string, partnerId?: string, contractId?: string): Promise<OpenApprovalRequest[]> {
  if ((partnerId && !isDataverseGuid(partnerId)) || (contractId && !isDataverseGuid(contractId))) return []
  const filters = [
    'statecode eq 0',
    `(${openRequestStates})`,
    `pl_requesttypecode eq '${requestType.replaceAll("'", "''")}'`,
  ]
  if (partnerId) filters.push(`_pl_partnerlookup_value eq ${partnerId}`)
  if (contractId) filters.push(`_pl_contractlookup_value eq ${contractId}`)
  const options = {
    select: ['pl_requestid', '_pl_partnerlookup_value', 'pl_requeststatuscode'],
    filter: filters.join(' and '),
  }
  const result = await retrieveAllPages('進行中の申請', skipToken => Pl_requestsService.getAll(pageOptions(options, skipToken)))
  if (!result.success) throw new Error('進行中の申請を確認できませんでした。')
  return (result.data ?? []).flatMap(row => {
    const {pl_requestid: id, _pl_partnerlookup_value: targetId, pl_requeststatuscode: status} = row
    return id && isDataverseGuid(id) && targetId && isDataverseGuid(targetId) && status ? [{id, partnerId: targetId, status}] : []
  })
}
export const approvalRequestSelect = [
  'pl_requestid',
  'pl_name',
  'pl_requesttypecode',
  'pl_requeststatuscode',
  'pl_cancellationreason',
  'pl_requestedat',
  '_pl_partnerlookup_value',
  '_pl_contractlookup_value',
  '_pl_requestinguserlookup_value',
  '_pl_approverteamlookup_value',
  'statecode',
]

export const approvalSubmissionVersionSelect = [
  'pl_submissionversionid',
  'pl_name',
  'pl_submissionstatuscode',
  'pl_versionnumber',
  'pl_fixedat',
  'pl_submittedat',
  'pl_changesetjson',
  'pl_decisioncomment',
  '_pl_requestlookup_value',
  'statecode',
]

function asOperationResult<T>(result: AllPagesResult<T>): ApprovalReadOperationResult {
  return {success: result.success, data: result.data, error: result.error}
}

/**
 * 申請と提出版の一覧は読み取りだけを公開する。提出は標準Request Update、
 * グループ承認はPower Automate Approvals、結果取込みと対象反映はサーバー側の
 * 標準行Updateで行うため、このRead APIから承認操作や結果書込みは呼び出さない。
 */
export const dataverseApprovalReadApi: ApprovalReadApi = createApprovalReadApi({
  listRequests: async () => asOperationResult(await retrieveAllPages<Pl_requests>('承認申請', skipToken => Pl_requestsService.getAll(pageOptions({
    select: approvalRequestSelect,
    filter: 'statecode eq 0',
    orderBy: ['pl_requestedat desc'],
  }, skipToken)))),
  listSubmissionVersions: async () => asOperationResult(await retrieveAllPages<Pl_submissionversions>('承認申請の提出版', skipToken => Pl_submissionversionsService.getAll(pageOptions({
    select: approvalSubmissionVersionSelect,
    filter: 'statecode eq 0',
    orderBy: ['pl_versionnumber desc'],
  }, skipToken)))),
})
