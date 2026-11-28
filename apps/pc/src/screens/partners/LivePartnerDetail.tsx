import {useEffect, useState} from 'react'
import {type PartnerDirectoryItem} from '../../partnerDirectory'
import {dataverseContactDirectoryApi} from '../../dataverseContactDirectoryApi'
import {type ContactDirectoryApi, type ContactDirectoryItem} from '../../contactDirectory'
import {dataverseContractReadApi} from '../../dataverseContractReadApi'
import {type ContractReadApi, type ContractReadItem, type ContractReadLoadState} from '../../contractReadModel'
import {dataverseContractTypeReadApi} from '../../dataverseContractTypeReadApi'
import {type ContractTypeReadApi} from '../../contractTypeReadModel'
import {LiveContractApprovalDraftForm} from '../../LiveContractApprovalDraftForm'
import {LiveContractDirectUpdateForm} from '../../LiveContractDirectUpdateForm'
import type {ContractDirectUpdateApi} from '../../contractDirectUpdate'
import {dataverseStandardContractUpdateApi} from '../../standardContractUpdateApi'
import {LivePartnerEditForm} from '../../LivePartnerEditForm'
import {dataverseStandardPartnerUpdateApi} from '../../standardPartnerUpdateApi'
import type {PartnerDirectUpdateApi} from '../../partnerDirectUpdate'
import {type ContractApprovalPolicyLoadState, type ContractApprovalPolicyReadApi} from '../../contractApprovalPolicy'
import {dataverseContractApprovalPolicyReadApi} from '../../standardContractApprovalPolicyReadApi'
import {type PartnerDetailTab} from '../../appLinks'
import {dataverseStandardApprovalWriteApi, type StandardApprovalWriteApi} from '../../standardApprovalTransitionApi'
import {type PartnerRegistrationOwner} from '../../dataverseRegistrationOwnersApi'
import {type ContractLedgerRegistrationApi} from '../../contractRegistrationApi'
import {dataverseStandardContractRegistrationApi} from '../../standardContractRegistrationApi'
import {dataversePartnerSharePrincipalDirectoryApi} from '../../dataversePartnerSharePrincipalDirectoryApi'
import {dataversePartnerShareSettingReadApi} from '../../dataversePartnerShareSettingReadApi'
import {dataversePartnerShareSettingApi} from '../../dataversePartnerShareSettingApi'
import {type PartnerShareSettingApi} from '../../partnerShareSettingApi'
import type {PartnerSharePrincipalDirectoryApi} from '../../partnerSharePrincipalDirectory'
import type {PartnerShareSettingReadApi} from '../../partnerShareSettingReadModel'
import {dataverseBulletinBoardApi, type BulletinBoardApi} from '../../dataverseBulletinBoardApi'
import {X} from 'lucide-react'
import {Info} from '../shared/components'
import {LiveMessageBoard} from '../shared/LiveMessageBoard'
import {LivePartnerShareSettingsPanel} from './LivePartnerShareSettingsPanel'
import {formatDirectoryDate} from '../shared/helpers'
import {type ContractTypeReadLoadState, LiveContractReadSection} from './LiveContractReadSection'
import {LiveContractRegistrationForm} from './LiveContractRegistrationForm'

export type PartnerEditTarget = 'companyName' | 'tradingStatus' | 'address' | 'phone' | 'mainOwner'

const partnerApprovalTargetKeys: PartnerEditTarget[] = ['companyName', 'tradingStatus', 'address', 'phone', 'mainOwner']

function partnerTargetLabel(target: PartnerEditTarget) {
  return target === 'companyName' ? '会社名' : target === 'tradingStatus' ? '取引状態' : target === 'address' ? '住所' : target === 'mainOwner' ? '主担当' : '代表電話'
}

type PartnerContactsLoadState =
  | {status: 'loading'}
  | {status: 'ready'; contacts: ContactDirectoryItem[]}
  | {status: 'error'}

