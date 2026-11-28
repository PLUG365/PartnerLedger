import {useState} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Card} from '@astryxdesign/core/Card'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Tab, TabList} from '@astryxdesign/core/TabList'
import {VStack} from '@astryxdesign/core/VStack'
import {Archive, Search} from 'lucide-react'
import {type ArchiveContactItem, type ArchiveDirectoryLoadState, type ArchivePartnerItem} from '../../archiveDirectory'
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

function archiveMatches(query: string, values: (string | undefined)[]) {
  const needle = query.trim().toLocaleLowerCase('ja-JP')
  return !needle || values.some(value => value?.toLocaleLowerCase('ja-JP').includes(needle))
}

export function LiveArchiveView({state, onRefresh}: {state: ArchiveDirectoryLoadState; onRefresh: () => void}) {
  const [tab, setTab] = useState<'partners' | 'contacts'>('partners')
  const [query, setQuery] = useState('')
  const partnerTable = useTableView()
  const contactTable = useTableView()
  if (state.status === 'loading' || state.status === 'idle') return <Loading label="アーカイブを読み込んでいます…"/>
  if (state.status === 'error') return <LoadError message={state.message} onRetry={onRefresh}/>
  const partners = state.partners.filter(partner => archiveMatches(query, [partner.name, partner.mainOwnerName, partner.registeredBy]))
  const contacts = state.contacts.filter(contact => archiveMatches(query, [contact.name, contact.partnerName, contact.departmentRole]))
  const listedPartners = applyTableView(partners, archivePartnerColumns, partnerTable.state)
  const listedContacts = applyTableView(contacts, archiveContactColumns, contactTable.state)
  const table = tab === 'partners' ? partnerTable : contactTable
  const listedCount = tab === 'partners' ? listedPartners.length : listedContacts.length
  const searchedCount = tab === 'partners' ? partners.length : contacts.length
  const filtering = activeFilterCount(table.state)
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
      <TabList hasDivider value={tab} onChange={value => setTab(value as 'partners' | 'contacts')} aria-label="アーカイブの切替">
        <Tab value="partners" label="終了した取引先" endContent={<Badge label={partners.length} variant="neutral"/>}/>
        <Tab value="contacts" label="退職した担当者" endContent={<Badge label={contacts.length} variant="neutral"/>}/>
      </TabList>
    </VStack>
    {tab === 'partners' ? <>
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
    </> : <>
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
    </>}
  </Card>
}
