import {useEffect, useState, type FormEvent} from 'react'
import {ShieldCheck} from 'lucide-react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Divider} from '@astryxdesign/core/Divider'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Selector} from '@astryxdesign/core/Selector'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {dataversePartnerSharePrincipalDirectoryApi} from '../../dataversePartnerSharePrincipalDirectoryApi'
import {dataversePartnerShareSettingApi} from '../../dataversePartnerShareSettingApi'
import {createPartnerShareSettingRequestKey, PartnerShareSettingApiError, type PartnerShareAccessLevel, type PartnerShareSettingApi} from '../../partnerShareSettingApi'
import {isApproverSelfPrincipal, ownTeamsFilter, type PartnerSharePrincipal, type PartnerSharePrincipalDirectoryApi} from '../../partnerSharePrincipalDirectory'
import {TeamsService} from '../../generated/services/TeamsService'
import type {PartnerShareSettingReadApi, PartnerShareSettingView} from '../../partnerShareSettingReadModel'
import {AsyncOperationOverlay} from '../../AsyncOperationOverlay'
import {Loading} from '../shared/components'
import {type PartnerSharePrincipalLoadState, PartnerPrincipalCombobox} from './PartnerPrincipalCombobox'
import {PersonName} from '../shared/PersonName'
import {useRecordWritePermission} from '../../dataverseRecordAccess'
import {SystemusersService} from '../../generated/services/SystemusersService'
import {APPROVER_ROLE_NAME, roleHolderFilter} from '../../peopleDirectory'
import {isDataverseGuid} from '../../dataverseIds'
import {PermissionNotice} from '../shared/PermissionNotice'

type PartnerShareSettingLoadState =
  | {status: 'loading'}
  | {status: 'ready'; settings: PartnerShareSettingView[]}
  | {status: 'error'; message: string}

const accessLevelOptions = [
  {value: 'Read', label: '閲覧'},
  {value: 'Write', label: '編集'},
]

function shareSettingPrincipalLabel(setting: PartnerShareSettingView) {
  const kind = setting.principalKind === 'User' ? '個人' : 'グループ'
  return `${setting.principalName ?? setting.principalId}（${kind}）`
}

function shareSettingErrorMessage(error: unknown) {
  if (error instanceof PartnerShareSettingApiError) return error.message
  return '共有設定を保存できませんでした。再読み込みしてからもう一度お試しください。'
}

