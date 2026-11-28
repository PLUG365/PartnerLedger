import {useState, type KeyboardEvent as ReactKeyboardEvent} from 'react'
import type {PartnerSharePrincipal, PartnerSharePrincipalKind} from '../../partnerSharePrincipalDirectory'

export type PartnerSharePrincipalLoadState =
  | {status: 'loading'}
  | {status: 'ready'; principals: PartnerSharePrincipal[]}
  | {status: 'error'; message: string}

function principalOptionLabel(principal: PartnerSharePrincipal) {
  const kind = principal.kind === 'User' ? '個人' : 'グループ'
  return `${principal.name}（${kind}）`
}

export function PartnerPrincipalCombobox({state, selectedPrincipal, query, onQueryChange, onSelect, disabled}: {state: PartnerSharePrincipalLoadState; selectedPrincipal?: PartnerSharePrincipal; query: string; onQueryChange: (query: string) => void; onSelect: (principal: PartnerSharePrincipal) => void; disabled?: boolean}) {
  const [open, setOpen] = useState(false)
  const [highlightedId, setHighlightedId] = useState('')
  const normalizedQuery = query.trim().toLocaleLowerCase('ja-JP')
  const principals = state.status === 'ready' ? state.principals : []
  const visiblePrincipals = principals.filter(principal => !normalizedQuery || [principal.name, principal.detail, principal.kind === 'User' ? '個人' : 'グループ'].filter(Boolean).join(' ').toLocaleLowerCase('ja-JP').includes(normalizedQuery))
  const inputValue = selectedPrincipal ? principalOptionLabel(selectedPrincipal) : query
  const listboxId = 'partner-share-principal-options'
  const highlightedIndex = visiblePrincipals.findIndex(principal => principal.id === highlightedId)

  const selectPrincipal = (principal: PartnerSharePrincipal) => {
    onSelect(principal)
    setHighlightedId(principal.id)
    setOpen(false)
  }

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (!visiblePrincipals.length) return
      const nextIndex = highlightedIndex < 0
        ? event.key === 'ArrowDown' ? 0 : visiblePrincipals.length - 1
        : (highlightedIndex + (event.key === 'ArrowDown' ? 1 : -1) + visiblePrincipals.length) % visiblePrincipals.length
      setHighlightedId(visiblePrincipals[nextIndex].id)
      return
    }
    if (event.key === 'Enter' && open && highlightedIndex >= 0) {
      event.preventDefault()
      selectPrincipal(visiblePrincipals[highlightedIndex])
    }
  }

  const renderOptions = (kind: PartnerSharePrincipalKind, label: string) => {
    const options = visiblePrincipals.filter(principal => principal.kind === kind)
    if (!options.length) return null
    return <div className="principal-combobox-group"><span className="principal-combobox-group-label">{label}</span>{options.map(principal => <button id={`${listboxId}-${principal.id}`} className={'principal-combobox-option' + (principal.id === highlightedId ? ' is-highlighted' : '')} key={principal.id} type="button" role="option" aria-selected={principal.id === selectedPrincipal?.id} onMouseDown={event => event.preventDefault()} onClick={() => selectPrincipal(principal)}><span>{principalOptionLabel(principal)}</span>{principal.detail && <small>{principal.detail}</small>}</button>)}</div>
  }

  return <label className="principal-combobox-field"><span>共有先</span><div className="principal-combobox"><input className="principal-combobox-input" aria-label="共有先を検索・選択" role="combobox" aria-controls={listboxId} aria-expanded={open} aria-autocomplete="list" aria-activedescendant={highlightedId ? `${listboxId}-${highlightedId}` : undefined} placeholder="氏名・メール・グループ名を検索" value={inputValue} onFocus={() => { setOpen(true); if (selectedPrincipal) onQueryChange('') }} onBlur={() => setOpen(false)} onChange={event => { setOpen(true); setHighlightedId(''); onQueryChange(event.target.value) }} onKeyDown={handleKeyDown} disabled={disabled}/>{open && <div id={listboxId} className="principal-combobox-options" role="listbox">{state.status === 'loading' && <div className="principal-combobox-status" role="status">候補を検索しています…</div>}{state.status === 'error' && <div className="principal-combobox-status" role="alert">{state.message}</div>}{state.status === 'ready' && !visiblePrincipals.length && <div className="principal-combobox-status" role="status">候補がありません。</div>}{state.status === 'ready' && renderOptions('User', '個人')}{state.status === 'ready' && renderOptions('Team', 'グループ')}</div>}</div><small className="principal-search-count" role="status">{query.trim() ? '検索結果（上位20件）' : '候補（上位20件）'}</small></label>
}
