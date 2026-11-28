import {type BusinessCardQueueLoadState} from '../../businessCardQueue'
import type {BusinessCardRegistrationOwner, BusinessCardRegistrationOwnerState} from '../../DataverseBusinessCardReview'
import type {BusinessCardFormalRegistrationApi} from '../../businessCardFormalRegistration'
import {type BusinessCardDismissApi} from '../../businessCardDismissal'
import {ArrowRight} from 'lucide-react'
import {Card} from '@astryxdesign/core/Card'
import {HStack} from '@astryxdesign/core/HStack'
import {VStack} from '@astryxdesign/core/VStack'
import {Text} from '@astryxdesign/core/Text'
import {NavIcon, type NavIconName} from '../shared/NavIcon'
import {LiveBusinessCardQueue} from './LiveBusinessCardQueue'

export function HomeView({queueState, reviewCaptureId, registrationOwners = [], registrationOwnerState = 'idle', formalRegistrationApi, currentUserId, dismissApi, onRefreshQueue, onOpenReview, onRegisterCard, onRegistered, onCloseReview, onLedger, onRegister, onContacts}: {queueState: BusinessCardQueueLoadState; reviewCaptureId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; formalRegistrationApi?: BusinessCardFormalRegistrationApi; currentUserId?: string; dismissApi?: BusinessCardDismissApi; onRefreshQueue: () => void; onOpenReview?: (captureId: string) => void; onRegisterCard?: () => void; onRegistered?: () => void; onCloseReview?: () => void; onLedger: () => void; onRegister: () => void; onContacts: () => void}) {
  const entries: {label: string; description: string; icon: NavIconName; onClick: () => void}[] = [
    {label: '新規登録', description: '取引先・担当者・名刺を登録', icon: 'add', onClick: onRegister},
    {label: '取引先リスト', description: '会社・契約・状態を確認', icon: 'building', onClick: onLedger},
    {label: '担当者リスト', description: '担当者を検索・確認', icon: 'users', onClick: onContacts},
  ]

  return <>
    <section className="home-grid">
      {entries.map(entry => (
        <button key={entry.label} type="button" className="astryx-card-button" onClick={entry.onClick}>
          <Card padding={5} elevation="low" height="100%">
            <HStack gap={4} vAlign="center" hAlign="between" width="100%">
              <HStack gap={4} vAlign="center" style={{minWidth: 0}}>
                <span className="home-icon" style={{flexShrink: 0}}><NavIcon name={entry.icon} /></span>
                <VStack gap={1} style={{minWidth: 0}}>
                  <Text weight="semibold">{entry.label}</Text>
                  <Text type="supporting" color="secondary">{entry.description}</Text>
                </VStack>
              </HStack>
              <span className="home-arrow" style={{color: 'var(--color-accent)', flexShrink: 0}}><ArrowRight size={18} aria-hidden="true" strokeWidth={1.8}/></span>
            </HStack>
          </Card>
        </button>
      ))}
    </section>
    <section className="home-overview">
      <LiveBusinessCardQueue state={queueState} reviewCaptureId={reviewCaptureId} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} formalRegistrationApi={formalRegistrationApi} currentUserId={currentUserId} dismissApi={dismissApi} onRefresh={onRefreshQueue} onOpenReview={onOpenReview} onRegisterCard={onRegisterCard} onRegistered={onRegistered} onCloseReview={onCloseReview}/>
    </section>
  </>
}
