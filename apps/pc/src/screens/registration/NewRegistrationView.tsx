import {ArrowRight} from 'lucide-react'
import {NavIcon} from '../shared/NavIcon'

export function NewRegistrationView({onCompany, onContact, onBusinessCard}: {onCompany: () => void; onContact: () => void; onBusinessCard: () => void}) {
  return <section className="registration-choice-grid">
    <button className="panel registration-choice" onClick={onCompany}><span className="choice-icon"><NavIcon name="building" /></span><span><b>取引先を登録</b><small>新しい会社を取引先リストに追加します。</small></span><span className="choice-action">登録へ <ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
    <button className="panel registration-choice" onClick={onContact}><span className="choice-icon"><NavIcon name="users" /></span><span><b>担当者を登録</b><small>登録済みの取引先に担当者を追加します。</small></span><span className="choice-action">登録へ <ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
    <button className="panel registration-choice registration-choice-secondary" onClick={onBusinessCard}><span className="choice-icon"><NavIcon name="image" /></span><span><b>名刺で登録</b><small>名刺の画像を読み取り、内容を確認して登録します。1枚でも、まとめて複数枚でも選べます。</small></span><span className="choice-action">登録へ <ArrowRight aria-hidden="true" strokeWidth={1.8}/></span></button>
  </section>
}
