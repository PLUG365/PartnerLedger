import {useState, type FormEvent} from 'react'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {type ISODateString} from '@astryxdesign/core/Calendar'
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput'
import {DateInput} from '@astryxdesign/core/DateInput'
import {Divider} from '@astryxdesign/core/Divider'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Selector} from '@astryxdesign/core/Selector'
import {Text} from '@astryxdesign/core/Text'
import {TextInput} from '@astryxdesign/core/TextInput'
import {VStack} from '@astryxdesign/core/VStack'
import {type PartnerDirectoryItem} from '../../partnerDirectory'
import {type ContractTypeReadItem} from '../../contractTypeReadModel'
import {ContractRegistrationApiError, createContractRegistrationIdempotencyKey, type ContractLedgerRegistrationApi} from '../../contractRegistrationApi'
import {dataverseStandardContractRegistrationApi} from '../../standardContractRegistrationApi'

function toIsoDate(value: string): ISODateString | undefined {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? (value as ISODateString) : undefined
}

export function LiveContractRegistrationForm({partner, contractTypes, api = dataverseStandardContractRegistrationApi, onSaved, onCancel}: {partner: PartnerDirectoryItem; contractTypes: ContractTypeReadItem[]; api?: ContractLedgerRegistrationApi; onSaved: (result: {contractId: string; isReplay: boolean}) => void; onCancel: () => void}) {
  const [contractName, setContractName] = useState('')
  const [contractTypeId, setContractTypeId] = useState('')
  const [endDate, setEndDate] = useState('')
  const [noticeDate, setNoticeDate] = useState('')
  const [decisionDate, setDecisionDate] = useState('')
  const [autoRenew, setAutoRenew] = useState(false)
  const [link, setLink] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [idempotencyKey] = useState(createContractRegistrationIdempotencyKey)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    setSaving(true)
    setMessage('')
    try {
      const result = await api.registerContract({
        partnerId: partner.id,
        contractTypeId,
        name: contractName,
        endDate,
        noticeDate,
        decisionDate,
        autoRenew,
        link,
        idempotencyKey,
      })
      onSaved(result)
    } catch (error) {
      setMessage(error instanceof ContractRegistrationApiError ? error.message : '契約を保存できませんでした。入力内容はそのままなので、もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  return <VStack as="section" gap={5} aria-label="契約を登録">
    <HStack hAlign="between" vAlign="start" gap={3} wrap="wrap">
      <VStack gap={1} style={{minWidth: 0}}>
        <Heading level={3}>契約を登録</Heading>
        <Text type="supporting" as="p">対象：{partner.name}</Text>
      </VStack>
      <Button label="契約一覧へ戻る" variant="secondary" size="sm" onClick={onCancel} isDisabled={saving}/>
    </HStack>
    <Divider/>
    <form onSubmit={event => void save(event)}>
      <VStack gap={4}>
        <TextInput label="契約名" value={contractName} onChange={setContractName} isRequired isDisabled={saving} placeholder="例：基本取引契約（2026年度）" width="100%"/>
        <Selector label="契約種類" options={contractTypes.map(contractType => ({value: contractType.id, label: contractType.name}))} value={contractTypeId || undefined} onChange={setContractTypeId} presentation="adaptive" placeholder="契約種類を選択" hasSearch searchPlaceholder="契約種類名で検索" emptyText="契約種類がありません" isRequired isDisabled={saving} width="100%"/>
        <DateInput label="契約終了日" value={toIsoDate(endDate)} onChange={value => setEndDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={saving} width="100%"/>
        <DateInput label="解約通知期限" value={toIsoDate(noticeDate)} onChange={value => setNoticeDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={saving} width="100%"/>
        <DateInput label="更新判断期限" value={toIsoDate(decisionDate)} onChange={value => setDecisionDate(value ?? '')} format="system_date" placeholder="YYYY-MM-DD" hasClear isDisabled={saving} width="100%"/>
        <CheckboxInput label="自動更新あり" value={autoRenew} onChange={setAutoRenew} isDisabled={saving}/>
        <TextInput label="契約書リンク" type="url" value={link} onChange={setLink} isDisabled={saving} placeholder="契約書・関連ファイルのリンク" width="100%"/>
        {message && <Banner status="error" role="alert" title={message}/>}
        <Divider/>
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="キャンセル" variant="secondary" onClick={onCancel} isDisabled={saving}/>
          <Button label={saving ? '保存中…' : '保存'} type="submit" variant="primary" isDisabled={saving} isLoading={saving}/>
        </HStack>
      </VStack>
    </form>
  </VStack>
}