/** 取引先の詳細の「担当者」タブ。この取引先の在籍・休職の担当者と、担当者を追加する入口を出す（2026-09-29）。 */
function PartnerContactsTab({partnerId, api, onAddContact, onShowContact}: {partnerId: string; api: ContactDirectoryApi; onAddContact?: (partnerId: string) => void; onShowContact?: (contactId: string) => void}) {
  const [state, setState] = useState<PartnerContactsLoadState>({status: 'loading'})
  useEffect(() => {
    let cancelled = false
    void api.listContacts()
      .then(contacts => { if (!cancelled) setState({status: 'ready', contacts: contacts.filter(contact => contact.partnerId.toLowerCase() === partnerId.toLowerCase() && contact.status !== '退職')}) })
      .catch(() => { if (!cancelled) setState({status: 'error'}) })
    return () => { cancelled = true }
  }, [api, partnerId])

  return <section className="partner-contacts" aria-label="この取引先の担当者">
    <div className="message-board-heading"><div><h3>担当者</h3></div>{onAddContact && <button className="secondary-button" type="button" onClick={() => onAddContact(partnerId)}>担当者を追加</button>}</div>
    {state.status === 'loading' && <p className="empty-state" role="status">読み込み中…</p>}
    {state.status === 'error' && <p className="empty-state" role="alert">担当者を読み込めませんでした。</p>}
    {state.status === 'ready' && (state.contacts.length
      ? <ul className="partner-contact-list">{state.contacts.map(contact => <li key={contact.id}>{onShowContact ? <button type="button" className="text-button" onClick={() => onShowContact(contact.id)}>{contact.name}</button> : <b>{contact.name}</b>}<span>{contact.departmentRole ?? ''}</span><span className="status-chip">{contact.status}</span></li>)}</ul>
      : <p className="empty-state">担当者はまだいません。</p>)}
    <p className="form-note">退職した担当者は「アーカイブ」にあります。</p>
  </section>
}

