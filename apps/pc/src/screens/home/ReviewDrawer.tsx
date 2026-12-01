import {useEffect, type ReactNode} from 'react'
import {Card} from '@astryxdesign/core/Card'

/** 名刺の確認は取引先の詳細と同じく、右から開くモーダルで出す。Escキーと背景のクリックで閉じる。 */
export function ReviewDrawer({onClose, children}: {onClose: () => void; children: ReactNode}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) onClose()
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  return <>
    <button className="detail-drawer-backdrop" type="button" aria-label="名刺の確認を閉じる" onClick={onClose}/>
    <Card
      padding={0}
      elevation="high"
      className="detail-panel detail-drawer review-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="名刺の内容を確認"
    >
      {children}
    </Card>
  </>
}
