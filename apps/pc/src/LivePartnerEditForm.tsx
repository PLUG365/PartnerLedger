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
import { PartnerApprovalDraftError, PartnerApprovalDraftSaveError, createPartnerApprovalRequestKey, partnerApprovalRequestTypes, savePartnerApprovalDraft, submitFailureMessage } from './partnerApprovalDraft'
import { listOpenApprovalRequests } from './dataverseApprovalReadApi'
import { getActivePartner } from './dataversePartnerDirectoryApi'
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
  if (target === 'mainOwner') return partner.mainOwnerId ?? ''
  return partner.phone ?? ''
}

export function LivePartnerEditForm({partner, target, owners = [], policy, updateApi, approvalApi, tradingStatusChoices, heading, beforeSave, onCancel, onUpdated, onApprovalSaved, onOpenApproval, onReviewSharing}: {
  partner: PartnerDirectoryItem
  target: PartnerEditTarget
  /** 主担当の候補（通常の有効な利用者）。主担当の変更のときだけ使う。 */
  owners?: {id: string; name: string}[]
  policy: ContractApprovalPolicy
  updateApi: PartnerDirectUpdateApi
  approvalApi: StandardApprovalWriteApi
  /** 取引状態の選択肢を絞る（取引の再開では取引中・休止中だけ）。指定すると初期値は空で、必ず選んでもらう。 */
  tradingStatusChoices?: readonly string[]
  /** 見出しを置き換える（例：「取引を再開」）。 */
  heading?: string
  /** 書く直前に確かめる（例：取引先がまだ終了か）。失敗したら書かずにメッセージを出す。 */
  beforeSave?: () => Promise<void>
  onCancel: () => void
  onUpdated?: (partnerId: string, tradingStatus?: string) => void
  onApprovalSaved?: (result: {requestId: string; submitted?: boolean}) => void
  onOpenApproval?: (requestId?: string) => void
  onReviewSharing?: () => void
}) {
  const [value, setValue] = useState(tradingStatusChoices || target === 'mainOwner' ? '' : initialValue(partner, target))
  const statusOptions = tradingStatusChoices ? tradingStatusOptions.filter(option => tradingStatusChoices.includes(option.value)) : tradingStatusOptions
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [requestId, setRequestId] = useState<string>()
  const [uncertain, setUncertain] = useState(false)
  const [message, setMessage] = useState('')
  const [submitRejected, setSubmitRejected] = useState(false)
  const [draftSaved, setDraftSaved] = useState(false)
  const [existingRequest, setExistingRequest] = useState(false)
  const [checkingDirectResult, setCheckingDirectResult] = useState(false)
  const [directResultUnknown, setDirectResultUnknown] = useState(false)
  const requiresApproval = policy[target]
  const label = labels[target]
  const [idempotencyKey] = useState(() => createPartnerApprovalRequestKey(target))

  const save = async (submit: boolean) => {
    if (status === 'saving' || status === 'saved' || uncertain || existingRequest || directResultUnknown) return
    if (target === 'tradingStatus' && !statusOptions.some(option => option.value === value)) {
      setStatus('error')
      setMessage('取引状態を選んでください。')
      return
    }
    setStatus('saving')
    setMessage('')
    if (beforeSave) {
      try {
        await beforeSave()
      } catch (error) {
        setStatus('error')
        setMessage(error instanceof Error && error.message ? error.message : '保存の前の確認に失敗しました。もう一度お試しください。')
        return
      }
    }
    try {
      if (requiresApproval) {
        const result = await savePartnerApprovalDraft(approvalApi, {partner, target, value}, {idempotencyKey, requestId})
        setRequestId(result.requestId)
        if (!submit) {
          setStatus('saved')
          setDraftSaved(true)
          setMessage('下書きを保存しました。承認申請から続きを編集できます。')
          onApprovalSaved?.({requestId: result.requestId, submitted: false})
          return
        }
        try {
          await approvalApi.submit({requestId: result.requestId})
        } catch (error) {
          setStatus('saved')
          setSubmitRejected(true)
          setMessage(submitFailureMessage(error))
          onApprovalSaved?.({requestId: result.requestId})
          return
        }
        setStatus('saved')
        setMessage('申請しました。承認されると反映されます。')
        onApprovalSaved?.({requestId: result.requestId, submitted: true})
      } else {
        const result = await updateApi.updatePartner({partner, target, value})
        setStatus('saved')
        setMessage('更新しました。')
        onUpdated?.(result.partnerId, target === 'tradingStatus' ? value : undefined)
      }
    } catch (error) {
      if (error instanceof PartnerApprovalDraftSaveError && error.phase === 'submission') {
        if (error.requestId) setRequestId(error.requestId)
        setUncertain(true)
        setMessage('申請を保存できたか確認できませんでした。「承認申請」画面で確認してください。')
      } else if (error instanceof PartnerApprovalDraftSaveError) {
        const matches = await listOpenApprovalRequests(partnerApprovalRequestTypes[target], partner.id).catch(() => [])
        const original = error.original
        if (matches.length === 1 || (original instanceof StandardApprovalWriteError && original.code === 'existing-request')) {
          const foundId = matches.length === 1 ? matches[0].id : undefined
          setRequestId(foundId)
          setExistingRequest(true)
          setMessage(foundId
            ? '同じ対象の申請がすでに進行中です。承認申請で状態を確認してください。'
            : '同じ対象の申請がすでに進行中です（他の利用者の申請の可能性があります）。閲覧できない場合は、管理者または承認者に確認を依頼してください。')
        } else {
          setMessage(original instanceof StandardApprovalWriteError ? original.message : error.message)
        }
      } else {
        if (error instanceof PartnerDirectUpdateError && error.code === 'transport-error') setDirectResultUnknown(true)
        setMessage(error instanceof PartnerDirectUpdateError || error instanceof PartnerApprovalDraftError || error instanceof StandardApprovalWriteError
          ? error.message
          : '保存できませんでした。もう一度お試しください。')
      }
      setStatus('error')
    }
  }

  const verifyDirectResult = async () => {
    if (checkingDirectResult) return
    setCheckingDirectResult(true)
    try {
      const current = await getActivePartner(partner.id)
      const saved = initialValue(current, target)
      if ((target === 'mainOwner' ? saved.toLowerCase() : saved) === value.trim()) {
        setStatus('saved')
        setDirectResultUnknown(false)
        setMessage('入力した内容が保存されていることを確認しました。')
        onUpdated?.(partner.id, target === 'tradingStatus' ? saved : undefined)
      } else {
        setDirectResultUnknown(false)
        setMessage('現在の保存内容は入力と異なります。内容を確認してから保存できます。')
      }
    } catch {
      setMessage('保存結果を読み込めません。接続を確かめて、もう一度確認してください。入力は残っています。')
    } finally {
      setCheckingDirectResult(false)
    }
  }

  const locked = status === 'saving' || status === 'saved' || uncertain || existingRequest || directResultUnknown
  const ownerOptions = selectableMainOwners(owners, partner.mainOwnerId)
    .map(owner => ({value: owner.id, label: owner.name}))

  return <VStack as="section" gap={5} aria-label={`${label}${requiresApproval ? '変更申請' : '編集'}`}>
    <VStack gap={1} style={{minWidth: 0}}>
      <Heading level={3}>{heading ?? `${label}${requiresApproval ? 'の変更を申請' : 'を編集'}`}</Heading>
      <Text type="supporting" as="p">{partner.name}</Text>
    </VStack>
    {message && <Banner status={status === 'saved' && !submitRejected ? 'success' : 'error'} role={status === 'saved' && !submitRejected ? 'status' : 'alert'} title={message}/>}
    <form onSubmit={event => { event.preventDefault(); void save(true) }}>
      <VStack gap={4}>
        {target === 'mainOwner' ? (
          <Selector label={label} options={ownerOptions} value={value || undefined} onChange={setValue} presentation="adaptive" placeholder="新しい主担当を選択" hasSearch searchPlaceholder="氏名で検索" emptyText="変更できる利用者がいません" isRequired isDisabled={locked} width="100%"/>
        ) : target === 'tradingStatus' ? (
          <Selector label={tradingStatusChoices ? '再開後の取引状態' : label} options={statusOptions} value={value || undefined} onChange={setValue} presentation="adaptive" placeholder="取引状態を選択" isRequired isDisabled={locked} width="100%"/>
        ) : target === 'address' ? (
          <TextArea label={label} value={value} onChange={setValue} rows={3} htmlMaxLength={200} isOptional isDisabled={locked} width="100%"/>
        ) : (
          <TextInput label={label} type={target === 'phone' ? 'tel' : 'text'} value={value} onChange={setValue} isRequired={target === 'companyName'} isOptional={target !== 'companyName'} isDisabled={locked} placeholder={target === 'phone' ? '03-0000-0000' : undefined} width="100%"/>
        )}
        {target === 'mainOwner' && <HStack gap={2} wrap="wrap" vAlign="center">
          <Text type="supporting" as="p">新しい主担当には編集を共有します。現在の主担当（{partner.mainOwnerName ?? '未設定'}）の共有は、共有設定で確認できます。</Text>
          {onReviewSharing && <Button label="共有設定を確認" type="button" variant="ghost" onClick={onReviewSharing} isDisabled={status === 'saving'}/>}
        </HStack>}
        {requiresApproval && <Text type="supporting" as="p">この変更は承認が必要です。承認されると反映されます。</Text>}
        <Divider/>
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="戻る" variant="secondary" onClick={onCancel} isDisabled={status === 'saving'}/>
          {directResultUnknown && <Button label="保存結果を確認" type="button" variant="primary" onClick={() => void verifyDirectResult()} isDisabled={checkingDirectResult} isLoading={checkingDirectResult}/>}
          {onOpenApproval && (requestId || uncertain) && <Button label="承認申請を開く" type="button" variant="secondary" onClick={() => onOpenApproval(requestId)} isDisabled={status === 'saving'}/>}
          {requiresApproval && !locked && <Button label="下書きに保存" type="button" variant="secondary" onClick={() => void save(false)}/>}
          <Button label={status === 'saving' ? '保存中…' : status === 'saved' ? (draftSaved || submitRejected ? '下書き保存済み' : requiresApproval ? '申請済み' : '保存済み') : requiresApproval ? '申請する' : '保存'} type="submit" variant="primary" isDisabled={locked} isLoading={status === 'saving'}/>
        </HStack>
      </VStack>
    </form>
  </VStack>
}
