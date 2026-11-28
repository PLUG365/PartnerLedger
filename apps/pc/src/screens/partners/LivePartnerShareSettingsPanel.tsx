import {useEffect, useState, type FormEvent} from 'react'
import {dataversePartnerSharePrincipalDirectoryApi} from '../../dataversePartnerSharePrincipalDirectoryApi'
import {dataversePartnerShareSettingApi} from '../../dataversePartnerShareSettingApi'
import {createPartnerShareSettingRequestKey, PartnerShareSettingApiError, type PartnerShareAccessLevel, type PartnerShareSettingApi} from '../../partnerShareSettingApi'
import type {PartnerSharePrincipal, PartnerSharePrincipalDirectoryApi} from '../../partnerSharePrincipalDirectory'
import type {PartnerShareSettingReadApi, PartnerShareSettingView} from '../../partnerShareSettingReadModel'
import {AsyncOperationOverlay} from '../../AsyncOperationOverlay'
import {type PartnerSharePrincipalLoadState, PartnerPrincipalCombobox} from './PartnerPrincipalCombobox'

type PartnerShareSettingLoadState =
  | {status: 'loading'}
  | {status: 'ready'; settings: PartnerShareSettingView[]}
  | {status: 'error'; message: string}

function shareSettingPrincipalLabel(setting: PartnerShareSettingView) {
  const kind = setting.principalKind === 'User' ? '個人' : 'グループ'
  return `${setting.principalName ?? setting.principalId}（${kind}）`
}

function shareSettingErrorMessage(error: unknown) {
  if (error instanceof PartnerShareSettingApiError) return error.message
  return '共有設定を保存できませんでした。再読み込みしてからもう一度お試しください。'
}

