import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Card } from '@astryxdesign/core/Card'
import { VStack } from '@astryxdesign/core/VStack'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge'
import { Button } from '@astryxdesign/core/Button'
import { TextInput, type TextInputType } from '@astryxdesign/core/TextInput'
import { Selector } from '@astryxdesign/core/Selector'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { Banner } from '@astryxdesign/core/Banner'
import { Spinner } from '@astryxdesign/core/Spinner'
import { Divider } from '@astryxdesign/core/Divider'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { BusinessCardReviewReadError, type BusinessCardReviewItem, type BusinessCardReviewReadApi } from './businessCardReview'
import type { BusinessCardOcrFields } from './businessCardOcrResult'
import type { BusinessCardReviewConfirmationResult, BusinessCardReviewConfirmationApi } from './businessCardReviewConfirmation'
import type { BusinessCardFormalRegistrationApi, BusinessCardFormalRegistrationResult } from './businessCardFormalRegistration'
import {usePartnerRegistrationAccess} from './dataverseRecordAccess'
import {PermissionNotice} from './screens/shared/PermissionNotice'
import { dataverseBusinessCardReviewApi } from './dataverseBusinessCardReviewApi'
import { dataverseBusinessCardReviewConfirmationApi } from './dataverseBusinessCardReviewConfirmationApi'
import { initialRegistrationChoice, type CardPartnerCandidate, type CardPartnerSearchApi } from './businessCardPartnerSearch'
import { dataverseCardPartnerSearchApi } from './dataverseCardPartnerSearchApi'
import { dataverseContactDuplicateCheckApi, dataversePartnerDuplicateCheckApi } from './dataversePartnerDuplicateCheckApi'
import {
  hasAnyPartnerDuplicate,
  PartnerDuplicateCheckError,
  type ContactDuplicateCandidate,
  type ContactDuplicateCheckApi,
  type PartnerDuplicateCheckApi,
  type PartnerDuplicateCheckResult,
} from './partnerDuplicateCheck'
import { ContactDuplicateWarningPanel, PartnerDuplicateWarningPanel } from './screens/registration/DuplicateWarningPanel'
import { BusinessCardDismissError, type BusinessCardReviewDismissApi } from './businessCardDismissal'
import { dataverseBusinessCardDismissApi } from './dataverseBusinessCardDismissApi'

export type BusinessCardRegistrationOwner = {id: string; name: string; email?: string}
export type BusinessCardRegistrationOwnerState = 'idle' | 'loading' | 'ready' | 'error'

type ReviewLoadState =
  | {status: 'loading'}
  | {status: 'ready'; item?: BusinessCardReviewItem}
  | {status: 'error'; message: string}

const fieldLabels: Record<keyof BusinessCardOcrFields, string> = {
  companyName: '会社名',
  fullName: '氏名',
  firstName: '名',
  lastName: '姓',
  department: '部署',
  jobTitle: '役職',
  email: 'メール',
  businessPhone: '代表電話',
  mobilePhone: '電話番号',
  fax: 'FAX',
  website: 'Webサイト',
  fullAddress: '住所',
  addressPostalCode: '郵便番号',
  addressCountry: '国',
  addressState: '都道府県',
  addressCity: '市区町村',
  addressStreet: '番地',
  addressPostOfficeBox: '私書箱',
}

/**
 * 確認画面に出す項目は、正式登録で取引先・担当者へ書き込む項目だけにする（2026-12-01 ミノ決定）。
 * FAX・Webサイト・姓名の分割などは登録先が無いので、読み取れても表示・編集しない。
 */
type RegistrationFieldGroup = {title: string; description: string; keys: (keyof BusinessCardOcrFields)[]}

const registrationFieldGroups: RegistrationFieldGroup[] = [
  {title: '取引先（会社）に登録', description: '新しい取引先として登録するときに使います。既存の取引先に担当者を追加するときは使いません。', keys: ['companyName', 'fullAddress', 'businessPhone']},
  {title: '担当者に登録', description: '電話番号が空のときは、代表電話を担当者の電話番号として登録します。', keys: ['fullName', 'department', 'jobTitle', 'email', 'mobilePhone']},
]

