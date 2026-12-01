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
import {type ContactRegistrationParent} from '../../contactParentDirectory'
import {ContactRegistrationApiError, createContactRegistrationIdempotencyKey, type ContactLedgerRegistrationApi, type ContactStatusCode} from '../../contactRegistrationApi'
import {dataverseContactDuplicateCheckApi} from '../../dataversePartnerDuplicateCheckApi'
import type {ContactDuplicateCandidate, ContactDuplicateCheckApi} from '../../partnerDuplicateCheck'
import {ContactDuplicateWarningPanel} from './DuplicateWarningPanel'
import {usePartnerRegistrationAccess} from '../../dataverseRecordAccess'
import {PermissionNotice} from '../shared/PermissionNotice'

export type ContactRegistrationParentLoadState = 'idle' | 'loading' | 'ready' | 'error'

const contactStatusOptions = [
  {value: '100000000', label: '在籍'},
  {value: '100000001', label: '休職'},
  {value: '100000002', label: '退職'},
]

export function ContactRegistrationForm({
  api,
  duplicateCheckApi = dataverseContactDuplicateCheckApi,
  parents,
  parentsState,
  initialPartnerId,
  currentUserId,
  onCancel,
  onSaved,
}: {
  api: ContactLedgerRegistrationApi
  duplicateCheckApi?: ContactDuplicateCheckApi
  parents: ContactRegistrationParent[]
  parentsState: ContactRegistrationParentLoadState
  initialPartnerId?: string
  currentUserId?: string
  onCancel: () => void
  onSaved: (contactId: string) => void
}) {
  const [status, setStatus] = useState<'idle' | 'checking' | 'submitting' | 'success' | 'error'>('idle')
  const [error, setError] = useState<ContactRegistrationApiError>()
  const [result, setResult] = useState<{contactId: string; isReplay: boolean}>()
  const [duplicateWarning, setDuplicateWarning] = useState<ContactDuplicateCandidate[]>()
  // 取引先の画面の「担当者を追加」から開いたときは、その取引先を選んだ状態で始める。
  const [partnerId, setPartnerId] = useState(initialPartnerId ?? '')
  const {access, message: accessMessage, retry: retryAccess} = usePartnerRegistrationAccess(currentUserId, partnerId, 'contact')
  const [name, setName] = useState('')
  const [statusCode, setStatusCode] = useState('100000000')
  const [departmentRole, setDepartmentRole] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [idempotencyKey] = useState(() => createContactRegistrationIdempotencyKey())
  const parentOptions = parents.map(parent => ({value: parent.id, label: parent.name}))

  const executeRegister = async () => {
    if (access !== 'allowed') return
    setStatus('submitting')
    setError(undefined)
    try {
      const saved = await api.registerContact({
        partnerId,
        name,
        statusCode: Number(statusCode || 100000000) as ContactStatusCode,
        departmentRole,
        email,
        phone,
        idempotencyKey,
      })
      setDuplicateWarning(undefined)
      setResult(saved)
      setStatus('success')
    } catch (caught) {
      const nextError = caught instanceof ContactRegistrationApiError
        ? caught
        : new ContactRegistrationApiError('登録できませんでした。入力内容はそのままなので、もう一度お試しください。', 'unknown')
      setError(nextError)
      setStatus('error')
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'checking' || status === 'submitting' || status === 'success' || parentsState !== 'ready' || !parents.length) return
    if (!partnerId) {
      setError(new ContactRegistrationApiError('取引先を選択してください。', 'required'))
      setStatus('error')
      return
    }
    if (access !== 'allowed') return
    if (!name.trim()) {
      setError(new ContactRegistrationApiError('氏名を指定してください。', 'required'))
      setStatus('error')
      return
    }
    setStatus('checking')
    setError(undefined)
    setDuplicateWarning(undefined)
    try {
      const matches = await duplicateCheckApi.checkContact({partnerId, name, email})
      if (matches.length > 0) {
        setDuplicateWarning(matches)
        setStatus('idle')
        return
      }
    } catch {
      setError(new ContactRegistrationApiError('重複チェックを実行できませんでした。通信状況を確認してもう一度お試しください。', 'transport-error'))
      setStatus('error')
      return
    }
    await executeRegister()
  }

  const busy = status === 'checking' || status === 'submitting'
  const locked = busy || status === 'success'
  const parentMessage = parentsState === 'loading'
    ? '取引先を読み込んでいます…'
    : parentsState === 'error'
      ? '取引先を読み込めませんでした。ページを再読み込みしてください。'
      : !parents.length
        ? '選択できる取引先がありません。'
        : undefined

  return <section>
    <Card padding={6} maxWidth={760}>
      <form onSubmit={submit}>
        <VStack gap={5}>
          <Heading level={2}>担当者情報</Heading>
          <VStack gap={4}>
            <Selector
              label="取引先"
              htmlName="partnerId"
              width="100%"
              presentation="adaptive"
              options={parentOptions}
              value={partnerId || undefined}
              onChange={value => { setPartnerId(value); setDuplicateWarning(undefined) }}
              placeholder="取引先を選択"
              hasSearch
              searchPlaceholder="取引先名で検索"
              isRequired
              isLoading={parentsState === 'loading'}
              isDisabled={locked || parentsState !== 'ready'}
            />
            <Grid columns={{minWidth: 260, max: 2}} gap={4}>
              <TextInput
                label="氏名"
                htmlName="name"
                width="100%"
                value={name}
                onChange={value => { setName(value); setDuplicateWarning(undefined) }}
                placeholder="例：山田 太郎"
                isRequired
                isDisabled={locked}
              />
              <Selector
                label="在籍状態"
                htmlName="statusCode"
                width="100%"
                presentation="adaptive"
                options={contactStatusOptions}
                value={statusCode}
                onChange={setStatusCode}
                isRequired
                isDisabled={locked}
              />
              <TextInput
                label="部署・役職"
                htmlName="departmentRole"
                width="100%"
                value={departmentRole}
                onChange={setDepartmentRole}
                placeholder="例：営業部 部長"
                isDisabled={locked}
              />
              <TextInput
                label="メールアドレス"
                htmlName="email"
                type="email"
                width="100%"
                value={email}
                onChange={value => { setEmail(value); setDuplicateWarning(undefined) }}
                placeholder="例：name@example.com"
                isDisabled={locked}
              />
              <TextInput
                label="電話番号"
                htmlName="phone"
                type="tel"
                width="100%"
                value={phone}
                onChange={setPhone}
                placeholder="例：03-0000-0000"
                isDisabled={locked}
              />
            </Grid>
          </VStack>
          {parentMessage && (
            parentsState === 'error'
              ? <Banner status="error" role="alert" title={parentMessage} />
              : <Banner status="info" role="status" title={parentMessage} />
          )}
          {partnerId && <PermissionNotice message={accessMessage} onRetry={access === 'unknown' || access === 'denied' || access === 'missing-link' ? retryAccess : undefined}/>}
          {duplicateWarning && status !== 'success' && (
            <ContactDuplicateWarningPanel
              candidates={duplicateWarning}
              busy={status === 'submitting'}
              onDiscard={onCancel}
              onProceed={() => void executeRegister()}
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
                isDisabled={!busy && (status === 'success' || parentsState !== 'ready' || !parents.length || Boolean(partnerId && access !== 'allowed'))}
              />
            </HStack>
          )}
          {status === 'error' && error && <Banner status="error" role="alert" title={error.message} />}
          {status === 'success' && result && <VStack gap={3}>
            <Banner status="success" role="status" title="担当者を登録しました。" />
            <HStack hAlign="start">
              <Button type="button" variant="secondary" label="担当者リストで確認" onClick={() => onSaved(result.contactId)} />
            </HStack>
          </VStack>}
        </VStack>
      </form>
    </Card>
  </section>
}
