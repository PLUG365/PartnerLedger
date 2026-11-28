import {useCallback, useEffect, useState, type FormEvent} from 'react'
import {ContractTypeManagementError, type ContractTypeAdminItem, type ContractTypeManagementApi} from '../../contractTypeManagement'
import {RefreshButton} from '../../TableControls'

export function LiveContractTypeSettings({api}: {api: ContractTypeManagementApi}) {
  const [state, setState] = useState<{status: 'idle' | 'loading' | 'ready' | 'error'; items: ContractTypeAdminItem[]; message?: string}>({status: 'idle', items: []})
  const [newName, setNewName] = useState('')
  const [newDisplayOrder, setNewDisplayOrder] = useState('')
  const [editingId, setEditingId] = useState<string>()
  const [editingName, setEditingName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (message?: string) => {
    setState(current => ({status: 'loading', items: current.items, message}))
    try {
      const items = await api.list()
      setState({status: 'ready', items, message})
    } catch (error) {
      setState({status: 'error', items: [], message: error instanceof ContractTypeManagementError ? error.message : '契約種類を読み込めませんでした。'})
    }
  }, [api])

  useEffect(() => { void load() }, [load])

  const hasName = (name: string, exceptId?: string) => state.items.some(item => item.id !== exceptId && item.name.localeCompare(name.trim(), 'ja', {sensitivity: 'base'}) === 0)
  const run = async (operation: () => Promise<void>, successMessage: string) => {
    if (busy) return
    setBusy(true)
    try {
      await operation()
      await load(successMessage)
    } catch (error) {
      setState(current => ({...current, status: current.status === 'idle' ? 'error' : current.status, message: error instanceof ContractTypeManagementError ? error.message : '契約種類を保存できませんでした。'}))
    } finally {
      setBusy(false)
    }
  }

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (state.status !== 'ready') return
    const name = newName.trim()
    if (hasName(name)) { setState(current => ({...current, message: '同じ契約種類名は追加できません。'})); return }
    const displayOrder = newDisplayOrder.trim() ? Number(newDisplayOrder) : undefined
    if (displayOrder !== undefined && (!Number.isInteger(displayOrder) || displayOrder < 0)) { setState(current => ({...current, message: '表示順は0以上の整数で指定してください。'})); return }
    await run(async () => { await api.create({name, displayOrder}); setNewName(''); setNewDisplayOrder('') }, '契約種類を追加しました。')
  }

  const rename = async (id: string) => {
    const name = editingName.trim()
    if (hasName(name, id)) { setState(current => ({...current, message: '同じ契約種類名は設定できません。'})); return }
    await run(async () => { await api.rename(id, name); setEditingId(undefined); setEditingName('') }, '契約種類名を変更しました。')
  }

  const retire = async (item: ContractTypeAdminItem) => {
    if (item.state === 'Inactive') return
    await run(() => api.retire(item.id), '契約種類を廃止しました。既存契約の記録は保持します。')
  }

  const activeCount = state.items.filter(item => item.state === 'Active').length
  return <section className="panel settings-card contract-type-settings live-contract-type-settings" aria-label="契約種類の管理"><div className="section-heading"><div><h2>契約種類</h2><p>契約を登録するときに選べる種類です。追加・名前の変更・廃止はシステム管理者が行います。</p></div><div className="detail-operation-buttons"><RefreshButton onClick={() => void load()} disabled={busy}/></div></div>{state.message && <p className={state.status === 'error' ? 'notice error-notice' : 'settings-message'} role={state.status === 'error' ? 'alert' : 'status'}>{state.message}</p>}{state.status === 'loading' && <p className="empty-state" role="status">読み込み中…</p>}{state.status === 'error' && <p className="empty-state">再読み込みしてください。</p>}{state.status !== 'error' && <><form className="master-add-form" onSubmit={add}><label>契約種類名<input required maxLength={200} value={newName} onChange={event => setNewName(event.target.value)} placeholder="例：秘密保持契約" disabled={busy || state.status !== 'ready'}/></label><label>表示順<input type="number" min="0" step="1" value={newDisplayOrder} onChange={event => setNewDisplayOrder(event.target.value)} placeholder="任意" disabled={busy || state.status !== 'ready'}/></label><button className="primary-button" type="submit" disabled={busy || state.status !== 'ready'}>{busy ? '保存中…' : '追加'}</button></form><p className="settings-caption">有効 {activeCount}件 ／ 全{state.items.length}件。廃止しても、登録済みの契約はそのまま残ります。</p><ul className="contract-type-list">{state.items.map(item => <li key={item.id} className="contract-type-row">{editingId === item.id ? <><input aria-label={`${item.name}の契約種類名`} maxLength={200} value={editingName} onChange={event => setEditingName(event.target.value)} disabled={busy}/><div><button className="primary-button" type="button" onClick={() => void rename(item.id)} disabled={busy}>保存</button><button className="secondary-button" type="button" onClick={() => {setEditingId(undefined); setEditingName('')}} disabled={busy}>取消</button></div></> : <><span><b>{item.name}</b><small>{item.state === 'Active' ? (item.selectable ? '有効' : '有効（選択不可）') : '廃止'}{item.displayOrder === undefined ? '' : ` · 表示順 ${item.displayOrder}`}</small></span><div><button className="secondary-button" type="button" onClick={() => {setEditingId(item.id); setEditingName(item.name)}} disabled={busy}>名称変更</button><button className="secondary-button danger-button" type="button" onClick={() => void retire(item)} disabled={busy || item.state === 'Inactive'}>廃止</button></div></>}</li>)}</ul>{!state.items.length && <p className="empty-state">契約種類がありません。追加できます。</p>}</>}</section>
}
