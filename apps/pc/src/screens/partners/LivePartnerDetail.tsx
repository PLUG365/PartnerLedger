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
import {UserPlus, Users, X} from 'lucide-react'
import {Badge, type BadgeVariant} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Divider} from '@astryxdesign/core/Divider'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {IconButton} from '@astryxdesign/core/IconButton'
import {Tab, TabList} from '@astryxdesign/core/TabList'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {Info, Loading} from '../shared/components'
import {LiveMessageBoard} from '../shared/LiveMessageBoard'
import {LivePartnerShareSettingsPanel} from './LivePartnerShareSettingsPanel'
import {formatDirectoryDate} from '../shared/helpers'
import {type ContractTypeReadLoadState, LiveContractReadSection} from './LiveContractReadSection'
import {LiveContractRegistrationForm} from './LiveContractRegistrationForm'
import {PersonName} from '../shared/PersonName'
import {usePartnerRegistrationAccess, useRecordWritePermission} from '../../dataverseRecordAccess'
import {PermissionNotice} from '../shared/PermissionNotice'

export type PartnerEditTarget = 'companyName' | 'tradingStatus' | 'address' | 'phone' | 'mainOwner'

const partnerApprovalTargetKeys: PartnerEditTarget[] = ['companyName', 'tradingStatus', 'address', 'phone', 'mainOwner']

function partnerTargetLabel(target: PartnerEditTarget) {
  return target === 'companyName' ? '会社名' : target === 'tradingStatus' ? '取引状態' : target === 'address' ? '住所' : target === 'mainOwner' ? '主担当' : '代表電話'
}

function tradingStatusBadgeVariant(status: PartnerDirectoryItem['tradingStatus']): BadgeVariant {
  return status === '取引中' ? 'success' : status === '休止中' ? 'neutral' : status === '終了' ? 'error' : 'warning'
}

function contactStatusBadgeVariant(status: ContactDirectoryItem['status']): BadgeVariant {
  return status === '在籍' ? 'success' : status === '休職' ? 'neutral' : status === '退職' ? 'error' : 'warning'
}

type PartnerContactsLoadState =
  | {status: 'loading'}
  | {status: 'ready'; contacts: ContactDirectoryItem[]}
  | {status: 'error'}

/** 取引先の詳細の「担当者」タブ。この取引先の在籍・休職の担当者と、担当者を追加する入口を出す（2026-09-29）。 */
function PartnerContactsTab({partnerId, isEnded = false, api, onAddContact, onShowContact}: {partnerId: string; isEnded?: boolean; api: ContactDirectoryApi; onAddContact?: (partnerId: string) => void; onShowContact?: (contactId: string) => void}) {
  const [state, setState] = useState<PartnerContactsLoadState>({status: 'loading'})
  useEffect(() => {
    let cancelled = false
    const loader = isEnded && api.listContactsOfArchivedPartners ? api.listContactsOfArchivedPartners() : api.listContacts()
    void loader
      .then(contacts => { if (!cancelled) setState({status: 'ready', contacts: contacts.filter(contact => contact.partnerId.toLowerCase() === partnerId.toLowerCase() && contact.status !== '退職')}) })
      .catch(() => { if (!cancelled) setState({status: 'error'}) })
    return () => { cancelled = true }
  }, [api, isEnded, partnerId])

  return <VStack as="section" gap={3} aria-label="この取引先の担当者" style={{minWidth: 0}}>
    <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
      <Heading level={3}>担当者</Heading>
      {onAddContact && (
        <Button
          variant="secondary"
          type="button"
          icon={<UserPlus size={16} aria-hidden="true" strokeWidth={1.8}/>}
          label="担当者を追加"
          onClick={() => onAddContact(partnerId)}
        />
      )}
    </HStack>
    {state.status === 'loading' && <Loading/>}
    {state.status === 'error' && <Banner status="error" role="alert" title="担当者を読み込めませんでした。"/>}
    {state.status === 'ready' && (state.contacts.length
      ? <VStack as="ul" gap={2} style={{margin: 0, padding: 0, listStyle: 'none'}}>
          {state.contacts.map(contact => (
            <li key={contact.id}>
              <Card padding={3} variant="muted">
                <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
                  <HStack gap={2} vAlign="center" wrap="wrap" style={{minWidth: 0, flex: '1 1 auto'}}>
                    {onShowContact ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        label={contact.name}
                        onClick={() => onShowContact(contact.id)}
                      />
                    ) : (
                      <Text weight="semibold">{contact.name}</Text>
                    )}
                    {contact.departmentRole && (
                      <Text type="supporting" color="secondary" style={{overflowWrap: 'anywhere'}}>
                        {contact.departmentRole}
                      </Text>
                    )}
                  </HStack>
                  <Badge variant={contactStatusBadgeVariant(contact.status)} label={contact.status}/>
                </HStack>
              </Card>
            </li>
          ))}
        </VStack>
      : <EmptyState
          isCompact
          icon={<Users size={24} aria-hidden="true" strokeWidth={1.8}/>}
          title="表示できる担当者はありません。"
        />)}
    <Text as="p" type="supporting" color="secondary">退職した担当者は「アーカイブ」にあります。</Text>
  </VStack>
}

