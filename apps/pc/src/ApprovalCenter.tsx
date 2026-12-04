import { useId, useState, type FormEvent } from 'react'
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Divider } from '@astryxdesign/core/Divider'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Field } from '@astryxdesign/core/Field'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Selector } from '@astryxdesign/core/Selector'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Text } from '@astryxdesign/core/Text'
import { TextArea } from '@astryxdesign/core/TextArea'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VStack } from '@astryxdesign/core/VStack'
import { Inbox } from 'lucide-react'
import { approvalCancellationAction, isApprovalRequester, type ApprovalActor } from './approvalActor'
import type { ApprovalInboxItem, ApprovalReadLoadState } from './approvalReadModel'
import { approvalRequestTypeLabels, approvalWaitingTime, changeAttributeLabel, choiceLabels, dateAttributes, filterLabels, formatApprovalDate, formatChangeValue, parseChangeSet, saveResubmissionDraft, sortApprovalItems, statusGroup, statusReasonLabel, writeErrorMessage, type ApprovalFilter, type ChangeValue, type ParsedChangeSet } from './approvalPresentation'
import { LoadError, Loading } from './screens/shared/components'
import type { StandardApprovalWriteApi } from './standardApprovalTransitionApi'
import { RefreshButton, SearchField } from './TableControls'
import { PersonName } from './screens/shared/PersonName'
import { PermissionNotice } from './screens/shared/PermissionNotice'
import { contractDateOrderProblem } from './contractChange'
import { useRecordWritePermission } from './dataverseRecordAccess'

type ApprovalUser = {id: string; name: string}

function userNameMap(users: ApprovalUser[]): Record<string, string> {
  return Object.fromEntries(users.map(user => [user.id.toLowerCase(), user.name]))
}

function approvalStatusVariant(status: string): BadgeVariant {
  if (status === '承認済み' || status === '反映済み') return 'success'
  if (status === '却下' || status === '取消' || status === '反映失敗') return 'error'
  if (status === '提出中' || status === '反映待ち') return 'info'
  return 'warning'
}

function ChangeSummary({changeSet, users = []}: {changeSet: ParsedChangeSet; users?: ApprovalUser[]}) {
  const names = userNameMap(users)
  return <dl className="detail-grid approval-change-summary">{changeSet.changes.map(change => <div key={change.attribute}><dt>{changeAttributeLabel(changeSet.target.entity, change.attribute)}</dt><dd>{formatChangeValue(change.attribute, change.value, names)}</dd></div>)}</dl>
}

