import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Image as ImageIcon, X } from 'lucide-react'
import { Card } from '@astryxdesign/core/Card'
import { VStack } from '@astryxdesign/core/VStack'
import { HStack } from '@astryxdesign/core/HStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { BUSINESS_CARD_IMAGE_MAX_BYTES, type BusinessCardCaptureApi, type BusinessCardCaptureResult } from './businessCardCapture'
import { BUSINESS_CARD_BULK_MAX_FILES, type BusinessCardBulkCaptureApi, type BusinessCardBulkCaptureFile, type BusinessCardBulkCaptureItemResult } from './businessCardBulkCapture'
import type { BusinessCardOcrJobCreateResult } from './businessCardOcrJobApi'
import { blocksResubmission, createOcrJobAfterCapture, submitBusinessCardImages, type BusinessCardIntakeResult, type BusinessCardOcrJobLauncher } from './businessCardIntake'

type SuccessfulCapture = Extract<BusinessCardCaptureResult, {success: true}>
type ResultRow = {captureKey: string; fileName: string; accepted: boolean; detail?: string; capture?: SuccessfulCapture}

function createKey(prefix: string): string {
  const id = typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  return `${prefix}-${id}`
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function bulkItemCapture(batchKey: string, item: BusinessCardBulkCaptureItemResult): SuccessfulCapture | undefined {
  if (!item.success || !item.captureId || !item.inputVersionId) return undefined
  return {success: true, batchKey, captureKey: item.captureKey, batchId: item.batchId, captureId: item.captureId, inputVersionId: item.inputVersionId}
}

/** 1枚でも複数枚でも同じ形で結果を並べる。全体が失敗した場合は空で、エラー表示に任せる。 */
function resultRows(intake: BusinessCardIntakeResult, files: BusinessCardBulkCaptureFile[]): ResultRow[] {
  if (intake.mode === 'single') {
    const file = files[0]
    return intake.result.success ? [{captureKey: intake.result.captureKey, fileName: file?.file.name ?? '', accepted: true, capture: intake.result}] : []
  }
  if (!intake.result.success) return []
  const batchKey = intake.result.batchKey
  return intake.result.items.map(item => ({
    captureKey: item.captureKey,
    fileName: item.fileName,
    accepted: item.success,
    detail: item.success ? undefined : item.kind === 'result-unknown' ? '受付できたか確認できませんでした' : '受け付けられませんでした',
    capture: bulkItemCapture(batchKey, item),
  }))
}

function failureHint(intake: BusinessCardIntakeResult) {
  if (intake.result.success) return ''
  if (intake.result.kind === 'result-unknown') return '処理待ちに表示されているか確認してから、必要なら画像を選び直してやり直してください。'
  if (intake.result.kind === 'invalid-input') return '画像を選び直してください。'
  return 'もう一度お試しください。'
}

function ocrStartNotice(result: BusinessCardOcrJobCreateResult | undefined): string | undefined {
  if (!result || result.success) return undefined
  if (result.reason === 'job-already-queued' || result.reason === 'processing-in-progress' || result.reason === 'state-changed') return undefined
  if (result.kind === 'operation-failed') return '読み取りの開始時にエラーが発生しました。'
  return '読み取りの開始状況を確認できませんでした。'
}

/**
 * 名刺画像の受付。1枚なら1枚用、2枚以上なら一括用の受付を使い、受け付けた名刺ごとに読み取りを始める。
 */
export function DataverseBusinessCardRegistration({api, bulkApi, onCreateOcrJob, onOpenQueue}: {api: BusinessCardCaptureApi; bulkApi: BusinessCardBulkCaptureApi; onCreateOcrJob?: BusinessCardOcrJobLauncher; onOpenQueue: () => void}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<BusinessCardBulkCaptureFile[]>([])
  const [batchKey, setBatchKey] = useState(() => createKey('PL-PC-BATCH'))
  const [intake, setIntake] = useState<BusinessCardIntakeResult>()
  const [ocrNotices, setOcrNotices] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)

  const reset = (next: BusinessCardBulkCaptureFile[]) => {
    setFiles(next)
    setBatchKey(createKey('PL-PC-BATCH'))
    setIntake(undefined)
    setOcrNotices({})
  }
  const selectFiles = (event: ChangeEvent<HTMLInputElement>) => {
    reset(Array.from(event.currentTarget.files ?? []).map(file => ({file, captureKey: createKey('PL-PC-CAP')})))
    event.currentTarget.value = ''
  }
  const removeFile = (captureKey: string) => reset(files.filter(file => file.captureKey !== captureKey))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!files.length || submitting || blocksResubmission(intake)) return
    setSubmitting(true)
    setIntake(undefined)
    setOcrNotices({})
    try {
      const next = await submitBusinessCardImages({batchKey, files}, api, bulkApi)
      setIntake(next)
      if (!onCreateOcrJob) return
      for (const row of resultRows(next, files)) {
        if (!row.capture) continue
        const notice = ocrStartNotice(await createOcrJobAfterCapture(row.capture, onCreateOcrJob))
        if (notice) setOcrNotices(current => ({...current, [row.captureKey]: notice}))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const tooMany = files.length > BUSINESS_CARD_BULK_MAX_FILES
  const canSubmit = files.length > 0 && !tooMany && !submitting && !blocksResubmission(intake)
  const accepted = intake?.result.success === true
  const rows = intake ? resultRows(intake, files) : []
  const rejected = rows.filter(row => !row.accepted).length

  return <section className="bulk-intake-layout card-intake-layout">
    <Card padding={6} elevation="low">
      <form aria-label="名刺画像の受付" onSubmit={submit}>
        <VStack gap={4}>
          <HStack gap={3} vAlign="center">
            <span className="image-intake-icon" style={{flexShrink: 0}}><ImageIcon aria-hidden="true" strokeWidth={1.8}/></span>
            <VStack gap={1} style={{minWidth: 0}}>
              <Heading level={2}>名刺画像を選択</Heading>
              <Text type="supporting" color="secondary" as="p">
                1枚でも、まとめて{BUSINESS_CARD_BULK_MAX_FILES}枚までも受け付けます（1枚あたり{fileSize(BUSINESS_CARD_IMAGE_MAX_BYTES)}まで）。読み取った内容は、ホームの処理待ちから確認して登録します。
              </Text>
            </VStack>
          </HStack>

          <HStack hAlign="start">
            <Button
              variant="primary"
              type="button"
              label={files.length ? '画像を選び直す' : '画像を選択'}
              icon={<ImageIcon size={16} aria-hidden="true" strokeWidth={1.8}/>}
              isDisabled={submitting}
              onClick={() => fileInputRef.current?.click()}
            />
            <input
              ref={fileInputRef}
              className="sr-only"
              tabIndex={-1}
              aria-label="名刺画像を選択"
              type="file"
              accept="image/*"
              multiple
              disabled={submitting}
              onChange={selectFiles}
            />
          </HStack>

          <Card variant="muted" padding={4}>
            {files.length ? (
              <VStack as="ol" gap={2} style={{margin: 0, padding: 0, listStyle: 'none'}}>
                {files.map(selected => (
                  <HStack
                    key={selected.captureKey}
                    as="li"
                    gap={3}
                    vAlign="center"
                    hAlign="between"
                    paddingBlock={1.5}
                    style={{borderBottom: '1px solid var(--color-border)', minWidth: 0}}
                  >
                    <HStack gap={2} vAlign="center" wrap="wrap" style={{minWidth: 0, overflowWrap: 'anywhere'}}>
                      <Text weight="semibold">{selected.file.name}</Text>
                      <Text type="supporting" color="secondary">{fileSize(selected.file.size)}</Text>
                    </HStack>
                    <IconButton
                      variant="ghost"
                      size="sm"
                      label={`${selected.file.name}を選択から外す`}
                      icon={<X size={16} aria-hidden="true" strokeWidth={1.8}/>}
                      isDisabled={submitting || accepted}
                      onClick={() => removeFile(selected.captureKey)}
                    />
                  </HStack>
                ))}
              </VStack>
            ) : (
              <EmptyState
                title="PNG、JPEGなどの画像を選択してください。"
                description="複数枚まとめて選べます。"
                icon={<ImageIcon size={24} aria-hidden="true" strokeWidth={1.8}/>}
                isCompact
              />
            )}
          </Card>

          {tooMany && (
            <Banner
              status="error"
              role="alert"
              title={`${BUSINESS_CARD_BULK_MAX_FILES}枚までにしてください（${files.length}枚選択中）。`}
            />
          )}

          <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
            <Badge variant={tooMany ? 'error' : files.length ? 'info' : 'neutral'} label={`${files.length}枚を選択`}/>
            <Button
              variant="primary"
              type="submit"
              label={submitting ? '受付中…' : accepted ? '受付済み' : files.length > 1 ? `${files.length}枚を受け付ける` : '受け付ける'}
              isDisabled={!canSubmit && !submitting}
              isLoading={submitting}
            />
          </HStack>

          {intake && !intake.result.success && (
            <Banner
              status="error"
              role="alert"
              title={intake.result.message}
              description={failureHint(intake)}
            />
          )}

          {accepted && (
            <VStack gap={3}>
              <Banner
                status={rejected ? 'warning' : 'success'}
                role="status"
                title={rejected ? `${rows.length - rejected}枚を受け付けました。${rejected}枚は受け付けられませんでした。` : rows.length > 1 ? `${rows.length}枚を受け付けました。` : '受け付けました。'}
                description={`${rejected ? '受け付けられなかった画像は、選び直してもう一度受け付けてください。' : ''}読み取りの状況は、ホームの「処理待ち」で確認できます。`}
              />
              <HStack hAlign="start">
                <Button variant="secondary" type="button" label="処理待ちを確認" onClick={onOpenQueue}/>
              </HStack>
              <Card variant="muted" padding={4}>
                <VStack as="ol" gap={2} style={{margin: 0, padding: 0, listStyle: 'none'}}>
                  {rows.map(row => (
                    <HStack key={row.captureKey} as="li" gap={2} vAlign="center" wrap="wrap" style={{minWidth: 0, overflowWrap: 'anywhere'}}>
                      <Text weight="semibold">{row.fileName}</Text>
                      <Badge variant={row.accepted ? 'success' : 'error'} label={row.accepted ? '受付済み' : row.detail}/>
                      {ocrNotices[row.captureKey] && <Text type="supporting" color="secondary" role="status">{ocrNotices[row.captureKey]}</Text>}
                    </HStack>
                  ))}
                </VStack>
              </Card>
            </VStack>
          )}
        </VStack>
      </form>
    </Card>
  </section>
}
