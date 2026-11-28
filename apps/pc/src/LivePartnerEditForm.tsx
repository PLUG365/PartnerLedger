import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Divider } from '@astryxdesign/core/Divider'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import type { PartnerDirectoryItem } from './partnerDirectory'
import { PartnerDirectUpdateError, selectableMainOwners, type PartnerDirectUpdateApi, type PartnerEditTarget } from './partnerDirectUpdate'
import { PartnerApprovalDraftError, PartnerApprovalDraftSaveError, createPartnerApprovalRequestKey, isReasonedSubmitFailure, savePartnerApprovalDraft, submitFailureMessage } from './partnerApprovalDraft'
import { StandardApprovalWriteError, type StandardApprovalWriteApi } from './standardApprovalTransitionApi'
import type { ContractApprovalPolicy } from './contractApprovalPolicy'

const labels: Record<PartnerEditTarget, string> = {
  companyName: '会社名',
  tradingStatus: '取引状態',
  address: '住所',
  phone: '代表電話',
  mainOwner: '主担当',
}

const tradingStatusOptions = [
  {value: '未承認', label: '未承認'},
  {value: '取引中', label: '取引中'},
  {value: '休止中', label: '休止中'},
  {value: '終了', label: '終了'},
]

function initialValue(partner: PartnerDirectoryItem, target: PartnerEditTarget): string {
  if (target === 'companyName') return partner.name
  if (target === 'tradingStatus') return partner.tradingStatus
  if (target === 'address') return partner.address ?? ''
  if (target === 'mainOwner') return ''
  return partner.phone ?? ''
}

export function LivePartnerEditForm({partner, target, owners = [], policy, updateApi, approvalApi, onCancel, onUpdated}: {
  partner: PartnerDirectoryItem
  target: PartnerEditTarget
  /** 主担当の候補（通常の有効な利用者）。主担当の変更のときだけ使う。 */
  owners?: {id: string; name: string}[]
  policy: ContractApprovalPolicy
  updateApi: PartnerDirectUpdateApi
  approvalApi: StandardApprovalWriteApi
  onCancel: () => void
  onUpdated?: (partnerId: string) => void
}) {
  const [value, setValue] = useState(initialValue(partner, target))
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [requestId, setRequestId] = useState<string>()
  const [uncertain, setUncertain] = useState(false)
  const [message, setMessage] = useState('')
  const [submitRejected, setSubmitRejected] = useState(false)
  const requiresApproval = policy[target]
  const label = labels[target]
  const [idempotencyKey] = useState(() => createPartnerApprovalRequestKey(target))

  const save = async () => {
    if (status === 'saving' || status === 'saved' || uncertain) return
    setStatus('saving')
    setMessage('')
    try {
      if (requiresApproval) {
        const result = await savePartnerApprovalDraft(approvalApi, {partner, target, value}, {idempotencyKey, requestId})
        setRequestId(result.requestId)
        try {
          await approvalApi.submit({requestId: result.requestId})
        } catch (error) {
          setStatus('saved')
          setSubmitRejected(isReasonedSubmitFailure(error))
          setMessage(submitFailureMessage(error))
          return
        }
        setStatus('saved')
        setMessage('申請しました。承認されると反映されます。')
      } else {
        const result = await updateApi.updatePartner({partner, target, value})
        setStatus('saved')
        setMessage('更新しました。')
        onUpdated?.(result.partnerId)
      }
    } catch (error) {
      if (error instanceof PartnerApprovalDraftSaveError && error.phase === 'submission') {
        if (error.requestId) setRequestId(error.requestId)
        setUncertain(true)
        setMessage('申請を保存できたか確認できませんでした。「承認申請」画面で確認してください。')
      } else {
        setMessage(error instanceof PartnerDirectUpdateError || error instanceof PartnerApprovalDraftError || error instanceof PartnerApprovalDraftSaveError || error instanceof StandardApprovalWriteError
          ? error.message
          : '保存できませんでした。もう一度お試しください。')
      }
      setStatus('error')
    }
  }

  const locked = status === 'saving' || status === 'saved' || uncertain
  const ownerOptions = selectableMainOwners(owners, partner.mainOwnerId)
    .map(owner => ({value: owner.id, label: owner.name}))

  return <VStack as="section" gap={5} aria-label={`${label}${requiresApproval ? '変更申請' : '編集'}`}>
    <VStack gap={1} style={{minWidth: 0}}>
      <Heading level={3}>{label}{requiresApproval ? 'の変更を申請' : 'を編集'}</Heading>
      <Text type="supporting" as="p">{partner.name}</Text>
    </VStack>
    {message && <Banner status={status === 'saved' && !submitRejected ? 'success' : 'error'} role={status === 'saved' && !submitRejected ? 'status' : 'alert'} title={message}/>}
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <VStack gap={4}>
        {target === 'mainOwner' ? (
          <Selector label={label} options={ownerOptions} value={value || undefined} onChange={setValue} presentation="adaptive" placeholder="新しい主担当を選択" emptyText="変更できる利用者がいません" isRequired isDisabled={locked} width="100%"/>
        ) : target === 'tradingStatus' ? (
          <Selector label={label} options={tradingStatusOptions} value={value} onChange={setValue} presentation="adaptive" isRequired isDisabled={locked} width="100%"/>
        ) : target === 'address' ? (
          <TextArea label={label} value={value} onChange={setValue} rows={3} htmlMaxLength={200} isOptional isDisabled={locked} width="100%"/>
        ) : (
          <TextInput label={label} type={target === 'phone' ? 'tel' : 'text'} value={value} onChange={setValue} isRequired={target === 'companyName'} isOptional={target !== 'companyName'} isDisabled={locked} placeholder={target === 'phone' ? '03-0000-0000' : undefined} width="100%"/>
        )}
        {target === 'mainOwner' && <Text type="supporting" as="p">新しい主担当には、この取引先の編集の共有が自動で付きます。今の主担当（{partner.mainOwnerName ?? '未設定'}）の共有はそのまま残ります。</Text>}
        {requiresApproval && <Text type="supporting" as="p">この変更は承認が必要です。承認されると反映されます。</Text>}
        <Divider/>
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="戻る" variant="secondary" onClick={onCancel} isDisabled={status === 'saving'}/>
          <Button label={status === 'saving' ? (requiresApproval ? '申請中…' : '保存中…') : status === 'saved' ? (requiresApproval ? '申請済み' : '保存済み') : requiresApproval ? '申請する' : '保存'} type="submit" variant="primary" isDisabled={locked} isLoading={status === 'saving'}/>
        </HStack>
      </VStack>
    </form>
  </VStack>
}