const fieldOrder: (keyof BusinessCardOcrFields)[] = registrationFieldGroups.flatMap(group => group.keys)

/** 住所が分かれて読み取られたときは、登録と同じ順でつなげて1つの住所として見せる。 */
function registrationFieldValue(fields: BusinessCardOcrFields | undefined, key: keyof BusinessCardOcrFields): string | undefined {
  if (!fields) return undefined
  if (key !== 'fullAddress' || fields.fullAddress?.trim()) return fields[key]
  const parts = [fields.addressCountry, fields.addressState, fields.addressCity, fields.addressStreet, fields.addressPostOfficeBox]
    .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
  if (!parts.length) return undefined
  const postal = fields.addressPostalCode?.trim()
  return `${postal ? `〒${postal} ` : ''}${parts.join('')}`
}

function fieldInputType(key: keyof BusinessCardOcrFields): TextInputType {
  if (key === 'email') return 'email'
  if (key === 'website') return 'url'
  if (key === 'businessPhone' || key === 'mobilePhone' || key === 'fax') return 'tel'
  return 'text'
}

function reviewStatusVariant(status: BusinessCardReviewItem['reviewStatus']): BadgeVariant {
  return status === '確認確定' ? 'success' : 'info'
}

function formatDate(value?: string): string {
  if (!value) return '未取得'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '未取得' : date.toLocaleString('ja-JP')
}

function OcrFields({title, fields}: {title: string; fields: BusinessCardOcrFields}) {
  return <VStack as="section" gap={3} aria-label={title}>
    <Heading level={3}>{title}</Heading>
    {registrationFieldGroups.map(group => (
      <Card key={group.title} variant="muted" padding={4} style={{minWidth: 0}}>
        <VStack gap={3}>
          <Heading level={4}>{group.title}</Heading>
          <dl className="detail-grid" style={{gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))'}}>
            {group.keys.map(key => {
              const value = registrationFieldValue(fields, key)
              return <div key={key} style={{minWidth: 0}}>
                <dt><Text type="supporting" color="secondary">{fieldLabels[key]}</Text></dt>
                <dd style={{overflowWrap: 'anywhere'}}>{value ? <Text>{value}</Text> : <Text type="supporting" color="secondary">読み取れませんでした</Text>}</dd>
              </div>
            })}
          </dl>
        </VStack>
      </Card>
    ))}
  </VStack>
}

/** 確認の上で登録しないと決めた名刺を、処理待ちから外す。取り消しにくいので2回押し（3秒で戻る）。 */
function DismissCardSection({onDismissCard, disabled}: {onDismissCard: () => Promise<void>; disabled: boolean}) {
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3000)
    return () => window.clearTimeout(timer)
  }, [armed])
  const press = async () => {
    if (busy) return
    if (!armed) { setArmed(true); return }
    setArmed(false)
    setBusy(true)
    setError('')
    try {
      await onDismissCard()
    } catch (caught) {
      setError(caught instanceof BusinessCardDismissError ? caught.message : '処理待ちから外せませんでした。')
      setBusy(false)
    }
  }
  return <VStack as="section" gap={2} aria-label="登録しない名刺">
    <Text type="supporting" color="secondary" as="p">登録しない名刺は、処理待ちから外せます。名刺の画像と読み取り結果は削除されません。</Text>
    <HStack hAlign="start">
      <Button
        type="button"
        variant={armed ? 'destructive' : 'secondary'}
        label={busy ? '外しています…' : armed ? 'もう一度押すと外します' : '登録せず処理待ちから外す'}
        isLoading={busy}
        isDisabled={disabled || busy}
        onClick={() => void press()}
      />
    </HStack>
    {error && <Banner status="error" role="alert" title={error}/>}
  </VStack>
}

type PartnerSearchStatus = 'idle' | 'loading' | 'ready' | 'error'

