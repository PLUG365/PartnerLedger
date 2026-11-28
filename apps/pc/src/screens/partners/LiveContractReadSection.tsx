import {type ContractReadItem, type ContractReadLoadState} from '../../contractReadModel'
import {type ContractTypeReadItem} from '../../contractTypeReadModel'
import {type ContractApprovalPolicyLoadState} from '../../contractApprovalPolicy'
import {Info} from '../shared/components'
import {formatDirectoryDate} from '../shared/helpers'

export type ContractTypeReadLoadState =
  | {status: 'idle'}
  | {status: 'loading'}
  | {status: 'ready'; contractTypes: ContractTypeReadItem[]}
  | {status: 'error'; message: string}

function contractReadStatusClass(status: string) {
  return status === '締結済み' ? 'active' : status === '終了' ? 'ended' : 'unconfirmed'
}

export function LiveContractReadSection({state, contractTypeState, approvalPolicyState, onRegister, onRequestUpdate, onDirectUpdate}: {state: ContractReadLoadState; contractTypeState?: ContractTypeReadLoadState; approvalPolicyState?: ContractApprovalPolicyLoadState; onRegister?: () => void; onRequestUpdate?: (contract: ContractReadItem) => void; onDirectUpdate?: (contract: ContractReadItem) => void}) {
  const contracts = state.status === 'ready' ? state.contracts : []
  const canRegister = Boolean(onRegister && contractTypeState?.status === 'ready' && contractTypeState.contractTypes.length)
  const policyLoading = approvalPolicyState?.status === 'loading' || approvalPolicyState?.status === 'idle'
  return <section className="contract-detail live-contract-detail" aria-label="契約一覧">
    <div className="contract-detail-heading"><div><h3>契約・期限</h3></div><div className="detail-operation-buttons">{canRegister && <button className="primary-button" type="button" onClick={onRegister}>契約を登録</button>}</div></div>
    {contractTypeState?.status === 'error' && <p className="empty-state" role="alert">{contractTypeState.message}</p>}
    {onRegister === undefined && contractTypeState?.status === 'ready' && !contractTypeState.contractTypes.length && <p className="form-note">契約種類が登録されていないため、契約を登録できません。システム管理者が「設定」から契約種類を追加してください。</p>}
    {approvalPolicyState?.status === 'error' && <p className="empty-state" role="alert">{approvalPolicyState.message}</p>}
    {(state.status === 'idle' || state.status === 'loading' || policyLoading) && <p className="empty-state" role="status">読み込み中…</p>}
    {state.status === 'error' && <p className="empty-state" role="alert">{state.message}</p>}
    {state.status === 'ready' && !policyLoading && <div className="contract-list">{contracts.length ? contracts.map(contract => <article className="contract-card" key={contract.id}><div className="contract-card-heading"><div><span className={'state ' + contractReadStatusClass(contract.status)}><i/>{contract.status}</span><h3>{contract.name}</h3><p>{contract.contractTypeName ?? ''}</p></div>{onRequestUpdate && contract.status === '締結済み' && <button className="secondary-button" type="button" onClick={() => onRequestUpdate(contract)}>更新・終了判断を申請</button>}{onDirectUpdate && contract.status === '締結済み' && <button className="secondary-button" type="button" onClick={() => onDirectUpdate(contract)}>更新・終了判断を登録</button>}</div><dl className="detail-grid"><Info label="契約終了日" value={formatDirectoryDate(contract.endDate)}/><Info label="解約通知期限" value={formatDirectoryDate(contract.noticeDate)}/><Info label="更新判断期限" value={formatDirectoryDate(contract.decisionDate)}/><Info label="自動更新" value={contract.autoRenew === undefined ? '—' : contract.autoRenew ? 'あり' : 'なし'}/><div className="contract-link-item"><dt>契約書リンク</dt><dd>{contract.link && /^https?:\/\//i.test(contract.link) ? <a href={contract.link} target="_blank" rel="noopener noreferrer">{contract.link}</a> : contract.link ?? '未登録'}</dd></div></dl></article>) : <p className="empty-state">この取引先の契約はまだありません。</p>}</div>}
  </section>
}
