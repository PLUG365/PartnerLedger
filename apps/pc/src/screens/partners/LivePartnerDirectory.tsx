import {filterPartnerDirectory, type PartnerDirectoryItem, type PartnerDirectoryLoadState} from '../../partnerDirectory'
import {nameInitial} from '../../displayText'
import {ColumnHeader, FilterSummary, RefreshButton, SearchField} from '../../TableControls'
import {activeFilterCount, applyTableView, useTableView, type TableColumn} from '../../tableView'
import {LoadError, Loading, RowOpenButton} from '../shared/components'
import {directoryTradingStateClass, formatDirectoryDate} from '../shared/helpers'

const tradingOrder: Record<string, number> = {未承認: 0, 取引中: 1, 休止中: 2, 終了: 3}

const partnerColumns: TableColumn<PartnerDirectoryItem>[] = [
  {key: 'name', label: '取引先', sortValue: partner => partner.name},
  {key: 'trading', label: '取引状態', sortValue: partner => tradingOrder[partner.tradingStatus], filterValue: partner => partner.tradingStatus},
  {key: 'owner', label: '主担当', sortValue: partner => partner.mainOwnerName, filterValue: partner => partner.mainOwnerName},
  {key: 'registered', label: '登録', sortValue: partner => partner.registeredAt, filterValue: partner => partner.registeredBy},
]

export function LivePartnerDirectory({state, query, selectedId, onQueryChange, onShowDetail, onRefresh}: {
  state: PartnerDirectoryLoadState
  query: string
  selectedId: string
  onQueryChange: (query: string) => void
  onShowDetail: (id: string) => void
  onRefresh: () => void
}) {
  const table = useTableView()
  if (state.status === 'idle' || state.status === 'loading') return <Loading label="取引先を読み込んでいます…"/>
  if (state.status === 'error') return <LoadError message={state.message} onRetry={onRefresh}/>
  const searched = filterPartnerDirectory(state.partners, query)
  const listed = applyTableView(searched, partnerColumns, table.state)
  const filtering = activeFilterCount(table.state)
  return <section className="panel table-panel master-list-pane ledger-list-panel live-directory-list" aria-label="取引先一覧">
    <div className="table-tools"><div><h2>取引先 <span>{listed.length}</span></h2><FilterSummary count={listed.length} total={searched.length} activeFilters={filtering} onClear={table.clearFilters}/></div><div className="table-filters"><SearchField label="取引先を検索" placeholder="会社名・業種・住所・電話番号で検索" value={query} onChange={onQueryChange}/><RefreshButton onClick={onRefresh}/></div></div>
    <div className="table-scroll"><table><thead><tr><th className="row-open-cell"><span className="sr-only">詳細</span></th>{partnerColumns.map(column => <ColumnHeader key={column.key} column={column} rows={searched} state={table.state} onSort={table.toggleSort} onFilter={table.setFilter}/>)}</tr></thead><tbody>{listed.map(partner => <tr key={partner.id} className={selectedId === partner.id ? 'row-selected' : ''}><td className="row-open-cell"><RowOpenButton label={partner.name + 'の詳細を開く'} onClick={() => onShowDetail(partner.id)}/></td><td><button className="company-link" type="button" onClick={() => onShowDetail(partner.id)}><span className="company-symbol">{nameInitial(partner.name)}</span><span><b>{partner.name}</b>{partner.industry && <small>{partner.industry}</small>}</span></button></td><td><span className={'state ' + directoryTradingStateClass(partner.tradingStatus)}><i/>{partner.tradingStatus}</span></td><td>{partner.mainOwnerName ?? '—'}</td><td>{partner.registeredBy ?? '—'}<small className="live-directory-date">{formatDirectoryDate(partner.registeredAt)}</small></td></tr>)}</tbody></table></div>
    {!listed.length && <p className="empty-state">{query || filtering ? '該当する取引先がありません。' : '取引先はまだありません。'}</p>}
  </section>
}
