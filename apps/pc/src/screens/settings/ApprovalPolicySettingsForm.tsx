import {type ContractApprovalPolicy} from '../../contractApprovalPolicy'
import {type ApprovalPolicyFlags} from '../../approvalSettingsWrite'
import {type PartnerEditTarget} from '../partners/LivePartnerDetail'

type ApprovalTarget = PartnerEditTarget | 'contractUpdate'

const approvalTargetKeys: ApprovalTarget[] = ['companyName', 'tradingStatus', 'address', 'phone', 'mainOwner', 'contractUpdate']

const approvalTargetLabels: Record<ApprovalTarget, string> = { companyName: '会社名の変更', tradingStatus: '取引状態の変更', address: '住所の変更', phone: '代表電話の変更', mainOwner: '主担当の変更', contractUpdate: '契約の更新・終了判断' }

export type ApprovalPolicySettingsMessage = {kind: 'success' | 'error'; text: string}

/** 承認設定の表示・変更欄。管理者（canEdit）だけがチェックを変えて保存できる。 */
export function ApprovalPolicySettingsForm({policy, draft, canEdit, saving, message, onToggle, onSave, onRevert}: {policy: ContractApprovalPolicy; draft: ApprovalPolicyFlags; canEdit: boolean; saving: boolean; message?: ApprovalPolicySettingsMessage; onToggle: (key: ApprovalTarget) => void; onSave: () => void; onRevert: () => void}) {
  const changed = approvalTargetKeys.some(key => draft[key] !== policy[key])
  const enabledCount = approvalTargetKeys.filter(key => draft[key]).length
  return <>
    <div className="settings-group">{approvalTargetKeys.map(key => <label key={key}><input type="checkbox" checked={draft[key]} disabled={!canEdit || saving} onChange={() => onToggle(key)}/> {approvalTargetLabels[key]}</label>)}</div>
    <span className="status-chip">承認が必要 {enabledCount}件</span>
    <small className="settings-caption">{policy.settingsVersion > 0 ? `現在の設定：版${policy.settingsVersion}` : '現在の設定：既定値'}{canEdit ? '。変更は、これから提出する申請に使われます。' : '。この設定は管理者が変更します。'}</small>
    {canEdit && changed && <div className="settings-save">
      <p className="warning" role="note">承認待ちの申請は、承認されても反映されず「反映失敗」になります。差戻し中の申請は再提出できなくなるため、取り下げて出し直してもらいます。</p>
      <div className="detail-operation-buttons"><button className="primary-button" type="button" disabled={saving} onClick={onSave}>{saving ? '保存中…' : '保存する'}</button><button className="secondary-button" type="button" disabled={saving} onClick={onRevert}>元に戻す</button></div>
    </div>}
    {message && <p className={message.kind === 'success' ? 'success-note' : 'warning'} role={message.kind === 'success' ? 'status' : 'alert'}>{message.text}</p>}
  </>
}
