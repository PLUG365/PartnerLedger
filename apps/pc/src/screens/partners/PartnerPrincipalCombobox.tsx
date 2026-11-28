import {useState, type KeyboardEvent as ReactKeyboardEvent} from 'react'
import {Search} from 'lucide-react'
import {Banner} from '@astryxdesign/core/Banner'
import {Card} from '@astryxdesign/core/Card'
import {Text} from '@astryxdesign/core/Text'
import {TextInput} from '@astryxdesign/core/TextInput'
import {VStack} from '@astryxdesign/core/VStack'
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
    return <div className="principal-combobox-group">
      <Text as="span" type="supporting" color="secondary" weight="semibold" className="principal-combobox-group-label">{label}</Text>
      {options.map(principal => (
        <button
          id={`${listboxId}-${principal.id}`}
          className={'principal-combobox-option' + (principal.id === highlightedId ? ' is-highlighted' : '')}
          key={principal.id}
          type="button"
          role="option"
          aria-selected={principal.id === selectedPrincipal?.id}
          onMouseDown={event => event.preventDefault()}
          onClick={() => selectPrincipal(principal)}
        >
          <Text as="span" weight="medium" style={{minWidth: 0, overflowWrap: 'anywhere'}}>{principalOptionLabel(principal)}</Text>
          {principal.detail && <Text as="span" type="supporting" color="secondary" style={{overflowWrap: 'anywhere'}}>{principal.detail}</Text>}
        </button>
      ))}
    </div>
  }

  return <VStack gap={1} className="principal-combobox-field" style={{minWidth: 0}}>
    <div className="principal-combobox">
      <TextInput
        label="共有先"
        aria-label="共有先を検索・選択"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-autocomplete="list"
        aria-activedescendant={highlightedId ? `${listboxId}-${highlightedId}` : undefined}
        placeholder="氏名・メール・グループ名を検索"
        startIcon={<Search size={16} aria-hidden="true" strokeWidth={1.8}/>}
        value={inputValue}
        onFocus={() => { setOpen(true); if (selectedPrincipal) onQueryChange('') }}
        onBlur={() => setOpen(false)}
        onChange={value => { setOpen(true); setHighlightedId(''); onQueryChange(value) }}
        onKeyDown={handleKeyDown}
        isDisabled={disabled}
      />
      {open && (
        <Card id={listboxId} padding={2} elevation="med" className="principal-combobox-options" role="listbox">
          {state.status === 'loading' && <Text as="div" type="supporting" color="secondary" className="principal-combobox-status" role="status">候補を検索しています…</Text>}
          {state.status === 'error' && <Banner status="error" role="alert" title={state.message}/>}
          {state.status === 'ready' && !visiblePrincipals.length && <Text as="div" type="supporting" color="secondary" className="principal-combobox-status" role="status">候補がありません。</Text>}
          {state.status === 'ready' && renderOptions('User', '個人')}
          {state.status === 'ready' && renderOptions('Team', 'グループ')}
        </Card>
      )}
    </div>
    <Text as="p" type="supporting" color="secondary" role="status">
      {query.trim() ? '検索結果（上位20件）' : '候補（上位20件）'}
    </Text>
  </VStack>
}
