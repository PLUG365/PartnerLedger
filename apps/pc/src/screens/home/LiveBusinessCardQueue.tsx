import {useState} from 'react'
import {Card} from '@astryxdesign/core/Card'
import {VStack} from '@astryxdesign/core/VStack'
import {HStack} from '@astryxdesign/core/HStack'
import {Heading} from '@astryxdesign/core/Heading'
import {Text} from '@astryxdesign/core/Text'
import {Badge, type BadgeVariant} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Spinner} from '@astryxdesign/core/Spinner'
import {Divider} from '@astryxdesign/core/Divider'
import {type BusinessCardQueueItem, type BusinessCardQueueLoadState} from '../../businessCardQueue'
import {DataverseBusinessCardReview} from '../../DataverseBusinessCardReview'
import type {BusinessCardRegistrationOwner, BusinessCardRegistrationOwnerState} from '../../DataverseBusinessCardReview'
import type {BusinessCardFormalRegistrationApi} from '../../businessCardFormalRegistration'
import {canDismissBusinessCard, type BusinessCardDismissApi} from '../../businessCardDismissal'
import {RefreshButton} from '../../TableControls'
import {formatDirectoryDate} from '../shared/helpers'
import {ReviewDrawer} from './ReviewDrawer'
import {BusinessCardQueueAction} from './BusinessCardQueueAction'

function businessCardQueueStatusVariant(status: BusinessCardQueueItem['captureStatus']): BadgeVariant {
  if (status === '失敗' || status === '結果不明') return 'error'
  if (status === '確認待ち') return 'success'
  if (status === '処理中') return 'info'
  return 'warning'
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
    <section aria-label="処理待ちの名刺">
      <Card padding={0} elevation="low" className="home-summary">
        <HStack padding={5} hAlign="between" vAlign="center" gap={4} wrap="wrap">
          <HStack gap={2} vAlign="center">
            <Heading level={2}>処理待ちの名刺</Heading>
            <Badge variant="info" label={state.status === 'ready' ? items.length : '…'}/>
          </HStack>
          <div className="heading-actions"><RefreshButton onClick={onRefresh} disabled={state.status === 'loading'}/></div>
        </HStack>
        <Divider/>
        {(state.status === 'idle' || state.status === 'loading') && (
          <VStack padding={5} hAlign="center" role="status">
            <HStack gap={3} vAlign="center">
              <Spinner size="sm"/>
              <Text color="secondary">読み込み中…</Text>
            </HStack>
          </VStack>
        )}
        {state.status === 'error' && (
          <VStack padding={5}>
            <Banner status="error" role="alert" title={state.message}/>
          </VStack>
        )}
        {state.status === 'ready' && (
          items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th className="queue-action-cell"><span className="sr-only">操作</span></th>
                    <th>登録者</th>
                    <th>受付日</th>
                    <th>状態</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(item => (
                    <tr key={item.id}>
                      <td className="queue-action-cell">
                        <BusinessCardQueueAction item={item} currentUserId={currentUserId} dismissApi={dismissApi} onOpenReview={onOpenReview} onRegisterCard={onRegisterCard} onDismissed={handleDismissed}/>
                      </td>
                      <td>{item.registeredBy}</td>
                      <td>{businessCardQueueDate(item)}</td>
                      <td><Badge variant={businessCardQueueStatusVariant(item.captureStatus)} label={businessCardQueueStatusLabels[item.captureStatus]}/></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <VStack padding={5}>
              <EmptyState title="処理待ちの名刺はありません。" isCompact/>
            </VStack>
          )
        )}
        {message && (
          <VStack padding={4}>
            <Banner status="success" role="status" title={message}/>
          </VStack>
        )}
        {hasOwnFailures && (
          <>
            <Divider/>
            <VStack padding={4}>
              <Text type="supporting" color="secondary" as="p">
                読み取れなかった名刺は、「もう一度登録」から画像を選び直してください。不要になったものは「一覧から外す」で処理待ちから外せます。
              </Text>
            </VStack>
          </>
        )}
      </Card>
    </section>
    {reviewCaptureId && <ReviewDrawer onClose={onCloseReview ?? (() => {})}><DataverseBusinessCardReview key={reviewCaptureId} captureId={reviewCaptureId} currentUserId={currentUserId} formalRegistrationApi={formalRegistrationApi} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} onRegistered={onRegistered} onDismissed={() => { onCloseReview?.(); handleDismissed('名刺を処理待ちから外しました。') }} onClose={onCloseReview ?? (() => {})}/></ReviewDrawer>}
  </>
}
