import {Badge, type BadgeVariant} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {type ContractReadItem, type ContractReadLoadState} from '../../contractReadModel'
import {type ContractTypeReadItem} from '../../contractTypeReadModel'
import {type ContractApprovalPolicyLoadState} from '../../contractApprovalPolicy'
import {Info, Loading} from '../shared/components'
import {formatDirectoryDate} from '../shared/helpers'
import {useRecordWritePermission} from '../../dataverseRecordAccess'
import {PermissionNotice} from '../shared/PermissionNotice'
import {contractDeadlineAlerts, localDateKey} from '../../contractChange'

export type ContractTypeReadLoadState =
  | {status: 'idle'}
  | {status: 'loading'}
  | {status: 'ready'; contractTypes: ContractTypeReadItem[]}
  | {status: 'error'; message: string}

function contractStatusVariant(status: string): BadgeVariant {
  return status === '締結済み' ? 'success' : status === '終了' ? 'neutral' : 'warning'
}

function ContractChangeAction({contract, currentUserId, label, onChange}: {contract: ContractReadItem; currentUserId?: string; label: string; onChange: (contract: ContractReadItem) => void}) {
  const {access, retry} = useRecordWritePermission(currentUserId, 'pl_contract', contract.id)
  if (access === 'write') return <Button label={label} variant="secondary" size="sm" onClick={() => onChange(contract)}/>
  if (access === 'read-only') return <Text type="supporting" color="secondary">この契約は閲覧専用です。</Text>
  if (access === 'checking') return <Text type="supporting" role="status">契約の編集権限を確認しています…</Text>
  return <PermissionNotice message="この契約の編集権限を確認できませんでした。" onRetry={retry}/>
}

export function LiveContractReadSection({state, contractTypeState, approvalPolicyState, onRegister, onRequestUpdate, onDirectUpdate, currentUserId, today = new Date()}: {state: ContractReadLoadState; contractTypeState?: ContractTypeReadLoadState; approvalPolicyState?: ContractApprovalPolicyLoadState; onRegister?: () => void; onRequestUpdate?: (contract: ContractReadItem) => void; onDirectUpdate?: (contract: ContractReadItem) => void; currentUserId?: string; today?: Date}) {
  const todayKey = localDateKey(today)
  const contracts = state.status === 'ready' ? state.contracts : []
  const canRegister = Boolean(onRegister && contractTypeState?.status === 'ready' && contractTypeState.contractTypes.length)
  const onChangeContract = onRequestUpdate ?? onDirectUpdate
  const policyLoading = approvalPolicyState?.status === 'loading' || approvalPolicyState?.status === 'idle'

  return <VStack as="section" gap={4} aria-label="契約一覧">
    <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
      <Heading level={3}>契約・期限</Heading>
      {canRegister && <Button label="契約を登録" variant="primary" onClick={onRegister}/>}
    </HStack>
    {contractTypeState?.status === 'error' && <Banner status="error" role="alert" title={contractTypeState.message}/>}
    {onRegister === undefined && contractTypeState?.status === 'ready' && !contractTypeState.contractTypes.length && <Banner status="info" title="契約種類が登録されていないため、契約を登録できません。システム管理者が「設定」から契約種類を追加してください。"/>}
    {approvalPolicyState?.status === 'error' && <Banner status="error" role="alert" title={approvalPolicyState.message}/>}
    {(state.status === 'idle' || state.status === 'loading' || policyLoading) && <Loading/>}
    {state.status === 'error' && <Banner status="error" role="alert" title={state.message}/>}
    {state.status === 'ready' && !policyLoading && (contracts.length ? <VStack gap={3}>
      {contracts.map(contract => <Card key={contract.id} padding={5}>
        <VStack as="article" gap={4}>
          <HStack hAlign="between" vAlign="start" gap={3} wrap="wrap">
            <VStack gap={1} hAlign="start" style={{minWidth: 0}}>
              <Badge label={contract.status} variant={contractStatusVariant(contract.status)}/>
              <Heading level={4}>{contract.name}</Heading>
              {contract.contractTypeName && <Text type="supporting">{contract.contractTypeName}</Text>}
              {(() => {
                const alerts = contractDeadlineAlerts(contract, todayKey)
                return alerts.length ? <HStack gap={2} wrap="wrap" aria-label="期限のお知らせ">
                  {alerts.map(alert => <Badge key={alert.label} label={alert.text} variant={alert.tone}/>)}
                </HStack> : null
              })()}
            </VStack>
            {contract.status === '締結済み' && onChangeContract && <HStack gap={2} wrap="wrap">
              <ContractChangeAction contract={contract} currentUserId={currentUserId} label={onRequestUpdate ? "更新・終了判断を申請" : "更新・終了判断を登録"} onChange={onChangeContract}/>
            </HStack>}
          </HStack>
          <dl className="detail-grid">
            <Info label="契約終了日" value={formatDirectoryDate(contract.endDate)}/>
            <Info label="解約通知期限" value={formatDirectoryDate(contract.noticeDate)}/>
            <Info label="更新判断期限" value={formatDirectoryDate(contract.decisionDate)}/>
            <Info label="自動更新" value={contract.autoRenew === undefined ? '—' : contract.autoRenew ? 'あり' : 'なし'}/>
            <div className="contract-link-item" style={{gridColumn: '1 / -1'}}>
              <dt>契約書リンク</dt>
              <dd>{contract.link && /^https?:\/\//i.test(contract.link) ? <a href={contract.link} target="_blank" rel="noopener noreferrer">{contract.link}</a> : contract.link ?? '未登録'}</dd>
            </div>
          </dl>
        </VStack>
      </Card>)}
    </VStack> : <EmptyState title="表示できる契約がありません。" headingLevel={4} isCompact/>)}
  </VStack>
}
