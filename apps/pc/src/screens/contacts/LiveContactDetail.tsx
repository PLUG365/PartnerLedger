import {useState, type FormEvent} from 'react'
import {Badge, type BadgeVariant} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Button} from '@astryxdesign/core/Button'
import {Card} from '@astryxdesign/core/Card'
import {Divider} from '@astryxdesign/core/Divider'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {IconButton} from '@astryxdesign/core/IconButton'
import {Selector} from '@astryxdesign/core/Selector'
import {Tab, TabList} from '@astryxdesign/core/TabList'
import {Text} from '@astryxdesign/core/Text'
import {TextInput} from '@astryxdesign/core/TextInput'
import {VStack} from '@astryxdesign/core/VStack'
import {type ContactDirectoryItem} from '../../contactDirectory'
import {ContactUpdateApiError, type ContactUpdateApi, type ContactUpdateRequest, type ContactUpdateResult} from '../../contactUpdateApi'
import {dataverseContactUpdateApi} from '../../dataverseContactUpdateApi'
import {dataverseBulletinBoardApi, type BulletinBoardApi} from '../../dataverseBulletinBoardApi'
import {nameInitial} from '../../displayText'
import {X} from 'lucide-react'
import {formatDirectoryDate} from '../shared/helpers'
import {Info} from '../shared/components'
import {LiveMessageBoard} from '../shared/LiveMessageBoard'

const contactStatusOptions = [
  {value: '在籍', label: '在籍'},
  {value: '休職', label: '休職'},
  {value: '退職', label: '退職'},
]

function contactStatusBadgeVariant(status: ContactDirectoryItem['status']): BadgeVariant {
  return status === '在籍' ? 'success' : status === '休職' ? 'neutral' : status === '退職' ? 'error' : 'warning'
}

export function LiveContactDetail({contact, api = dataverseContactUpdateApi, bulletinBoardApi = dataverseBulletinBoardApi, onUpdated = () => {}, onClose}: {contact: ContactDirectoryItem; api?: ContactUpdateApi; bulletinBoardApi?: BulletinBoardApi; onUpdated?: (result: ContactUpdateResult) => void; onClose: () => void}) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<'基本情報' | '掲示板'>('基本情報')
  const [name, setName] = useState(contact.name)
  const [status, setStatus] = useState(contact.status === '未設定' ? '' : contact.status)
  const [departmentRole, setDepartmentRole] = useState(contact.departmentRole ?? '')
  const [email, setEmail] = useState(contact.email ?? '')
  const [phone, setPhone] = useState(contact.phone ?? '')

  const openEdit = () => {
    setName(contact.name)
    setStatus(contact.status === '未設定' ? '' : contact.status)
    setDepartmentRole(contact.departmentRole ?? '')
    setEmail(contact.email ?? '')
    setPhone(contact.phone ?? '')
    setMessage('')
    setEditing(true)
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    if (!name.trim()) {
      setMessage('氏名を指定してください。')
      return
    }
    if (!status) {
      setMessage('在籍状態を選択してください。')
      return
    }
    setSaving(true)
    setMessage('')
    try {
      const result = await api.update({
        contactId: contact.id,
        name,
        status: status as ContactUpdateRequest['status'],
        departmentRole,
        email,
        phone,
      })
      onUpdated(result)
    } catch (error) {
      setMessage(error instanceof ContactUpdateApiError ? error.message : '担当者を保存できませんでした。入力内容はそのままなので、もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  return <Card padding={0} className="detail-panel detail-drawer contact-detail-drawer" role="dialog" aria-modal="true" aria-label={`${contact.name}の詳細`}>
    <div className="contact-detail-header">
      <span className="contact-avatar contact-avatar-large" aria-hidden="true">{nameInitial(contact.name)}</span>
      <div>
        <Heading level={2}>{contact.name}</Heading>
        <Text as="p" type="supporting" color="secondary">{contact.partnerName} · {contact.departmentRole ?? '部署・役職未登録'}</Text>
      </div>
      <div className="detail-title-actions">
        <Badge label={contact.status} variant={contactStatusBadgeVariant(contact.status)}/>
        <IconButton
          label="詳細を閉じる"
          tooltip="詳細を閉じる"
          variant="ghost"
          icon={<X className="nav-icon" aria-hidden="true" strokeWidth={1.8}/>}
          onClick={onClose}
        />
      </div>
    </div>
    {editing ? <form onSubmit={event => void save(event)}>
      <VStack padding={5} gap={4}>
        <TextInput label="取引先" value={contact.partnerName} isReadOnly/>
        <TextInput label="氏名" htmlName="name" isRequired isDisabled={saving} value={name} onChange={setName}/>
        <Selector
          label="在籍状態"
          htmlName="status"
          presentation="adaptive"
          isRequired
          isDisabled={saving}
          placeholder="在籍状態を選択"
          options={contactStatusOptions}
          value={status || undefined}
          onChange={setStatus}
        />
        <TextInput label="部署・役職" htmlName="departmentRole" isDisabled={saving} value={departmentRole} onChange={setDepartmentRole}/>
        <TextInput label="メールアドレス" htmlName="email" type="email" isDisabled={saving} value={email} onChange={setEmail}/>
        <TextInput label="電話番号" htmlName="phone" type="tel" isDisabled={saving} value={phone} placeholder="03-0000-0000" onChange={setPhone}/>
        <Text as="p" type="supporting" color="secondary">所属会社が変わった場合は、この担当者を「退職」にして、新しい取引先で登録し直してください。</Text>
        {message && <Banner status="error" role="alert" title={message}/>}
        <Divider/>
        <HStack gap={2} hAlign="end">
          <Button type="button" variant="secondary" label="キャンセル" isDisabled={saving} onClick={() => {setEditing(false); setMessage('')}}/>
          <Button type="submit" variant="primary" label={saving ? '保存中…' : '保存'} isLoading={saving}/>
        </HStack>
      </VStack>
    </form> : <>
      <VStack paddingInline={5} paddingBlockStart={2}>
        <TabList hasDivider value={tab} onChange={value => setTab(value as '基本情報' | '掲示板')} aria-label="担当者の詳細切替">
          <Tab value="基本情報" label="基本情報"/>
          <Tab value="掲示板" label="掲示板"/>
        </TabList>
      </VStack>
      <div className="tab-content">
        {tab === '基本情報' && <>
          <dl className="detail-grid contact-detail-grid">
            <Info label="取引先" value={contact.partnerName}/>
            <Info label="部署・役職" value={contact.departmentRole ?? '未登録'}/>
            <Info label="メールアドレス" value={contact.email ?? '未登録'}/>
            <Info label="電話番号" value={contact.phone ?? '未登録'}/>
            <Info label="在籍状態" value={contact.status}/>
            <Info label="登録日" value={formatDirectoryDate(contact.registeredAt)}/>
          </dl>
          <div className="contact-detail-section">
            <VStack gap={3} hAlign="start">
              <Button variant="secondary" label="担当者を編集" onClick={openEdit}/>
              {message && <Banner status="error" role="alert" title={message}/>}
            </VStack>
          </div>
        </>}
        {tab === '掲示板' && <LiveMessageBoard api={bulletinBoardApi} scope={{partnerId: contact.partnerId, contactId: contact.id}}/>}
      </div>
    </>}
  </Card>
}
