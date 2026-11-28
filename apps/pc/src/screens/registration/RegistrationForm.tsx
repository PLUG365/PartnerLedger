import {useState, type FormEvent} from 'react'
import {type PartnerRegistrationOwner, type PartnerRegistrationOwnerLoadState} from '../../dataverseRegistrationOwnersApi'
import {createPartnerRegistrationIdempotencyKey, PartnerRegistrationApiError, type PartnerLedgerRegistrationApi} from '../../partnerRegistrationApi'

export function RegistrationForm({api, owners, ownersState, onCancel, onSaved}: {api: PartnerLedgerRegistrationApi; owners: PartnerRegistrationOwner[]; ownersState: PartnerRegistrationOwnerLoadState; onCancel: () => void; onSaved: (partnerId: string) => void}) {
  const [status, setStatus] = useState<'idle' | 'submitting' | 'success' | 'error'>('idle')
  const [error, setError] = useState<PartnerRegistrationApiError>()
  const [result, setResult] = useState<{partnerId: string; isReplay: boolean}>()
  const [mainOwnerId, setMainOwnerId] = useState('')
  const [idempotencyKey] = useState(() => createPartnerRegistrationIdempotencyKey())
  const selectedOwnerId = mainOwnerId || owners[0]?.id || ''

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (status === 'submitting' || status === 'success') return
    const form = new FormData(event.currentTarget)
    setStatus('submitting')
    setError(undefined)
    try {
      const saved = await api.registerPartner({
        name: String(form.get('name') ?? ''),
        industry: String(form.get('industry') ?? ''),
        address: String(form.get('address') ?? ''),
        phone: String(form.get('phone') ?? ''),
        mainOwnerId: String(form.get('mainOwnerId') ?? ''),
        idempotencyKey,
      })
      setResult(saved)
      setStatus('success')
    } catch (caught) {
      const nextError = caught instanceof PartnerRegistrationApiError
        ? caught
        : new PartnerRegistrationApiError('登録できませんでした。入力内容はそのままなので、もう一度お試しください。', 'unknown')
      setError(nextError)
      setStatus('error')
    }
  }

  const busy = status === 'submitting'
  const locked = busy || status === 'success'
  const ownerMessage = ownersState === 'loading'
    ? '主担当候補を読み込んでいます。'
    : ownersState === 'error'
      ? '主担当候補を取得できません。ページを再読み込みして再試行してください。'
      : !owners.length
        ? '選択できる有効な主担当がありません。'
        : undefined

  return <section className="registration-layout registration-form-layout">
    <form className="panel registration-panel" onSubmit={submit}>
      <div className="section-heading"><h2>取引先情報</h2></div>
      <fieldset className="field-grid registration-fields" disabled={locked}>
        <label>会社名<span className="required">必須</span><input name="name" required placeholder="株式会社〇〇"/></label>
        <label>業種<input name="industry" placeholder="業種"/></label>
        <label>主担当<span className="required">必須</span><select name="mainOwnerId" required value={selectedOwnerId} onChange={event => setMainOwnerId(event.target.value)} disabled={locked || ownersState !== 'ready'}><option value="">主担当を選択</option>{owners.map(owner => <option key={owner.id} value={owner.id}>{owner.name}</option>)}</select></label>
        <label>住所<input name="address" placeholder="都道府県・市区町村"/></label>
        <label>代表電話<input name="phone" placeholder="03-0000-0000"/></label>
      </fieldset>
      {ownerMessage && <p className="form-note" role="status">{ownerMessage}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onCancel}>キャンセル</button><button type="submit" className="primary-button" disabled={locked || ownersState !== 'ready' || !owners.length}>{busy ? '登録中…' : status === 'success' ? '登録済み' : '登録'}</button></div>
      {status === 'error' && error && <p className="notice error-notice" role="alert">{error.message}</p>}
      {status === 'success' && result && <p className="notice" role="status">取引先を登録しました。新しい取引先は「未承認」の状態で始まります。</p>}
      {status === 'success' && result && <button type="button" className="secondary-button" onClick={() => onSaved(result.partnerId)}>取引先リストで確認</button>}
    </form>
  </section>
}