export function LivePartnerDetail({partner, readOnly = false, isAdministrator = false, initialTab, initialEditTarget, initialContractUpdateId, currentUserId, onOpenApproval, contractReadApi = dataverseContractReadApi, contractTypeReadApi = dataverseContractTypeReadApi, contractRegistrationApi = dataverseStandardContractRegistrationApi, approvalWriteApi = dataverseStandardApprovalWriteApi, partnerUpdateApi = dataverseStandardPartnerUpdateApi, contractDirectUpdateApi = dataverseStandardContractUpdateApi, contractApprovalPolicyReadApi = dataverseContractApprovalPolicyReadApi, shareSettingReadApi = dataversePartnerShareSettingReadApi, shareSettingWriteApi = dataversePartnerShareSettingApi, sharePrincipalDirectoryApi = dataversePartnerSharePrincipalDirectoryApi, bulletinBoardApi = dataverseBulletinBoardApi, contactDirectoryApi = dataverseContactDirectoryApi, owners = [], onPartnerUpdated, onAddContact, onShowContact, onClose}: {partner: PartnerDirectoryItem; readOnly?: boolean; isAdministrator?: boolean; initialTab?: PartnerDetailTab; initialEditTarget?: PartnerEditTarget; initialContractUpdateId?: string; currentUserId?: string; onOpenApproval?: (requestId?: string) => void; owners?: PartnerRegistrationOwner[]; contractReadApi?: ContractReadApi; contractTypeReadApi?: ContractTypeReadApi; contractRegistrationApi?: ContractLedgerRegistrationApi; approvalWriteApi?: StandardApprovalWriteApi; partnerUpdateApi?: PartnerDirectUpdateApi; contractDirectUpdateApi?: ContractDirectUpdateApi; contractApprovalPolicyReadApi?: ContractApprovalPolicyReadApi; shareSettingReadApi?: PartnerShareSettingReadApi; shareSettingWriteApi?: PartnerShareSettingApi; sharePrincipalDirectoryApi?: PartnerSharePrincipalDirectoryApi; bulletinBoardApi?: BulletinBoardApi; contactDirectoryApi?: ContactDirectoryApi; onPartnerUpdated?: (partnerId: string, tradingStatus?: string, reviewSharing?: boolean) => void; onAddContact?: (partnerId: string) => void; onShowContact?: (contactId: string) => void; onClose: () => void}) {
  const isEndedReadOnly = readOnly || partner.tradingStatus === '終了' || partner.isInactive === true
  const [tab, setTab] = useState<PartnerDetailTab>(initialTab ?? '基本情報')
  const {access: writeAccess, retry: retryWriteAccess} = useRecordWritePermission(isEndedReadOnly ? undefined : currentUserId, 'pl_partner', partner.id)
  const [contractState, setContractState] = useState<ContractReadLoadState>({status: 'idle'})
  const [contractTypeState, setContractTypeState] = useState<ContractTypeReadLoadState>({status: 'idle'})
  const [contractRegistrationOpen, setContractRegistrationOpen] = useState(false)
  const [contractApprovalTarget, setContractApprovalTarget] = useState<ContractReadItem>()
  const [contractDirectUpdateTarget, setContractDirectUpdateTarget] = useState<ContractReadItem>()
  const [dismissedContractLink, setDismissedContractLink] = useState(false)
  const [partnerEditTarget, setPartnerEditTarget] = useState<PartnerEditTarget | null>(null)
  const [skipInitialEdit, setSkipInitialEdit] = useState(false)
  const activeEditTarget = partnerEditTarget ?? (skipInitialEdit ? undefined : initialEditTarget)
  const closePartnerEdit = () => { setSkipInitialEdit(true); setPartnerEditTarget(null) }
  const [contractApprovalPolicyState, setContractApprovalPolicyState] = useState<ContractApprovalPolicyLoadState>({status: 'idle'})
  const [contractRefreshToken, setContractRefreshToken] = useState(0)
  // 保存するとフォームが閉じて一覧に戻るため、一覧の上に結果を出す（保存できたか分からない状態を作らない）。
  const [contractNotice, setContractNotice] = useState('')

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
  const linkedContract = initialContractUpdateId && !dismissedContractLink && contractState.status === 'ready'
    ? contractState.contracts.find(contract => contract.id.toLowerCase() === initialContractUpdateId.toLowerCase())
    : undefined
  const contractPolicy = contractApprovalPolicyState.status === 'ready' ? contractApprovalPolicyState.policy : undefined
  const approvalTarget = contractApprovalTarget ?? (contractPolicy?.contractUpdate ? linkedContract : undefined)
  const directTarget = contractDirectUpdateTarget ?? (contractPolicy?.contractUpdate === false ? linkedContract : undefined)
  const contractRegistrationAccess = usePartnerRegistrationAccess(currentUserId, tab === '契約・期限' ? partner.id : '', 'contract')
  const contactRegistrationAccess = usePartnerRegistrationAccess(currentUserId, tab === '担当者' ? partner.id : '', 'contact')
  const contractActionAccess = useRecordWritePermission(currentUserId, 'pl_contract', tab === '契約・期限' ? (approvalTarget ?? directTarget)?.id ?? '' : '')
  const cannotOpenLinkedContract = Boolean(initialContractUpdateId && !dismissedContractLink && contractState.status === 'ready' && !linkedContract)
  const handleContractSaved = () => {
    setContractNotice('契約を登録しました。')
    setContractRegistrationOpen(false)
    setContractRefreshToken(current => current + 1)
  }
  const handleContractDirectUpdated = () => {
    setContractNotice('契約を更新しました。')
    setContractDirectUpdateTarget(undefined)
    setDismissedContractLink(true)
    setContractRefreshToken(current => current + 1)
  }

  return <aside className="panel detail-panel detail-drawer" role="dialog" aria-modal="true" aria-label={`${partner.name}の詳細`}>
    <HStack hAlign="between" vAlign="start" gap={3} className="partner-detail-header">
      <HStack gap={2} vAlign="center" wrap="wrap" style={{minWidth: 0, flex: '1 1 auto'}}>
        <Heading level={2} style={{minWidth: 0, overflowWrap: 'anywhere'}}>{partner.name}</Heading>
        <Badge variant={tradingStatusBadgeVariant(partner.tradingStatus)} label={partner.tradingStatus}/>
      </HStack>
      <IconButton
        variant="ghost"
        size="lg"
        label="詳細を閉じる"
        tooltip="詳細を閉じる"
        icon={<X size={18} aria-hidden="true" strokeWidth={1.8}/>}
        onClick={onClose}
      />
    </HStack>
    <div style={{paddingInline: 24}}>
      {isEndedReadOnly && <div style={{paddingBottom: 12}}>
        <Banner status="info" title="取引を終了した取引先です（閲覧専用）" description="情報の変更や追加を行うには、アーカイブから取引を再開してください。"/>
      </div>}
      <TabList aria-label="取引先の詳細切替" value={tab} onChange={value => setTab(value as PartnerDetailTab)} hasDivider>
        {(['基本情報', '担当者', '契約・期限', '掲示板', '共有設定'] as const).map(currentTab => (
          <Tab key={currentTab} value={currentTab} label={currentTab}/>
        ))}
      </TabList>
    </div>
    <div className="tab-content">
      {tab === '基本情報' && (!isEndedReadOnly && activeEditTarget && contractApprovalPolicyState.status === 'ready' && writeAccess === 'write'
        ? <LivePartnerEditForm partner={partner} target={activeEditTarget} owners={owners} policy={contractApprovalPolicyState.policy} updateApi={partnerUpdateApi} approvalApi={approvalWriteApi} onCancel={closePartnerEdit} onOpenApproval={onOpenApproval} onReviewSharing={() => { closePartnerEdit(); setTab('共有設定') }} onUpdated={(partnerId, tradingStatus) => { closePartnerEdit(); onPartnerUpdated?.(partnerId, tradingStatus, activeEditTarget === 'mainOwner') }}/>
        : <VStack gap={5} style={{minWidth: 0}}>
            <dl className="detail-grid">
              <Info label="業種" value={partner.industry ?? '未登録'}/>
              <Info label="住所" value={partner.address ?? '未登録'}/>
              <Info label="代表電話" value={partner.phone ?? '未登録'}/>
              <Info label="取引状態" value={partner.tradingStatus}/>
              <Info label="主担当" value={<PersonName userId={partner.mainOwnerId} name={partner.mainOwnerName}/>}/>
              <Info label="登録者" value={partner.registeredBy ?? '—'}/>
              <Info label="登録日" value={formatDirectoryDate(partner.registeredAt)}/>
            </dl>
            {!isEndedReadOnly && <>
              <Divider/>
              <VStack as="section" gap={3} style={{minWidth: 0}}>
                <Heading level={3}>取引先を編集</Heading>
                {writeAccess === 'read-only' && <Text type="supporting" color="secondary">この取引先は閲覧専用です。変更が必要な場合は、主担当に依頼してください。</Text>}
                {writeAccess === 'unknown' && <PermissionNotice message="この取引先の編集権限を確認できませんでした。" onRetry={retryWriteAccess}/>}
                {writeAccess === 'checking' || contractApprovalPolicyState.status === 'loading' || contractApprovalPolicyState.status === 'idle'
                  ? <Loading/>
                  : contractApprovalPolicyState.status === 'error'
                    ? <Banner status="error" role="alert" title={contractApprovalPolicyState.message}/>
                    : writeAccess === 'write' && <>
                        <HStack gap={2} wrap="wrap" className="partner-field-actions">
                          {partnerApprovalTargetKeys.map(target => (
                            <Button
                              key={target}
                              variant={contractApprovalPolicyState.policy[target] ? 'primary' : 'secondary'}
                              type="button"
                              label={contractApprovalPolicyState.policy[target] ? `${partnerTargetLabel(target)}を変更申請` : `${partnerTargetLabel(target)}を編集`}
                              onClick={() => setPartnerEditTarget(target)}
                            />
                          ))}
                        </HStack>
                        <Text as="p" type="supporting" color="secondary">「変更申請」の項目は、承認されると反映されます。</Text>
                      </>}
              </VStack>
            </>}
          </VStack>)}
      {tab === '契約・期限' && (!isEndedReadOnly && contractRegistrationOpen && contractRegistrationAccess.access === 'allowed'
        ? <LiveContractRegistrationForm partner={partner} contractTypes={availableContractTypes} api={contractRegistrationApi} onSaved={handleContractSaved} onCancel={() => setContractRegistrationOpen(false)}/>
        : !isEndedReadOnly && approvalTarget && contractActionAccess.access === 'write'
          ? <LiveContractApprovalDraftForm partner={partner} contract={approvalTarget} api={approvalWriteApi} onOpenApproval={onOpenApproval} onCancel={() => { setContractApprovalTarget(undefined); setDismissedContractLink(true) }}/>
          : !isEndedReadOnly && directTarget && contractActionAccess.access === 'write'
            ? <LiveContractDirectUpdateForm partner={partner} contract={directTarget} api={contractDirectUpdateApi} onSaved={handleContractDirectUpdated} onCancel={() => { setContractDirectUpdateTarget(undefined); setDismissedContractLink(true) }}/>
            : <>
              {contractNotice && <Banner status="success" role="status" title={contractNotice}/>}
              {cannotOpenLinkedContract && <Banner status="info" role="status" title="元の契約を開けませんでした。契約の閲覧権限を確認してください。"/>}
              {!isEndedReadOnly && availableContractTypes.length > 0 && <PermissionNotice message={contractRegistrationAccess.message} onRetry={contractRegistrationAccess.access === 'checking' ? undefined : contractRegistrationAccess.retry}/>}
              <LiveContractReadSection state={contractState} contractTypeState={contractTypeState} approvalPolicyState={contractApprovalPolicyState}
                currentUserId={currentUserId}
                onRegister={!isEndedReadOnly && availableContractTypes.length && contractRegistrationAccess.access === 'allowed' ? () => { setContractNotice(''); setContractRegistrationOpen(true) } : undefined}
                onRequestUpdate={!isEndedReadOnly && contractPolicy?.contractUpdate ? contract => { setContractNotice(''); setContractApprovalTarget(contract) } : undefined}
                onDirectUpdate={!isEndedReadOnly && contractPolicy?.contractUpdate === false ? contract => { setContractNotice(''); setContractDirectUpdateTarget(contract); contractActionAccess.retry() } : undefined}/>
            </>)}
      {tab === '担当者' && <>
        {!isEndedReadOnly && onAddContact && <PermissionNotice message={contactRegistrationAccess.message} onRetry={contactRegistrationAccess.access === 'checking' ? undefined : contactRegistrationAccess.retry}/>}
        <PartnerContactsTab partnerId={partner.id} isEnded={isEndedReadOnly} api={contactDirectoryApi} onAddContact={!isEndedReadOnly && contactRegistrationAccess.access === 'allowed' ? onAddContact : undefined} onShowContact={onShowContact}/>
      </>}
      {tab === '掲示板' && <LiveMessageBoard api={bulletinBoardApi} scope={{partnerId: partner.id}} writeAccess={isEndedReadOnly ? 'read-only' : writeAccess} retryWriteAccess={retryWriteAccess} readOnly={isEndedReadOnly} currentUserId={currentUserId} isAdministrator={isAdministrator} readOnlyMessage={isEndedReadOnly ? '取引を終了した取引先の掲示板は閲覧専用です。投稿するには、アーカイブから取引を再開してください。' : undefined}/>}
      {tab === '共有設定' && <LivePartnerShareSettingsPanel key={partner.id} partnerId={partner.id} partnerOwnerId={partner.ownerId} partnerOwnerKind={partner.ownerKind} readOnly={isEndedReadOnly} isAdministrator={isAdministrator} currentUserId={currentUserId} api={shareSettingReadApi} writeApi={shareSettingWriteApi} principalDirectoryApi={sharePrincipalDirectoryApi}/>}
    </div>
  </aside>
}
