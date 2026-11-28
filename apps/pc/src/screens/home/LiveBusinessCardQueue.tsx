import {useState} from 'react'
import {type BusinessCardQueueItem, type BusinessCardQueueLoadState} from '../../businessCardQueue'
import {DataverseBusinessCardReview} from '../../DataverseBusinessCardReview'
import type {BusinessCardRegistrationOwner, BusinessCardRegistrationOwnerState} from '../../DataverseBusinessCardReview'
import type {BusinessCardFormalRegistrationApi} from '../../businessCardFormalRegistration'
import {canDismissBusinessCard, type BusinessCardDismissApi} from '../../businessCardDismissal'
import {RefreshButton} from '../../TableControls'
import {formatDirectoryDate} from '../shared/helpers'
import {ReviewDrawer} from './ReviewDrawer'
import {BusinessCardQueueAction} from './BusinessCardQueueAction'

function businessCardQueueStatusClass(status: BusinessCardQueueItem['captureStatus']) {
  return status === '失敗' || status === '結果不明' ? 'paused' : status === '確認待ち' ? 'active' : 'unconfirmed'
}

const businessCardQueueStatusLabels: Record<BusinessCardQueueItem['captureStatus'], string> = {
  未登録: '読み取り待ち',
  処理中: '読み取り中',
  確認待ち: '確認待ち',
  登録済み: '登録済み',
  失敗: '読み取り失敗',
  結果不明: '状態を確認できません',
}

function businessCardQueueDate(item: BusinessCardQueueItem) {
  return formatDirectoryDate(item.registeredAt ?? item.receivedAt)
}

export function LiveBusinessCardQueue({state, reviewCaptureId, registrationOwners = [], registrationOwnerState = 'idle', formalRegistrationApi, currentUserId, dismissApi, onRefresh, onOpenReview, onRegisterCard, onRegistered, onCloseReview}: {state: BusinessCardQueueLoadState; reviewCaptureId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; formalRegistrationApi?: BusinessCardFormalRegistrationApi; currentUserId?: string; dismissApi?: BusinessCardDismissApi; onRefresh: () => void; onOpenReview?: (captureId: string) => void; onRegisterCard?: () => void; onRegistered?: () => void; onCloseReview?: () => void}) {
  const [message, setMessage] = useState('')
  // 登録済みの名刺は処理が終わっているので、処理待ちには出さない。
  const items = state.status === 'ready' ? state.items.filter(item => item.captureStatus !== '登録済み') : []
  // 案内は、自分で操作できる失敗・結果不明の行があるときだけ出す。
  const hasOwnFailures = Boolean(dismissApi) && items.some(item => canDismissBusinessCard(item, currentUserId))
  const handleDismissed = (next: string) => { setMessage(next); onRefresh() }
  return <>
    <section className="panel home-summary" aria-label="処理待ちの名刺">
      <div className="table-tools home-summary-tools"><div><h2>処理待ちの名刺 <span>{state.status === 'ready' ? items.length : '…'}</span></h2></div><div className="heading-actions"><RefreshButton onClick={onRefresh} disabled={state.status === 'loading'}/></div></div>
      {(state.status === 'idle' || state.status === 'loading') && <p className="empty-state" role="status">読み込み中…</p>}
      {state.status === 'error' && <p className="empty-state" role="alert">{state.message}</p>}
      {state.status === 'ready' && (items.length ? <div className="table-scroll"><table><thead><tr><th className="queue-action-cell"><span className="sr-only">操作</span></th><th>登録者</th><th>受付日</th><th>状態</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td className="queue-action-cell"><BusinessCardQueueAction item={item} currentUserId={currentUserId} dismissApi={dismissApi} onOpenReview={onOpenReview} onRegisterCard={onRegisterCard} onDismissed={handleDismissed}/></td><td>{item.registeredBy}</td><td>{businessCardQueueDate(item)}</td><td><span className={'state ' + businessCardQueueStatusClass(item.captureStatus)}><i/>{businessCardQueueStatusLabels[item.captureStatus]}</span></td></tr>)}</tbody></table></div> : <p className="empty-state">処理待ちの名刺はありません。</p>)}
      {message && <p className="approval-editor-success" role="status">{message}</p>}
      {hasOwnFailures && <p className="form-note queue-note">読み取れなかった名刺は、「もう一度登録」から画像を選び直してください。不要になったものは「一覧から外す」で処理待ちから外せます。</p>}
    </section>
    {reviewCaptureId && <ReviewDrawer onClose={onCloseReview ?? (() => {})}><DataverseBusinessCardReview key={reviewCaptureId} captureId={reviewCaptureId} formalRegistrationApi={formalRegistrationApi} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} onRegistered={onRegistered} onClose={onCloseReview ?? (() => {})}/></ReviewDrawer>}
  </>
}