function ResubmitForm({item, changeSet, api, users = [], onCancel, onDone}: {item: ApprovalInboxItem; changeSet: ParsedChangeSet; api: StandardApprovalWriteApi; users?: ApprovalUser[]; onCancel: () => void; onDone: (message: string) => void}) {
  const idPrefix = useId()
  const [values, setValues] = useState<Record<string, ChangeValue>>(() => Object.fromEntries(changeSet.changes.map(change => [change.attribute, change.value])))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const set = (attribute: string, value: ChangeValue) => setValues(current => ({...current, [attribute]: value}))

  const draftOnly = item.request.status === '下書き'
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const changes = changeSet.changes.map(change => {
      const value = values[change.attribute]
      if (typeof value === 'string') {
        const trimmed = value.trim()
        if (dateAttributes.has(change.attribute)) return {attribute: change.attribute, value: trimmed ? `${trimmed.slice(0, 10)}T00:00:00.000Z` : null}
        return {attribute: change.attribute, value: trimmed || null}
      }
      return {attribute: change.attribute, value}
    })
    if (changes.some(change => change.attribute === 'pl_name' && !change.value)) {
      setError(`${changeAttributeLabel(changeSet.target.entity, 'pl_name')}を入力してください。`)
      return
    }
    if (changeSet.target.entity === 'pl_contract') {
      const dateOf = (attribute: string) => changes.find(change => change.attribute === attribute)?.value as string | null | undefined
      const orderProblem = contractDateOrderProblem({endDate: dateOf('pl_enddate'), noticeDate: dateOf('pl_noticedate'), decisionDate: dateOf('pl_decisiondate')})
      if (orderProblem) { setError(orderProblem); return }
    }
    setSaving(true)
    setError('')
    const changeSetJson = JSON.stringify({...changeSet, changes})
    try {
      await saveResubmissionDraft(api, item, changeSetJson)
    } catch (caught) {
      setError(writeErrorMessage(caught, '修正内容を保存できませんでした。もう一度お試しください。'))
      setSaving(false)
      return
    }
    if (draftOnly) {
      onDone('下書きを更新しました。')
      return
    }
    try {
      await api.submit({requestId: item.request.id})
      onDone('修正して再提出しました。')
    } catch {
      onDone('修正内容を保存しましたが、提出できませんでした。「提出する」から提出してください。')
    }
  }

  return <Card variant="muted" padding={4}>
    <form className="approval-resubmit-form" onSubmit={event => void submit(event)}>
      <VStack gap={4}>
        <Heading level={4}>{draftOnly ? '下書きを編集' : '内容を修正して再提出'}</Heading>
        <VStack gap={3}>
          {changeSet.changes.map(change => {
            const label = changeAttributeLabel(changeSet.target.entity, change.attribute)
            const value = values[change.attribute]
            // 主担当は利用者の一覧から選び直す（2026-09-29）。
            if (change.attribute === 'pl_mainownerlookup') {
              return <Selector
                key={change.attribute}
                label={label}
                isRequired
                isDisabled={saving}
                presentation="adaptive"
                width="100%"
                placeholder="新しい主担当を選択"
                hasSearch
                searchPlaceholder="氏名で検索"
                options={users.map(user => ({value: user.id.toLowerCase(), label: user.name}))}
                value={typeof value === 'string' && value ? value.toLowerCase() : undefined}
                onChange={next => set(change.attribute, next)}
              />
            }
            if (choiceLabels[change.attribute]) {
              return <Selector
                key={change.attribute}
                label={label}
                isDisabled={saving}
                presentation="adaptive"
                width="100%"
                options={Object.entries(choiceLabels[change.attribute]).map(([code, text]) => ({value: code, label: text}))}
                value={typeof value === 'number' ? String(value) : undefined}
                onChange={next => set(change.attribute, Number(next))}
              />
            }
            if (typeof change.value === 'boolean') {
              return <CheckboxInput
                key={change.attribute}
                label={label}
                value={value === true}
                onChange={checked => set(change.attribute, checked)}
                isDisabled={saving}
              />
            }
            if (dateAttributes.has(change.attribute)) {
              const inputId = `${idPrefix}-${change.attribute}`
              return <Field key={change.attribute} label={label} inputID={inputId} isDisabled={saving} width="100%">
                <input id={inputId} type="date" disabled={saving} value={typeof value === 'string' ? value.slice(0, 10) : ''} onChange={event => set(change.attribute, event.target.value)}/>
              </Field>
            }
            return <TextInput
              key={change.attribute}
              label={label}
              isRequired={change.attribute === 'pl_name'}
              isDisabled={saving}
              width="100%"
              value={typeof value === 'string' ? value : ''}
              onChange={next => set(change.attribute, next.slice(0, 200))}
            />
          })}
        </VStack>
        {error && <Banner status="error" role="alert" title={error}/>}
        <HStack gap={2} hAlign="end" wrap="wrap">
          <Button type="button" variant="secondary" label="キャンセル" onClick={onCancel} isDisabled={saving}/>
          <Button type="submit" variant="primary" label={saving ? '保存中…' : draftOnly ? '下書きを更新' : '再提出する'} isLoading={saving} isDisabled={saving}/>
        </HStack>
      </VStack>
    </form>
  </Card>
}

const cancellationLabels = {
  withdraw: {open: '取り下げる', confirm: '申請を取り下げる', busy: '取下げ中…', reason: '取り下げの理由（任意）', done: '申請を取り下げました。同じ対象について新しく申請できます。'},
  'administrator-withdraw': {open: '取り消す', confirm: '申請を取り消す', busy: '取消中…', reason: '取消の理由', done: '申請を取り消しました。'},
  'administrator-cancel': {open: '取り消す', confirm: '承認申請を取り消す', busy: '取消中…', reason: '取消の理由', done: '承認申請を取り消しました。承認者に届いた承認依頼は残りますが、応答しても反映されません。'},
} as const

