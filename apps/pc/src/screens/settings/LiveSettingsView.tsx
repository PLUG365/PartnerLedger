import {type ContractTypeManagementApi} from '../../contractTypeManagement'
import {type ContractApprovalPolicyReadApi} from '../../contractApprovalPolicy'
import {type ApprovalSettingsWriteApi} from '../../approvalSettingsWrite'
import {LiveApprovalPolicySettings} from './LiveApprovalPolicySettings'
import {LiveContractTypeSettings} from './LiveContractTypeSettings'

export function LiveSettingsView({approvalPolicyReadApi, approvalSettingsWriteApi, canEditApprovalPolicy = false, contractTypeManagementApi}: {approvalPolicyReadApi: ContractApprovalPolicyReadApi; approvalSettingsWriteApi?: ApprovalSettingsWriteApi; canEditApprovalPolicy?: boolean; contractTypeManagementApi: ContractTypeManagementApi}) {
  return <section className="settings-grid" aria-label="設定">
    <LiveApprovalPolicySettings api={approvalPolicyReadApi} writeApi={approvalSettingsWriteApi} canEdit={canEditApprovalPolicy}/>
    <LiveContractTypeSettings api={contractTypeManagementApi} canEdit={canEditApprovalPolicy}/>
  </section>
}
