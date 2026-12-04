import {useState} from 'react'
import {WriteGate} from '../shared/WriteGate'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Tab, TabList} from '@astryxdesign/core/TabList'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {Archive, Search} from 'lucide-react'
import {
  type ArchiveContactItem,
  type ArchiveDirectoryLoadState,
  type ArchivePartnerItem,
  type DeletedContactItem,
} from '../../archiveDirectory'
import {ContactDeletionApiError, type ContactDeletionApi} from '../../contactDeletionApi'
import {dataverseContactDeletionApi} from '../../dataverseContactDeletionApi'
import {nameInitial} from '../../displayText'
import {ColumnHeader, FilterSummary, RefreshButton, SearchField} from '../../TableControls'
import {activeFilterCount, applyTableView, useTableView, type TableColumn} from '../../tableView'
import {LoadError, Loading} from '../shared/components'
import {ReopenPartnerPanel, type ReopenPartnerApis} from './ReopenPartnerPanel'
import {formatDirectoryDate} from '../shared/helpers'

const archivePartnerColumns: TableColumn<ArchivePartnerItem>[] = [
  {key: 'name', label: '取引先', sortValue: partner => partner.name},
  {key: 'owner', label: '主担当', sortValue: partner => partner.mainOwnerName, filterValue: partner => partner.mainOwnerName},
  {key: 'registered', label: '登録', sortValue: partner => partner.registeredAt, filterValue: partner => partner.registeredBy},
]

const archiveContactColumns: TableColumn<ArchiveContactItem>[] = [
  {key: 'name', label: '担当者', sortValue: contact => contact.name, filterValue: contact => contact.archiveReason},
  {key: 'partner', label: '取引先', sortValue: contact => contact.partnerName, filterValue: contact => contact.partnerName},
  {key: 'role', label: '部署・役職', sortValue: contact => contact.departmentRole},
  {key: 'registered', label: '登録日', sortValue: contact => contact.registeredAt},
]

const deletedContactColumns: TableColumn<DeletedContactItem>[] = [
  {key: 'name', label: '担当者', sortValue: contact => contact.name},
  {key: 'partner', label: '取引先', sortValue: contact => contact.partnerName, filterValue: contact => contact.partnerName},
  {key: 'reason', label: '削除理由', sortValue: contact => contact.deletedReason},
  {key: 'deleted', label: '削除日時・実行者', sortValue: contact => contact.deletedAt, filterValue: contact => contact.deletedByName},
]

function archiveMatches(query: string, values: (string | undefined)[]) {
  const needle = query.trim().toLocaleLowerCase('ja-JP')
  return !needle || values.some(value => value?.toLocaleLowerCase('ja-JP').includes(needle))
}

const contactWriteDenied = 'この担当者を編集できないため戻せません。この担当者を編集できる管理者か、環境のシステム管理者に依頼してください。'