/** 既存の取引先から追加先を選ぶ欄。候補は利用者が見られる取引先だけ（検索はDataverseの権限で絞られる）。 */
export function ExistingPartnerPicker({query, candidates, selectedId, searching, searchFailed = false, locked, saving, canRegister = true, onQueryChange, onSearch, onSelect}: {query: string; candidates: CardPartnerCandidate[]; selectedId: string; searching: boolean; searchFailed?: boolean; locked: boolean; saving: boolean; canRegister?: boolean; onQueryChange: (value: string) => void; onSearch: () => void; onSelect: (id: string) => void}) {
  return <VStack gap={3} width="100%">
    <HStack gap={3} vAlign="end" wrap="wrap" width="100%">
      <div style={{flex: '1 1 220px', minWidth: 0}}>
        <TextInput
          label="取引先を検索"
          value={query}
          isDisabled={locked}
          onChange={onQueryChange}
          width="100%"
        />
      </div>
      <Button
        variant="secondary"
        type="button"
        label={searching ? '検索中…' : '検索'}
        isDisabled={(locked || !query.trim()) && !searching}
        isLoading={searching}
        onClick={onSearch}
      />
    </HStack>
    {searching && !candidates.length ? (
      <HStack gap={2} vAlign="center" role="status">
        <Spinner size="sm"/>
        <Text type="supporting" color="secondary">検索しています…</Text>
      </HStack>
    ) : candidates.length ? (
      <Card variant="muted" padding={3} style={{maxHeight: 220, overflowY: 'auto'}}>
        <RadioList
          label="既存の取引先候補"
          isLabelHidden
          htmlName="existing-partner"
          value={selectedId}
          onChange={onSelect}
          isDisabled={locked}
        >
          {candidates.map(candidate => (
            <RadioListItem
              key={candidate.id}
              value={candidate.id}
              label={candidate.name}
              description={candidate.mainOwnerName ? `主担当：${candidate.mainOwnerName}` : undefined}
            />
          ))}
        </RadioList>
      </Card>
    ) : searchFailed ? null : (
      <Text type="supporting" color="secondary" as="p">該当する取引先はありません。</Text>
    )}
    <HStack hAlign="start">
      <Button
        variant="primary"
        type="submit"
        label={saving ? '登録中…' : locked ? '登録済み' : '担当者を追加する'}
        isDisabled={(locked || !selectedId || !canRegister) && !saving}
        isLoading={saving}
      />
    </HStack>
  </VStack>
}

