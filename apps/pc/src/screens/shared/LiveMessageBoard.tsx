import {useEffect, useState, type FormEvent} from 'react'
import {BulletinBoardApiError, createBulletinPostRequestKey, type BulletinBoardScope, type BulletinPost} from '../../bulletinBoard'
import {dataverseBulletinBoardApi, type BulletinBoardApi} from '../../dataverseBulletinBoardApi'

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

export function LiveMessageBoard({scope, api = dataverseBulletinBoardApi}: {scope: BulletinBoardScope; api?: BulletinBoardApi}) {
  const [state, setState] = useState<LiveBulletinBoardLoadState>({status: 'loading'})
  const [body, setBody] = useState('')
  const [requestKey, setRequestKey] = useState(createBulletinPostRequestKey)
  const [refreshToken, setRefreshToken] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const partnerId = scope.partnerId
  const contactId = scope.contactId

  useEffect(() => {
    let cancelled = false
    void Promise.resolve().then(async () => {
      if (cancelled) return
      setState({status: 'loading'})
      setMessage('')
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
    if (saving || state.status !== 'ready' || !body.trim()) return
    setSaving(true)
    setMessage('')
    try {
      await api.create({...scope, body, requestKey})
      setBody('')
      setRequestKey(createBulletinPostRequestKey())
      setMessage('投稿しました。')
      setRefreshToken(current => current + 1)
    } catch (error) {
      setMessage(error instanceof BulletinBoardApiError ? error.message : '投稿できませんでした。入力内容はそのままなので、もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  const posts = state.status === 'ready' ? state.posts : []
  const title = scope.contactId ? '担当者の共有掲示板' : '取引先の共有掲示板'
  // 入力欄を一番上に置き、その下に新しい投稿から順に並べる（2026-09-28、ユーザー要望）。
  return <section className="message-board" aria-label="共有掲示板"><div className="message-board-heading"><div><h3>{title}</h3></div>{state.status === 'ready' && <span className="status-chip">{posts.length}件</span>}</div><form className="message-compose" onSubmit={event => void submit(event)}><fieldset disabled={saving || state.status !== 'ready'}><label>新しい投稿<textarea aria-label="共有掲示板に投稿" value={body} onChange={event => setBody(event.target.value)} rows={3} maxLength={200} placeholder="連絡事項を入力"/></label><div><span/><button className="primary-button" type="submit" disabled={!body.trim() || saving}>{saving ? '投稿中…' : '投稿'}</button></div></fieldset></form>{message && <p className="settings-message" role="status">{message}</p>}{state.status === 'loading' && <p className="empty-state" role="status">読み込み中…</p>}{state.status === 'error' && <div className="directory-live-state" role="alert"><b>{state.message}</b><button className="secondary-button" type="button" onClick={() => setRefreshToken(current => current + 1)}>再読み込み</button></div>}{state.status === 'ready' && <div className="message-list">{posts.length ? posts.map(post => <article key={post.id}><div><b>{post.author}</b><time>{formatBulletinPostDate(post.createdAt)}</time></div><p>{post.body}</p></article>) : <p className="empty-state">投稿はありません。</p>}</div>}</section>
}
