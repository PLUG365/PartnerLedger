import {useCallback, useEffect, useState} from 'react'
import {Banner} from '@astryxdesign/core/Banner'
import {Card} from '@astryxdesign/core/Card'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Spinner} from '@astryxdesign/core/Spinner'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {type ContractApprovalPolicy, type ContractApprovalPolicyLoadState, type ContractApprovalPolicyReadApi} from '../../contractApprovalPolicy'
import {ApprovalSettingsWriteError, type ApprovalPolicyFlags, type ApprovalSettingsWriteApi} from '../../approvalSettingsWrite'
import {RefreshButton} from '../../TableControls'
import {type ApprovalPolicySettingsMessage, ApprovalPolicySettingsForm} from './ApprovalPolicySettingsForm'

function policyFlags(policy: ContractApprovalPolicy): ApprovalPolicyFlags {
  return {companyName: policy.companyName, tradingStatus: policy.tradingStatus, address: policy.address, phone: policy.phone, contractUpdate: policy.contractUpdate, mainOwner: policy.mainOwner}
}

export function LiveApprovalPolicySettings({api, writeApi, canEdit}: {api: ContractApprovalPolicyReadApi; writeApi?: ApprovalSettingsWriteApi; canEdit: boolean}) {
  const [state, setState] = useState<ContractApprovalPolicyLoadState>({status: 'idle'})
  const [draft, setDraft] = useState<ApprovalPolicyFlags>()
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<ApprovalPolicySettingsMessage>()
  const load = useCallback((nextMessage?: ApprovalPolicySettingsMessage) => {
    setState({status: 'loading'})
    setMessage(nextMessage)
    void api.getActivePolicy()
      .then(policy => { setState({status: 'ready', policy}); setDraft(policyFlags(policy)) })
      .catch(() => setState({status: 'error', message: '承認設定を読み込めませんでした。'}))
  }, [api])

  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(() => {
      if (!cancelled) void load()
    })
    return () => { cancelled = true }
  }, [load])

  const save = async () => {
    if (state.status !== 'ready' || !draft || !writeApi) return
    setSaving(true)
    setMessage(undefined)
    try {
      const saved = await writeApi.saveNewVersion({policy: draft})
      load({kind: 'success', text: `保存しました（版${saved.version}）。`})
    } catch (error) {
      setMessage({kind: 'error', text: error instanceof ApprovalSettingsWriteError ? error.message : '承認設定を保存できませんでした。'})
    } finally {
      setSaving(false)
    }
  }

  const editable = canEdit && Boolean(writeApi)
  return <section aria-label="承認設定" style={{minWidth: 0}}>
    <Card padding={5}>
      <VStack gap={4}>
        <HStack hAlign="between" vAlign="start" gap={3} wrap="wrap">
          <VStack gap={1} style={{minWidth: 0, flex: '1 1 200px'}}>
            <Heading level={2}>承認が必要な変更</Heading>
            <Text type="supporting" color="secondary" as="p">チェックの付いた変更は、承認されてから反映されます。</Text>
          </VStack>
          <RefreshButton onClick={() => load()} disabled={state.status === 'loading' || saving}/>
        </HStack>
        {(state.status === 'loading' || state.status === 'idle') && (
          <HStack gap={3} vAlign="center" role="status">
            <Spinner size="sm"/>
            <Text color="secondary">読み込み中…</Text>
          </HStack>
        )}
        {state.status === 'error' && <Banner status="error" role="alert" title={state.message}/>}
        {state.status === 'ready' && draft && (
          <ApprovalPolicySettingsForm
            policy={state.policy}
            draft={draft}
            canEdit={editable}
            saving={saving}
            message={message}
            onToggle={key => setDraft(current => current ? {...current, [key]: !current[key]} : current)}
            onSave={() => void save()}
            onRevert={() => { setDraft(policyFlags(state.policy)); setMessage(undefined) }}
          />
        )}
      </VStack>
    </Card>
  </section>
}