function FormalRegistrationForm({
  item,
  api,
  owners,
  ownersState,
  partnerSearchApi,
  currentUserId,
  partnerDuplicateCheckApi = dataversePartnerDuplicateCheckApi,
  contactDuplicateCheckApi = dataverseContactDuplicateCheckApi,
  onRegistered,
  onDismissCard,
}: {
  item: BusinessCardReviewItem
  api: BusinessCardFormalRegistrationApi
  owners: BusinessCardRegistrationOwner[]
  ownersState: BusinessCardRegistrationOwnerState
  partnerSearchApi?: CardPartnerSearchApi
  currentUserId?: string
  partnerDuplicateCheckApi?: PartnerDuplicateCheckApi
  contactDuplicateCheckApi?: ContactDuplicateCheckApi
  onRegistered?: () => void
  /** 名刺を処理待ちから外す。成功したら呼び出し元が画面を閉じる。 */
  onDismissCard?: () => Promise<void>
}) {
  const companyName = typeof item.correctedFields?.companyName === 'string' ? item.correctedFields.companyName : ''
  const partnerPhone = typeof item.correctedFields?.businessPhone === 'string' ? item.correctedFields.businessPhone : ''
  const contactFullName = typeof item.correctedFields?.fullName === 'string' ? item.correctedFields.fullName : ''
  const contactEmail = typeof item.correctedFields?.email === 'string' ? item.correctedFields.email : ''
  const searchOnOpen = Boolean(partnerSearchApi && companyName.trim())
  const [mainOwnerId, setMainOwnerId] = useState('')
  const [saving, setSaving] = useState(false)
  const [checkingDuplicates, setCheckingDuplicates] = useState(false)
  const [partnerDuplicateWarning, setPartnerDuplicateWarning] = useState<PartnerDuplicateCheckResult>()
  const [contactDuplicateWarning, setContactDuplicateWarning] = useState<ContactDuplicateCandidate[]>()
  const [result, setResult] = useState<BusinessCardFormalRegistrationResult | null>(null)
  const [dismissing, setDismissing] = useState(false)
  const [dismissError, setDismissError] = useState('')
  // 候補は検索し直している間も残し、検索の状態とは分けて持つ。
  const [searchStatus, setSearchStatus] = useState<PartnerSearchStatus>(searchOnOpen ? 'loading' : 'idle')
  const [candidates, setCandidates] = useState<CardPartnerCandidate[]>([])
  const [searchedOnOpen, setSearchedOnOpen] = useState(!searchOnOpen)
  const [query, setQuery] = useState(companyName)
  const [mode, setMode] = useState<'existing' | 'new'>('new')
  const [partnerId, setPartnerId] = useState('')
  const {access, message: accessMessage, retry: retryAccess} = usePartnerRegistrationAccess(currentUserId, mode === 'existing' ? partnerId : '', 'contact')
  const [manualSearch, setManualSearch] = useState(false)

  const runSearch = useCallback(async (text: string, onOpen: boolean) => {
    if (!partnerSearchApi) return
    setSearchStatus('loading')
    try {
      const found = await partnerSearchApi.search(text)
      setCandidates(found)
      setSearchStatus('ready')
      if (onOpen) {
        const choice = initialRegistrationChoice(found, companyName)
        setMode(choice.mode)
        setPartnerId(choice.partnerId)
      } else if (!found.some(candidate => candidate.id === partnerId)) {
        setPartnerId('')
      }
    } catch {
      setSearchStatus('error')
      if (onOpen) setMode('new')
    } finally {
      if (onOpen) setSearchedOnOpen(true)
    }
  }, [partnerSearchApi, companyName, partnerId])

  useEffect(() => {
    let cancelled = false
    if (!searchOnOpen) return
    void Promise.resolve().then(() => {
      if (!cancelled) void runSearch(companyName, true)
    })
    return () => { cancelled = true }
    // 画面を開いたときに1回だけ探す。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const executeFormalRegister = async (duplicateCheckLogId?: string) => {
    if (mode === 'existing' && access !== 'allowed') return
    const request = mode === 'existing'
      ? (partnerId ? {item, existingPartnerId: partnerId} : undefined)
      : (mainOwnerId ? {item, mainOwnerId, ...(duplicateCheckLogId ? {duplicateCheckLogId} : {})} : undefined)
    if (!request) return
    setSaving(true)
    setResult(null)
    try {
      const nextResult = await api.register(request)
      setPartnerDuplicateWarning(undefined)
      setContactDuplicateWarning(undefined)
      setResult(nextResult)
      if (nextResult.success) onRegistered?.()
    } catch (error) {
      setResult({success: false, kind: 'result-unknown', message: '登録できたか確認できませんでした。再読み込みして確認してください。', error})
    } finally {
      setSaving(false)
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || checkingDuplicates || result?.success) return
    if (mode === 'existing' && (!partnerId || access !== 'allowed')) return
    if (mode === 'new' && !mainOwnerId) return

    setCheckingDuplicates(true)
    setResult(null)
    setPartnerDuplicateWarning(undefined)
    setContactDuplicateWarning(undefined)
    try {
      if (mode === 'new') {
        const checked = await partnerDuplicateCheckApi.checkPartner({companyName, phone: partnerPhone})
        if (hasAnyPartnerDuplicate(checked)) {
          setPartnerDuplicateWarning(checked)
          return
        }
      } else {
        const matches = await contactDuplicateCheckApi.checkContact({partnerId, name: contactFullName, email: contactEmail})
        if (matches.length > 0) {
          setContactDuplicateWarning(matches)
          return
        }
      }
    } catch (error) {
      const message = error instanceof PartnerDuplicateCheckError
        ? error.message
        : '重複チェックを実行できませんでした。通信状況を確認してもう一度お試しください。'
      setResult({success: false, kind: 'operation-failed', message, error})
      return
    } finally {
      setCheckingDuplicates(false)
    }

    await executeFormalRegister()
  }

  // 重複と分かって登録をやめるときは、名刺を処理待ちから外す（残ると何度も確認を求められるため）。
  // 外す操作が無い画面では、従来どおり警告を閉じるだけ。
  const dismissCard = async () => {
    if (!onDismissCard || dismissing) return
    setDismissing(true)
    setDismissError('')
    try {
      await onDismissCard()
    } catch (error) {
      setDismissError(error instanceof BusinessCardDismissError ? error.message : '処理待ちから外せませんでした。')
      setDismissing(false)
    }
  }
  const discardActions = (closeWarning: () => void) => onDismissCard
    ? {busy: saving || dismissing, discardLabel: '登録せず処理待ちから外す', confirmDiscard: true, onDiscard: () => void dismissCard(), onBack: closeWarning}
    : {busy: saving, discardLabel: '登録をやめる', onDiscard: closeWarning}

  const locked = saving || checkingDuplicates || dismissing || result?.success === true
  const showChooser = searchedOnOpen && (candidates.length > 0 || manualSearch)
  return <VStack as="section" gap={3} aria-label="取引先・担当者として登録">
    <Heading level={3}>取引先・担当者として登録</Heading>
    {!searchedOnOpen && (
      <HStack gap={2} vAlign="center" role="status">
        <Spinner size="sm"/>
        <Text type="supporting" color="secondary">同じ会社の取引先を探しています…</Text>
      </HStack>
    )}
    {searchedOnOpen && searchStatus === 'error' && (
      <Banner
        status="error"
        role="alert"
        title="取引先を検索できませんでした。新しい取引先として登録するか、もう一度検索してください。"
      />
    )}
    {showChooser && (
      <RadioList
        label="登録先"
        isLabelHidden
        orientation="horizontal"
        htmlName="registration-destination"
        value={mode}
        onChange={next => { setMode(next === 'existing' ? 'existing' : 'new'); setPartnerDuplicateWarning(undefined); setContactDuplicateWarning(undefined) }}
        isDisabled={locked}
      >
        <RadioListItem value="existing" label="既存の取引先に担当者として追加"/>
        <RadioListItem value="new" label="新しい取引先として登録"/>
      </RadioList>
    )}
    {searchedOnOpen && partnerSearchApi && !showChooser && (
      <HStack gap={2} vAlign="center" wrap="wrap">
        {searchStatus === 'ready' && (
          <Text type="supporting" color="secondary">
            自分が閲覧できる取引先に同じ会社は見つかりませんでした。新しい取引先として登録します（閲覧できない取引先と完全に同じ会社名の場合は登録時に停止します）。
          </Text>
        )}
        <Button
          variant="ghost"
          size="sm"
          type="button"
          label="既存の取引先を名前で探す"
          isDisabled={locked}
          onClick={() => { setManualSearch(true); setMode('existing') }}
        />
      </HStack>
    )}
    {searchedOnOpen && mode === 'existing' && (
      <form onSubmit={submit}>
        {partnerId && <PermissionNotice message={accessMessage} onRetry={access !== 'checking' && access !== 'allowed' ? retryAccess : undefined}/>}
        <ExistingPartnerPicker
          query={query}
          candidates={candidates}
          selectedId={partnerId}
          searching={searchStatus === 'loading'}
          searchFailed={searchStatus === 'error'}
          locked={locked}
          saving={saving}
          canRegister={access === 'allowed'}
          onQueryChange={setQuery}
          onSearch={() => { setManualSearch(true); void runSearch(query, false) }}
          onSelect={setPartnerId}
        />
      </form>
    )}
    {searchedOnOpen && mode === 'new' && (
      <VStack gap={3}>
        <Text type="supporting" color="secondary" as="p">取引先は「未承認」、担当者は「在籍」で登録します。</Text>
        {ownersState === 'loading' && (
          <HStack gap={2} vAlign="center" role="status">
            <Spinner size="sm"/>
            <Text type="supporting" color="secondary">主担当の候補を読み込んでいます…</Text>
          </HStack>
        )}
        {ownersState === 'error' && (
          <Banner
            status="error"
            role="alert"
            title="主担当の候補を読み込めませんでした。再読み込みしてください。"
          />
        )}
        {ownersState === 'ready' && (
          <form onSubmit={submit}>
            <HStack gap={3} vAlign="end" wrap="wrap">
              <div style={{flex: '1 1 240px', minWidth: 0}}>
                <Selector
                  label="主担当"
                  isRequired
                  presentation="adaptive"
                  placeholder="主担当を選択"
                  hasSearch
                  searchPlaceholder="氏名・メールアドレスで検索"
                  options={owners.map(owner => ({
                    value: owner.id,
                    label: owner.email ? `${owner.name}（${owner.email}）` : owner.name,
                  }))}
                  value={mainOwnerId || undefined}
                  isDisabled={locked}
                  onChange={setMainOwnerId}
                  width="100%"
                />
              </div>
              <Button
                variant="primary"
                type="submit"
                label={saving ? '登録中…' : locked ? '登録済み' : '登録する'}
                isDisabled={(locked || !mainOwnerId) && !saving}
                isLoading={saving}
              />
            </HStack>
          </form>
        )}
      </VStack>
    )}
    {partnerDuplicateWarning && !result?.success && (
      <PartnerDuplicateWarningPanel
        result={partnerDuplicateWarning}
        companyName={companyName}
        {...discardActions(() => setPartnerDuplicateWarning(undefined))}
        proceedLabel="別の会社としてこのまま登録"
        onProceed={() => void executeFormalRegister(partnerDuplicateWarning.checkLogId || undefined)}
      />
    )}
    {contactDuplicateWarning && !result?.success && (
      <ContactDuplicateWarningPanel
        candidates={contactDuplicateWarning}
        {...discardActions(() => setContactDuplicateWarning(undefined))}
        proceedLabel="別の担当者としてこのまま登録"
        onProceed={() => void executeFormalRegister()}
      />
    )}
    {dismissError && <Banner status="error" role="alert" title={dismissError}/>}
    {result && (
      <Banner
        status={result.success ? 'success' : 'error'}
        role={result.success ? 'status' : 'alert'}
        title={result.success ? (result.addedToExistingPartner ? '選んだ取引先に担当者を追加しました。' : '取引先・担当者を登録しました。') : result.message}
      />
    )}
  </VStack>
}

function ReviewConfirmationForm({item, onConfirm, formalRegistrationApi, partnerSearchApi, currentUserId, registrationOwners = [], registrationOwnerState = 'idle', onRegistered, onDismissCard}: {item: BusinessCardReviewItem; onConfirm?: (fields: BusinessCardOcrFields) => Promise<BusinessCardReviewConfirmationResult>; formalRegistrationApi?: BusinessCardFormalRegistrationApi; partnerSearchApi?: CardPartnerSearchApi; currentUserId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; onRegistered?: () => void; onDismissCard?: () => Promise<void>}) {
  const [registered, setRegistered] = useState(false)
  const [fields, setFields] = useState<BusinessCardOcrFields>(() => {
    const initialFields = Object.fromEntries(fieldOrder.map(key => [key, registrationFieldValue(item.correctedFields, key) ?? registrationFieldValue(item.ocrFields, key) ?? ''])) as BusinessCardOcrFields
    const name = initialFields.fullName
    // OCRフローが確認欄へ転記した氏名も、初回に開くときだけ整える。
    if (item.reviewStatus === '確認編集中' && name && name === item.ocrFields.fullName
      && /^[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana} \u3000]+$/u.test(name)) {
      initialFields.fullName = name.replace(/ /g, '')
    }
    return initialFields
  })
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<BusinessCardReviewConfirmationResult | null>(null)
  const [confirmed, setConfirmed] = useState(item.reviewStatus === '確認確定')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || confirmed || !onConfirm) return
    setSaving(true)
    try {
      const nextResult = await onConfirm(fields)
      setResult(nextResult)
      if (nextResult.success) setConfirmed(true)
    } catch (error) {
      setResult({success: false, kind: 'result-unknown', message: '保存できたか確認できませんでした。再読み込みして確認してください。', error})
    } finally {
      setSaving(false)
    }
  }
  return <>
    <Divider/>
    <form aria-label="名刺の内容を確定" onSubmit={submit}>
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={3}>内容を確認して確定</Heading>
          <Text type="supporting" color="secondary" as="p">読み取り結果を確認し、必要なら修正して確定してください。</Text>
        </VStack>
        {registrationFieldGroups.map(group => (
          <div key={group.title} role="group" aria-labelledby={`card-field-group-${group.keys[0]}`} style={{minWidth: 0}}>
            <Card variant="muted" padding={4} style={{minWidth: 0}}>
              <VStack gap={3}>
                <VStack gap={1}>
                  <Heading level={4} id={`card-field-group-${group.keys[0]}`}>{group.title}</Heading>
                  <Text type="supporting" color="secondary" as="p">{group.description}</Text>
                </VStack>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16}}>
                  {group.keys.map((key, index) => (
                    <div key={key} style={{minWidth: 0, gridColumn: index === 0 ? '1 / -1' : undefined}}>
                      <TextInput
                        label={fieldLabels[key]}
                        type={fieldInputType(key)}
                        isRequired={key === 'companyName' || key === 'fullName'}
                        value={fields[key] ?? ''}
                        isDisabled={saving || confirmed}
                        onChange={value => setFields(current => ({...current, [key]: value}))}
                        width="100%"
                      />
                    </div>
                  ))}
                </div>
              </VStack>
            </Card>
          </div>
        ))}
        <HStack hAlign="start">
          <Button
            variant="primary"
            type="submit"
            label={confirmed ? '確定済み' : saving ? '保存中…' : '確定する'}
            isDisabled={(confirmed || !onConfirm) && !saving}
            isLoading={saving}
          />
        </HStack>
        {result && (
          <Banner
            status={result.success ? 'success' : 'error'}
            role={result.success ? 'status' : 'alert'}
            title={result.success ? '確定しました。続けて取引先・担当者として登録できます。' : result.message}
          />
        )}
      </VStack>
    </form>
    {formalRegistrationApi && confirmed && (
      <>
        <Divider/>
        <FormalRegistrationForm
          item={{...item, reviewStatus: '確認確定', correctedFields: fields}}
          api={formalRegistrationApi}
          owners={registrationOwners}
          ownersState={registrationOwnerState}
          partnerSearchApi={partnerSearchApi}
          currentUserId={currentUserId}
          onRegistered={() => { setRegistered(true); onRegistered?.() }}
          onDismissCard={onDismissCard}
        />
      </>
    )}
    {onDismissCard && !registered && (
      <>
        <Divider/>
        <DismissCardSection onDismissCard={onDismissCard} disabled={saving}/>
      </>
    )}
  </>
}

