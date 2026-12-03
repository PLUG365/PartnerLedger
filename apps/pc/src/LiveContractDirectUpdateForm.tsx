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
import { ContractDirectUpdateError, type ContractDirectUpdateApi, type ContractDirectUpdateDecision } from './contractDirectUpdate'
import { renewalEndDateNotice } from './contractChange'

const decisionOptions: {value: ContractDirectUpdateDecision; label: string}[] = [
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

export function LiveContractDirectUpdateForm({partner, contract, api, onCancel, onSaved}: {
  partner: PartnerDirectoryItem
  contract: ContractReadItem
  api: ContractDirectUpdateApi
  onCancel: () => void
  onSaved?: (result: {contractId: string}) => void
}) {
  const [name, setName] = useState(contract.name)
  const [decision, setDecision] = useState<ContractDirectUpdateDecision>('更新')
  const [endDate, setEndDate] = useState(dateInputValue(contract.endDate))
  const [noticeDate, setNoticeDate] = useState(dateInputValue(contract.noticeDate))
  const [decisionDate, setDecisionDate] = useState(dateInputValue(contract.decisionDate))
  const [autoRenew, setAutoRenew] = useState(contract.autoRenew ?? false)
  const [link, setLink] = useState(linkInputValue(contract.link))
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [message, setMessage] = useState('')

  const save = async () => {
    if (status === 'saving' || status === 'saved') return
    setStatus('saving')
    setMessage('')
    try {
      const result = await api.updateContract({
        contract,
        name,
        decision,
        endDate,
        noticeDate,
        decisionDate,
        autoRenew,
        link,
      })
      setStatus('saved')
      setMessage('契約を更新しました。')
      onSaved?.(result)
    } catch (error) {
      setStatus('error')
      setMessage(error instanceof ContractDirectUpdateError
        ? error.message
        : '契約を更新できませんでした。もう一度お試しください。')
    }
  }

  const renewalNotice = renewalEndDateNotice(contract, decision, endDate)
  const locked = status === 'saving' || status === 'saved'

  return <VStack as="section" gap={5} aria-label="契約直接更新">
    <VStack gap={1} style={{minWidth: 0}}>
      <Heading level={3}>更新・終了判断を登録</Heading>
      <Text type="supporting" as="p">{partner.name} ／ {contract.name}</Text>
    </VStack>
    {message && <Banner status={status === 'saved' ? 'success' : 'error'} role={status === 'saved' ? 'status' : 'alert'} title={message}/>}
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <VStack gap={4}>
        <TextInput label="契約名" value={name} onChange={setName} isRequired isDisabled={locked} width="100%"/>
        <Selector label="判断" options={decisionOptions} value={decision} onChange={next => setDecision(next as ContractDirectUpdateDecision)} presentation="adaptive" isRequired isDisabled={locked} width="100%"/>
        <DateInput label="契約終了日" value={toIsoDate(endDate)} onChange={value => setEndDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        <DateInput label="解約通知期限" value={toIsoDate(noticeDate)} onChange={value => setNoticeDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        <DateInput label="更新判断期限" value={toIsoDate(decisionDate)} onChange={value => setDecisionDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={locked} width="100%"/>
        {renewalNotice && <Banner status="warning" title={renewalNotice}/>}
        <CheckboxInput label="自動更新あり" value={autoRenew} onChange={setAutoRenew} isDisabled={locked}/>
        <TextInput label="契約書リンク" type="url" value={link} onChange={setLink} isDisabled={locked} placeholder="契約書・関連ファイルのリンク" width="100%"/>
        <Divider/>
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="契約一覧へ戻る" variant="secondary" onClick={onCancel} isDisabled={status === 'saving'}/>
          <Button label={status === 'saving' ? '保存中…' : status === 'saved' ? '保存済み' : '保存'} type="submit" variant="primary" isDisabled={locked} isLoading={status === 'saving'}/>
        </HStack>
      </VStack>
    </form>
  </VStack>
}
