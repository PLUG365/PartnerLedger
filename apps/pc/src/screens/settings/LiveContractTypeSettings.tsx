import {useCallback, useEffect, useState, type FormEvent} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Divider} from '@astryxdesign/core/Divider'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Spinner} from '@astryxdesign/core/Spinner'
import {Text} from '@astryxdesign/core/Text'
import {TextInput} from '@astryxdesign/core/TextInput'
import {VStack} from '@astryxdesign/core/VStack'
import {IconButton} from '@astryxdesign/core/IconButton'
import {ArrowDown, ArrowUp} from 'lucide-react'
import {
  ContractTypeManagementError,
  moveContractType,
  nextContractTypeDisplayOrder,
  type ContractTypeAdminItem,
  type ContractTypeManagementApi,
} from '../../contractTypeManagement'
import {RefreshButton} from '../../TableControls'

export function LiveContractTypeSettings({api, canEdit = false}: {api: ContractTypeManagementApi; /** 管理者だけ。そうでなければ一覧だけ見せる（2026-12-04） */ canEdit?: boolean}) {
  const [state, setState] = useState<{status: 'idle' | 'loading' | 'ready' | 'error'; items: ContractTypeAdminItem[]; message?: string; messageKind?: 'success' | 'error'}>({status: 'idle', items: []})
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string>()
  const [editingName, setEditingName] = useState('')
  const [busy, setBusy] = useState(false)
  // 廃止は2回押しで確定する（1回目で「もう一度押すと廃止します」に変わる）。
  const [confirmRetireId, setConfirmRetireId] = useState<string>()

  const load = useCallback(async (message?: string) => {
    const messageKind = message ? 'success' as const : undefined
    setState(current => ({status: 'loading', items: current.items, message, messageKind}))
    try {
      const items = await api.list()
      setState({status: 'ready', items, message, messageKind})
    } catch (error) {
      setState({status: 'error', items: [], message: error instanceof ContractTypeManagementError ? error.message : '契約種類を読み込めませんでした。', messageKind: 'error'})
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
      setState(current => ({...current, status: current.status === 'idle' ? 'error' : current.status, message: error instanceof ContractTypeManagementError ? error.message : '契約種類を保存できませんでした。', messageKind: 'error'}))
    } finally {
      setBusy(false)
    }
  }

  const activeItems = state.items.filter(item => item.state === 'Active')
  const retiredItems = state.items.filter(item => item.state === 'Inactive')

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (state.status !== 'ready') return
    const name = newName.trim()
    if (hasName(name)) { setState(current => ({...current, message: '同じ契約種類名は追加できません。', messageKind: 'error'})); return }
    // 新しい種類は一覧の最後に置く。並び順は一覧の上へ／下へで変える。
    const displayOrder = nextContractTypeDisplayOrder(state.items)
    await run(async () => { await api.create({name, displayOrder}); setNewName('') }, '契約種類を追加しました。')
  }

  const move = async (index: number, direction: -1 | 1) => {
    if (state.status !== 'ready') return
    const next = moveContractType(activeItems, index, direction)
    await run(async () => {
      try {
        await api.reorder(next)
      } catch (error) {
        // 複数行の更新が途中で止まると並びが半端になるので、画面をサーバーの状態に合わせてから失敗を出す。
        await load()
        throw error
      }
    }, '並び順を変更しました。')
  }

  const rename = async (id: string) => {
    const name = editingName.trim()
    if (hasName(name, id)) { setState(current => ({...current, message: '同じ契約種類名は設定できません。', messageKind: 'error'})); return }
    await run(async () => { await api.rename(id, name); setEditingId(undefined); setEditingName('') }, '契約種類名を変更しました。')
  }

  const retire = async (item: ContractTypeAdminItem) => {
    if (item.state === 'Inactive') return
    if (confirmRetireId !== item.id) { setConfirmRetireId(item.id); return }
    setConfirmRetireId(undefined)
    await run(() => api.retire(item.id), '契約種類を廃止しました。既存契約の記録は保持します。間違えたときは「有効に戻す」で戻せます。')
  }

  const restore = async (item: ContractTypeAdminItem) => {
    if (item.state === 'Active') return
    if (hasName(item.name, item.id)) { setState(current => ({...current, message: '同じ名前の契約種類があるため戻せません。先に名前を変えてください。', messageKind: 'error'})); return }
    await run(() => api.restore(item.id, nextContractTypeDisplayOrder(state.items)), '契約種類を有効に戻しました。一覧の最後に追加しています。')
  }

  const activeCount = activeItems.length
  const isErrorMessage = state.status === 'error' || state.messageKind === 'error'
  return <section aria-label="契約種類の管理" style={{minWidth: 0}}>
    <Card padding={5}>
      <VStack gap={4}>
        <HStack hAlign="between" vAlign="start" gap={3} wrap="wrap">
          <VStack gap={1} style={{minWidth: 0, flex: '1 1 200px'}}>
            <Heading level={2}>契約種類</Heading>
            <Text type="supporting" color="secondary" as="p">契約を登録するときに選べる種類です。追加・名前の変更・廃止はシステム管理者が行います。</Text>
          </VStack>
          <RefreshButton onClick={() => void load()} disabled={busy}/>
        </HStack>
        {state.status === 'error' && (
          <Banner status="error" role="alert" title={state.message ?? '契約種類を読み込めませんでした。'} description="再読み込みしてください。"/>
        )}
        {state.status !== 'error' && state.message && (
          <Banner
            status={isErrorMessage ? 'error' : 'success'}
            role={isErrorMessage ? 'alert' : 'status'}
            title={state.message}
          />
        )}
        {state.status === 'loading' && (
          <HStack gap={3} vAlign="center" role="status">
            <Spinner size="sm"/>
            <Text color="secondary">読み込み中…</Text>
          </HStack>
        )}
        {state.status !== 'error' && !canEdit && (
          <Text type="supporting" color="secondary" as="p" role="note">一覧を見られます。追加・名前の変更・並べ替え・廃止はシステム管理者が行います。変更が必要なときは、システム管理者に依頼してください。</Text>
        )}
        {state.status !== 'error' && (
          <VStack gap={4}>
            {canEdit && <form onSubmit={add}>
              <HStack gap={3} vAlign="end" wrap="wrap">
                <div style={{flex: '2 1 180px', minWidth: 0}}>
                  <TextInput
                    label="契約種類名"
                    isRequired
                    value={newName}
                    onChange={value => setNewName(value.slice(0, 200))}
                    placeholder="例：秘密保持契約"
                    isDisabled={busy || state.status !== 'ready'}
                    width="100%"
                  />
                </div>
                <Button variant="primary" type="submit" label={busy ? '保存中…' : '追加'} isDisabled={busy || state.status !== 'ready'} isLoading={busy}/>
              </HStack>
            </form>}
            <Text type="supporting" color="secondary" as="p">
              有効 {activeCount}件 ／ 全{state.items.length}件。契約の登録では、この並び順で選択肢に出ます（矢印で並べ替え）。廃止しても、登録済みの契約はそのまま残ります。廃止した種類は「有効に戻す」で戻せます。
            </Text>
            <Divider/>
            {state.items.length > 0 ? (
              <VStack as="ul" gap={0} style={{margin: 0, padding: 0, listStyle: 'none'}}>
                {[...activeItems, ...retiredItems].map((item, index) => (
                  <li key={item.id} style={{minWidth: 0}}>
                    {index > 0 && <Divider/>}
                    {editingId === item.id ? (
                      <HStack gap={2} vAlign="center" wrap="wrap" paddingBlock={3}>
                        <div style={{flex: '1 1 180px', minWidth: 0}}>
                          <TextInput
                            label={`${item.name}の契約種類名`}
                            isLabelHidden
                            value={editingName}
                            onChange={value => setEditingName(value.slice(0, 200))}
                            isDisabled={busy}
                            width="100%"
                          />
                        </div>
                        <HStack gap={2} wrap="wrap">
                          <Button variant="primary" size="sm" type="button" label="保存" onClick={() => void rename(item.id)} isDisabled={busy}/>
                          <Button variant="secondary" size="sm" type="button" label="取消" onClick={() => {setEditingId(undefined); setEditingName('')}} isDisabled={busy}/>
                        </HStack>
                      </HStack>
                    ) : (
                      <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap" paddingBlock={3}>
                        <VStack gap={1} style={{flex: '1 1 160px', minWidth: 0}}>
                          <Text weight="semibold" style={{overflowWrap: 'anywhere'}}>{item.name}</Text>
                          <Badge
                            variant={item.state === 'Active' ? (item.selectable ? 'success' : 'warning') : 'neutral'}
                            label={item.state === 'Active' ? (item.selectable ? '有効' : '有効（選択不可）') : '廃止'}
                          />
                        </VStack>
                        <HStack gap={2} wrap="wrap" vAlign="center">
                          {canEdit && item.state === 'Active' && activeItems.length > 1 && (
                            <HStack gap={1}>
                              <IconButton
                                label={`${item.name}を上へ`}
                                tooltip="上へ"
                                variant="secondary"
                                icon={<ArrowUp className="nav-icon" aria-hidden="true" strokeWidth={1.8}/>}
                                onClick={() => void move(index, -1)}
                                isDisabled={busy || index === 0}
                              />
                              <IconButton
                                label={`${item.name}を下へ`}
                                tooltip="下へ"
                                variant="secondary"
                                icon={<ArrowDown className="nav-icon" aria-hidden="true" strokeWidth={1.8}/>}
                                onClick={() => void move(index, 1)}
                                isDisabled={busy || index === activeItems.length - 1}
                              />
                            </HStack>
                          )}
                          {canEdit && <Button variant="secondary" size="sm" type="button" label="名称変更" onClick={() => {setEditingId(item.id); setEditingName(item.name)}} isDisabled={busy}/>}
                          {canEdit && (item.state === 'Active'
                            ? <>
                              <Button variant="destructive" size="sm" type="button" label={confirmRetireId === item.id ? 'もう一度押すと廃止します' : '廃止'} onClick={() => void retire(item)} isDisabled={busy}/>
                              {confirmRetireId === item.id && <Button variant="secondary" size="sm" type="button" label="やめる" onClick={() => setConfirmRetireId(undefined)} isDisabled={busy}/>}
                            </>
                            : <Button variant="secondary" size="sm" type="button" label="有効に戻す" onClick={() => void restore(item)} isDisabled={busy}/>)}
                        </HStack>
                      </HStack>
                    )}
                  </li>
                ))}
              </VStack>
            ) : state.status !== 'loading' ? (
              <EmptyState isCompact title="契約種類がありません。追加できます。"/>
            ) : null}
          </VStack>
        )}
      </VStack>
    </Card>
  </section>
}