export function ApprovalRequestCard({item, api, actor, users = [], onChanged, onRestart, onApprovers, onReviewSharing}: {item: ApprovalInboxItem; api?: StandardApprovalWriteApi; actor?: ApprovalActor; users?: ApprovalUser[]; onChanged?: (message: string) => void; onRestart?: (item: ApprovalInboxItem) => void; onApprovers?: () => void; onReviewSharing?: (partnerId: string) => void}) {
  const {request, latestSubmission, draftSubmission} = item
  const changeSet = parseChangeSet((draftSubmission ?? latestSubmission)?.changeSetJson)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resubmitting, setResubmitting] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')
  const ownRequest = isApprovalRequester(request, actor)
  const canWorkOnDraft = Boolean(api && ownRequest && (request.status === '下書き' || request.status === '差戻し'))
  const canStartOver = Boolean(ownRequest && request.partnerId && onRestart && ['取消', '反映失敗', '却下'].includes(request.status))
  const actionTargetId = request.contractId ?? request.partnerId
  const {access: targetAccess, retry: retryTargetAccess} = useRecordWritePermission(
    actor?.systemUserId, request.contractId ? 'pl_contract' : 'pl_partner', (canWorkOnDraft || canStartOver) ? actionTargetId ?? '' : '',
  )
  const canSubmitDraft = Boolean(api && ownRequest && targetAccess === 'write' && (request.status === '下書き' || request.status === '差戻し') && draftSubmission)
  const canResubmit = Boolean(api && ownRequest && targetAccess === 'write' && request.status === '差戻し' && changeSet)
  const canEditDraft = Boolean(api && ownRequest && targetAccess === 'write' && request.status === '下書き' && draftSubmission && changeSet)
  const canRestart = canStartOver && targetAccess === 'write'
  const waitingTime = approvalWaitingTime(item)
  const canReviewSharing = ownRequest && request.status === '反映済み' && request.requestType === 'partner.main-owner' && request.partnerId && onReviewSharing
  const cancellation = api?.cancel ? approvalCancellationAction(request, actor) : undefined
  const labels = cancellation ? cancellationLabels[cancellation.kind] : undefined
  const reasonMissing = Boolean(cancellation?.reasonRequired && !reason.trim())

  const submitDraft = async () => {
    if (!api || !canSubmitDraft || busy) return
    setBusy(true)
    setError('')
    try {
      await api.submit({requestId: request.id})
      onChanged?.('提出しました。承認者に通知されます。')
    } catch (caught) {
      setError(writeErrorMessage(caught, '提出できませんでした。もう一度お試しください。'))
      setBusy(false)
    }
  }

  const cancel = async () => {
    if (!api?.cancel || !labels || busy || reasonMissing) return
    setBusy(true)
    setError('')
    try {
      await api.cancel({requestId: request.id, reason})
      onChanged?.(labels.done)
    } catch (caught) {
      setError(writeErrorMessage(caught, '取り消せませんでした。申請の状態を確認してください。'))
      setBusy(false)
    }
  }

  return <article className="approval-card">
    <VStack gap={3}>
      <HStack gap={3} hAlign="between" vAlign="start" wrap="wrap">
        <VStack gap={1} maxWidth="100%" style={{minWidth: 0, flex: '1 1 220px'}}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Badge variant={approvalStatusVariant(request.status)} label={request.status}/>
          </HStack>
          <Heading level={3} wordBreak="break-word">{request.name}</Heading>
          <Text type="supporting" color="secondary" wordBreak="break-word">{approvalRequestTypeLabels[request.requestType] ?? request.requestType}{request.partnerName ? ` · ${request.partnerName}` : ''}</Text>
        </VStack>
        <HStack gap={2} vAlign="center" hAlign="end" wrap="wrap" className="approval-card-actions">
          {canSubmitDraft && !resubmitting && <Button variant="primary" size="sm" type="button" label={busy ? '提出中…' : '提出する'} isLoading={busy} isDisabled={busy} onClick={() => void submitDraft()}/>}
          {canEditDraft && !resubmitting && <Button variant="secondary" size="sm" type="button" label="下書きを編集" onClick={() => setResubmitting(true)}/>}
          {canResubmit && !resubmitting && <Button variant="primary" size="sm" type="button" label="修正して再提出" onClick={() => setResubmitting(true)}/>}
          {canRestart && <Button variant="secondary" size="sm" type="button" label="申請を作り直す" onClick={() => onRestart?.(item)}/>}
          {canReviewSharing && <Button variant="secondary" size="sm" type="button" label="引き継ぎの共有を確認" onClick={() => { if (request.partnerId) onReviewSharing(request.partnerId) }}/> }
          {labels && !cancelOpen && !resubmitting && <Button variant="secondary" size="sm" type="button" label={labels.open} onClick={() => setCancelOpen(true)}/>}
        </HStack>
      </HStack>
      {(canWorkOnDraft || canStartOver) && targetAccess !== 'write' && <PermissionNotice
        message={targetAccess === 'checking' ? '申請に必要な編集権限を確認しています…'
          : targetAccess === 'read-only' ? '変更申請には対象の編集権限が必要です。取引先の主担当に確認してください。'
            : '申請に必要な編集権限を確認できませんでした。'}
        onRetry={targetAccess === 'unknown' ? retryTargetAccess : undefined}/>}
      {waitingTime && <HStack gap={3} wrap="wrap" vAlign="center">
        <Text type="supporting" color="secondary">承認待ち {waitingTime.days}日 · 期限の目安 {waitingTime.deadline}</Text>
        {onApprovers && <Button type="button" variant="ghost" label="承認者を確認" className="approval-follow-up" onClick={onApprovers}/>}
      </HStack>}
      <HStack gap={4} wrap="wrap">
        <Text type="supporting" color="secondary">申請者：<PersonName userId={request.requestingUserId} name={request.requestingUserName}/></Text>
        <Text type="supporting" color="secondary">申請日時：{formatApprovalDate(request.requestedAt)}</Text>
        {latestSubmission?.versionNumber !== undefined && <Text type="supporting" color="secondary">提出：{latestSubmission.versionNumber}回目</Text>}
      </HStack>
      {changeSet && <>
        <Divider/>
        <Card variant="muted" padding={4}>
          <VStack gap={2}>
            <Text type="supporting" weight="semibold" color="secondary">{draftSubmission && request.status === '差戻し' ? '変更内容（修正後・未提出）' : '変更内容'}</Text>
            <ChangeSummary users={users} changeSet={changeSet}/>
          </VStack>
        </Card>
      </>}
      {resubmitting && targetAccess === 'write' && changeSet && api && <ResubmitForm item={item} changeSet={changeSet} api={api} users={users} onCancel={() => setResubmitting(false)} onDone={message => { setResubmitting(false); onChanged?.(message) }}/>}
      {cancelOpen && labels && <Card variant="muted" padding={4}>
        <VStack gap={3}>
          {cancellation?.kind === 'administrator-withdraw' && <Banner
            status="warning"
            title="他の利用者の作業中の申請を取り消します。申請者が不在などで継続できない場合にのみ実行してください。"
          />}
          <TextArea
            label={labels.reason}
            isRequired={Boolean(cancellation?.reasonRequired)}
            rows={3}
            htmlMaxLength={2000}
            width="100%"
            value={reason}
            onChange={setReason}
            isDisabled={busy}
            placeholder={cancellation?.kind === 'administrator-cancel' ? '例：承認者が休職中のため' : undefined}
          />
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button variant="secondary" type="button" label="閉じる" isDisabled={busy} onClick={() => setCancelOpen(false)}/>
            <Button variant="destructive" type="button" label={busy ? labels.busy : labels.confirm} isLoading={busy} isDisabled={reasonMissing || busy} onClick={() => void cancel()}/>
          </HStack>
        </VStack>
      </Card>}
      {error && <Banner status="error" role="alert" title={error}/>}
      {latestSubmission?.decisionComment && (request.status === '却下' || request.status === '差戻し') && <Card variant="muted" padding={4}>
        <VStack gap={1}>
          <Text type="supporting" weight="semibold">承認者のコメント</Text>
          <Text wordBreak="break-word" style={{whiteSpace: 'pre-wrap'}}>{latestSubmission.decisionComment}</Text>
        </VStack>
      </Card>}
      {request.cancellationReason && <Banner status={request.status === '反映失敗' ? 'error' : 'info'} title={`${statusReasonLabel(request.status)}：${request.cancellationReason}`}/>}
    </VStack>
  </article>
}