export function BusinessCardReviewContent({state, onRetry, onClose, onConfirm, formalRegistrationApi, partnerSearchApi, currentUserId, registrationOwners, registrationOwnerState, onRegistered, onDismissCard}: {state: ReviewLoadState; onRetry: () => void; onClose: () => void; onConfirm?: (fields: BusinessCardOcrFields) => Promise<BusinessCardReviewConfirmationResult>; formalRegistrationApi?: BusinessCardFormalRegistrationApi; partnerSearchApi?: CardPartnerSearchApi; currentUserId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; onRegistered?: () => void; onDismissCard?: () => Promise<void>}) {
  return <section aria-label="名刺の内容">
    <Card variant="transparent" padding={6}>
      <VStack gap={5}>
        <HStack hAlign="between" vAlign="center" gap={3}>
          <Heading level={2}>名刺の内容を確認</Heading>
          <Button variant="secondary" size="sm" label="閉じる" onClick={onClose}/>
        </HStack>
        <Divider/>
        {state.status === 'loading' && (
          <HStack gap={3} vAlign="center" paddingBlock={4} role="status">
            <Spinner size="sm"/>
            <Text color="secondary">読み込み中…</Text>
          </HStack>
        )}
        {state.status === 'error' && (
          <VStack gap={3}>
            <Banner status="error" role="alert" title={state.message}/>
            <HStack hAlign="start">
              <Button variant="secondary" label="再読み込み" onClick={onRetry}/>
            </HStack>
          </VStack>
        )}
        {state.status === 'ready' && !state.item && (
          <EmptyState title="読み取り結果はまだありません。" isCompact/>
        )}
        {state.status === 'ready' && state.item && (
          <VStack gap={5}>
            <Card variant="muted" padding={4}>
              <dl className="detail-grid" style={{gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))'}}>
                <div style={{minWidth: 0}}>
                  <dt><Text type="supporting" color="secondary">状態</Text></dt>
                  <dd><Badge variant={reviewStatusVariant(state.item.reviewStatus)} label={state.item.reviewStatus}/></dd>
                </div>
                <div style={{minWidth: 0}}>
                  <dt><Text type="supporting" color="secondary">確認日時</Text></dt>
                  <dd><Text>{formatDate(state.item.reviewedAt)}</Text></dd>
                </div>
              </dl>
            </Card>
            <OcrFields title="読み取り結果" fields={state.item.ocrFields}/>
            {state.item.correctedFields && !(onConfirm || formalRegistrationApi) && (
              <>
                <Divider/>
                <OcrFields title="確定した内容" fields={state.item.correctedFields}/>
              </>
            )}
            {onConfirm || formalRegistrationApi ? (
              <ReviewConfirmationForm
                key={`${state.item.reviewId}-${state.item.reviewStatus}`}
                item={state.item}
                onConfirm={onConfirm}
                formalRegistrationApi={formalRegistrationApi}
                partnerSearchApi={partnerSearchApi}
                currentUserId={currentUserId}
                registrationOwners={registrationOwners}
                registrationOwnerState={registrationOwnerState}
                onRegistered={onRegistered}
                onDismissCard={onDismissCard}
              />
            ) : null}
          </VStack>
        )}
      </VStack>
    </Card>
  </section>
}

