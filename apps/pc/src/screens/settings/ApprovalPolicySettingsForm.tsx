import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {CheckboxInput} from '@astryxdesign/core/CheckboxInput'
import {Divider} from '@astryxdesign/core/Divider'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {type ContractApprovalPolicy} from '../../contractApprovalPolicy'
import {type ApprovalPolicyFlags} from '../../approvalSettingsWrite'
import {type PartnerEditTarget} from '../partners/LivePartnerDetail'

type ApprovalTarget = PartnerEditTarget | 'contractUpdate'

const approvalTargetKeys: ApprovalTarget[] = ['companyName', 'tradingStatus', 'address', 'phone', 'mainOwner', 'contractUpdate']

const approvalTargetLabels: Record<ApprovalTarget, string> = { companyName: '会社名の変更', tradingStatus: '取引状態の変更', address: '住所の変更', phone: '代表電話の変更', mainOwner: '主担当の変更', contractUpdate: '契約の更新・終了判断' }

export type ApprovalPolicySettingsMessage = {kind: 'success' | 'error'; text: string}

/** 承認設定の表示・変更欄。管理者（canEdit）だけがチェックを変えて保存できる。 */
export function ApprovalPolicySettingsForm({policy, draft, canEdit, saving, message, onToggle, onSave, onRevert}: {policy: ContractApprovalPolicy; draft: ApprovalPolicyFlags; canEdit: boolean; saving: boolean; message?: ApprovalPolicySettingsMessage; onToggle: (key: ApprovalTarget) => void; onSave: () => void; onRevert: () => void}) {
  const changed = approvalTargetKeys.some(key => draft[key] !== policy[key])
  const enabledCount = approvalTargetKeys.filter(key => draft[key]).length
  return <VStack gap={4}>
    <VStack gap={2}>
      {approvalTargetKeys.map(key => (
        <CheckboxInput
          key={key}
          label={approvalTargetLabels[key]}
          value={draft[key]}
          isDisabled={!canEdit || saving}
          onChange={() => onToggle(key)}
        />
      ))}
    </VStack>
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" wrap="wrap">
        <Badge variant="info" label={`承認が必要 ${enabledCount}件`}/>
        <Badge variant="neutral" label={policy.settingsVersion > 0 ? `現在の設定：版${policy.settingsVersion}` : '現在の設定：既定値'}/>
      </HStack>
      <Text type="supporting" color="secondary" as="p">
        {canEdit ? '変更は、これから提出する申請に使われます。' : 'この設定は管理者が変更します。'}
      </Text>
    </VStack>
    {canEdit && changed && <VStack gap={3}>
      <Divider/>
      <Banner
        status="warning"
        title="承認待ちの申請は、承認されても反映されず「反映失敗」になります。"
        description="差戻し中の申請は再提出できなくなるため、取り下げて出し直してもらいます。"
      />
      <HStack gap={2} wrap="wrap">
        <Button variant="primary" type="button" label={saving ? '保存中…' : '保存する'} isDisabled={saving} isLoading={saving} onClick={onSave}/>
        <Button variant="secondary" type="button" label="元に戻す" isDisabled={saving} onClick={onRevert}/>
      </HStack>
    </VStack>}
    {message && (
      <Banner
        status={message.kind === 'success' ? 'success' : 'error'}
        role={message.kind === 'success' ? 'status' : 'alert'}
        title={message.text}
      />
    )}
  </VStack>
}
