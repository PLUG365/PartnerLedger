import {useState} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {
  formatContactDuplicateReasons,
  formatPartnerDuplicateReasons,
  type ContactDuplicateCandidate,
  type PartnerDuplicateCheckResult,
} from '../../partnerDuplicateCheck'

export function PartnerDuplicateWarningPanel({
  result,
  busy = false,
  discardLabel = '破棄して戻る',
  proceedLabel = '別の会社なので、このまま登録',
  onDiscard,
  onProceed,
}: {
  result: PartnerDuplicateCheckResult
  busy?: boolean
  discardLabel?: string
  proceedLabel?: string
  onDiscard: () => void
  onProceed: () => void
}) {
  const [copiedEmail, setCopiedEmail] = useState('')

  const copyEmail = (email: string) => {
    void navigator.clipboard?.writeText(email).then(() => setCopiedEmail(email)).catch(() => {})
  }

  const hasVisible = result.visibleMatches.length > 0
  const title = hasVisible && result.hasHiddenMatch
    ? '同じ内容の取引先がすでに登録されている可能性があります。'
    : hasVisible
      ? '同じ内容の取引先がすでに登録されています。'
      : 'すでに別の担当者が同じ取引先を登録している可能性があります。'

  return <VStack gap={3} width="100%">
    <Banner status="warning" role="alert" title={title}/>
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
                <Text as="p" type="supporting" color="secondary">主担当：{match.mainOwnerName}</Text>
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
    <HStack gap={2} hAlign="end" wrap="wrap">
      <Button type="button" variant="secondary" label={discardLabel} isDisabled={busy} onClick={onDiscard}/>
      <Button type="button" variant="primary" label={busy ? '登録中…' : proceedLabel} isLoading={busy} isDisabled={busy} onClick={onProceed}/>
    </HStack>
  </VStack>
}

export function ContactDuplicateWarningPanel({
  candidates,
  busy = false,
  discardLabel = '破棄して戻る',
  proceedLabel = '別の担当者としてこのまま登録',
  onDiscard,
  onProceed,
}: {
  candidates: ContactDuplicateCandidate[]
  busy?: boolean
  discardLabel?: string
  proceedLabel?: string
  onDiscard: () => void
  onProceed: () => void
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
    <HStack gap={2} hAlign="end" wrap="wrap">
      <Button type="button" variant="secondary" label={discardLabel} isDisabled={busy} onClick={onDiscard}/>
      <Button type="button" variant="primary" label={busy ? '登録中…' : proceedLabel} isLoading={busy} isDisabled={busy} onClick={onProceed}/>
    </HStack>
  </VStack>
}