export function ApprovalCenterView({state, writeApi, actor, focusRequestId, users = [], onRefresh, onRestart, onApprovers, onReviewSharing}: {state: ApprovalReadLoadState; writeApi?: StandardApprovalWriteApi; actor?: ApprovalActor; focusRequestId?: string; users?: ApprovalUser[]; onRefresh: () => void; onRestart?: (item: ApprovalInboxItem) => void; onApprovers?: () => void; onReviewSharing?: (partnerId: string) => void}) {
  const [filter, setFilter] = useState<ApprovalFilter>('all')
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const needle = query.trim().toLocaleLowerCase('ja-JP')
  const items = (state.status === 'ready' ? sortApprovalItems(state.items) : [])
    .filter(item => !needle || [item.request.name, item.request.partnerName, item.request.requestingUserName, approvalRequestTypeLabels[item.request.requestType]].some(value => value?.toLocaleLowerCase('ja-JP').includes(needle)))
  const counts: Record<ApprovalFilter, number> = {
    action: items.filter(item => statusGroup(item.request.status) === 'action').length,
    pending: items.filter(item => statusGroup(item.request.status) === 'pending').length,
    done: items.filter(item => statusGroup(item.request.status) === 'done').length,
    all: items.length,
  }
  // 承認依頼のリンク（requestId）から開いたときは、その申請を一覧の上に出す。閲覧できるかはDataverseの権限のまま。
  const focused = state.status === 'ready' && focusRequestId ? state.items.find(item => item.request.id.toLowerCase() === focusRequestId.toLowerCase()) : undefined
  const listed = (filter === 'all' ? items : items.filter(item => statusGroup(item.request.status) === filter)).filter(item => item !== focused)
  const handleChanged = (next: string) => { setMessage(next); onRefresh() }

  return <section className="panel table-panel approval-list-panel" aria-label="承認申請">
      <div className="table-tools">
        <div><h2>承認申請 <span>{state.status === 'ready' ? listed.length + (focused ? 1 : 0) : '…'}</span></h2></div>
        <div className="table-filters">
          <SearchField label="承認申請を検索" placeholder="申請名・取引先・申請者で検索" value={query} onChange={setQuery}/>
          <RefreshButton onClick={onRefresh} disabled={state.status === 'loading'}/>
        </div>
      </div>
      {state.status === 'ready' && <VStack paddingInline={5}>
        <TabList value={filter} onChange={next => setFilter(next as ApprovalFilter)} hasDivider aria-label="申請の絞り込み">
          {(Object.keys(filterLabels) as ApprovalFilter[]).map(key => <Tab key={key} value={key} label={filterLabels[key]} endContent={<Badge variant="neutral" label={counts[key]}/>}/>)}
        </TabList>
      </VStack>}
      {message && <VStack paddingInline={5} paddingBlockStart={3}>
        <Banner status="success" role="status" title={message}/>
      </VStack>}
      {state.status === 'ready' && state.submissionSummaryUnavailable && <VStack paddingInline={5} paddingBlockStart={3}>
        <Banner status="warning" role="status" title="変更内容を読み込めなかったため、申請の一覧だけを表示しています。"/>
      </VStack>}
      {(state.status === 'idle' || state.status === 'loading') && <VStack paddingInline={5} paddingBlock={4}>
        <Loading label="読み込み中…"/>
      </VStack>}
      {state.status === 'error' && <VStack paddingInline={5} paddingBlock={4}>
        <LoadError message={state.message} onRetry={onRefresh}/>
      </VStack>}
      {state.status === 'ready' && focusRequestId && (focused
        ? <div className="approval-focus">
          <VStack gap={2} paddingBlockStart={3}>
            <Banner status="info" title="承認依頼のリンクから開いた申請"/>
            <ApprovalRequestCard item={focused} api={writeApi} actor={actor} users={users} onChanged={handleChanged} onRestart={onRestart} onApprovers={onApprovers} onReviewSharing={onReviewSharing}/>
          </VStack>
        </div>
        : <VStack paddingInline={5} paddingBlockStart={3}>
          <Banner status="warning" role="status" title="リンクの申請が見つかりませんでした。閲覧できる権限がないか、申請が無くなっている可能性があります。"/>
        </VStack>)}
      {state.status === 'ready' && <div className="approval-list">
        {listed.map(item => <ApprovalRequestCard key={item.request.id} item={item} api={writeApi} actor={actor} users={users} onChanged={handleChanged} onRestart={onRestart} onApprovers={onApprovers} onReviewSharing={onReviewSharing}/>)}
        {!listed.length && <EmptyState isCompact headingLevel={3} icon={<Inbox size={24} aria-hidden="true" strokeWidth={1.8}/>} title="該当する申請はありません。"/>}
        {filter === 'pending' && <Banner status="info" title="承認はTeams・Outlookの承認依頼から行います。"/>}
      </div>}
    </section>
}
