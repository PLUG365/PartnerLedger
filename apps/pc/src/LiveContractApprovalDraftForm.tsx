import { useState } from 'react'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { type ISODateString } from '@astryxdesign/core/Calendar'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { DateInput } from '@astryxdesign/core/DateInput'
import { Divider } from '@astryxdesign/core/Divider'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import type { PartnerDirectoryItem } from './partnerDirectory'
import type { ContractReadItem } from './contractReadModel'
import { ContractApprovalDraftError, ContractApprovalDraftSaveError, createContractApprovalRequestKey, saveContractApprovalDraft, type ContractApprovalDecision } from './contractApprovalDraft'
import { StandardApprovalWriteError, type StandardApprovalWriteApi } from './standardApprovalTransitionApi'

const decisionOptions: {value: ContractApprovalDecision; label: string}[] = [
  {value: '更新', label: '更新（締結済み）'},
  {value: '終了', label: '終了'},
]

function dateInputValue(value?: string): string {
  return value?.slice(0, 10) ?? ''
}

function toIsoDate(value: string): ISODateString | undefined {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? (value as ISODateString) : undefined
}

function linkInputValue(value?: string): string {
  return value && value !== '未登録' ? value : ''
}

export function LiveContractApprovalDraftForm({partner, contract, api, onCancel, onSaved}: {
  partner: PartnerDirectoryItem
  contract: ContractReadItem
  api: StandardApprovalWriteApi
  onCancel: () => void
  onSaved?: (result: {requestId: string; submissionVersionId: string}) => void
}) {
  const [name, setName] = useState(`${contract.name} 更新・終了判断`)
  const [decision, setDecision] = useState<ContractApprovalDecision>('更新')
  const [endDate, setEndDate] = useState(dateInputValue(contract.endDate))
  const [noticeDate, setNoticeDate] = useState(dateInputValue(contract.noticeDate))
  const [decisionDate, setDecisionDate] = useState(dateInputValue(contract.decisionDate))
  const [autoRenew, setAutoRenew] = useState(contract.autoRenew ?? false)
  const [link, setLink] = useState(linkInputValue(contract.link))
  const [requestId, setRequestId] = useState<string>()
  const [idempotencyKey] = useState(createContractApprovalRequestKey)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [submissionUncertain, setSubmissionUncertain] = useState(false)
  const [message, setMessage] = useState('')

  const save = async () => {
    if (status === 'saving' || status === 'saved' || submissionUncertain) return

    setStatus('saving')
    setMessage('')
    let savedResult: {requestId: string; submissionVersionId: string} | undefined
    try {
      const result = await saveContractApprovalDraft(api, {
        contract,
        name,
        decision,
        endDate,
        noticeDate,
        decisionDate,
        autoRenew,
        link,
      }, {
        idempotencyKey,
        requestId,
      })
      setRequestId(result.requestId)
      savedResult = result
      try {
        await api.submit({requestId: result.requestId})
        setMessage('申請しました。承認されると契約に反映されます。')
      } catch {
        setMessage('申請を保存しましたが、提出できませんでした。「承認申請」画面から提出してください。')
      }
      setStatus('saved')
    } catch (error) {
      if (error instanceof ContractApprovalDraftSaveError && error.phase === 'submission') {
        if (error.requestId) setRequestId(error.requestId)
        setSubmissionUncertain(true)
        setMessage('申請を保存できたか確認できませんでした。「承認申請」画面で確認してください。')
      } else if (error instanceof ContractApprovalDraftSaveError) {
        const original = error.original
        setMessage(original instanceof ContractApprovalDraftError || original instanceof StandardApprovalWriteError ? original.message : error.message)
      } else {
        setMessage(error instanceof ContractApprovalDraftError || error instanceof StandardApprovalWriteError
          ? error.message
          : '申請を保存できませんでした。もう一度お試しください。')
      }
      setStatus('error')
    }
    if (savedResult) onSaved?.(savedResult)
  }

  const locked = status === 'saving' || status === 'saved' || submissionUncertain

  return <VStack as="section" gap={5} aria-label="契約の更新・終了判断を申請">
    <VStack gap={1} style={{minWidth: 0}}>
      <Heading level={3}>更新・終了判断を申請</Heading>
      <Text type="supporting" as="p">{partner.name} ／ {contract.name}</Text>
    </VStack>
    {message && <Banner status={status === 'saved' ? 'success' : 'error'} role={status === 'saved' ? 'status' : 'alert'} title={message}/>}
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <VStack gap={4}>
        <TextInput label="申請名" value={name} onChange={setName} isRequired isDisabled={locked} width="100%"/>
        <Selector label="判断" options={decisionOptions} value={decision} onChange={next => setDecision(next as ContractApprovalDecision)} presentation="adaptive" isRequired isDisabled={locked} width="100%"/>
        <DateInput label="契約終了日" value={toIsoDate(endDate)} onChange={value => setEndDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        <DateInput label="解約通知期限" value={toIsoDate(noticeDate)} onChange={value => setNoticeDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        <DateInput label="更新判断期限" value={toIsoDate(decisionDate)} onChange={value => setDecisionDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        <CheckboxInput label="自動更新あり" value={autoRenew} onChange={setAutoRenew} isDisabled={locked}/>
        <TextInput label="契約書リンク" type="url" value={link} onChange={setLink} isDisabled={locked} placeholder="契約書・関連ファイルのリンク" width="100%"/>
        <Text type="supporting" as="p">この変更は承認が必要です。承認されると契約に反映されます。</Text>
        <Divider/>
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="契約一覧へ戻る" variant="secondary" onClick={onCancel} isDisabled={status === 'saving'}/>
          <Button label={status === 'saving' ? '申請中…' : status === 'saved' ? '申請済み' : '申請する'} type="submit" variant="primary" isDisabled={locked} isLoading={status === 'saving'}/>
        </HStack>
      </VStack>
    </form>
  </VStack>
}