export function LiveArchiveView({
  state,
  canRestoreDeleted = false,
  restoreApi = dataverseContactDeletionApi,
  reopenApis,
  onRestored = () => {},
  onPartnerReopened = () => {},
  openTradeRequests = [],
  initialReopenId,
  onOpenApproval,
  onShowPartner,
  initialTab = 'partners',
  onRefresh,
  currentUserId,
}: {
  /** 今の利用者。再開・在籍に戻す・復元のボタンを、対象を編集できる人にだけ出す。 */
  currentUserId?: string
  initialTab?: 'partners' | 'contacts' | 'deleted'
  state: ArchiveDirectoryLoadState
  /** システム管理者か。削除した担当者の復元と、退職した担当者を在籍に戻す操作を出す（実際の判定はサーバー）。 */
  canRestoreDeleted?: boolean
  restoreApi?: ContactDeletionApi
  /** 指定すると、終了した取引先に「取引を再開」を出す。 */
  reopenApis?: ReopenPartnerApis
  onRestored?: (contactId: string) => void
  onPartnerReopened?: (partnerId: string) => void
  openTradeRequests?: readonly {id: string; partnerId: string; status: string}[]
  initialReopenId?: string
  onOpenApproval?: (requestId?: string) => void
  /** 指定すると、終了した取引先の詳細を閲覧専用で開くボタンを出す（I-07）。 */
  onShowPartner?: (partnerId: string) => void
  onRefresh: () => void
}) {
  const [tab, setTab] = useState<'partners' | 'contacts' | 'deleted'>(initialTab)
  const [query, setQuery] = useState('')
  const [reopenTarget, setReopenTarget] = useState<{id: string; name: string} | undefined>()
  const [initialReopenDismissed, setInitialReopenDismissed] = useState(false)
  const [savedRequests, setSavedRequests] = useState<ReadonlyMap<string, {id: string; status: string}>>(new Map())
  // 再開した取引先は、読み直しの結果が届く前でもすぐ一覧から外す（直後の読み直しが古い内容を返したことがある、2026-11-29 実機）。
  const [reopenedIds, setReopenedIds] = useState<ReadonlySet<string>>(new Set())
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | undefined>()
  const [restoringId, setRestoringId] = useState<string | undefined>()
  const [restoreFeedback, setRestoreFeedback] = useState<{kind: 'error' | 'success'; text: string} | undefined>()
  const partnerTable = useTableView()
  const contactTable = useTableView()
  const deletedTable = useTableView()
  if (state.status === 'loading' || state.status === 'idle') return <Loading label="アーカイブを読み込んでいます…"/>
  if (state.status === 'error') return <LoadError message={state.message} onRetry={onRefresh}/>
  const activeTab = canRestoreDeleted || tab !== 'deleted' ? tab : 'partners'
  const initialTarget = initialReopenDismissed ? undefined : state.partners.find(partner => partner.id === initialReopenId && partner.state === 'Active')
  const openTarget = reopenTarget ?? initialTarget
  const closeReopen = () => { setReopenTarget(undefined); setInitialReopenDismissed(true) }
  // 取引を終了した取引先の退職者は、サーバーが在籍に戻すのを拒否するので、先に取引先の再開を案内する。
  const archivedPartnerIds = new Set(state.partners.map(partner => partner.id.toLowerCase()))
  const partners = state.partners
    .filter(partner => !reopenedIds.has(partner.id.toLowerCase()))
    .filter(partner => archiveMatches(query, [partner.name, partner.mainOwnerName, partner.registeredBy]))
  const contacts = state.contacts
    .filter(contact => !(contact.archiveReason === '取引終了' && reopenedIds.has(contact.partnerId.toLowerCase())))
    .filter(contact => archiveMatches(query, [contact.name, contact.partnerName, contact.departmentRole]))
  const deletedContacts = (state.deletedContacts ?? []).filter(contact => archiveMatches(query, [contact.name, contact.partnerName, contact.deletedReason, contact.deletedByName]))
  const listedPartners = applyTableView(partners, archivePartnerColumns, partnerTable.state)
  const listedContacts = applyTableView(contacts, archiveContactColumns, contactTable.state)
  const listedDeleted = applyTableView(deletedContacts, deletedContactColumns, deletedTable.state)
  const table = activeTab === 'partners' ? partnerTable : activeTab === 'contacts' ? contactTable : deletedTable
  const listedCount = activeTab === 'partners' ? listedPartners.length : activeTab === 'contacts' ? listedContacts.length : listedDeleted.length
  const searchedCount = activeTab === 'partners' ? partners.length : activeTab === 'contacts' ? contacts.length : deletedContacts.length
  const filtering = activeFilterCount(table.state)

  const restoreContact = async (contact: DeletedContactItem) => {
    if (restoringId) return
    setRestoringId(contact.id)
    setRestoreFeedback(undefined)
    try {
      await restoreApi.restoreContact({contactId: contact.id})
      setConfirmRestoreId(undefined)
      const parentEnded = archivedPartnerIds.has(contact.partnerId.toLowerCase())
      setRestoreFeedback({
        kind: 'success',
        text: parentEnded
          ? `「${contact.name}」を復元しました。所属の取引先が取引終了のため、アーカイブの「退職・取引終了の担当者」に表示されます。`
          : `「${contact.name}」を在籍状態へ復元しました。`,
      })
      onRestored(contact.id)
    } catch (error) {
      setRestoreFeedback({
        kind: 'error',
        text: error instanceof ContactDeletionApiError ? error.message : '担当者を復元できませんでした。権限と接続を確認してもう一度お試しください。',
      })
    } finally {
      setRestoringId(undefined)
    }
  }

  const reinstateContact = async (contact: ArchiveContactItem) => {
    if (restoringId || contact.archiveReason !== '退職') return
    setRestoringId(contact.id)
    setRestoreFeedback(undefined)
    try {
      await restoreApi.reinstateContact({contactId: contact.id})
      setConfirmRestoreId(undefined)
      setRestoreFeedback({kind: 'success', text: `「${contact.name}」を在籍に戻しました。担当者リストに表示されます。`})
      onRestored(contact.id)
    } catch (error) {
      setRestoreFeedback({
        kind: 'error',
        text: error instanceof ContactDeletionApiError ? error.message : '在籍に戻せませんでした。権限と接続を確認してもう一度お試しください。',
      })
    } finally {
      setRestoringId(undefined)
    }
  }

  const handleReopened = (partnerId: string) => {
    const name = openTarget?.name ?? '取引先'
    closeReopen()
    setReopenedIds(current => new Set([...current, partnerId.toLowerCase()]))
    setRestoreFeedback({kind: 'success', text: `「${name}」の取引を再開しました。取引先リストに表示されます。`})
    onPartnerReopened(partnerId)
  }

  return <Card padding={0} elevation="low" className="table-panel live-directory-list archive-panel" role="region" aria-label="アーカイブ">
    <div className="table-tools">
      <div>
        <HStack gap={2} vAlign="center">
          <Heading level={2}>アーカイブ</Heading>
          <Badge label={listedCount} variant="neutral"/>
        </HStack>
        <FilterSummary count={listedCount} total={searchedCount} activeFilters={filtering} onClear={table.clearFilters}/>
      </div>
      <div className="table-filters">
        <SearchField label="アーカイブを検索" placeholder="名前・取引先・部署で検索" value={query} onChange={setQuery}/>
        <RefreshButton onClick={() => { setSavedRequests(new Map()); onRefresh() }}/>
      </div>
    </div>
    <VStack paddingInline={5}>
      <TabList hasDivider value={activeTab} onChange={value => { setTab(value as 'partners' | 'contacts' | 'deleted'); setConfirmRestoreId(undefined); setRestoreFeedback(undefined); closeReopen() }} aria-label="アーカイブの切替">
        <Tab value="partners" label="終了した取引先" endContent={<Badge label={partners.length} variant="neutral"/>}/>
        <Tab value="contacts" label="退職・取引終了の担当者" endContent={<Badge label={contacts.length} variant="neutral"/>}/>
        {canRestoreDeleted && <Tab value="deleted" label="削除した担当者" endContent={<Badge label={deletedContacts.length} variant="neutral"/>}/>}
      </TabList>
    </VStack>
    {state.partialWarning && <VStack paddingInline={5} paddingBlockStart={3}>
      <Banner status="warning" role="status" title={state.partialWarning}/>
    </VStack>}
    {restoreFeedback && <VStack paddingInline={5} paddingBlockStart={3}>
      <Banner
        status={restoreFeedback.kind === 'error' ? 'error' : 'success'}
        role={restoreFeedback.kind === 'error' ? 'alert' : 'status'}
        title={restoreFeedback.text}
      />
    </VStack>}
    {activeTab === 'partners' ? <>
      {openTarget && reopenApis && <VStack paddingInline={5} paddingBlockStart={3}>
        {/* 行のボタンでも承認申請のリンクからでも、同じ権限の確認を通す（2026-12-04 監査） */}
        <WriteGate userId={currentUserId} entity="pl_partner" recordId={openTarget.id} requireAppendTo deniedText="再開には、この取引先の編集権限が必要です。主担当に依頼してください。">
        <ReopenPartnerPanel
          key={openTarget.id}
          partnerId={openTarget.id}
          partnerName={openTarget.name}
          apis={reopenApis}
          onCancel={closeReopen}
          onReopened={handleReopened}
          onOpenApproval={onOpenApproval}
          onApprovalSaved={({requestId, submitted}) => setSavedRequests(current => new Map(current).set(openTarget.id.toLowerCase(), {id: requestId, status: submitted === undefined ? '提出結果を確認' : submitted ? '提出中' : '下書き'}))}
        />
        </WriteGate>
      </VStack>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {archivePartnerColumns.map(column => <ColumnHeader key={column.key} column={column} rows={partners} state={partnerTable.state} onSort={partnerTable.toggleSort} onFilter={partnerTable.setFilter}/>)}
              {(reopenApis || onShowPartner) && <th>操作</th>}
            </tr>
          </thead>
          <tbody>
            {listedPartners.map(partner => {
              const key = partner.id.toLowerCase()
              const request = openTradeRequests.find(request => request.partnerId.toLowerCase() === key) ?? savedRequests.get(key)
              return <tr key={partner.id}>
              <td><span className="company-link"><span className="company-symbol">{nameInitial(partner.name)}</span><span><b>{partner.name}</b><small>{partner.state === 'Inactive' ? '無効' : partner.tradingStatus}</small></span></span></td>
              <td>{partner.mainOwnerName ?? '—'}</td>
              <td>{partner.registeredBy ?? '—'}<small className="live-directory-date">{formatDirectoryDate(partner.registeredAt)}</small></td>
              {(reopenApis || onShowPartner) && <td>
                <HStack gap={2} wrap="wrap" vAlign="center">
                  {onShowPartner && <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    label="詳細を見る"
                    onClick={() => onShowPartner(partner.id)}
                  />}
                  {/* 無効（非アクティブ）の取引先は、承認の反映でも扱えないため再開の対象にしない。 */}
                  {reopenApis && partner.state === 'Active' && request && onOpenApproval && <>
                    <Badge label={request.status === '提出中' || request.status === '承認済み' || request.status === '反映待ち' ? '申請中' : request.status} variant="info"/>
                    <Button type="button" variant="secondary" size="sm" label="申請を開く" className="archive-approval-link" onClick={() => onOpenApproval(request.id)}/>
                  </>}
                  {reopenApis && partner.state === 'Active' && !request && <WriteGate userId={currentUserId} entity="pl_partner" recordId={partner.id} requireAppendTo deniedText="再開には、この取引先の編集権限が必要です。主担当に依頼してください。"><Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    label="取引を再開"
                    isDisabled={openTarget?.id === partner.id}
                    onClick={() => { setReopenTarget({id: partner.id, name: partner.name}); setRestoreFeedback(undefined) }}
                  /></WriteGate>}
                </HStack>
              </td>}
            </tr>})}
          </tbody>
        </table>
      </div>
      {!listedPartners.length && <EmptyState
        isCompact
        icon={query || filtering ? <Search size={24} strokeWidth={1.8} aria-hidden="true"/> : <Archive size={24} strokeWidth={1.8} aria-hidden="true"/>}
        title={query || filtering ? '該当する取引先がありません。' : '終了した取引先はありません。'}
      />}
    </> : activeTab === 'contacts' ? <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {archiveContactColumns.map(column => <ColumnHeader key={column.key} column={column} rows={contacts} state={contactTable.state} onSort={contactTable.toggleSort} onFilter={contactTable.setFilter}/>)}
              {canRestoreDeleted && <th>操作</th>}
            </tr>
          </thead>
          <tbody>
            {listedContacts.map(contact => {
              const busy = restoringId === contact.id
              const confirming = confirmRestoreId === contact.id
              return <tr key={contact.id}>
                <td><span className="contact-link"><span className="contact-avatar">{nameInitial(contact.name)}</span><span><b>{contact.name}</b><small>{contact.archiveReason === '取引終了' ? `取引終了（${contact.status}）` : '退職'}</small></span></span></td>
                <td>{contact.partnerName}</td>
                <td>{contact.departmentRole ?? '—'}</td>
                <td>{formatDirectoryDate(contact.registeredAt)}</td>
                {canRestoreDeleted && <td>
                  {/* 取引終了の担当者は、取引先を再開すれば戻るので操作を出さない。 */}
                  {contact.archiveReason === '退職' && archivedPartnerIds.has(contact.partnerId.toLowerCase()) && (
                    <Text type="supporting" color="secondary">取引先の取引を再開すると戻せます</Text>
                  )}
                  {contact.archiveReason === '退職' && !archivedPartnerIds.has(contact.partnerId.toLowerCase()) && (confirming ? <HStack gap={2} wrap="wrap">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      label={busy ? '戻しています…' : '在籍に戻すを確定'}
                      isLoading={busy}
                      isDisabled={Boolean(restoringId)}
                      onClick={() => void reinstateContact(contact)}
                    />
                    <Button type="button" variant="secondary" size="sm" label="やめる" isDisabled={busy} onClick={() => setConfirmRestoreId(undefined)}/>
                  </HStack> : <WriteGate userId={currentUserId} entity="pl_contact" recordId={contact.id} deniedText={contactWriteDenied}><Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    label="在籍に戻す"
                    isDisabled={Boolean(restoringId)}
                    onClick={() => { setConfirmRestoreId(contact.id); setRestoreFeedback(undefined) }}
                  /></WriteGate>)}
                </td>}
              </tr>
            })}
          </tbody>
        </table>
      </div>
      {!listedContacts.length && <EmptyState
        isCompact
        icon={query || filtering ? <Search size={24} strokeWidth={1.8} aria-hidden="true"/> : <Archive size={24} strokeWidth={1.8} aria-hidden="true"/>}
        title={query || filtering ? '該当する担当者がいません。' : '退職・取引終了の担当者はいません。'}
      />}
    </> : <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {deletedContactColumns.map(column => <ColumnHeader key={column.key} column={column} rows={deletedContacts} state={deletedTable.state} onSort={deletedTable.toggleSort} onFilter={deletedTable.setFilter}/>)}
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {listedDeleted.map(contact => {
              const busy = restoringId === contact.id
              const confirming = confirmRestoreId === contact.id
              return <tr key={contact.id}>
                <td><span className="contact-link"><span className="contact-avatar">{nameInitial(contact.name)}</span><span><b>{contact.name}</b></span></span></td>
                <td>{contact.partnerName}</td>
                <td style={{overflowWrap: 'anywhere'}}>{contact.deletedReason ?? '—'}</td>
                <td>{contact.deletedByName ?? '—'}<small className="live-directory-date">{formatDirectoryDate(contact.deletedAt)}</small></td>
                <td>
                  {confirming ? <HStack gap={2} wrap="wrap">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      label={busy ? '復元中…' : '復元を確定'}
                      isLoading={busy}
                      isDisabled={Boolean(restoringId)}
                      onClick={() => void restoreContact(contact)}
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      label="やめる"
                      isDisabled={busy}
                      onClick={() => setConfirmRestoreId(undefined)}
                    />
                  </HStack> : <WriteGate userId={currentUserId} entity="pl_contact" recordId={contact.id} deniedText={contactWriteDenied}><Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    label="復元する"
                    isDisabled={Boolean(restoringId)}
                    onClick={() => { setConfirmRestoreId(contact.id); setRestoreFeedback(undefined) }}
                  /></WriteGate>}
                </td>
              </tr>
            })}
          </tbody>
        </table>
      </div>
      {!listedDeleted.length && <EmptyState
        isCompact
        icon={query || filtering ? <Search size={24} strokeWidth={1.8} aria-hidden="true"/> : <Archive size={24} strokeWidth={1.8} aria-hidden="true"/>}
        title={query || filtering ? '該当する担当者がいません。' : '削除した担当者はいません。'}
      />}
    </>}
  </Card>
}