export function LivePartnerDetail({partner, initialTab, contractReadApi = dataverseContractReadApi, contractTypeReadApi = dataverseContractTypeReadApi, contractRegistrationApi = dataverseStandardContractRegistrationApi, approvalWriteApi = dataverseStandardApprovalWriteApi, partnerUpdateApi = dataverseStandardPartnerUpdateApi, contractDirectUpdateApi = dataverseStandardContractUpdateApi, contractApprovalPolicyReadApi = dataverseContractApprovalPolicyReadApi, shareSettingReadApi = dataversePartnerShareSettingReadApi, shareSettingWriteApi = dataversePartnerShareSettingApi, sharePrincipalDirectoryApi = dataversePartnerSharePrincipalDirectoryApi, bulletinBoardApi = dataverseBulletinBoardApi, contactDirectoryApi = dataverseContactDirectoryApi, owners = [], onPartnerUpdated, onAddContact, onShowContact, onClose}: {partner: PartnerDirectoryItem; initialTab?: PartnerDetailTab; owners?: PartnerRegistrationOwner[]; contractReadApi?: ContractReadApi; contractTypeReadApi?: ContractTypeReadApi; contractRegistrationApi?: ContractLedgerRegistrationApi; approvalWriteApi?: StandardApprovalWriteApi; partnerUpdateApi?: PartnerDirectUpdateApi; contractDirectUpdateApi?: ContractDirectUpdateApi; contractApprovalPolicyReadApi?: ContractApprovalPolicyReadApi; shareSettingReadApi?: PartnerShareSettingReadApi; shareSettingWriteApi?: PartnerShareSettingApi; sharePrincipalDirectoryApi?: PartnerSharePrincipalDirectoryApi; bulletinBoardApi?: BulletinBoardApi; contactDirectoryApi?: ContactDirectoryApi; onPartnerUpdated?: (partnerId: string) => void; onAddContact?: (partnerId: string) => void; onShowContact?: (contactId: string) => void; onClose: () => void}) {
  const [tab, setTab] = useState<PartnerDetailTab>(initialTab ?? '基本情報')
  const [contractState, setContractState] = useState<ContractReadLoadState>({status: 'idle'})
  const [contractTypeState, setContractTypeState] = useState<ContractTypeReadLoadState>({status: 'idle'})
  const [contractRegistrationOpen, setContractRegistrationOpen] = useState(false)
  const [contractApprovalTarget, setContractApprovalTarget] = useState<ContractReadItem>()
  const [contractDirectUpdateTarget, setContractDirectUpdateTarget] = useState<ContractReadItem>()
  const [partnerEditTarget, setPartnerEditTarget] = useState<PartnerEditTarget>()
  const [contractApprovalPolicyState, setContractApprovalPolicyState] = useState<ContractApprovalPolicyLoadState>({status: 'idle'})
  const [contractRefreshToken, setContractRefreshToken] = useState(0)

  useEffect(() => {
    if (tab !== '契約・期限') return
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setContractState({status: 'loading'})
      try {
        const contracts = await contractReadApi.listContracts(partner.id)
        if (!cancelled) setContractState({status: 'ready', contracts})
      } catch {
        if (!cancelled) setContractState({status: 'error', message: '契約を読み込めませんでした。'})
      }
    })
    return () => { cancelled = true }
  }, [contractReadApi, partner.id, tab, contractRefreshToken])

  useEffect(() => {
    if (tab !== '契約・期限') return
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setContractTypeState({status: 'loading'})
      try {
        const contractTypes = await contractTypeReadApi.listSelectableContractTypes()
        if (!cancelled) setContractTypeState({status: 'ready', contractTypes})
      } catch {
        if (!cancelled) setContractTypeState({status: 'error', message: '契約種類を読み込めませんでした。'})
      }
    })
    return () => { cancelled = true }
  }, [contractTypeReadApi, tab])

  useEffect(() => {
    if (tab !== '契約・期限' && tab !== '基本情報') return
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setContractApprovalPolicyState({status: 'loading'})
      try {
        const policy = await contractApprovalPolicyReadApi.getActivePolicy()
        if (!cancelled) setContractApprovalPolicyState({status: 'ready', policy})
      } catch {
        if (!cancelled) setContractApprovalPolicyState({status: 'error', message: '承認設定を読み込めませんでした。'})
      }
    })
    return () => { cancelled = true }
  }, [contractApprovalPolicyReadApi, tab, contractRefreshToken])

  const availableContractTypes = contractTypeState.status === 'ready' ? contractTypeState.contractTypes : []
  const handleContractSaved = () => {
    setContractRegistrationOpen(false)
    setContractRefreshToken(current => current + 1)
  }
  const handleContractDirectUpdated = () => {
    setContractDirectUpdateTarget(undefined)
    setContractRefreshToken(current => current + 1)
  }

  return <aside className="panel detail-panel detail-drawer" role="dialog" aria-modal="true" aria-label={`${partner.name}の詳細`}>
    <div className="detail-title"><div><h2>{partner.name}</h2></div><div className="detail-title-actions"><button className="drawer-close" aria-label="詳細を閉じる" title="詳細を閉じる" onClick={onClose}><X className="nav-icon" aria-hidden="true" strokeWidth={1.8}/></button></div></div>
    <div className="detail-tabs" aria-label="取引先の詳細切替">{(['基本情報', '担当者', '契約・期限', '掲示板', '共有設定'] as const).map(currentTab => <button aria-pressed={tab === currentTab} key={currentTab} onClick={() => setTab(currentTab)}>{currentTab}</button>)}</div>
    <div className="tab-content">
      {tab === '基本情報' && (partnerEditTarget ? <LivePartnerEditForm partner={partner} target={partnerEditTarget} owners={owners} policy={contractApprovalPolicyState.status === 'ready' ? contractApprovalPolicyState.policy : {companyName: false, tradingStatus: false, address: false, phone: false, contractUpdate: false, mainOwner: true, settingsVersion: 0}} updateApi={partnerUpdateApi!} approvalApi={approvalWriteApi!} onCancel={() => setPartnerEditTarget(undefined)} onUpdated={partnerId => { setPartnerEditTarget(undefined); onPartnerUpdated?.(partnerId) }}/> : <><dl className="detail-grid"><Info label="業種" value={partner.industry ?? '未登録'}/><Info label="住所" value={partner.address ?? '未登録'}/><Info label="代表電話" value={partner.phone ?? '未登録'}/><Info label="取引状態" value={partner.tradingStatus}/><Info label="主担当" value={partner.mainOwnerName ?? '—'}/><Info label="登録者" value={partner.registeredBy ?? '—'}/><Info label="登録日" value={formatDirectoryDate(partner.registeredAt)}/></dl><section className="detail-operations"><h3>取引先を編集</h3>{contractApprovalPolicyState.status === 'loading' || contractApprovalPolicyState.status === 'idle' ? <p className="empty-state" role="status">読み込み中…</p> : contractApprovalPolicyState.status === 'error' ? <p className="empty-state" role="alert">{contractApprovalPolicyState.message}</p> : <><div className="detail-operation-buttons partner-field-actions">{partnerApprovalTargetKeys.map(target => <button key={target} className={contractApprovalPolicyState.policy[target] ? 'primary-button' : 'secondary-button'} type="button" onClick={() => setPartnerEditTarget(target)}>{contractApprovalPolicyState.policy[target] ? `${partnerTargetLabel(target)}を変更申請` : `${partnerTargetLabel(target)}を編集`}</button>)}</div><p className="form-note">「変更申請」の項目は、承認されると反映されます。</p></>}</section></>)}
      {tab === '契約・期限' && (contractRegistrationOpen ? <LiveContractRegistrationForm partner={partner} contractTypes={availableContractTypes} api={contractRegistrationApi} onSaved={handleContractSaved} onCancel={() => setContractRegistrationOpen(false)}/> : contractApprovalTarget ? <LiveContractApprovalDraftForm partner={partner} contract={contractApprovalTarget} api={approvalWriteApi} onCancel={() => setContractApprovalTarget(undefined)}/> : contractDirectUpdateTarget ? <LiveContractDirectUpdateForm partner={partner} contract={contractDirectUpdateTarget} api={contractDirectUpdateApi} onSaved={handleContractDirectUpdated} onCancel={() => setContractDirectUpdateTarget(undefined)}/> : <LiveContractReadSection state={contractState} contractTypeState={contractTypeState} approvalPolicyState={contractApprovalPolicyState} onRegister={availableContractTypes.length ? () => setContractRegistrationOpen(true) : undefined} onRequestUpdate={contractApprovalPolicyState.status === 'ready' && contractApprovalPolicyState.policy.contractUpdate ? setContractApprovalTarget : undefined} onDirectUpdate={contractApprovalPolicyState.status === 'ready' && !contractApprovalPolicyState.policy.contractUpdate ? setContractDirectUpdateTarget : undefined}/>)}
      {tab === '担当者' && <PartnerContactsTab partnerId={partner.id} api={contactDirectoryApi} onAddContact={onAddContact} onShowContact={onShowContact}/>}
      {tab === '掲示板' && <LiveMessageBoard api={bulletinBoardApi} scope={{partnerId: partner.id}}/>}
      {tab === '共有設定' && <LivePartnerShareSettingsPanel key={partner.id} partnerId={partner.id} api={shareSettingReadApi} writeApi={shareSettingWriteApi} principalDirectoryApi={sharePrincipalDirectoryApi}/>}
    </div>
  </aside>
}
