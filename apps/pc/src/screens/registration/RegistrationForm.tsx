import {useState, type FormEvent} from 'react'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Grid} from '@astryxdesign/core/Grid'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Selector} from '@astryxdesign/core/Selector'
import {TextInput} from '@astryxdesign/core/TextInput'
import {VStack} from '@astryxdesign/core/VStack'
import {type PartnerRegistrationOwner, type PartnerRegistrationOwnerLoadState} from '../../dataverseRegistrationOwnersApi'
import {dataversePartnerDuplicateCheckApi} from '../../dataversePartnerDuplicateCheckApi'
import {
  hasAnyPartnerDuplicate,
  PartnerDuplicateCheckError,
  type PartnerDuplicateCheckApi,
  type PartnerDuplicateCheckResult,
} from '../../partnerDuplicateCheck'
import {createPartnerRegistrationIdempotencyKey, PartnerRegistrationApiError, type PartnerLedgerRegistrationApi} from '../../partnerRegistrationApi'
import {PartnerDuplicateWarningPanel} from './DuplicateWarningPanel'

export function RegistrationForm({
  api,
  duplicateCheckApi = dataversePartnerDuplicateCheckApi,
  owners,
  ownersState,
  currentUserId,
  onCancel,
  onSaved,
}: {
  api: PartnerLedgerRegistrationApi
  duplicateCheckApi?: PartnerDuplicateCheckApi
  owners: PartnerRegistrationOwner[]
  ownersState: PartnerRegistrationOwnerLoadState
  currentUserId?: string
  onCancel: () => void
  onSaved: (partnerId: string) => void
}) {
  const [status, setStatus] = useState<'idle' | 'checking' | 'submitting' | 'success' | 'error'>('idle')
  const [error, setError] = useState<PartnerRegistrationApiError | PartnerDuplicateCheckError>()
  const [result, setResult] = useState<{partnerId: string; isReplay: boolean}>()
  const [duplicateWarning, setDuplicateWarning] = useState<PartnerDuplicateCheckResult>()
  const [name, setName] = useState('')
  const [industry, setIndustry] = useState('')
  const [mainOwnerId, setMainOwnerId] = useState('')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [idempotencyKey] = useState(() => createPartnerRegistrationIdempotencyKey())
  const selectedOwnerId = mainOwnerId || owners.find(owner => owner.id.toLowerCase() === currentUserId?.toLowerCase())?.id || ''
  const ownerOptions = owners.map(owner => ({value: owner.id, label: owner.name}))

  const executeRegister = async (duplicateCheckLogId?: string) => {
    setStatus('submitting')
    setError(undefined)
    try {
      const saved = await api.registerPartner({
        name,
        industry,
        address,
        phone,
        mainOwnerId: selectedOwnerId,
        idempotencyKey,
        ...(duplicateCheckLogId ? {duplicateCheckLogId} : {}),
      })
      setDuplicateWarning(undefined)
      setResult(saved)
      setStatus('success')
    } catch (caught) {
      const nextError = caught instanceof PartnerRegistrationApiError
        ? caught
        : new PartnerRegistrationApiError('登録できませんでした。入力内容はそのままなので、もう一度お試しください。', 'unknown')
      setError(nextError)
      setStatus('error')
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'checking' || status === 'submitting' || status === 'success' || ownersState !== 'ready' || !owners.length) return
    if (!selectedOwnerId) {
      setError(new PartnerRegistrationApiError('主担当を選択してください。', 'required'))
      setStatus('error')
      return
    }
    if (!name.trim()) {
      setError(new PartnerRegistrationApiError('会社名を指定してください。', 'required'))
      setStatus('error')
      return
    }
    setStatus('checking')
    setError(undefined)
    setDuplicateWarning(undefined)
    try {
      const checked = await duplicateCheckApi.checkPartner({companyName: name, phone})
      if (hasAnyPartnerDuplicate(checked)) {
        setDuplicateWarning(checked)
        setStatus('idle')
        return
      }
    } catch (caught) {
      const nextError = caught instanceof PartnerDuplicateCheckError
        ? caught
        : new PartnerDuplicateCheckError('重複チェックを実行できませんでした。通信状況を確認してもう一度お試しください。', 'transport-error')
      setError(nextError)
      setStatus('error')
      return
    }
    await executeRegister()
  }

  const busy = status === 'checking' || status === 'submitting'
  const locked = busy || status === 'success'
  const ownerMessage = ownersState === 'loading'
    ? '主担当候補を読み込んでいます。'
    : ownersState === 'error'
      ? '主担当候補を取得できません。ページを再読み込みして再試行してください。'
      : !owners.length
        ? '選択できる有効な主担当がありません。'
        : undefined

  return <section>
    <Card padding={6} maxWidth={760}>
      <form onSubmit={submit}>
        <VStack gap={5}>
          <Heading level={2}>取引先情報</Heading>
          <VStack gap={4}>
            <TextInput
              label="会社名"
              htmlName="name"
              width="100%"
              value={name}
              onChange={value => { setName(value); setDuplicateWarning(undefined) }}
              placeholder="例：株式会社〇〇"
              isRequired
              isDisabled={locked}
            />
            <Grid columns={{minWidth: 260, max: 2}} gap={4}>
              <TextInput
                label="業種"
                htmlName="industry"
                width="100%"
                value={industry}
                onChange={setIndustry}
                placeholder="例：IT・卸売など"
                isDisabled={locked}
              />
              <Selector
                label="主担当"
                htmlName="mainOwnerId"
                width="100%"
                presentation="adaptive"
                options={ownerOptions}
                value={selectedOwnerId || undefined}
                onChange={setMainOwnerId}
                placeholder="主担当を選択"
                hasSearch
                searchPlaceholder="氏名で検索"
                isRequired
                isLoading={ownersState === 'loading'}
                isDisabled={locked || ownersState !== 'ready'}
              />
              <TextInput
                label="住所"
                htmlName="address"
                width="100%"
                value={address}
                onChange={setAddress}
                placeholder="例：東京都千代田区…"
                isDisabled={locked}
              />
              <TextInput
                label="代表電話"
                htmlName="phone"
                type="tel"
                width="100%"
                value={phone}
                onChange={value => { setPhone(value); setDuplicateWarning(undefined) }}
                placeholder="例：03-0000-0000"
                isDisabled={locked}
              />
            </Grid>
          </VStack>
          {ownerMessage && (
            ownersState === 'error'
              ? <Banner status="error" role="alert" title={ownerMessage} />
              : <Banner status="info" role="status" title={ownerMessage} />
          )}
          {duplicateWarning && status !== 'success' && (
            <PartnerDuplicateWarningPanel
              result={duplicateWarning}
              companyName={name}
              busy={status === 'submitting'}
              onDiscard={onCancel}
              onProceed={() => void executeRegister(duplicateWarning.checkLogId || undefined)}
            />
          )}
          {!duplicateWarning && (
            <HStack gap={3} hAlign="end" wrap="wrap">
              <Button type="button" variant="secondary" label="キャンセル" onClick={onCancel} />
              <Button
                type="submit"
                variant="primary"
                label={status === 'checking' ? '確認中…' : status === 'submitting' ? '登録中…' : status === 'success' ? '登録済み' : '登録'}
                isLoading={busy}
                isDisabled={!busy && (status === 'success' || ownersState !== 'ready' || !owners.length)}
              />
            </HStack>
          )}
          {status === 'error' && error && <Banner status="error" role="alert" title={error.message} />}
          {status === 'success' && result && <VStack gap={3}>
            <Banner status="success" role="status" title="取引先を登録しました。新しい取引先は「未承認」の状態で始まります。" />
            <HStack hAlign="start">
              <Button type="button" variant="secondary" label="取引先リストで確認" onClick={() => onSaved(result.partnerId)} />
            </HStack>
          </VStack>}
        </VStack>
      </form>
    </Card>
  </section>
}