export function LivePartnerShareSettingsPanel({partnerId, api, writeApi = dataversePartnerShareSettingApi, principalDirectoryApi = dataversePartnerSharePrincipalDirectoryApi}: {partnerId: string; api: PartnerShareSettingReadApi; writeApi?: PartnerShareSettingApi; principalDirectoryApi?: PartnerSharePrincipalDirectoryApi}) {
  const [state, setState] = useState<PartnerShareSettingLoadState>({status: 'loading'})
  const [principalState, setPrincipalState] = useState<PartnerSharePrincipalLoadState>({status: 'loading'})
  const [refreshToken, setRefreshToken] = useState(0)
  const [principalQuery, setPrincipalQuery] = useState('')
  const [selectedPrincipal, setSelectedPrincipal] = useState<PartnerSharePrincipal>()
  const [accessLevel, setAccessLevel] = useState<PartnerShareAccessLevel>('Read')
  const [busyKey, setBusyKey] = useState<string | undefined>()
  const [message, setMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    void api.list(partnerId)
      .then(settings => { if (!cancelled) setState({status: 'ready', settings}) })
      .catch(() => { if (!cancelled) setState({status: 'error', message: '共有設定を読み込めませんでした。'}) })
    return () => { cancelled = true }
  }, [api, partnerId, refreshToken])

  useEffect(() => {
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
  }, [principalDirectoryApi, principalQuery])

  // 取消済み行は監査・再照合のためDataverseに残すが、現在の共有先一覧には表示しない。
  const settings = state.status === 'ready' ? state.settings.filter(setting => setting.status === 'Active') : []
  const activeCount = settings.length
  const canCreate = state.status === 'ready' && principalState.status === 'ready' && Boolean(selectedPrincipal) && !busyKey

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedPrincipal || busyKey) return
    setBusyKey('create')
    setMessage('')
    try {
      await writeApi.create({partnerId, principalKind: selectedPrincipal.kind, principalId: selectedPrincipal.id, accessLevel, requestKey: createPartnerShareSettingRequestKey('Create')})
      setSelectedPrincipal(undefined)
      setPrincipalQuery('')
      setMessage('共有設定を保存しました。')
      setRefreshToken(current => current + 1)
    } catch (error) {
      setMessage(shareSettingErrorMessage(error))
    } finally {
      setBusyKey(undefined)
    }
  }

  const handleUpdate = async (setting: PartnerShareSettingView, nextAccessLevel: PartnerShareAccessLevel) => {
    if (setting.status !== 'Active' || setting.isProtectedManagementPath || !setting.isManagedProjection || setting.accessLevel === nextAccessLevel || busyKey) return
    setBusyKey(setting.settingId)
    setMessage('')
    try {
      await writeApi.update({settingId: setting.settingId, partnerId: setting.partnerId, principalKind: setting.principalKind, principalId: setting.principalId, accessLevel: nextAccessLevel, requestKey: createPartnerShareSettingRequestKey('Update')})
      setMessage('共有設定のアクセスレベルを更新しました。')
      setRefreshToken(current => current + 1)
    } catch (error) {
      setMessage(shareSettingErrorMessage(error))
    } finally {
      setBusyKey(undefined)
    }
  }

  const handleRevoke = async (setting: PartnerShareSettingView) => {
    if (setting.status !== 'Active' || setting.isProtectedManagementPath || !setting.isManagedProjection || busyKey) return
    setBusyKey(setting.settingId)
    setMessage('')
    try {
      await writeApi.revoke(setting.settingId)
      setMessage('共有設定を取消しました。')
      setRefreshToken(current => current + 1)
    } catch (error) {
      setMessage(shareSettingErrorMessage(error))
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
    <section className="access-management" aria-label="共有設定">
      <div className="access-heading">
        <div>
          <h3>共有設定</h3>
          <p>この取引先を閲覧・編集できる人とグループです。</p>
        </div>
        <span className="status-chip">{state.status === 'ready' ? `${activeCount}件` : '読み込み中'}</span>
      </div>
      {state.status === 'loading' && <p className="empty-state" role="status">読み込み中…</p>}
      {state.status === 'error' && <p className="empty-state" role="alert">{state.message}</p>}
      {principalState.status === 'error' && <p className="empty-state" role="alert">{principalState.message}</p>}
      {state.status === 'ready' && (
        <div className="access-list">
          {settings.length ? settings.map(setting => {
            const active = setting.status === 'Active'
            const protectedPath = setting.isProtectedManagementPath
            const unmanagedPath = !setting.isManagedProjection
            const disabled = !active || protectedPath || unmanagedPath || Boolean(busyKey)
            return (
              <article className={'access-row' + (!active ? ' access-row-revoked' : '')} key={setting.settingId}>
                <div className="access-principal">
                  <span className="access-principal-icon">{setting.principalKind === 'User' ? '個' : 'G'}</span>
                  <div><b>{shareSettingPrincipalLabel(setting)}</b></div>
                </div>
                <label className="access-profile-label">
                  <span>アクセスレベル</span>
                  <select aria-label={`${shareSettingPrincipalLabel(setting)}のアクセスレベル`} value={setting.accessLevel} disabled={disabled} onChange={event => void handleUpdate(setting, event.target.value as PartnerShareAccessLevel)}>
                    <option value="Read">閲覧</option>
                    <option value="Write">編集</option>
                  </select>
                </label>
                <span className={'state ' + (active ? 'active' : 'paused')}><i />{active ? '有効' : '取消済み'}</span>
                <span className="access-expiry">{protectedPath ? '初期設定' : unmanagedPath ? '外部で設定' : active ? '' : '取消済み'}</span>
                <button className="secondary-button" type="button" disabled={disabled} onClick={() => void handleRevoke(setting)}>
                  {protectedPath || unmanagedPath ? '変更不可' : active ? '取消' : '取消済み'}
                </button>
              </article>
            )
          }) : <p className="empty-state">共有先はありません。</p>}
        </div>
      )}
      <form className="access-add-form" onSubmit={event => void handleCreate(event)}>
        <div>
          <h4>共有先を追加</h4>
        </div>
        <PartnerPrincipalCombobox
          state={principalState}
          selectedPrincipal={selectedPrincipal}
          query={principalQuery}
          onQueryChange={handlePrincipalQueryChange}
          onSelect={handlePrincipalSelect}
          disabled={Boolean(busyKey)}
        />
        <label>
          アクセスレベル
          <select aria-label="新しい共有設定のアクセスレベル" value={accessLevel} onChange={event => setAccessLevel(event.target.value as PartnerShareAccessLevel)} disabled={!canCreate}>
            <option value="Read">閲覧</option>
            <option value="Write">編集</option>
          </select>
        </label>
        <button className="primary-button" type="submit" disabled={!canCreate}>{busyKey === 'create' ? '保存中…' : '共有設定を追加'}</button>
      </form>
      {message && <p className="settings-message" role="status">{message}</p>}
    </section>
  </>
}
