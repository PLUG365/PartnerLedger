import { useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, ListFilter, RotateCw, Search, X } from 'lucide-react'
import { Button } from '@astryxdesign/core/Button'
import { Popover } from '@astryxdesign/core/Popover'
import { TextInput } from '@astryxdesign/core/TextInput'
import { filterOptions, type TableColumn, type TableViewState } from './tableView'

type HeaderProps<T> = {
  column: TableColumn<T>
  rows: T[]
  state: TableViewState
  onSort: (key: string) => void
  onFilter: (key: string, values: string[]) => void
  className?: string
}

function ariaSort<T>(column: TableColumn<T>, state: TableViewState) {
  if (!column.sortValue) return undefined
  if (state.sort?.key !== column.key) return 'none' as const
  return state.sort.direction === 'asc' ? 'ascending' as const : 'descending' as const
}

/** 並べ替え（見出しのクリック）と絞り込み（値の選択）を持つ列見出し。 */
export function ColumnHeader<T>({column, rows, state, onSort, onFilter, className}: HeaderProps<T>) {
  const sorted = state.sort?.key === column.key ? state.sort.direction : undefined
  const selected = state.filters[column.key] ?? []
  const SortIcon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ArrowUpDown
  return <th className={className} aria-sort={ariaSort(column, state)}>
    <div className="column-header">
      {column.sortValue ? <button className={'column-sort' + (sorted ? ' is-active' : '')} type="button" title={`${column.label}で並べ替え`} onClick={() => onSort(column.key)}>{column.label}<SortIcon className="column-icon" aria-hidden="true" strokeWidth={1.8}/></button> : <span>{column.label}</span>}
      {column.filterValue && <ColumnFilter column={column} rows={rows} selected={selected} onChange={values => onFilter(column.key, values)}/>}
    </div>
  </th>
}

function ColumnFilter<T>({column, rows, selected, onChange}: {column: TableColumn<T>; rows: T[]; selected: string[]; onChange: (values: string[]) => void}) {
  const [open, setOpen] = useState(false)
  const label = `${column.label}で絞り込み`
  const options = filterOptions(rows, column)
  const toggleValue = (value: string) => onChange(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])

  return <Popover
    label={label}
    isModal={false}
    hasCloseButton={false}
    isOpen={open}
    onOpenChange={setOpen}
    className="column-filter-popover"
    width={280}
    content={open && <div className="column-filter-panel">
      <div className="column-filter-options">
        {options.map(option => <label key={option.value}><input type="checkbox" checked={selected.includes(option.value)} onChange={() => toggleValue(option.value)}/><span>{option.value}</span><small>{option.count}</small></label>)}
        {!options.length && <p className="empty-state">候補がありません。</p>}
      </div>
      <div className="column-filter-actions">
        <Button label="解除" variant="secondary" size="sm" type="button" isDisabled={!selected.length} onClick={() => onChange([])}/>
        <Button label="閉じる" variant="primary" size="sm" type="button" onClick={() => setOpen(false)}/>
      </div>
    </div>}
  >
    {trigger => <button {...trigger} className={'column-filter' + (selected.length ? ' is-active' : '')} type="button" aria-label={selected.length ? `${label}（${selected.length}件選択中）` : label} title={label}><ListFilter className="column-icon" aria-hidden="true" strokeWidth={1.8}/></button>}
  </Popover>
}

/** 絞り込み中であることと、その解除を一覧の見出しに出す。 */
export function FilterSummary({count, total, activeFilters, onClear}: {count: number; total: number; activeFilters: number; onClear: () => void}) {
  if (!activeFilters) return null
  return <span className="filter-summary" role="status">{count} / {total}件<button type="button" aria-label="絞り込みをすべて解除" title="絞り込みをすべて解除" onClick={onClear}><X aria-hidden="true" strokeWidth={1.8}/>解除</button></span>
}

export function RefreshButton({onClick, disabled}: {onClick: () => void; disabled?: boolean}) {
  return <Button className="refresh-button" variant="secondary" label="再読み込み" icon={<RotateCw className="nav-icon" aria-hidden="true" strokeWidth={1.8}/>} onClick={onClick} isDisabled={disabled}/>
}

export function SearchField({label, placeholder, value, onChange}: {label: string; placeholder: string; value: string; onChange: (value: string) => void}) {
  return <TextInput containerClassName="search-field-astryx" label={label} isLabelHidden placeholder={placeholder} value={value} onChange={onChange} startIcon={<Search size={16} aria-hidden="true" strokeWidth={1.8}/>} hasClear/>
}