export function DataverseBusinessCardReview({captureId, api = dataverseBusinessCardReviewApi, confirmationApi = dataverseBusinessCardReviewConfirmationApi, formalRegistrationApi, partnerSearchApi = dataverseCardPartnerSearchApi, currentUserId, registrationOwners = [], registrationOwnerState = 'idle', dismissApi = dataverseBusinessCardDismissApi, onRegistered, onDismissed, onClose}: {captureId: string; api?: BusinessCardReviewReadApi; confirmationApi?: BusinessCardReviewConfirmationApi; formalRegistrationApi?: BusinessCardFormalRegistrationApi; partnerSearchApi?: CardPartnerSearchApi; currentUserId?: string; registrationOwners?: BusinessCardRegistrationOwner[]; registrationOwnerState?: BusinessCardRegistrationOwnerState; dismissApi?: BusinessCardReviewDismissApi; onRegistered?: () => void; /** 指定すると、重複で登録をやめたときに名刺を処理待ちから外せる。 */ onDismissed?: () => void; onClose: () => void}) {
  const [retrySequence, setRetrySequence] = useState(0)
  const [state, setState] = useState<ReviewLoadState>({status: 'loading'})

  useEffect(() => {
    let cancelled = false
    void api.getReviewForCapture(captureId)
      .then(item => { if (!cancelled) setState({status: 'ready', item}) })
      .catch(error => {
        if (cancelled) return
        const message = error instanceof BusinessCardReviewReadError && error.code === 'invalid-response'
          ? '名刺の内容を読み込めませんでした。'
          : '名刺の内容を読み込めませんでした。'
        setState({status: 'error', message})
      })
    return () => { cancelled = true }
  }, [api, captureId, retrySequence])

  const retry = () => {
    setState({status: 'loading'})
    setRetrySequence(sequence => sequence + 1)
  }
  const confirm = async (fields: BusinessCardOcrFields): Promise<BusinessCardReviewConfirmationResult> => {
    const current = await api.getReviewForCapture(captureId)
    if (!current) return {success: false, kind: 'blocked', message: '確認版が見つからないため、保存しません。'}
    return confirmationApi.confirm({item: current, correctedFields: fields})
  }
  const dismissCard = onDismissed
    ? async () => { await dismissApi.dismissFromReview(captureId); onDismissed() }
    : undefined
  return <BusinessCardReviewContent state={state} onRetry={retry} onClose={onClose} onConfirm={confirmationApi ? confirm : undefined} formalRegistrationApi={formalRegistrationApi} partnerSearchApi={partnerSearchApi} currentUserId={currentUserId} registrationOwners={registrationOwners} registrationOwnerState={registrationOwnerState} onRegistered={onRegistered} onDismissCard={dismissCard}/>
}
