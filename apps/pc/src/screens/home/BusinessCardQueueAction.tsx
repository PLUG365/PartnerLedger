import {useState} from 'react'
import {Button} from '@astryxdesign/core/Button'
import {VStack} from '@astryxdesign/core/VStack'
import {Text} from '@astryxdesign/core/Text'
import {type BusinessCardQueueItem} from '../../businessCardQueue'
import {BusinessCardDismissError, canDismissBusinessCard, type BusinessCardDismissApi} from '../../businessCardDismissal'

export function BusinessCardQueueAction({item, currentUserId, dismissApi, onOpenReview, onRegisterCard, onDismissed}: {item: BusinessCardQueueItem; currentUserId?: string; dismissApi?: BusinessCardDismissApi; onOpenReview?: (captureId: string) => void; onRegisterCard?: () => void; onDismissed: (message: string) => void}) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (item.captureStatus === '確認待ち' && onOpenReview) {
    return <Button variant="secondary" size="sm" label="確認する" onClick={() => onOpenReview(item.id)}/>
  }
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
  return <VStack gap={1} hAlign="start" className="queue-actions">
    <VStack gap={1.5} hAlign="stretch" className="queue-action-buttons">
      {confirming ? (
        <>
          <Button variant="destructive" size="sm" label={busy ? '外しています…' : '外す'} isLoading={busy} onClick={() => void dismiss()}/>
          <Button variant="secondary" size="sm" label="やめる" isDisabled={busy} onClick={() => setConfirming(false)}/>
        </>
      ) : (
        <>
          {onRegisterCard && <Button variant="secondary" size="sm" label="もう一度登録" onClick={onRegisterCard}/>}
          <Button variant="secondary" size="sm" label="一覧から外す" onClick={() => setConfirming(true)}/>
        </>
      )}
    </VStack>
    {error && <Text type="supporting" color="inherit" className="queue-action-error" style={{color: 'var(--color-error)'}} role="alert">{error}</Text>}
  </VStack>
}
