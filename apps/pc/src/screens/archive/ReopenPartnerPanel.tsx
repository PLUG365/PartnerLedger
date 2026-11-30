import {useEffect, useState} from 'react'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {HStack} from '@astryxdesign/core/HStack'
import {VStack} from '@astryxdesign/core/VStack'
import {LivePartnerEditForm} from '../../LivePartnerEditForm'
import type {ContractApprovalPolicy, ContractApprovalPolicyReadApi} from '../../contractApprovalPolicy'
import type {PartnerDirectUpdateApi} from '../../partnerDirectUpdate'
import type {PartnerDirectoryItem} from '../../partnerDirectory'
import type {StandardApprovalWriteApi} from '../../standardApprovalTransitionApi'
import {Loading} from '../shared/components'

/** 取引の再開で選べる状態。未承認・終了には戻さない。 */
export const REOPEN_TRADING_STATUS_CHOICES = ['取引中', '休止中'] as const

export type ReopenPartnerApis = {
  /** 終了した取引先を1件読み直す。いまも終了でなければ失敗させる。 */
  loadEndedPartner: (partnerId: string) => Promise<PartnerDirectoryItem>
  policyReadApi: ContractApprovalPolicyReadApi
  updateApi: PartnerDirectUpdateApi
  approvalApi: StandardApprovalWriteApi
}

/**
 * 終了した取引先の取引を再開する（B、2026-11-29）。
 * 取引状態の変更そのもので、承認設定がONなら申請、OFFなら直接更新。新しい書込み経路は作らない。
 */
export function ReopenPartnerPanel({partnerId, partnerName, apis, onCancel, onReopened, onApprovalSaved, onOpenApproval}: {
  partnerId: string
  partnerName: string
  apis: ReopenPartnerApis
  onCancel: () => void
  onReopened: (partnerId: string) => void
  onApprovalSaved?: (result: {requestId: string; submitted?: boolean}) => void
  onOpenApproval?: (requestId?: string) => void
}) {
  const [state, setState] = useState<{status: 'loading'} | {status: 'ready'; partner: PartnerDirectoryItem; policy: ContractApprovalPolicy} | {status: 'error'; message: string}>({status: 'loading'})

  useEffect(() => {
    let cancelled = false
    void Promise.all([apis.loadEndedPartner(partnerId), apis.policyReadApi.getActivePolicy()])
      .then(([partner, policy]) => { if (!cancelled) setState({status: 'ready', partner, policy}) })
      .catch(error => {
        if (!cancelled) setState({status: 'error', message: error instanceof Error && error.message ? error.message : '取引先を読み込めませんでした。'})
      })
    return () => { cancelled = true }
  }, [apis, partnerId])

  return <Card padding={5} variant="muted" role="region" aria-label={`${partnerName}の取引を再開`}>
    {state.status === 'loading' && <Loading label="取引先を読み込んでいます…"/>}
    {state.status === 'error' && <VStack gap={3}>
      <Banner status="error" role="alert" title={state.message}/>
      <HStack hAlign="end"><Button label="閉じる" variant="secondary" onClick={onCancel}/></HStack>
    </VStack>}
    {state.status === 'ready' && <LivePartnerEditForm
      partner={state.partner}
      target="tradingStatus"
      policy={state.policy}
      updateApi={apis.updateApi}
      approvalApi={apis.approvalApi}
      tradingStatusChoices={REOPEN_TRADING_STATUS_CHOICES}
      heading={state.policy.tradingStatus ? '取引の再開を申請' : '取引を再開'}
      // 開いてから保存までの間に、ほかの人が取引状態を変えていたら書かない（監査 中-1）。
      beforeSave={async () => { await apis.loadEndedPartner(partnerId) }}
      onCancel={onCancel}
      onUpdated={onReopened}
      onApprovalSaved={onApprovalSaved}
      onOpenApproval={onOpenApproval}
    />}
  </Card>
}
