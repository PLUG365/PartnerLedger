import {lazy, Suspense, useCallback, useEffect, useRef, useState} from 'react'
import {getContext} from '@microsoft/power-apps/app'
import './App.css'
import {type BusinessCardQueueLoadState} from './businessCardQueue'
import {dataverseBusinessCardQueueApi} from './dataverseBusinessCardQueueApi'
import {dataverseBusinessCardCaptureApi} from './dataverseBusinessCardCaptureApi'
import {DataverseBusinessCardRegistration} from './DataverseBusinessCardRegistration'
import {dataverseBusinessCardOcrJobApi} from './dataverseBusinessCardOcrJobApi'
import {dataverseBusinessCardOcrJobContextApi} from './dataverseBusinessCardOcrJobContextApi'
import type {BusinessCardCaptureResult} from './businessCardCapture'
import {dataverseBusinessCardFormalRegistrationApi} from './dataverseBusinessCardFormalRegistrationApi'
import {dataverseBusinessCardBulkCaptureApi} from './dataverseBusinessCardBulkCaptureApi'
import {dataversePartnerDirectoryApi, getActivePartner, getEndedPartnerForReopen, getPartnerById} from './dataversePartnerDirectoryApi'
import {type PartnerDirectoryItem, type PartnerDirectoryLoadState} from './partnerDirectory'
import {dataverseContactDirectoryApi} from './dataverseContactDirectoryApi'
import {type ContactDirectoryLoadState} from './contactDirectory'
import {dataverseArchiveDirectoryApi} from './dataverseArchiveDirectoryApi'
import {mergeArchivedContacts, toEndedPartnerArchiveContact, type ArchiveDirectoryLoadState} from './archiveDirectory'
import {dataverseContractReadApi} from './dataverseContractReadApi'
import {dataverseContractTypeManagementApi} from './standardContractTypeManagementApi'
import {LIST_ROW_LIMIT, onListTruncated} from './dataversePaging'
import {dataverseStandardPartnerUpdateApi} from './standardPartnerUpdateApi'
import {dataverseApprovalSettingsWriteApi} from './standardApprovalSettingsWriteApi'
import {dataverseContractApprovalPolicyReadApi} from './standardContractApprovalPolicyReadApi'
import {dataverseContactParentDirectoryApi} from './dataverseContactParentDirectoryApi'
import {type ContactRegistrationParent} from './contactParentDirectory'
import {dataverseApprovalReadApi, listOpenApprovalRequests, type OpenApprovalRequest} from './dataverseApprovalReadApi'
import type {ApprovalInboxItem, ApprovalReadLoadState} from './approvalReadModel'
import {partnerApprovalRequestTypes} from './partnerApprovalDraft'
import type {PartnerEditTarget} from './partnerDirectUpdate'
import {isDataverseGuid} from './dataverseIds'
import {partnerLinkFromQuery, type PartnerLink} from './appLinks'
import {loadApprovalActor, type ApprovalActor} from './approvalActor'
import {dataverseBusinessCardDismissApi} from './dataverseBusinessCardDismissApi'
import {dataverseApprovalActorQuery} from './dataverseApprovalActorApi'
import {dataverseStandardApprovalWriteApi} from './standardApprovalTransitionApi'
import {listActivePartnerRegistrationOwners, type PartnerRegistrationOwner, type PartnerRegistrationOwnerLoadState} from './dataverseRegistrationOwnersApi'
import {dataverseStandardPartnerRegistrationApi} from './standardPartnerRegistrationApi'
import {dataverseStandardContactRegistrationApi} from './standardContactRegistrationApi'
import {type ContactUpdateResult} from './contactUpdateApi'
import {dataverseContactUpdateApi} from './dataverseContactUpdateApi'
import {dataverseContactDeletionApi} from './dataverseContactDeletionApi'
import {dataverseBulletinBoardApi} from './dataverseBulletinBoardApi'
import {HeaderSearch, ThemeSwitcher, UserMenu, type HeaderUser} from './HeaderTools'
import {searchDirectory} from './headerSearch'
import {applyThemePreference, readThemePreference, saveThemePreference, type ThemePreference} from './theme'
import {Breadcrumbs, BreadcrumbItem} from '@astryxdesign/core/Breadcrumbs'
import {Banner} from '@astryxdesign/core/Banner'
import {AstryxRoot} from './ui/AstryxRoot'
import {type NavIconName, NavIcon} from './screens/shared/NavIcon'
import {type ContactRegistrationParentLoadState, ContactRegistrationForm} from './screens/registration/ContactRegistrationForm'
import {LivePartnerDirectory} from './screens/partners/LivePartnerDirectory'
import {LivePartnerDetail} from './screens/partners/LivePartnerDetail'
import {LiveContactDirectory} from './screens/contacts/LiveContactDirectory'
import {LiveContactDetail} from './screens/contacts/LiveContactDetail'
import {HomeView} from './screens/home/HomeView'
import {NewRegistrationView} from './screens/registration/NewRegistrationView'
import {LiveArchiveView} from './screens/archive/LiveArchiveView'
import type {ReopenPartnerApis} from './screens/archive/ReopenPartnerPanel'
import {PeopleApiContext} from './screens/shared/peopleContext'
import {dataversePeopleApi} from './dataversePeopleApi'
import {LiveSettingsView} from './screens/settings/LiveSettingsView'
import {RegistrationForm} from './screens/registration/RegistrationForm'
import {Loading} from './screens/shared/components'

