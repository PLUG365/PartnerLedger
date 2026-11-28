import {useState, type FormEvent} from 'react'
import {type ContactRegistrationParent} from '../../contactParentDirectory'
import {ContactRegistrationApiError, createContactRegistrationIdempotencyKey, type ContactLedgerRegistrationApi, type ContactStatusCode} from '../../contactRegistrationApi'

export type ContactRegistrationParentLoadState = 'idle' | 'loading' | 'ready' | 'error'

export function ContactRegistrationForm({api, parents, parentsState, initialPartnerId, onCancel, onSaved}: {api: ContactLedgerRegistrationApi; parents: ContactRegistrationParent[]; parentsState: ContactRegistrationParentLoadState; initialPartnerId?: string; onCancel: () => void; onSaved: (contactId: string) => void}) {
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [error, setError] = useState<ContactRegistrationApiError>()
  const [result, setResult] = useState<{contactId: string; isReplay: boolean}>()
  // 取引先の画面の「担当者を追加」から開いたときは、その取引先を選んだ状態で始める。
  const [partnerId, setPartnerId] = useState(initialPartnerId ?? '')
  const [idempotencyKey] = useState(() => createContactRegistrationIdempotencyKey())

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'submitting' || status === 'success') return
    const form = new FormData(event.currentTarget)
    setStatus('submitting')
    setError(undefined)
    try {
      const saved = await api.registerContact({
        partnerId: String(form.get('partnerId') ?? ''),
        name: String(form.get('name') ?? ''),
        statusCode: Number(form.get('statusCode') ?? 100000000) as ContactStatusCode,
        departmentRole: String(form.get('departmentRole') ?? ''),
        email: String(form.get('email') ?? ''),
        phone: String(form.get('phone') ?? ''),
        idempotencyKey,
      })
      setResult(saved)
      setStatus('success')
    } catch (caught) {
      const nextError = caught instanceof ContactRegistrationApiError
        ? caught
        : new ContactRegistrationApiError('登録できませんでした。入力内容はそのままなので、もう一度お試しください。', 'unknown')
      setError(nextError)
      setStatus('error')
    }
  }

  const busy = status === 'submitting'
  const locked = busy || status === 'success'
  const parentMessage = parentsState === 'loading'
    ? '取引先を読み込んでいます…'
    : parentsState === 'error'
      ? '取引先を読み込めませんでした。ページを再読み込みしてください。'
      : !parents.length
        ? '選択できる取引先がありません。'
        : undefined

  return <section className="registration-layout registration-form-layout">
    <form className="panel registration-panel" onSubmit={submit}>
      <div className="section-heading"><h2>担当者情報</h2></div>
      <fieldset className="field-grid registration-fields" disabled={locked}>
        <label>取引先<span className="required">必須</span><select name="partnerId" required value={partnerId} onChange={event => setPartnerId(event.target.value)} disabled={locked || parentsState !== 'ready'}><option value="">取引先を選択</option>{parents.map(parent => <option key={parent.id} value={parent.id}>{parent.name}</option>)}</select></label>
        <label>氏名<span className="required">必須</span><input name="name" required placeholder="氏名"/></label>
        <label>在籍状態<span className="required">必須</span><select name="statusCode" required defaultValue="100000000"><option value="100000000">在籍</option><option value="100000001">休職</option><option value="100000002">退職</option></select></label>
        <label>部署・役職<input name="departmentRole" placeholder="部署・役職"/></label>
        <label>メールアドレス<input name="email" type="email" placeholder="name@example.com"/></label>
        <label>電話番号<input name="phone" type="tel" placeholder="03-0000-0000"/></label>
      </fieldset>
      {parentMessage && <p className="form-note" role="status">{parentMessage}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCancel}>キャンセル</button><button type="submit" className="primary-button" disabled={locked || parentsState !== 'ready' || !parents.length}>{busy ? '登録中…' : status === 'success' ? '登録済み' : '登録'}</button></div>
      {status === 'error' && error && <p className="notice error-notice" role="alert">{error.message}</p>}
      {status === 'success' && result && <p className="notice" role="status">担当者を登録しました。</p>}
      {status === 'success' && result && <button type="button" className="secondary-button" onClick={() => onSaved(result.contactId)}>担当者リストで確認</button>}
    </form>
  </section>
}
