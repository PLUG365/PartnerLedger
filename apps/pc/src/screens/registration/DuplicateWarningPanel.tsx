import {useEffect, useState} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {
  formatContactDuplicateReasons,
  exactNameRejectionMessage,
  formatPartnerDuplicateReasons,
  hasExactNameMatch,
  type ContactDuplicateCandidate,
  type PartnerDuplicateCheckResult,
} from '../../partnerDuplicateCheck'
import {PersonName} from '../shared/PersonName'

type DuplicateWarningActionProps = {
  busy?: boolean
  discardLabel?: string
  proceedLabel?: string
  /** 取り消しにくい破棄（名刺を処理待ちから外すなど）は2回押しにする。1回目で文言が変わり、3秒で戻る。 */
  confirmDiscard?: boolean
  onDiscard: () => void
  onProceed: () => void
  /** 指定すると「入力に戻る」を出す（警告だけ閉じて入力を直す）。 */
  onBack?: () => void
}

function DuplicateWarningActions({busy = false, discardLabel, proceedLabel, confirmDiscard = false, onDiscard, onProceed, onBack, canProceed = true}: DuplicateWarningActionProps & {discardLabel: string; proceedLabel: string; canProceed?: boolean}) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const timer = window.setTimeout(() => setArmed(false), 3000)
    return () => window.clearTimeout(timer)
  }, [armed])
  const discard = () => {
    if (confirmDiscard && !armed) { setArmed(true); return }
    setArmed(false)
    onDiscard()
  }
  return <HStack gap={2} hAlign="end" wrap="wrap">
    {onBack && <Button type="button" variant="ghost" label="入力に戻る" isDisabled={busy} onClick={onBack}/>}
    <Button
      type="button"
      variant={armed ? 'destructive' : 'secondary'}
      label={armed ? 'もう一度押すと外します' : discardLabel}
      isDisabled={busy}
      onClick={discard}
    />
    {canProceed && <Button type="button" variant="primary" label={busy ? '処理中…' : proceedLabel} isLoading={busy} isDisabled={busy} onClick={onProceed}/>}
  </HStack>
}

export function PartnerDuplicateWarningPanel({
  result,
  companyName,
  discardLabel = '破棄して戻る',
  proceedLabel = '別の会社なので、このまま登録',
  ...actions
}: DuplicateWarningActionProps & {
  result: PartnerDuplicateCheckResult
  /** 入力した会社名。閲覧できる取引先と完全に同じ名前なら、サーバーが拒否するので「このまま登録」を出さない。 */
  companyName?: string
}) {
  const [copiedEmail, setCopiedEmail] = useState('')

  const copyEmail = (email: string) => {
    void navigator.clipboard?.writeText(email).then(() => setCopiedEmail(email)).catch(() => {})
  }

  const hasVisible = result.visibleMatches.length > 0
  const exactName = hasExactNameMatch(result, companyName)
  const title = hasVisible && result.hasHiddenMatch
    ? '同じ内容の取引先がすでに登録されている可能性があります。'
    : hasVisible
      ? '同じ内容の取引先がすでに登録されています。'
      : 'すでに別の担当者が同じ取引先を登録している可能性があります。'

  return <VStack gap={3} width="100%">
    {exactName
      ? <Banner status="error" role="alert" title={exactNameRejectionMessage}/>
      : <Banner status="warning" role="alert" title={title}/>}
    {hasVisible && (
      <Card variant="muted" padding={4} style={{minWidth: 0}}>
        <VStack gap={3}>
          <Text weight="semibold">閲覧できる取引先の一致候補</Text>
          {result.visibleMatches.map(match => (
            <div key={match.partnerId} style={{minWidth: 0, overflowWrap: 'anywhere'}}>
              <HStack gap={2} vAlign="center" wrap="wrap">
                <Text weight="semibold">{match.partnerName}</Text>
                <Badge variant="warning" label={formatPartnerDuplicateReasons(match.reasons)}/>
              </HStack>
              {match.mainOwnerName && (
                <Text as="p" type="supporting" color="secondary">主担当：<PersonName userId={match.mainOwnerId} name={match.mainOwnerName}/></Text>
              )}
            </div>
          ))}
        </VStack>
      </Card>
    )}
    {result.hasHiddenMatch && (
      <Card variant="muted" padding={4} style={{minWidth: 0}}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text weight="semibold">閲覧権限のない取引先と一致しました</Text>
            <Badge variant="warning" label={formatPartnerDuplicateReasons(result.hiddenReasons)}/>
          </HStack>
          {result.contactsToRequestAccess.length > 0 ? (
            <>
              <Text as="p" type="supporting" color="secondary">
                重複登録を防ぐため、先に以下の主担当へ閲覧・編集の共有を依頼してください。
              </Text>
              {result.contactsToRequestAccess.map(contact => (
                <VStack key={`${contact.mainOwnerName}-${contact.mainOwnerEmail}`} gap={1} style={{minWidth: 0, overflowWrap: 'anywhere'}}>
                  <Text weight="semibold">主担当：{contact.mainOwnerName}</Text>
                  <HStack gap={2} vAlign="center" wrap="wrap">
                    <Text type="supporting" color="secondary">{contact.mainOwnerEmail}</Text>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      label={copiedEmail === contact.mainOwnerEmail ? 'コピーしました' : 'メールをコピー'}
                      onClick={() => copyEmail(contact.mainOwnerEmail)}
                    />
                    <a
                      href={`mailto:${encodeURIComponent(contact.mainOwnerEmail)}?subject=${encodeURIComponent('PartnerLedger 取引先の共有依頼')}`}
                      style={{fontSize: 13, fontWeight: 600, color: 'var(--color-text-accent)'}}
                    >
                      メールを作成
                    </a>
                  </HStack>
                </VStack>
              ))}
            </>
          ) : (
            <Text as="p" type="supporting" color="secondary">
              主担当の連絡先を確認できませんでした。システム管理者へお問い合わせください。
            </Text>
          )}
        </VStack>
      </Card>
    )}
    <DuplicateWarningActions discardLabel={discardLabel} proceedLabel={proceedLabel} {...actions} canProceed={!exactName}/>
  </VStack>
}

export function ContactDuplicateWarningPanel({
  candidates,
  discardLabel = '破棄して戻る',
  proceedLabel = '別の担当者としてこのまま登録',
  ...actions
}: DuplicateWarningActionProps & {
  candidates: ContactDuplicateCandidate[]
}) {
  return <VStack gap={3} width="100%">
    <Banner status="warning" role="alert" title="同じ取引先に似た担当者がすでに登録されています。"/>
    <Card variant="muted" padding={4} style={{minWidth: 0}}>
      <VStack gap={3}>
        {candidates.map(candidate => (
          <div key={candidate.contactId} style={{minWidth: 0, overflowWrap: 'anywhere'}}>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Text weight="semibold">{candidate.name}</Text>
              <Badge variant="warning" label={formatContactDuplicateReasons(candidate.reasons)}/>
            </HStack>
            <Text as="p" type="supporting" color="secondary">
              {[candidate.departmentRole, candidate.email].filter(Boolean).join(' · ') || '部署・メール未登録'}
            </Text>
          </div>
        ))}
      </VStack>
    </Card>
    <DuplicateWarningActions discardLabel={discardLabel} proceedLabel={proceedLabel} {...actions}/>
  </VStack>
}
