import {filterContactDirectory, type ContactDirectoryItem, type ContactDirectoryLoadState} from '../../contactDirectory'
import {nameInitial} from '../../displayText'
import {ColumnHeader, FilterSummary, RefreshButton, SearchField} from '../../TableControls'
import {activeFilterCount, applyTableView, useTableView, type TableColumn} from '../../tableView'
import {contactDirectoryStateClass, formatDirectoryDate} from '../shared/helpers'
import {LoadError, Loading, RowOpenButton} from '../shared/components'

const contactStatusOrder: Record<string, number> = {在籍: 0, 休職: 1, 退職: 2, 未設定: 3}

const contactColumns: TableColumn<ContactDirectoryItem>[] = [
  {key: 'name', label: '担当者', sortValue: contact => contact.name},
  {key: 'partner', label: '取引先', sortValue: contact => contact.partnerName, filterValue: contact => contact.partnerName},
  {key: 'role', label: '部署・役職', sortValue: contact => contact.departmentRole},
  {key: 'status', label: '在籍状態', sortValue: contact => contactStatusOrder[contact.status], filterValue: contact => contact.status},
  {key: 'registered', label: '登録日', sortValue: contact => contact.registeredAt},
]

export function LiveContactDirectory({state, query, selectedId, onQueryChange, onShowDetail, onRefresh}: {
  state: ContactDirectoryLoadState
  query: string
  selectedId: string
  onQueryChange: (query: string) => void
  onShowDetail: (id: string) => void
  onRefresh: () => void
}) {
  const table = useTableView()
  if (state.status === 'idle' || state.status === 'loading') return <Loading label="担当者を読み込んでいます…"/>
  if (state.status === 'error') return <LoadError message={state.message} onRetry={onRefresh}/>
  const searched = filterContactDirectory(state.contacts, query)
  const listed = applyTableView(searched, contactColumns, table.state)
  const filtering = activeFilterCount(table.state)
  return <section className="panel table-panel master-list-pane ledger-list-panel live-directory-list" aria-label="担当者一覧">
    <div className="table-tools"><div><h2>担当者 <span>{listed.length}</span></h2><FilterSummary count={listed.length} total={searched.length} activeFilters={filtering} onClear={table.clearFilters}/></div><div className="table-filters"><SearchField label="担当者を検索" placeholder="担当者・取引先・部署・役職で検索" value={query} onChange={onQueryChange}/><RefreshButton onClick={onRefresh}/></div></div>
    <div className="table-scroll"><table><thead><tr><th className="row-open-cell"><span className="sr-only">詳細</span></th>{contactColumns.map(column => <ColumnHeader key={column.key} column={column} rows={searched} state={table.state} onSort={table.toggleSort} onFilter={table.setFilter}/>)}</tr></thead><tbody>{listed.map(contact => <tr key={contact.id} className={selectedId === contact.id ? 'row-selected' : ''}><td className="row-open-cell"><RowOpenButton label={contact.name + 'の詳細を開く'} onClick={() => onShowDetail(contact.id)}/></td><td><button className="contact-link" type="button" onClick={() => onShowDetail(contact.id)}><span className="contact-avatar">{nameInitial(contact.name)}</span><span><b>{contact.name}</b></span></button></td><td>{contact.partnerName}</td><td>{contact.departmentRole ?? '—'}</td><td><span className={'state ' + contactDirectoryStateClass(contact.status)}><i/>{contact.status}</span></td><td>{formatDirectoryDate(contact.registeredAt)}</td></tr>)}</tbody></table></div>
    {!listed.length && <p className="empty-state">{query || filtering ? '該当する担当者がいません。' : '担当者はまだいません。'}</p>}
  </section>
}