export {LiveMessageBoard} from './screens/shared/LiveMessageBoard'
export {LivePartnerShareSettingsPanel} from './screens/partners/LivePartnerShareSettingsPanel'
export {LivePartnerDirectory} from './screens/partners/LivePartnerDirectory'
export {LivePartnerDetail} from './screens/partners/LivePartnerDetail'
export {LiveContractReadSection} from './screens/partners/LiveContractReadSection'
export {LiveContractRegistrationForm} from './screens/partners/LiveContractRegistrationForm'
export {LiveContactDirectory} from './screens/contacts/LiveContactDirectory'
export {LiveContactDetail} from './screens/contacts/LiveContactDetail'
export {LiveBusinessCardQueue} from './screens/home/LiveBusinessCardQueue'
export {HomeView} from './screens/home/HomeView'
export {NewRegistrationView} from './screens/registration/NewRegistrationView'
export {RegistrationForm} from './screens/registration/RegistrationForm'
export {ContactRegistrationForm} from './screens/registration/ContactRegistrationForm'
export {LiveArchiveView} from './screens/archive/LiveArchiveView'
export {ApprovalPolicySettingsForm} from './screens/settings/ApprovalPolicySettingsForm'
export {LiveApprovalPolicySettings} from './screens/settings/LiveApprovalPolicySettings'
export {LiveContractTypeSettings} from './screens/settings/LiveContractTypeSettings'
export {LiveSettingsView} from './screens/settings/LiveSettingsView'

type DesktopView = 'home' | 'ledger' | 'approvals' | 'new' | 'company-register' | 'contact-register' | 'card-register' | 'contacts' | 'trash' | 'settings' | 'help'

const HelpView = lazy(async () => ({default: (await import('./screens/help/HelpView')).HelpView}))
const ApprovalCenterView = lazy(async () => ({default: (await import('./ApprovalCenter')).ApprovalCenterView}))

function initialCaptureIdParam(): string | null {
  return typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('captureId')
}

/** 承認依頼のリンク（requestId付き）から開いたときの申請ID。GUIDの形でなければ使わない。 */
function validRequestId(value: string | null | undefined): string | undefined {
  return value && isDataverseGuid(value) ? value : undefined
}

function initialRequestIdParam(): string | undefined {
  return typeof window === 'undefined' ? undefined : validRequestId(new URLSearchParams(window.location.search).get('requestId'))
}

function initialPartnerLink(): PartnerLink | undefined {
  if (typeof window === 'undefined') return undefined
  const search = new URLSearchParams(window.location.search)
  return partnerLinkFromQuery({partnerId: search.get('partnerId') ?? undefined, partnerTab: search.get('partnerTab') ?? undefined})
}

function loadErrorMessage(subject: string) {
  return `${subject}を読み込めませんでした。時間をおいて再読み込みしてください。`
}

const breadcrumbLabels: Record<DesktopView, string[]> = {
  home: ['ホーム'],
  ledger: ['取引先リスト'],
  approvals: ['承認申請'],
  new: ['新規登録'],
  'company-register': ['新規登録', '取引先を登録'],
  'contact-register': ['新規登録', '担当者を登録'],
  'card-register': ['新規登録', '名刺で登録'],
  contacts: ['担当者リスト'],
  trash: ['アーカイブ'],
  settings: ['設定'],
  help: ['ヘルプ'],
}

/** アーカイブの「取引を再開」で使う。取引状態の変更と同じ経路（承認ONなら申請、OFFなら直接更新）。 */
const archiveReopenApis: ReopenPartnerApis = {
  loadEndedPartner: getEndedPartnerForReopen,
  policyReadApi: dataverseContractApprovalPolicyReadApi,
  updateApi: dataverseStandardPartnerUpdateApi,
  approvalApi: dataverseStandardApprovalWriteApi,
}

