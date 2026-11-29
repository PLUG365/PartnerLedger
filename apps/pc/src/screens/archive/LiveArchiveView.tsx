import {useState} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Tab, TabList} from '@astryxdesign/core/TabList'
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
import {formatDirectoryDate} from '../shared/helpers'

const archivePartnerColumns: TableColumn<ArchivePartnerItem>[] = [
  {key: 'name', label: '取引先', sortValue: partner => partner.name},
  {key: 'owner', label: '主担当', sortValue: partner => partner.mainOwnerName, filterValue: partner => partner.mainOwnerName},
  {key: 'registered', label: '登録', sortValue: partner => partner.registeredAt, filterValue: partner => partner.registeredBy},
]

const archiveContactColumns: TableColumn<ArchiveContactItem>[] = [
  {key: 'name', label: '担当者', sortValue: contact => contact.name},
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

export function LiveArchiveView({
  state,
  canRestoreDeleted = false,
  restoreApi = dataverseContactDeletionApi,
  onRestored = () => {},
  onRefresh,
}: {
  state: ArchiveDirectoryLoadState
  canRestoreDeleted?: boolean
  restoreApi?: ContactDeletionApi
  onRestored?: (contactId: string) => void
  onRefresh: () => void
}) {
  const [tab, setTab] = useState<'partners' | 'contacts' | 'deleted'>('partners')
  const [query, setQuery] = useState('')
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | undefined>()
  const [restoringId, setRestoringId] = useState<string | undefined>()
  const [restoreFeedback, setRestoreFeedback] = useState<{kind: 'error' | 'success'; text: string} | undefined>()
  const partnerTable = useTableView()
  const contactTable = useTableView()
  const deletedTable = useTableView()
  if (state.status === 'loading' || state.status === 'idle') return <Loading label="アーカイブを読み込んでいます…"/>
  if (state.status === 'error') return <LoadError message={state.message} onRetry={onRefresh}/>
  const activeTab = canRestoreDeleted || tab !== 'deleted' ? tab : 'partners'
  const partners = state.partners.filter(partner => archiveMatches(query, [partner.name, partner.mainOwnerName, partner.registeredBy]))
  const contacts = state.contacts.filter(contact => archiveMatches(query, [contact.name, contact.partnerName, contact.departmentRole]))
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
      setRestoreFeedback({kind: 'success', text: `「${contact.name}」を在籍状態へ復元しました。`})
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
        <RefreshButton onClick={onRefresh}/>
      </div>
    </div>
    <VStack paddingInline={5}>
      <TabList hasDivider value={activeTab} onChange={value => { setTab(value as 'partners' | 'contacts' | 'deleted'); setConfirmRestoreId(undefined); setRestoreFeedback(undefined) }} aria-label="アーカイブの切替">
        <Tab value="partners" label="終了した取引先" endContent={<Badge label={partners.length} variant="neutral"/>}/>
        <Tab value="contacts" label="退職した担当者" endContent={<Badge label={contacts.length} variant="neutral"/>}/>
        {canRestoreDeleted && <Tab value="deleted" label="削除した担当者" endContent={<Badge label={deletedContacts.length} variant="neutral"/>}/>}
      </TabList>
    </VStack>
    {activeTab === 'partners' ? <>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>{archivePartnerColumns.map(column => <ColumnHeader key={column.key} column={column} rows={partners} state={partnerTable.state} onSort={partnerTable.toggleSort} onFilter={partnerTable.setFilter}/>)}</tr>
          </thead>
          <tbody>
            {listedPartners.map(partner => <tr key={partner.id}>
              <td><span className="company-link"><span className="company-symbol">{nameInitial(partner.name)}</span><span><b>{partner.name}</b><small>{partner.tradingStatus}</small></span></span></td>
              <td>{partner.mainOwnerName ?? '—'}</td>
              <td>{partner.registeredBy ?? '—'}<small className="live-directory-date">{formatDirectoryDate(partner.registeredAt)}</small></td>
            </tr>)}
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
            <tr>{archiveContactColumns.map(column => <ColumnHeader key={column.key} column={column} rows={contacts} state={contactTable.state} onSort={contactTable.toggleSort} onFilter={contactTable.setFilter}/>)}</tr>
          </thead>
          <tbody>
            {listedContacts.map(contact => <tr key={contact.id}>
              <td><span className="contact-link"><span className="contact-avatar">{nameInitial(contact.name)}</span><span><b>{contact.name}</b></span></span></td>
              <td>{contact.partnerName}</td>
              <td>{contact.departmentRole ?? '—'}</td>
              <td>{formatDirectoryDate(contact.registeredAt)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {!listedContacts.length && <EmptyState
        isCompact
        icon={query || filtering ? <Search size={24} strokeWidth={1.8} aria-hidden="true"/> : <Archive size={24} strokeWidth={1.8} aria-hidden="true"/>}
        title={query || filtering ? '該当する担当者がいません。' : '退職した担当者はいません。'}
      />}
    </> : <>
      {restoreFeedback && <VStack paddingInline={5} paddingBlockStart={3}>
        <Banner
          status={restoreFeedback.kind === 'error' ? 'error' : 'success'}
          role={restoreFeedback.kind === 'error' ? 'alert' : 'status'}
          title={restoreFeedback.text}
        />
      </VStack>}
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
                  </HStack> : <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    label="復元する"
                    isDisabled={Boolean(restoringId)}
                    onClick={() => { setConfirmRestoreId(contact.id); setRestoreFeedback(undefined) }}
                  />}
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