export function LivePartnerShareSettingsPanel({partnerId, partnerOwnerId, partnerOwnerKind, readOnly = false, currentUserId, api, writeApi = dataversePartnerShareSettingApi, principalDirectoryApi = dataversePartnerSharePrincipalDirectoryApi}: {partnerId: string; partnerOwnerId?: string; partnerOwnerKind?: 'User' | 'Team'; readOnly?: boolean; currentUserId?: string; api: PartnerShareSettingReadApi; writeApi?: PartnerShareSettingApi; principalDirectoryApi?: PartnerSharePrincipalDirectoryApi}) {
  const [state, setState] = useState<PartnerShareSettingLoadState>({status: 'loading'})
  const [principalState, setPrincipalState] = useState<PartnerSharePrincipalLoadState>({status: 'loading'})
  const [refreshToken, setRefreshToken] = useState(0)
  const [principalQuery, setPrincipalQuery] = useState('')
  const [selectedPrincipal, setSelectedPrincipal] = useState<PartnerSharePrincipal>()
  const [accessLevel, setAccessLevel] = useState<PartnerShareAccessLevel>('Read')
  const [busyKey, setBusyKey] = useState<string | undefined>()
  const [messageState, setMessageState] = useState<{kind: 'success' | 'error'; text: string}>()
  const {access: companyAccess, canAppendTo, retry: retryAccess} = useRecordWritePermission(currentUserId, 'pl_partner', partnerId)
  const [membership, setMembership] = useState<{key: string; member: boolean | undefined}>()

  useEffect(() => {
    let cancelled = false
    void api.list(partnerId)
      .then(settings => { if (!cancelled) setState({status: 'ready', settings}) })
      .catch(() => { if (!cancelled) setState({status: 'error', message: '共有設定を読み込めませんでした。'}) })
    return () => { cancelled = true }
  }, [api, partnerId, refreshToken])

  // 取消済み行は監査・再照合のためDataverseに残すが、現在の共有先一覧には表示しない。
  const settings = state.status === 'ready' ? state.settings.filter(setting => setting.status === 'Active') : []
  // 承認者（PL 承認を直接またはチーム経由で持つ人）は、閲覧だけの取引先でも共有を管理できる（2026-12-04 決定、サーバーと同じ判定）。
  const membershipKey = currentUserId && isDataverseGuid(currentUserId) ? `${currentUserId}/${refreshToken}` : undefined
  useEffect(() => {
    if (!membershipKey || !currentUserId || companyAccess === 'write') return
    let current = true
    void SystemusersService.getAll({
      select: ['systemuserid'],
      filter: `systemuserid eq ${currentUserId} and ${roleHolderFilter([APPROVER_ROLE_NAME])}`,
      top: 1,
    }).then(result => {
      if (current) setMembership({key: membershipKey, member: result.success && Array.isArray(result.data) ? result.data.some(user => user.systemuserid.toLowerCase() === currentUserId.toLowerCase()) : undefined})
    }).catch(() => { if (current) setMembership({key: membershipKey, member: undefined}) })
    return () => { current = false }
  }, [membershipKey, currentUserId, companyAccess])
  const member = membershipKey && membership?.key === membershipKey ? membership.member : undefined
  const canManageSharing = !readOnly && (companyAccess === 'write' || member === true)
  const isCheckingSharing = !readOnly && (companyAccess === 'checking' || state.status === 'loading'
    || Boolean(membershipKey && membership?.key !== membershipKey))
  const isSharingUnknown = !readOnly && (companyAccess === 'unknown' || state.status === 'error'
    || Boolean(membershipKey && member === undefined))
  const sharingMessage = readOnly
    ? '取引を終了した取引先の共有設定は閲覧専用です。変更するには、アーカイブから取引を再開してください。'
    : canManageSharing ? undefined
      : isCheckingSharing ? '共有を管理できるか確認しています…'
        : isSharingUnknown ? '共有を管理できるか確認できませんでした。権限を再確認してください。'
          : '共有設定は閲覧専用です。共有が必要な場合は、この取引先の主担当に依頼してください。'
  // 承認者の例外だけで管理しているときは、自分本人と自分が入っているチームへの共有を付けられない（サーバーと同じ。2026-12-04）。
  const viaApproverOnly = !readOnly && companyAccess !== 'write' && member === true
  const [ownTeamIds, setOwnTeamIds] = useState<string[]>([])
  useEffect(() => {
    if (!viaApproverOnly || !currentUserId || !isDataverseGuid(currentUserId)) return
    let current = true
    void TeamsService.getAll({select: ['teamid'], filter: ownTeamsFilter(currentUserId)})
      .then(result => { if (current && result.success && Array.isArray(result.data)) setOwnTeamIds(result.data.map(team => team.teamid)) })
      .catch(() => undefined)
    return () => { current = false }
  }, [viaApproverOnly, currentUserId])
  const isSelf = (principal: {kind: 'User' | 'Team'; id: string}) => viaApproverOnly && isApproverSelfPrincipal(principal, currentUserId, ownTeamIds)
  const isPartnerOwner = (principal: {kind: 'User' | 'Team'; id: string}) => Boolean(
    partnerOwnerId
    && principal.id.toLowerCase() === partnerOwnerId.toLowerCase()
    && (!partnerOwnerKind || principal.kind === partnerOwnerKind),
  )
  const visiblePrincipalState: PartnerSharePrincipalLoadState = principalState.status === 'ready'
    ? {...principalState, principals: principalState.principals.filter(principal => !isSelf(principal) && !isPartnerOwner(principal))}
    : principalState
  const activeCount = settings.length
  const canSelectPrincipal = canManageSharing && canAppendTo === true
  const canCreate = canSelectPrincipal && state.status === 'ready' && principalState.status === 'ready' && Boolean(selectedPrincipal) && !busyKey

  useEffect(() => {
    if (!canSelectPrincipal) return
    let cancelled = false
    const query = principalQuery.trim()
    const timer = setTimeout(() => {
      void principalDirectoryApi.list(query || undefined)
        .then(principals => { if (!cancelled) setPrincipalState({status: 'ready', principals}) })
        .catch(() => { if (!cancelled) setPrincipalState({status: 'error', message: '共有先候補を取得できませんでした。'}) })
    }, query ? 300 : 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [canSelectPrincipal, principalDirectoryApi, principalQuery])

  const recheckPermissions = () => { retryAccess(); setRefreshToken(current => current + 1) }

  const showWriteError = (error: unknown) => {
    setMessageState({kind: 'error', text: shareSettingErrorMessage(error)})
    if (error instanceof PartnerShareSettingApiError && error.code === 'authorization-denied') recheckPermissions()
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedPrincipal || !canCreate) return
    setBusyKey('create')
    setMessageState(undefined)
    try {
      await writeApi.create({partnerId, principalKind: selectedPrincipal.kind, principalId: selectedPrincipal.id, accessLevel, requestKey: createPartnerShareSettingRequestKey('Create')})
      setSelectedPrincipal(undefined)
      setPrincipalQuery('')
      setMessageState({kind: 'success', text: '共有設定を保存しました。'})
      setRefreshToken(current => current + 1)
    } catch (error) {
      showWriteError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  const handleUpdate = async (setting: PartnerShareSettingView, nextAccessLevel: PartnerShareAccessLevel) => {
    if (!canManageSharing || setting.status !== 'Active' || setting.isProtectedManagementPath || !setting.isManagedProjection || setting.accessLevel === nextAccessLevel || busyKey) return
    setBusyKey(setting.settingId)
    setMessageState(undefined)
    try {
      await writeApi.update({settingId: setting.settingId, partnerId: setting.partnerId, principalKind: setting.principalKind, principalId: setting.principalId, accessLevel: nextAccessLevel, requestKey: createPartnerShareSettingRequestKey('Update')})
      setMessageState({kind: 'success', text: '共有設定のアクセスレベルを更新しました。'})
      setRefreshToken(current => current + 1)
    } catch (error) {
      showWriteError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  const handleRevoke = async (setting: PartnerShareSettingView) => {
    const ownerRow = isPartnerOwner({kind: setting.principalKind, id: setting.principalId})
    if (!canManageSharing || setting.status !== 'Active' || setting.isProtectedManagementPath || (!setting.isManagedProjection && !ownerRow) || busyKey) return
    setBusyKey(setting.settingId)
    setMessageState(undefined)
    try {
      await writeApi.revoke(setting.settingId)
      setMessageState({kind: 'success', text: 'この共有設定を取り消しました。グループなど別の経路からのアクセスは引き続き有効です。'})
      setRefreshToken(current => current + 1)
    } catch (error) {
      showWriteError(error)
    } finally {
      setBusyKey(undefined)
    }
  }

  const handlePrincipalQueryChange = (query: string) => {
    setSelectedPrincipal(undefined)
    setPrincipalState({status: 'loading'})
    setPrincipalQuery(query)
  }

  const handlePrincipalSelect = (principal: PartnerSharePrincipal) => {
    setSelectedPrincipal(principal)
    setPrincipalQuery('')
  }

  return <>
    <AsyncOperationOverlay open={Boolean(busyKey)} title={busyKey === 'create' ? '共有設定を追加しています' : busyKey ? '共有設定を更新しています' : ''} description="完了するまでこの画面を閉じないでください。" />
    <VStack as="section" gap={4} aria-label="共有設定" style={{minWidth: 0}}>
      <HStack hAlign="between" vAlign="start" gap={3} wrap="wrap">
        <VStack gap={1} style={{minWidth: 0}}>
          <Heading level={3}>共有設定</Heading>
          <Text as="p" type="supporting" color="secondary">この取引先の共有設定です。ロールやグループ経由でもアクセスできる場合があります。</Text>
        </VStack>
        <Badge variant="neutral" label={state.status === 'ready' ? `${activeCount}件` : '読み込み中'}/>
      </HStack>
      <PermissionNotice message={sharingMessage} onRetry={!isCheckingSharing && isSharingUnknown ? recheckPermissions : undefined}/>
      {state.status === 'loading' && <Loading/>}
      {state.status === 'error' && <Banner status="error" role="alert" title={state.message}/>}
      {canSelectPrincipal && principalState.status === 'error' && <Banner status="error" role="alert" title={principalState.message}/>}
      {state.status === 'ready' && (
        settings.length ? (
          <VStack gap={2} style={{minWidth: 0}}>
            {settings.map(setting => {
              const active = setting.status === 'Active'
              const protectedPath = setting.isProtectedManagementPath
              const unmanagedPath = !setting.isManagedProjection
              const disabled = !active || protectedPath || unmanagedPath || Boolean(busyKey)
              // 自分の共有は、承認者の例外では閲覧から編集へ上げられない（取消はできる）。所有者行も変更不可（取消のみ）。
              const selfRow = isSelf({kind: setting.principalKind, id: setting.principalId})
              const ownerRow = isPartnerOwner({kind: setting.principalKind, id: setting.principalId})
              const canRevokeRow = active && !protectedPath && (setting.isManagedProjection || ownerRow) && !busyKey
              const principalLabel = shareSettingPrincipalLabel(setting)
              const originLabel = protectedPath ? '初期設定' : unmanagedPath ? '外部で設定' : active ? '' : '取消済み'
              return (
                <Card key={setting.settingId} padding={3} variant={active ? 'default' : 'muted'} style={{minWidth: 0}}>
                  <VStack gap={3} style={{minWidth: 0}}>
                    <HStack hAlign="between" vAlign="center" gap={2} wrap="wrap" style={{minWidth: 0}}>
                      <HStack gap={2} vAlign="center" style={{minWidth: 0, flex: '1 1 180px'}}>
                        <span className="access-principal-icon" aria-hidden="true">{setting.principalKind === 'User' ? '個' : 'G'}</span>
                        <Text weight="semibold" style={{minWidth: 0, overflowWrap: 'anywhere'}}>
                          {setting.principalKind === 'User' && setting.principalName
                            ? <><PersonName userId={setting.principalId} name={setting.principalName}/>（個人）</>
                            : principalLabel}
                        </Text>
                      </HStack>
                      <HStack gap={1.5} vAlign="center" wrap="wrap">
                        <Badge variant={active ? 'success' : 'neutral'} label={active ? '有効' : '取消済み'}/>
                        {originLabel && <Badge variant="neutral" label={originLabel}/>}
                      </HStack>
                    </HStack>
                    {canManageSharing && !protectedPath && (!unmanagedPath || ownerRow) ? <HStack hAlign="between" vAlign="end" gap={3} wrap="wrap">
                      <div style={{minWidth: 140, flex: '1 1 160px'}}>
                        <Selector
                          label="アクセスレベル"
                          aria-label={`${principalLabel}のアクセスレベル`}
                          options={accessLevelOptions}
                          value={setting.accessLevel}
                          isDisabled={disabled || selfRow || ownerRow}
                          presentation="adaptive"
                          size="sm"
                          onChange={value => void handleUpdate(setting, value as PartnerShareAccessLevel)}
                        />
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        type="button"
                        isDisabled={!canRevokeRow}
                        label="取消"
                        onClick={() => void handleRevoke(setting)}
                      />
                    </HStack> : <Text type="supporting">アクセスレベル：{setting.accessLevel === 'Write' ? '編集' : '閲覧'}</Text>}
                  </VStack>
                </Card>
              )
            })}
          </VStack>
        ) : (
          <EmptyState
            isCompact
            icon={<ShieldCheck size={24} aria-hidden="true" strokeWidth={1.8}/>}
            title="共有先はありません。"
          />
        )
      )}
      {canManageSharing && <>
        <Divider/>
        <Card padding={4} style={{minWidth: 0}}>
          <form onSubmit={event => void handleCreate(event)}>
            <VStack gap={3} style={{minWidth: 0}}>
              <Heading level={4}>共有先を追加</Heading>
              {!canSelectPrincipal && <PermissionNotice message="この取引先に新しい共有先を紐づける権限を確認できませんでした。必要な権限はシステム管理者に確認してください。" onRetry={recheckPermissions}/>}
              <PartnerPrincipalCombobox
                state={visiblePrincipalState}
                selectedPrincipal={selectedPrincipal}
                query={principalQuery}
                onQueryChange={handlePrincipalQueryChange}
                onSelect={handlePrincipalSelect}
                disabled={Boolean(busyKey) || !canSelectPrincipal}
              />
              <Selector
                label="アクセスレベル"
                aria-label="新しい共有設定のアクセスレベル"
                options={accessLevelOptions}
                value={accessLevel}
                isDisabled={!canCreate}
                presentation="adaptive"
                onChange={value => setAccessLevel(value as PartnerShareAccessLevel)}
              />
              <HStack hAlign="end">
                <Button
                  variant="primary"
                  type="submit"
                  isDisabled={!canCreate}
                  isLoading={busyKey === 'create'}
                  label={busyKey === 'create' ? '保存中…' : '共有設定を追加'}
                />
              </HStack>
            </VStack>
          </form>
        </Card>
      </>}
      {messageState && (
        <Banner
          status={messageState.kind === 'error' ? 'error' : 'success'}
          role={messageState.kind === 'error' ? 'alert' : 'status'}
          title={messageState.text}
        />
      )}
    </VStack>
  </>
}
