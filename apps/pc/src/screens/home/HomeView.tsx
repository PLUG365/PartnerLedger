import {type BusinessCardQueueLoadState} from '../../businessCardQueue'
import type {BusinessCardRegistrationOwner, BusinessCardRegistrationOwnerState} from '../../DataverseBusinessCardReview'
import type {BusinessCardFormalRegistrationApi} from '../../businessCardFormalRegistration'
import {type BusinessCardDismissApi} from '../../businessCardDismissal'
import {ArrowRight} from 'lucide-react'
import {NavIcon} from '../shared/NavIcon'
import {LiveBusinessCardQueue} from './LiveBusinessCardQueue'

export function HomeView({queueState, reviewCaptureId, registrationOwners = [], registrationOwnerState = 'idle', formalRegistrationApi, currentUserId, dismissApi, onRefreshQueue, onOpenReview, onRegisterCard, onRegistered, onCloseReview, onLedger, onRegister, onContacts}: {queueState: BusinessCardQueueLoadState; reviewCaptureId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; formalRegistrationApi?: BusinessCardFormalRegistrationApi; currentUserId?: string; dismissApi?: BusinessCardDismissApi; onRefreshQueue: () => void; onOpenReview?: (captureId: string) => void; onRegisterCard?: () => void; onRegistered?: () => void; onCloseReview?: () => void; onLedger: () => void; onRegister: () => void; onContacts: () => void}) {
  return <>
    <section className="home-grid">
      <button className="panel home-card" onClick={onRegister}><span className="home-icon"><NavIcon name="add" /></span><span><b>新規登録</b><small>取引先・担当者・名刺を登録</small></span><span className="home-arrow"><ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
      <button className="panel home-card" onClick={onLedger}><span className="home-icon"><NavIcon name="building" /></span><span><b>取引先リスト</b><small>会社・契約・状態を確認</small></span><span className="home-arrow"><ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
      <button className="panel home-card" onClick={onContacts}><span className="home-icon"><NavIcon name="users" /></span><span><b>担当者リスト</b><small>担当者を検索・確認</small></span><span className="home-arrow"><ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
    </section>
    <section className="home-overview">
      <LiveBusinessCardQueue state={queueState} reviewCaptureId={reviewCaptureId} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} formalRegistrationApi={formalRegistrationApi} currentUserId={currentUserId} dismissApi={dismissApi} onRefresh={onRefreshQueue} onOpenReview={onOpenReview} onRegisterCard={onRegisterCard} onRegistered={onRegistered} onCloseReview={onCloseReview}/>
    </section>
  </>
}
