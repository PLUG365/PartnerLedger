import {useState, type FormEvent} from 'react'
import {type PartnerDirectoryItem} from '../../partnerDirectory'
import {type ContractTypeReadItem} from '../../contractTypeReadModel'
import {ContractRegistrationApiError, createContractRegistrationIdempotencyKey, type ContractLedgerRegistrationApi} from '../../contractRegistrationApi'
import {dataverseStandardContractRegistrationApi} from '../../standardContractRegistrationApi'

export function LiveContractRegistrationForm({partner, contractTypes, api = dataverseStandardContractRegistrationApi, onSaved, onCancel}: {partner: PartnerDirectoryItem; contractTypes: ContractTypeReadItem[]; api?: ContractLedgerRegistrationApi; onSaved: (result: {contractId: string; isReplay: boolean}) => void; onCancel: () => void}) {
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [idempotencyKey] = useState(createContractRegistrationIdempotencyKey)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const data = new FormData(event.currentTarget)
    setSaving(true)
    setMessage('')
    try {
      const result = await api.registerContract({
        partnerId: partner.id,
        contractTypeId: String(data.get('contractTypeId') ?? ''),
        name: String(data.get('contractName') ?? ''),
        endDate: String(data.get('endDate') ?? ''),
        noticeDate: String(data.get('noticeDate') ?? ''),
        decisionDate: String(data.get('decisionDate') ?? ''),
        autoRenew: data.get('autoRenew') === 'on',
        link: String(data.get('link') ?? ''),
        idempotencyKey,
      })
      onSaved(result)
    } catch (error) {
      setMessage(error instanceof ContractRegistrationApiError ? error.message : '契約を保存できませんでした。入力内容はそのままなので、もう一度お試しください。')
    } finally {
      setSaving(false)
    }
  }

  return <section className="drawer-edit-panel contract-action-panel" aria-label="契約を登録"><div className="drawer-edit-heading"><div><h3>契約を登録</h3><p className="drawer-context">対象：{partner.name}</p></div><button className="secondary-button" type="button" onClick={onCancel} disabled={saving}>契約一覧へ戻る</button></div><form onSubmit={event => void save(event)}><fieldset className="field-grid registration-fields" disabled={saving}><label>契約名<span className="required">必須</span><input name="contractName" required maxLength={200} placeholder="例：基本取引契約（2026年度）"/></label><label>契約種類<span className="required">必須</span><select name="contractTypeId" required defaultValue=""><option value="">契約種類を選択</option>{contractTypes.map(contractType => <option key={contractType.id} value={contractType.id}>{contractType.name}</option>)}</select></label><label>契約終了日<input name="endDate" type="date"/></label><label>解約通知期限<input name="noticeDate" type="date"/></label><label>更新判断期限<input name="decisionDate" type="date"/></label><label className="checkbox-field"><input name="autoRenew" type="checkbox"/> 自動更新あり</label><label>契約書リンク<input name="link" type="url" maxLength={200} placeholder="契約書・関連ファイルのリンク"/></label></fieldset>{message && <p className="settings-message" role="alert">{message}</p>}<div className="form-actions"><button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>キャンセル</button><button type="submit" className="primary-button" disabled={saving}>{saving ? '保存中…' : '保存'}</button></div></form></section>
}
