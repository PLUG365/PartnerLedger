import {useState} from 'react'
import {type BusinessCardQueueItem} from '../../businessCardQueue'
import {BusinessCardDismissError, canDismissBusinessCard, type BusinessCardDismissApi} from '../../businessCardDismissal'

export function BusinessCardQueueAction({item, currentUserId, dismissApi, onOpenReview, onRegisterCard, onDismissed}: {item: BusinessCardQueueItem; currentUserId?: string; dismissApi?: BusinessCardDismissApi; onOpenReview?: (captureId: string) => void; onRegisterCard?: () => void; onDismissed: (message: string) => void}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (item.captureStatus === '確認待ち' && onOpenReview) return <button className="secondary-button" type="button" onClick={() => onOpenReview(item.id)}>確認する</button>
  if (!dismissApi || !canDismissBusinessCard(item, currentUserId)) return null
  const dismiss = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await dismissApi.dismiss(item)
      onDismissed('名刺を処理待ちから外しました。')
    } catch (caught) {
      setError(caught instanceof BusinessCardDismissError ? caught.message : '一覧から外せませんでした。')
      setBusy(false)
    }
  }
  return <span className="queue-actions">
    <span className="queue-action-buttons">{confirming
      ? <><button className="secondary-button danger-button" type="button" disabled={busy} onClick={() => void dismiss()}>{busy ? '外しています…' : '外す'}</button><button className="secondary-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>やめる</button></>
      : <>{onRegisterCard && <button className="secondary-button" type="button" onClick={onRegisterCard}>もう一度登録</button>}<button className="secondary-button" type="button" onClick={() => setConfirming(true)}>一覧から外す</button></>}</span>
    {error && <small className="queue-action-error" role="alert">{error}</small>}
  </span>
}
