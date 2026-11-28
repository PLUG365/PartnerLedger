import {useState, type FormEvent} from 'react'
import {type ContactDirectoryItem} from '../../contactDirectory'
import {ContactUpdateApiError, type ContactUpdateApi, type ContactUpdateRequest, type ContactUpdateResult} from '../../contactUpdateApi'
import {dataverseContactUpdateApi} from '../../dataverseContactUpdateApi'
import {dataverseBulletinBoardApi, type BulletinBoardApi} from '../../dataverseBulletinBoardApi'
import {nameInitial} from '../../displayText'
import {X} from 'lucide-react'
import {contactDirectoryStateClass, formatDirectoryDate} from '../shared/helpers'
import {Info} from '../shared/components'
import {LiveMessageBoard} from '../shared/LiveMessageBoard'

export function LiveContactDetail({contact, api = dataverseContactUpdateApi, bulletinBoardApi = dataverseBulletinBoardApi, onUpdated = () => {}, onClose}: {contact: ContactDirectoryItem; api?: ContactUpdateApi; bulletinBoardApi?: BulletinBoardApi; onUpdated?: (result: ContactUpdateResult) => void; onClose: () => void}) {
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<'基本情報' | '掲示板'>('基本情報')

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setMessage('')
    try {
      const result = await api.update({
        contactId: contact.id,
        name: String(data.get('name') ?? ''),
        status: String(data.get('status') ?? '') as ContactUpdateRequest['status'],
        departmentRole: String(data.get('departmentRole') ?? ''),
        email: String(data.get('email') ?? ''),
        phone: String(data.get('phone') ?? ''),
      })
      onUpdated(result)
    } catch (error) {
      setMessage(error instanceof ContactUpdateApiError ? error.message : '担当者を保存できませんでした。入力内容はそのままなので、もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  return <aside className="panel detail-panel detail-drawer contact-detail-drawer" role="dialog" aria-modal="true" aria-label={`${contact.name}の詳細`}>
    <div className="contact-detail-header"><span className="contact-avatar contact-avatar-large">{nameInitial(contact.name)}</span><div><h2>{contact.name}</h2><p>{contact.partnerName} · {contact.departmentRole ?? '部署・役職未登録'}</p></div><div className="detail-title-actions"><span className={'state ' + contactDirectoryStateClass(contact.status)}><i/>{contact.status}</span><button className="drawer-close" aria-label="詳細を閉じる" title="詳細を閉じる" onClick={onClose}><X className="nav-icon" aria-hidden="true" strokeWidth={1.8}/></button></div></div>
    {editing ? <form className="contact-edit-form" onSubmit={event => void save(event)}><fieldset disabled={saving}><label>取引先<input defaultValue={contact.partnerName} readOnly aria-readonly="true"/></label><label>氏名<span className="required">必須</span><input name="name" required maxLength={850} defaultValue={contact.name}/></label><label>在籍状態<span className="required">必須</span><select name="status" required defaultValue={contact.status === '未設定' ? '' : contact.status}><option value="">在籍状態を選択</option><option value="在籍">在籍</option><option value="休職">休職</option><option value="退職">退職</option></select></label><label>部署・役職<input name="departmentRole" maxLength={200} defaultValue={contact.departmentRole ?? ''}/></label><label>メールアドレス<input name="email" type="email" maxLength={200} defaultValue={contact.email ?? ''}/></label><label>電話番号<input name="phone" maxLength={200} defaultValue={contact.phone ?? ''} placeholder="03-0000-0000"/></label></fieldset><p className="form-note">所属会社が変わった場合は、この担当者を「退職」にして、新しい取引先で登録し直してください。</p>{message && <p className="settings-message" role="alert">{message}</p>}<div className="form-actions"><button type="button" className="secondary-button" onClick={() => {setEditing(false); setMessage('')}} disabled={saving}>キャンセル</button><button type="submit" className="primary-button" disabled={saving}>{saving ? '保存中…' : '保存'}</button></div></form> : <><div className="detail-tabs" aria-label="担当者の詳細切替">{(['基本情報', '掲示板'] as const).map(currentTab => <button aria-pressed={tab === currentTab} key={currentTab} onClick={() => setTab(currentTab)}>{currentTab}</button>)}</div><div className="tab-content">{tab === '基本情報' && <><dl className="detail-grid contact-detail-grid"><Info label="取引先" value={contact.partnerName}/><Info label="部署・役職" value={contact.departmentRole ?? '未登録'}/><Info label="メールアドレス" value={contact.email ?? '未登録'}/><Info label="電話番号" value={contact.phone ?? '未登録'}/><Info label="在籍状態" value={contact.status}/><Info label="登録日" value={formatDirectoryDate(contact.registeredAt)}/></dl><div className="contact-detail-section"><button className="secondary-button" type="button" onClick={() => {setMessage(''); setEditing(true)}}>担当者を編集</button>{message && <p className="settings-message" role="alert">{message}</p>}</div></>}{tab === '掲示板' && <LiveMessageBoard api={bulletinBoardApi} scope={{partnerId: contact.partnerId, contactId: contact.id}}/>}</div></>}
  </aside>
}
