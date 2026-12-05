import {useEffect, useRef, useState, type FormEvent} from 'react'
import {MessageSquare, Trash2} from 'lucide-react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Divider} from '@astryxdesign/core/Divider'
import {EmptyState} from '@astryxdesign/core/EmptyState'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {TextArea} from '@astryxdesign/core/TextArea'
import {VStack} from '@astryxdesign/core/VStack'
import {BulletinBoardApiError, canDeleteBulletinPost, createBulletinPostRequestKey, type BulletinBoardScope, type BulletinPost} from '../../bulletinBoard'
import {dataverseBulletinBoardApi, type BulletinBoardApi} from '../../dataverseBulletinBoardApi'
import {Loading} from './components'
import {PermissionNotice} from './PermissionNotice'
import type {RecordWriteAccess} from '../../dataverseRecordAccess'

type LiveBulletinBoardLoadState =
  | {status: 'loading'}
  | {status: 'ready'; posts: BulletinPost[]}
  | {status: 'error'; message: string}

function formatBulletinPostDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '日時未取得'
    : new Intl.DateTimeFormat('ja-JP', {dateStyle: 'short', timeStyle: 'short'}).format(date)
}

export function LiveMessageBoard({scope, writeAccess, retryWriteAccess, readOnlyMessage, readOnly = false, currentUserId, isAdministrator = false, api = dataverseBulletinBoardApi}: {
  scope: BulletinBoardScope
  writeAccess: RecordWriteAccess | 'checking'
  retryWriteAccess: () => void
  readOnlyMessage?: string
  readOnly?: boolean
  currentUserId?: string
  isAdministrator?: boolean
  api?: BulletinBoardApi
}) {
  const [state, setState] = useState<LiveBulletinBoardLoadState>({status: 'loading'})
  const [body, setBody] = useState('')
  const [requestKey, setRequestKey] = useState(createBulletinPostRequestKey)
  const [refreshToken, setRefreshToken] = useState(0)
  const [saving, setSaving] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>()
  const [deletingId, setDeletingId] = useState<string>()
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [messageState, setMessageState] = useState<{kind: 'success' | 'error'; text: string}>()
  const partnerId = scope.partnerId
  const contactId = scope.contactId

  useEffect(() => () => { if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current) }, [])

  const armDelete = (postId: string) => {
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
    setConfirmDeleteId(postId)
    confirmTimerRef.current = setTimeout(() => setConfirmDeleteId(current => current === postId ? undefined : current), 3000)
  }

  const executeDelete = async (post: BulletinPost) => {
    if (!api.deletePost || deletingId) return
    if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current)
    setConfirmDeleteId(undefined)
    setDeletingId(post.id)
    setMessageState(undefined)
    try {
      await api.deletePost(post.id)
      setMessageState({kind: 'success', text: '投稿を削除しました。'})
      setRefreshToken(current => current + 1)
    } catch (error) {
      setMessageState({
        kind: 'error',
        text: error instanceof BulletinBoardApiError ? error.message : '投稿を削除できませんでした。もう一度お試しください。',
      })
    } finally {
      setDeletingId(undefined)
    }
  }

  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setState({status: 'loading'})
      setMessageState(undefined)
      try {
        const posts = await api.list({partnerId, contactId})
        if (!cancelled) setState({status: 'ready', posts})
      } catch {
        if (!cancelled) setState({status: 'error', message: '掲示板を読み込めませんでした。'})
      }
    })
    return () => { cancelled = true }
  }, [api, contactId, partnerId, refreshToken])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving || writeAccess !== 'write' || state.status !== 'ready' || !body.trim()) return
    setSaving(true)
    setMessageState(undefined)
    try {
      await api.create({...scope, body, requestKey})
      setBody('')
      setRequestKey(createBulletinPostRequestKey())
      setMessageState({kind: 'success', text: '投稿しました。'})
      setRefreshToken(current => current + 1)
    } catch (error) {
      if (error instanceof BulletinBoardApiError && error.code === 'permission-denied') retryWriteAccess()
      setMessageState({
        kind: 'error',
        text: error instanceof BulletinBoardApiError ? error.message : '投稿できませんでした。入力内容はそのままなので、もう一度お試しください。',
      })
    } finally {
      setSaving(false)
    }
  }

  const posts = state.status === 'ready' ? state.posts : []
  const title = scope.contactId ? '担当者の共有掲示板' : '取引先の共有掲示板'
  const composeDisabled = saving || state.status !== 'ready'

  // 入力欄を一番上に置き、その下に新しい投稿から順に並べる（2026-09-28、ユーザー要望）。
  return <VStack as="section" gap={4} aria-label="共有掲示板" style={{minWidth: 0}}>
    <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
      <Heading level={3}>{title}</Heading>
      {state.status === 'ready' && <Badge variant="neutral" label={`${posts.length}件`}/>}
    </HStack>
    {writeAccess === 'write' ? <form onSubmit={event => void submit(event)} style={{minWidth: 0}}>
      <VStack gap={3} style={{minWidth: 0}}>
        <TextArea
          label="新しい投稿"
          aria-label="共有掲示板に投稿"
          value={body}
          onChange={setBody}
          rows={3}
          maxLength={200}
          htmlMaxLength={200}
          placeholder="連絡事項を入力"
          isDisabled={composeDisabled}
        />
        <HStack hAlign="end">
          <Button
            variant="primary"
            type="submit"
            isDisabled={composeDisabled || !body.trim()}
            isLoading={saving}
            label={saving ? '投稿中…' : '投稿'}
          />
        </HStack>
      </VStack>
    </form> : <PermissionNotice
      message={writeAccess === 'checking' ? '掲示板に投稿できるか確認しています…'
        : writeAccess === 'read-only' ? (readOnlyMessage ?? 'この掲示板は閲覧専用です。投稿が必要な場合は取引先の主担当に依頼してください。')
          : '掲示板に投稿できるか確認できませんでした。'}
      onRetry={writeAccess === 'unknown' ? retryWriteAccess : undefined}
    />}
    <Divider/>
    {messageState && (
      <Banner
        status={messageState.kind === 'error' ? 'error' : 'success'}
        role={messageState.kind === 'error' ? 'alert' : 'status'}
        title={messageState.text}
      />
    )}
    {state.status === 'loading' && <Loading/>}
    {state.status === 'error' && (
      <VStack gap={3} style={{minWidth: 0}}>
        <Banner status="error" role="alert" title={state.message}/>
        <HStack hAlign="start">
          <Button
            variant="secondary"
            type="button"
            label="再読み込み"
            onClick={() => setRefreshToken(current => current + 1)}
          />
        </HStack>
      </VStack>
    )}
    {state.status === 'ready' && (
      posts.length ? (
        <VStack gap={2} style={{minWidth: 0}}>
          {posts.map(post => (
            <Card key={post.id} padding={3} variant="muted" style={{minWidth: 0}}>
              <article style={{minWidth: 0, overflowWrap: 'anywhere'}}>
                <VStack gap={1.5} style={{minWidth: 0}}>
                  <HStack hAlign="between" vAlign="center" gap={2} wrap="wrap" style={{minWidth: 0}}>
                    <Text weight="semibold" style={{minWidth: 0, overflowWrap: 'anywhere'}}>{post.author}</Text>
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      <Text as="span" type="supporting" color="secondary" style={{whiteSpace: 'nowrap'}}>
                        <time>{formatBulletinPostDate(post.createdAt)}</time>
                      </Text>
                      {!readOnly && api.deletePost && canDeleteBulletinPost(post, currentUserId, isAdministrator) && (
                        confirmDeleteId === post.id
                          ? <Button
                              variant="destructive"
                              size="sm"
                              type="button"
                              icon={<Trash2 size={14} aria-hidden="true" strokeWidth={1.8}/>}
                              label={deletingId === post.id ? '削除中…' : 'もう一度押して削除'}
                              isLoading={deletingId === post.id}
                              isDisabled={Boolean(deletingId)}
                              onClick={() => void executeDelete(post)}
                            />
                          : <Button
                              variant="ghost"
                              size="sm"
                              type="button"
                              icon={<Trash2 size={14} aria-hidden="true" strokeWidth={1.8}/>}
                              label="削除"
                              isDisabled={Boolean(deletingId)}
                              onClick={() => armDelete(post.id)}
                            />
                      )}
                    </HStack>
                  </HStack>
                  <Text
                    as="p"
                    type="body"
                    color="primary"
                    style={{minWidth: 0, margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word'}}
                  >
                    {post.body}
                  </Text>
                </VStack>
              </article>
            </Card>
          ))}
        </VStack>
      ) : (
        <EmptyState
          isCompact
          icon={<MessageSquare size={24} aria-hidden="true" strokeWidth={1.8}/>}
          title="表示できる投稿はありません。"
        />
      )
    )}
  </VStack>
}
