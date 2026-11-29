import {useContext, useState} from 'react'
import {Avatar} from '@astryxdesign/core/Avatar'
import {Button} from '@astryxdesign/core/Button'
import {HoverCard} from '@astryxdesign/core/HoverCard'
import {HStack} from '@astryxdesign/core/HStack'
import {Spinner} from '@astryxdesign/core/Spinner'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {Mail, MessageSquare} from 'lucide-react'
import {teamsChatLink, type PersonSummary} from '../../peopleDirectory'
import {PeopleApiContext} from './peopleContext'

type CardState = {status: 'idle' | 'loading'} | {status: 'ready'; person: PersonSummary} | {status: 'error'}

/**
 * 社内の人の名前。マウスを乗せる・タップする・キーボードで選ぶと、表示名・メールアドレス・役職の小窓を出す。
 * 顔写真は出さない（新しいコネクタが要るため、2026-11-29 決定）。頭文字のアイコンにする。
 */
export function PersonName({userId, name, fallback = '—'}: {userId?: string; name?: string; fallback?: string}) {
  const api = useContext(PeopleApiContext)
  const [state, setState] = useState<CardState>({status: 'idle'})
  const [copied, setCopied] = useState(false)
  if (!name) return <>{fallback}</>
  if (!api || !userId) return <>{name}</>

  const load = (isOpen: boolean) => {
    if (!isOpen || state.status === 'loading' || state.status === 'ready') return
    setState({status: 'loading'})
    api.getPerson(userId)
      .then(person => setState({status: 'ready', person}))
      .catch(() => setState({status: 'error'}))
  }
  const copy = (email: string) => {
    void navigator.clipboard?.writeText(email).then(() => setCopied(true)).catch(() => {})
  }

  const person = state.status === 'ready' ? state.person : undefined
  const content = <VStack gap={3} style={{minWidth: 240, maxWidth: 320}}>
    <HStack gap={3} vAlign="center">
      <Avatar name={person?.name ?? name} size="md"/>
      <VStack gap={0} style={{minWidth: 0}}>
        <Text weight="semibold" style={{overflowWrap: 'anywhere'}}>{person?.name ?? name}</Text>
        {person?.jobTitle && <Text type="supporting" color="secondary" style={{overflowWrap: 'anywhere'}}>{person.jobTitle}</Text>}
      </VStack>
    </HStack>
    {state.status === 'loading' && <HStack gap={2} vAlign="center" role="status"><Spinner size="sm"/><Text type="supporting" color="secondary">読み込み中…</Text></HStack>}
    {state.status === 'error' && <Text type="supporting" color="secondary" role="status">この人の詳しい情報を読み込めませんでした。</Text>}
    {person && (person.email ? <VStack gap={2}>
      <Text type="supporting" style={{overflowWrap: 'anywhere'}}>{person.email}</Text>
      <HStack gap={2} wrap="wrap">
        <Button size="sm" variant="secondary" label="メール" icon={<Mail size={16} aria-hidden="true"/>} href={`mailto:${person.email}`}/>
        <Button size="sm" variant="secondary" label="Teams でチャット" icon={<MessageSquare size={16} aria-hidden="true"/>} href={teamsChatLink(person.email)} target="_blank"/>
        <Button size="sm" variant="ghost" label={copied ? 'コピーしました' : 'アドレスをコピー'} onClick={() => copy(person.email!)}/>
      </HStack>
    </VStack> : <Text type="supporting" color="secondary">メールアドレスが登録されていません。</Text>)}
  </VStack>

  return <HoverCard content={content} touchTrigger="tap" focusTrigger="auto" label={`${name}の情報`} onOpenChange={load} placement="below">
    <button type="button" className="person-name">{name}</button>
  </HoverCard>
}