export default function App() {
  const [view, setView] = useState<DesktopView>(() => initialCaptureIdParam() ? 'home' : initialRequestIdParam() ? 'approvals' : 'ledger')
  const navigationSequence = useRef(0)
  const [partnerLink, setPartnerLink] = useState<PartnerLink | undefined>(() => initialPartnerLink())
  const [initialPartnerEdit, setInitialPartnerEdit] = useState<PartnerEditTarget>()
  const [initialContractUpdateId, setInitialContractUpdateId] = useState<string>()
  const [showApprovalHelp, setShowApprovalHelp] = useState(false)
  const [reopenId, setReopenId] = useState<string>()
  const [closedPartners, setClosedPartners] = useState<ReadonlySet<string>>(new Set())
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [selectedId, setSelectedId] = useState(() => initialPartnerLink()?.id ?? '')
  const [detailOpen, setDetailOpen] = useState(() => Boolean(initialPartnerLink()))
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  // 一覧が上限で打ち切られたら、黙って切らずに知らせる。
  useEffect(() => onListTruncated(label => {
    setNotice(`${label}は件数が多いため、先頭${LIST_ROW_LIMIT.toLocaleString('ja-JP')}件だけを表示しています。`)
  }), [])
  const [directoryLoadSequence, setDirectoryLoadSequence] = useState(0)
  const [liveDirectoryState, setLiveDirectoryState] = useState<PartnerDirectoryLoadState>({status: 'loading'})
  const [contactDirectoryLoadSequence, setContactDirectoryLoadSequence] = useState(0)
  const [liveContactDirectoryState, setLiveContactDirectoryState] = useState<ContactDirectoryLoadState>({status: 'loading'})
  const [liveContactQuery, setLiveContactQuery] = useState('')
  const [selectedContactId, setSelectedContactId] = useState('')
  const [liveContactDetailOpen, setLiveContactDetailOpen] = useState(false)
  const [archiveLoadSequence, setArchiveLoadSequence] = useState(0)
  const [archiveState, setArchiveState] = useState<ArchiveDirectoryLoadState>({status: 'loading'})
  const [archivedPartnerDetail, setArchivedPartnerDetail] = useState<PartnerDirectoryItem>()
  const [fallbackLinkedPartner, setFallbackLinkedPartner] = useState<{id: string; status: 'loading' | 'ready' | 'missing'; partner?: PartnerDirectoryItem}>()
  const [openTradeRequests, setOpenTradeRequests] = useState<OpenApprovalRequest[]>([])
  const [approvalLoadSequence, setApprovalLoadSequence] = useState(0)
  const [approvalReadState, setApprovalReadState] = useState<ApprovalReadLoadState>({status: 'loading'})
  const [approvalFocusRequestId, setApprovalFocusRequestId] = useState<string | undefined>(() => initialRequestIdParam())
  const [businessCardQueueLoadSequence, setBusinessCardQueueLoadSequence] = useState(0)
  const [businessCardQueueState, setBusinessCardQueueState] = useState<BusinessCardQueueLoadState>({status: 'loading'})
  const [businessCardReviewCaptureId, setBusinessCardReviewCaptureId] = useState<string | undefined>(() => initialCaptureIdParam() ?? undefined)
  const [contactRegistrationParents, setContactRegistrationParents] = useState<ContactRegistrationParent[]>([])
  const [contactRegistrationParentState, setContactRegistrationParentState] = useState<ContactRegistrationParentLoadState>('idle')
  const [contactRegistrationPartnerId, setContactRegistrationPartnerId] = useState<string>()
  const [registrationOwners, setRegistrationOwners] = useState<PartnerRegistrationOwner[]>([])
  const [registrationOwnerState, setRegistrationOwnerState] = useState<PartnerRegistrationOwnerLoadState>('idle')
  const [user, setUser] = useState<HeaderUser>()
  const [approvalActor, setApprovalActor] = useState<ApprovalActor>()
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference())

  useEffect(() => {
    let cancelled = false
    void getContext()
      .then(context => {
        if (cancelled) return
        setUser({fullName: context.user?.fullName, userPrincipalName: context.user?.userPrincipalName})
        void loadApprovalActor(context.user?.objectId, dataverseApprovalActorQuery)
          .then(actor => { if (!cancelled) setApprovalActor(actor) })
        const link = partnerLinkFromQuery({partnerId: context.app.queryParams?.partnerId, partnerTab: context.app.queryParams?.partnerTab})
        if (link) {
          setPartnerLink(current => current ?? link)
          setSelectedId(current => current || link.id)
          setDetailOpen(true)
        }
        const requestId = validRequestId(context.app.queryParams?.requestId)
        if (requestId) {
          setApprovalFocusRequestId(current => current ?? requestId)
          setApprovalReadState({status: 'loading'})
          setApprovalLoadSequence(sequence => sequence + 1)
          setView(current => current === 'ledger' ? 'approvals' : current)
        }
        const captureId = context.app.queryParams?.captureId
        if (!captureId) return
        setBusinessCardReviewCaptureId(current => current ?? captureId)
        setBusinessCardQueueState({status: 'loading'})
        setBusinessCardQueueLoadSequence(sequence => sequence + 1)
        setView(current => current === 'ledger' ? 'home' : current)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const reloadPartners = () => { setLiveDirectoryState({status: 'loading'}); setDirectoryLoadSequence(sequence => sequence + 1) }
  const reloadContacts = () => { setLiveContactDirectoryState({status: 'loading'}); setContactDirectoryLoadSequence(sequence => sequence + 1) }
  const reloadArchive = () => { setArchiveState({status: 'loading'}); setArchiveLoadSequence(sequence => sequence + 1) }
  const reloadApprovals = () => { setApprovalReadState({status: 'loading'}); setApprovalLoadSequence(sequence => sequence + 1) }
  const reloadBusinessCardQueue = () => { setBusinessCardQueueState({status: 'loading'}); setBusinessCardQueueLoadSequence(sequence => sequence + 1) }

  const navigate = (next: DesktopView) => {
    navigationSequence.current += 1
    setNotice('')
    setInitialPartnerEdit(undefined)
    setInitialContractUpdateId(undefined)
    setShowApprovalHelp(false)
    setReopenId(undefined)
    setApprovalFocusRequestId(undefined)
    setPartnerLink(undefined)
    if (next === 'ledger') { setSelectedId(''); setQuery(''); setDetailOpen(false); reloadPartners() }
    if (next === 'contacts') { setSelectedContactId(''); setLiveContactQuery(''); setLiveContactDetailOpen(false); reloadContacts() }
    if (next === 'trash') reloadArchive()
    if (next === 'approvals') reloadApprovals()
    if (next === 'home') { setBusinessCardReviewCaptureId(undefined); reloadBusinessCardQueue() }
    if (next === 'company-register') { setRegistrationOwners([]); setRegistrationOwnerState('loading') }
    if (next === 'contact-register') { setContactRegistrationParents([]); setContactRegistrationParentState('loading') }
    setView(next)
  }

  const showPartner = (partnerId: string, message = '') => { navigationSequence.current += 1; setInitialPartnerEdit(undefined); setInitialContractUpdateId(undefined); setSelectedId(partnerId); setQuery(''); setDetailOpen(Boolean(partnerId)); reloadPartners(); setNotice(message); setView('ledger') }
  const showContact = (contactId: string, message = '') => { navigationSequence.current += 1; setSelectedContactId(contactId); setLiveContactQuery(''); setLiveContactDetailOpen(Boolean(contactId)); reloadContacts(); setNotice(message); setView('contacts') }
  const handleLivePartnerUpdated = (partnerId: string, tradingStatus?: string, reviewSharing?: boolean) => {
    if (tradingStatus === '終了') {
      setClosedPartners(current => new Set([...current, partnerId.toLowerCase()]))
      reloadContacts()
      showPartner('', '取引を終了しました。アーカイブで確認できます。')
      return
    }
    setPartnerLink(reviewSharing ? {id: partnerId, tab: '共有設定'} : undefined)
    showPartner(partnerId, '取引先を更新しました。')
  }
  const openSharing = (partnerId: string) => {
    setPartnerLink({id: partnerId, tab: '共有設定'})
    showPartner(partnerId)
  }
  const openApproval = (requestId?: string) => {
    navigate('approvals')
    setApprovalFocusRequestId(validRequestId(requestId))
  }
  const restartApproval = async ({request}: ApprovalInboxItem) => {
    if (!request.partnerId) return
    const sequence = ++navigationSequence.current
    let current
    try {
      current = await getActivePartner(request.partnerId)
    } catch {
      if (navigationSequence.current === sequence) setNotice('取引先を開けませんでした。接続と閲覧権限を確認してください。')
      return
    }
    if (navigationSequence.current !== sequence) return
    if (current.tradingStatus === '終了') {
      navigate('trash')
      if (request.requestType === 'partner.trading-status') setReopenId(current.id)
      else setNotice('取引を再開してから、変更を申請してください。')
      return
    }
    const editTarget = (Object.keys(partnerApprovalRequestTypes) as PartnerEditTarget[])
      .find(target => partnerApprovalRequestTypes[target] === request.requestType)
    setPartnerLink({id: current.id, tab: request.requestType === 'contract.update' ? '契約・期限' : '基本情報'})
    showPartner(current.id, '現在の内容を確認し、必要な変更を申請してください。')
    setInitialPartnerEdit(editTarget)
    if (request.requestType === 'contract.update') setInitialContractUpdateId(request.contractId)
  }
  const handleLiveContactUpdated = (result: ContactUpdateResult) => {
    if (result.retired) showContact('', '担当者を退職にしました。アーカイブで確認できます。')
    else showContact(result.contactId, '担当者を更新しました。')
  }
  const handleLiveContactDeleted = () => showContact('', '担当者を削除しました。一覧と検索から外れています。')
  const handleDeletedContactRestored = () => { reloadArchive(); reloadContacts() }
  // 取引を再開したら、取引先と、その取引先の担当者が通常の一覧へ戻る。
  const handlePartnerReopened = (partnerId: string) => {
    setClosedPartners(current => new Set([...current].filter(id => id !== partnerId.toLowerCase())))
    reloadArchive()
    reloadPartners()
    reloadContacts()
  }
  const openBusinessCardReview = (captureId: string) => { setRegistrationOwners([]); setRegistrationOwnerState('loading'); setBusinessCardReviewCaptureId(captureId); setNotice(''); setView('home') }
  const openBusinessCardQueue = () => navigate('home')
  const createDataverseBusinessCardOcrJob = useCallback(async (capture: Extract<BusinessCardCaptureResult, {success: true}>) => {
    const context = await dataverseBusinessCardOcrJobContextApi.getCreateContext(capture.captureId)
    return dataverseBusinessCardOcrJobApi.create({context, now: new Date()})
  }, [])

  useEffect(() => {
    let cancelled = false
    void dataversePartnerDirectoryApi.listPartners()
      .then(partners => { if (!cancelled) setLiveDirectoryState({status: 'ready', partners}) })
      .catch(() => { if (!cancelled) setLiveDirectoryState({status: 'error', message: loadErrorMessage('取引先')}) })
    return () => { cancelled = true }
  }, [directoryLoadSequence])
  useEffect(() => {
    let cancelled = false
    void dataverseContactDirectoryApi.listContacts()
      .then(contacts => {
        if (cancelled) return
        setLiveContactDirectoryState({status: 'ready', contacts})
        setClosedPartners(current => {
          if (!current.size) return current
          const visibleParents = new Set(contacts.map(contact => contact.partnerId.toLowerCase()))
          return new Set([...current].filter(id => visibleParents.has(id)))
        })
      })
      .catch(() => { if (!cancelled) setLiveContactDirectoryState({status: 'error', message: loadErrorMessage('担当者')}) })
    return () => { cancelled = true }
  }, [contactDirectoryLoadSequence])
  useEffect(() => {
    if (view !== 'trash') return
    let cancelled = false
    const isAdmin = approvalActor?.isAdministrator ?? false
    void Promise.allSettled([
      dataverseArchiveDirectoryApi.listArchivedPartners(),
      dataverseArchiveDirectoryApi.listArchivedContacts(),
      // 取引を終了した取引先の担当者（在籍・休職のまま）もアーカイブに出す。
      dataverseContactDirectoryApi.listContactsOfArchivedPartners(),
      isAdmin && dataverseArchiveDirectoryApi.listDeletedContacts
        ? dataverseArchiveDirectoryApi.listDeletedContacts()
        : Promise.resolve(undefined),
    ])
      .then(([partnersRes, retiredRes, ofEndedRes, deletedRes]) => {
        if (cancelled) return
        const failedLabels: string[] = []
        const partners = partnersRes.status === 'fulfilled' ? partnersRes.value : (failedLabels.push('終了した取引先'), [])
        const retired = retiredRes.status === 'fulfilled' ? retiredRes.value : (failedLabels.push('退職した担当者'), [])
        const ofEndedPartners = ofEndedRes.status === 'fulfilled' ? ofEndedRes.value : (failedLabels.push('取引終了の担当者'), [])
        const deletedContacts = deletedRes.status === 'fulfilled' ? deletedRes.value : (failedLabels.push('削除した担当者'), undefined)
        const allFailed = partnersRes.status === 'rejected'
          && retiredRes.status === 'rejected'
          && ofEndedRes.status === 'rejected'
          && (!isAdmin || deletedRes.status === 'rejected')
        if (allFailed) {
          setArchiveState({status: 'error', message: loadErrorMessage('アーカイブ')})
          return
        }
        const contacts = mergeArchivedContacts(retired, ofEndedPartners.map(toEndedPartnerArchiveContact))
        const partialWarning = failedLabels.length
          ? `${failedLabels.join('・')}を読み込めませんでした。権限または接続を確認してください。`
          : undefined
        setArchiveState({status: 'ready', partners, contacts, deletedContacts, partialWarning})
      })
    return () => { cancelled = true }
  }, [archiveLoadSequence, view, approvalActor?.isAdministrator])
  useEffect(() => {
    if (view !== 'trash') return
    let cancelled = false
    void listOpenApprovalRequests('partner.trading-status')
      .then(requests => { if (!cancelled) setOpenTradeRequests(requests) })
      .catch(() => { if (!cancelled) setOpenTradeRequests([]) })
    return () => { cancelled = true }
  }, [view, archiveLoadSequence])
  useEffect(() => {
    // 主担当の候補は、取引先の登録・名刺の確認に加え、主担当の変更（取引先リスト）と申請の表示（承認申請）でも使う。
    if (view !== 'company-register' && view !== 'ledger' && view !== 'approvals' && !businessCardReviewCaptureId) return
    let cancelled = false
    void listActivePartnerRegistrationOwners()
      .then(owners => { if (!cancelled) { setRegistrationOwners(owners); setRegistrationOwnerState('ready') } })
      .catch(() => { if (!cancelled) setRegistrationOwnerState('error') })
    return () => { cancelled = true }
  }, [view, businessCardReviewCaptureId])
  useEffect(() => {
    if (view !== 'contact-register') return
    let cancelled = false
    void dataverseContactParentDirectoryApi.listParents()
      .then(parents => { if (!cancelled) { setContactRegistrationParents(parents); setContactRegistrationParentState('ready') } })
      .catch(() => { if (!cancelled) setContactRegistrationParentState('error') })
    return () => { cancelled = true }
  }, [view])
  useEffect(() => {
    if (view !== 'approvals') return
    let cancelled = false
    void dataverseApprovalReadApi.listAccessibleApprovalRequests()
      .then(result => { if (!cancelled) setApprovalReadState({status: 'ready', ...result}) })
      .catch(() => { if (!cancelled) setApprovalReadState({status: 'error', message: loadErrorMessage('承認申請')}) })
    return () => { cancelled = true }
  }, [approvalLoadSequence, view])
  useEffect(() => {
    if (view !== 'home') return
    let cancelled = false
    void dataverseBusinessCardQueueApi.listQueue()
      .then(items => { if (!cancelled) setBusinessCardQueueState({status: 'ready', items}) })
      .catch(() => { if (!cancelled) setBusinessCardQueueState({status: 'error', message: loadErrorMessage('処理待ちの名刺')}) })
    return () => { cancelled = true }
  }, [businessCardQueueLoadSequence, view])

  const listedSelected = liveDirectoryState.status === 'ready' ? liveDirectoryState.partners.find(partner => partner.id.toLowerCase() === selectedId.toLowerCase()) : undefined
  // 通知メールのリンクの取引先が通常一覧に無い（終了済み・一覧上限外など）ときは、ID で1件取得を試みる（I-07・I-09）。
  const needsLinkedFallback = Boolean(partnerLink && (liveDirectoryState.status === 'ready' || liveDirectoryState.status === 'error') && !listedSelected)
  useEffect(() => {
    if (!needsLinkedFallback || !partnerLink) return
    const targetId = partnerLink.id
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setFallbackLinkedPartner({id: targetId, status: 'loading'})
      try {
        const partner = await getPartnerById(targetId)
        if (!cancelled) setFallbackLinkedPartner({id: targetId, status: 'ready', partner})
      } catch {
        if (!cancelled) setFallbackLinkedPartner({id: targetId, status: 'missing'})
      }
    })
    return () => { cancelled = true }
  }, [needsLinkedFallback, partnerLink])
  const linkedFallbackPartner = partnerLink && fallbackLinkedPartner?.id.toLowerCase() === partnerLink.id.toLowerCase() && fallbackLinkedPartner.status === 'ready'
    ? fallbackLinkedPartner.partner
    : undefined
  const liveSelected = listedSelected ?? (selectedId && linkedFallbackPartner?.id.toLowerCase() === selectedId.toLowerCase() ? linkedFallbackPartner : undefined)
  const linkedPartnerMissing = Boolean(needsLinkedFallback && partnerLink && fallbackLinkedPartner?.id.toLowerCase() === partnerLink.id.toLowerCase() && fallbackLinkedPartner.status === 'missing')
  const openArchivedPartnerDetail = (partnerId: string) => {
    setNotice('')
    void getPartnerById(partnerId)
      .then(partner => setArchivedPartnerDetail(partner))
      .catch(error => setNotice(error instanceof Error && error.message ? error.message : '取引先の詳細を読み込めませんでした。'))
  }
  const liveSelectedContact = liveContactDirectoryState.status === 'ready' ? liveContactDirectoryState.contacts.find(contact => contact.id === selectedContactId) : undefined
  const closeDetail = () => setDetailOpen(false)
  const closeArchivedDetail = () => setArchivedPartnerDetail(undefined)
  const closeLiveContactDetail = () => setLiveContactDetailOpen(false)
  useEffect(() => {
    if (!detailOpen && !liveContactDetailOpen && !archivedPartnerDetail) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      closeDetail()
      closeArchivedDetail()
      closeLiveContactDetail()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [detailOpen, liveContactDetailOpen, archivedPartnerDetail])
  const changeTheme = (next: ThemePreference) => { setTheme(next); saveThemePreference(next); applyThemePreference(next) }
  const searchHeader = (text: string) => searchDirectory(liveDirectoryState.status === 'ready' ? liveDirectoryState.partners : [], liveContactDirectoryState.status === 'ready' ? liveContactDirectoryState.contacts : [], text, 8, closedPartners)
  const breadcrumbItems = breadcrumbLabels[view]
  const navButton = (target: DesktopView, label: string, icon: NavIconName, activeViews: DesktopView[] = [target]) =>
    <button title={label} aria-label={label} aria-current={activeViews.includes(view) ? 'page' : undefined} className={activeViews.includes(view) ? 'nav-active' : ''} onClick={() => navigate(target)}><NavIcon name={icon} /><span className="nav-label">{label}</span></button>

  return <AstryxRoot mode={theme}><PeopleApiContext.Provider value={dataversePeopleApi}><div className="app-shell">
    <header className="prototype-toolbar">
      <a className="brand" href="#main" aria-label="PartnerLedger メインへ"><span className="brand-mark">pl<span>.</span></span><span>PartnerLedger</span></a>
      <div className="header-tools">
        <HeaderSearch search={searchHeader} loading={liveDirectoryState.status === 'loading' || liveContactDirectoryState.status === 'loading'} loadFailed={liveDirectoryState.status === 'error' || liveContactDirectoryState.status === 'error'} onOpen={result => result.kind === 'partner' ? showPartner(result.id) : showContact(result.id)}/>
        <ThemeSwitcher value={theme} onChange={changeTheme}/>
        <UserMenu user={user}/>
      </div>
    </header>
    <div className={'desktop-shell' + (navCollapsed ? ' nav-collapsed' : '')}>
      <aside className={'side-nav' + (navCollapsed ? ' collapsed' : '')}>
        <button className="nav-collapse" type="button" aria-expanded={!navCollapsed} aria-label={navCollapsed ? 'メニューを展開' : 'メニューを折り畳む'} title={navCollapsed ? 'メニューを展開' : 'メニューを折り畳む'} onClick={() => setNavCollapsed(current => !current)}><NavIcon name={navCollapsed ? 'panel-open' : 'panel-close'} /></button>
        <nav aria-label="PCナビゲーション">
          {navButton('home', 'ホーム', 'home')}
          {navButton('approvals', '承認申請', 'approvals')}
          {navButton('new', '新規登録', 'add', ['new', 'company-register', 'contact-register', 'card-register'])}
          {navButton('ledger', '取引先リスト', 'building')}
          {navButton('contacts', '担当者リスト', 'users')}
          {navButton('trash', 'アーカイブ', 'archive')}
          {navButton('settings', '設定', 'settings')}
          {navButton('help', 'ヘルプ', 'help')}
        </nav>
      </aside>
      <main id="main" className="desktop-content">
        <div className="breadcrumb">
          <Breadcrumbs variant="supporting" label="現在地">
            <BreadcrumbItem>PartnerLedger</BreadcrumbItem>
            <BreadcrumbItem isCurrent={!breadcrumbItems[1]}>{breadcrumbItems[0]}</BreadcrumbItem>
            {breadcrumbItems[1] && <BreadcrumbItem isCurrent>{breadcrumbItems[1]}</BreadcrumbItem>}
          </Breadcrumbs>
        </div>
        {notice && <div className="app-notice"><Banner status="info" role="status" title={notice} isDismissable dismissLabel="通知を閉じる" onDismiss={() => setNotice('')}/></div>}
        {view === 'ledger' && linkedPartnerMissing && <div className="app-notice"><Banner status="warning" role="status" title="リンクの取引先が見つかりませんでした" description="閲覧できる権限がないか、取引が終了してアーカイブに移った可能性があります。" isDismissable dismissLabel="通知を閉じる" onDismiss={() => setPartnerLink(undefined)}/></div>}
        {view === 'home' && <HomeView queueState={businessCardQueueState} reviewCaptureId={businessCardReviewCaptureId} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} formalRegistrationApi={dataverseBusinessCardFormalRegistrationApi} currentUserId={approvalActor?.systemUserId} dismissApi={dataverseBusinessCardDismissApi} onRefreshQueue={reloadBusinessCardQueue} onOpenReview={openBusinessCardReview} onRegisterCard={() => navigate('card-register')} onRegistered={openBusinessCardQueue} onCloseReview={() => setBusinessCardReviewCaptureId(undefined)} onLedger={() => navigate('ledger')} onRegister={() => navigate('new')} onContacts={() => navigate('contacts')}/>}
        {view === 'approvals' && <Suspense fallback={<Loading label="承認申請を読み込んでいます…"/>}><ApprovalCenterView state={approvalReadState} writeApi={dataverseStandardApprovalWriteApi} actor={approvalActor} focusRequestId={approvalFocusRequestId} users={registrationOwners} onRefresh={reloadApprovals} onRestart={item => void restartApproval(item)} onApprovers={() => { navigate('help'); setShowApprovalHelp(true) }} onReviewSharing={openSharing}/></Suspense>}
        {view === 'ledger' && <>
          <LivePartnerDirectory state={liveDirectoryState} query={query} selectedId={selectedId} onQueryChange={setQuery} onShowDetail={id => { setPartnerLink(undefined); setInitialPartnerEdit(undefined); setInitialContractUpdateId(undefined); setSelectedId(id); setDetailOpen(true) }} onRefresh={reloadPartners}/>
          {detailOpen && liveSelected && <><button className="detail-drawer-backdrop" aria-label="詳細を閉じる" onClick={closeDetail}/><LivePartnerDetail key={liveSelected.id} partner={liveSelected} isAdministrator={approvalActor?.isAdministrator ?? false} currentUserId={approvalActor?.systemUserId} initialEditTarget={initialPartnerEdit} initialContractUpdateId={initialContractUpdateId} onOpenApproval={openApproval} initialTab={partnerLink?.id.toLowerCase() === liveSelected.id.toLowerCase() ? partnerLink.tab : undefined} contractReadApi={dataverseContractReadApi} partnerUpdateApi={dataverseStandardPartnerUpdateApi} approvalWriteApi={dataverseStandardApprovalWriteApi} bulletinBoardApi={dataverseBulletinBoardApi} onPartnerUpdated={handleLivePartnerUpdated} owners={registrationOwners} onAddContact={partnerId => { setContactRegistrationPartnerId(partnerId); navigate('contact-register') }} onShowContact={contactId => showContact(contactId)} onClose={closeDetail}/></>}
        </>}
        {view === 'new' && <NewRegistrationView onCompany={() => navigate('company-register')} onContact={() => { setContactRegistrationPartnerId(undefined); navigate('contact-register') }} onBusinessCard={() => navigate('card-register')}/>}
        {view === 'company-register' && <RegistrationForm api={dataverseStandardPartnerRegistrationApi} owners={registrationOwners} ownersState={registrationOwnerState} currentUserId={approvalActor?.systemUserId} onCancel={() => navigate('new')} onSaved={partnerId => showPartner(partnerId)}/>}
        {view === 'contact-register' && <ContactRegistrationForm currentUserId={approvalActor?.systemUserId} key={contactRegistrationPartnerId ?? 'none'} api={dataverseStandardContactRegistrationApi} parents={contactRegistrationParents} parentsState={contactRegistrationParentState} initialPartnerId={contactRegistrationPartnerId} onCancel={() => { if (contactRegistrationPartnerId) { setPartnerLink({id: contactRegistrationPartnerId, tab: '担当者'}); showPartner(contactRegistrationPartnerId) } else navigate('new') }} onSaved={contactId => showContact(contactId)}/>}
        {view === 'card-register' && <DataverseBusinessCardRegistration api={dataverseBusinessCardCaptureApi} bulkApi={dataverseBusinessCardBulkCaptureApi} onCreateOcrJob={createDataverseBusinessCardOcrJob} onOpenQueue={openBusinessCardQueue}/>}
        {view === 'contacts' && <>
          <LiveContactDirectory state={liveContactDirectoryState} query={liveContactQuery} selectedId={selectedContactId} onQueryChange={setLiveContactQuery} onShowDetail={id => { setSelectedContactId(id); setLiveContactDetailOpen(true) }} onRefresh={reloadContacts}/>
          {liveContactDetailOpen && liveSelectedContact && <><button className="detail-drawer-backdrop" aria-label="詳細を閉じる" onClick={closeLiveContactDetail}/><LiveContactDetail key={liveSelectedContact.id} contact={liveSelectedContact} api={dataverseContactUpdateApi} deleteApi={dataverseContactDeletionApi} bulletinBoardApi={dataverseBulletinBoardApi} currentUserId={approvalActor?.systemUserId} isAdministrator={approvalActor?.isAdministrator ?? false} onUpdated={handleLiveContactUpdated} onDeleted={handleLiveContactDeleted} onClose={closeLiveContactDetail}/></>}
        </>}
        {view === 'trash' && <>
          <LiveArchiveView state={archiveState} currentUserId={approvalActor?.systemUserId} canRestoreDeleted={approvalActor?.isAdministrator ?? false} restoreApi={dataverseContactDeletionApi} reopenApis={archiveReopenApis} initialReopenId={reopenId} openTradeRequests={openTradeRequests} onOpenApproval={openApproval} onShowPartner={openArchivedPartnerDetail} onRestored={handleDeletedContactRestored} onPartnerReopened={handlePartnerReopened} onRefresh={reloadArchive}/>
          {archivedPartnerDetail && <><button className="detail-drawer-backdrop" aria-label="詳細を閉じる" onClick={closeArchivedDetail}/><LivePartnerDetail key={archivedPartnerDetail.id} partner={archivedPartnerDetail} readOnly currentUserId={approvalActor?.systemUserId} onOpenApproval={openApproval} contractReadApi={dataverseContractReadApi} partnerUpdateApi={dataverseStandardPartnerUpdateApi} approvalWriteApi={dataverseStandardApprovalWriteApi} bulletinBoardApi={dataverseBulletinBoardApi} owners={registrationOwners} onShowContact={contactId => { closeArchivedDetail(); showContact(contactId) }} onClose={closeArchivedDetail}/></>}
        </>}
        {view === 'settings' && <LiveSettingsView approvalPolicyReadApi={dataverseContractApprovalPolicyReadApi} approvalSettingsWriteApi={dataverseApprovalSettingsWriteApi} canEditApprovalPolicy={approvalActor?.isAdministrator ?? false} contractTypeManagementApi={dataverseContractTypeManagementApi}/>}
        {view === 'help' && <Suspense fallback={<Loading label="ヘルプを読み込んでいます…"/>}><HelpView peopleApi={dataversePeopleApi} initialSection={showApprovalHelp ? 'roles' : undefined}/></Suspense>}
      </main>
    </div>
  </div></PeopleApiContext.Provider></AstryxRoot>
}
