import {useEffect, useState, type ReactNode} from 'react'
import {Badge} from '@astryxdesign/core/Badge'
import {Banner} from '@astryxdesign/core/Banner'
import {Card} from '@astryxdesign/core/Card'
import {Heading} from '@astryxdesign/core/Heading'
import {HStack} from '@astryxdesign/core/HStack'
import {Text} from '@astryxdesign/core/Text'
import {VStack} from '@astryxdesign/core/VStack'
import {ArrowRight, Check, Minus, ShieldCheck, UserCheck, Users} from 'lucide-react'
import type {PeopleApi, PersonSummary} from '../../peopleDirectory'
import {Loading} from '../shared/components'
import {NavIcon, type NavIconName} from '../shared/NavIcon'
import {PersonName} from '../shared/PersonName'

// ヘルプ画面（2026-11-29、利用者の依頼）。正本は docs/user-manual.md と docs/import-guide.md。
// 文章を減らし、流れ図・表・状態の色で見せる。図は外部の画像を使わず、部品と CSS で描く。

type SectionId = 'basics' | 'roles' | 'sharing' | 'contracts' | 'board' | 'change' | 'requests' | 'import'

const sections: {id: SectionId; title: string; summary: string}[] = [
  {id: 'basics', title: '基本の使い方', summary: '登録から探す・変える・片付けるまで'},
  {id: 'roles', title: '承認者と管理者', summary: '今の担当と、役割ごとにできること'},
  {id: 'sharing', title: '取引先の共有', summary: '閲覧と編集の違い、連動範囲と注意点'},
  {id: 'contracts', title: '契約と期限', summary: '登録・更新・終了の判断と、3つの期限'},
  {id: 'board', title: '掲示板と通知メール', summary: '連絡事項の書き込みと、毎朝のお知らせ'},
  {id: 'change', title: '承認者・管理者の変え方', summary: 'どこで・何をするか'},
  {id: 'requests', title: '申請の流れ', summary: '下書きから反映まで'},
  {id: 'import', title: 'インポート後にやること', summary: '導入する管理者向けのチェックリスト'},
]

const basicMenus: {menu: string; icon: NavIconName; text: string}[] = [
  {menu: 'ホーム', icon: 'home', text: '処理待ちの名刺など、今やること'},
  {menu: '承認申請', icon: 'approvals', text: '変更申請と、その状態'},
  {menu: '新規登録', icon: 'add', text: '取引先・担当者・名刺の登録'},
  {menu: '取引先リスト', icon: 'building', text: '取引中の会社と詳細'},
  {menu: '担当者リスト', icon: 'users', text: '在籍・休職中の人と詳細'},
  {menu: 'アーカイブ', icon: 'archive', text: '取引を終えた会社（閲覧専用で詳細を確認・再開）、退職した人（在籍に戻す）'},
  {menu: '設定', icon: 'settings', text: '承認が必要な変更と契約種類。変更できるのは管理者だけ'},
]

const sectionAnchor = (id: SectionId) => `help-${id}`

function scrollToSection(id: SectionId) {
  const target = document.getElementById(sectionAnchor(id))
  target?.scrollIntoView({behavior: 'smooth', block: 'start'})
  target?.focus({preventScroll: true})
}

function Section({id, number, title, children}: {id: SectionId; number: number; title: string; children: ReactNode}) {
  return <Card padding={5} elevation="low" className="help-section">
    <section aria-labelledby={`${sectionAnchor(id)}-title`}>
      <VStack gap={4}>
        <HStack gap={3} vAlign="center">
          <span className="help-section-number" aria-hidden="true">{number}</span>
          <div id={sectionAnchor(id)} tabIndex={-1} className="help-anchor">
            <Heading level={2} id={`${sectionAnchor(id)}-title`}>{title}</Heading>
          </div>
        </HStack>
        {children}
      </VStack>
    </section>
  </Card>
}

/** 横に流れる手順の図。狭い画面では縦に並ぶ。 */
function FlowDiagram({label, steps}: {label: string; steps: {title: string; detail: string; tone?: 'accent' | 'success' | 'neutral'}[]}) {
  return <ol className="help-flow" aria-label={label}>
    {steps.map((step, index) => <li key={step.title} className="help-flow-item">
      <div className={`help-flow-box help-tone-${step.tone ?? 'neutral'}`}>
        <Text weight="semibold">{step.title}</Text>
        <Text type="supporting" color="secondary">{step.detail}</Text>
      </div>
      {index < steps.length - 1 && <ArrowRight className="help-flow-arrow" aria-hidden="true" size={20} strokeWidth={1.8}/>}
    </li>)}
  </ol>
}

function BasicsSection() {
  return <Section id="basics" number={1} title="基本の使い方">
    <FlowDiagram label="基本の流れ" steps={[
      {title: '登録する', detail: '新規登録から取引先・担当者・名刺', tone: 'accent'},
      {title: '探す', detail: '一覧かヘッダーの検索'},
      {title: '詳しく見る', detail: '行の左のボタンで詳細'},
      {title: '変える', detail: 'その場で編集か、変更申請'},
      {title: '片付ける', detail: '終了・退職はアーカイブへ', tone: 'success'},
    ]}/>
    <div className="help-grid">
      {basicMenus.map(item => <Card key={item.menu} variant="muted" padding={4}>
        <VStack gap={1}>
          <HStack gap={2} vAlign="center">
            <NavIcon name={item.icon}/>
            <Text weight="semibold">{item.menu}</Text>
          </HStack>
          <Text type="supporting" color="secondary">{item.text}</Text>
        </VStack>
      </Card>)}
    </div>
    <Banner status="info" title="既存の取引先と会社名が完全に同じ場合は登録できません" description="手入力・名刺登録ともに、同じ会社なら既存の取引先を使ってください。似た会社名や電話番号の一致は警告で確認できます。見られない取引先と一致した場合は、警告に出る主担当に共有を依頼できます。"/>
  </Section>
}

const sharingCapabilityRows: {task: string; read: boolean; write: boolean}[] = [
  {task: '取引先・担当者・契約・掲示板を見る', read: true, write: true},
  {task: '取引先や契約を編集・変更申請する', read: false, write: true},
  {task: '担当者（名刺を含む）・契約を追加する', read: false, write: true},
  {task: '掲示板に書き込む', read: false, write: true},
  {task: '共有を追加・変更・取消する', read: false, write: true},
]

function SharingSection() {
  return <Section id="sharing" number={3} title="取引先の共有">
    <FlowDiagram label="共有の手順" steps={[
      {title: '取引先を開く', detail: '取引先リストから詳細へ', tone: 'accent'},
      {title: '共有設定タブ', detail: '現在の共有先を確認'},
      {title: '相手を選ぶ', detail: '個人またはグループを検索'},
      {title: '閲覧／編集で追加', detail: '担当者・契約・掲示板も連動', tone: 'success'},
    ]}/>
    <Heading level={3}>「閲覧」と「編集」の違い（担当者・契約・掲示板も連動します）</Heading>
    <div className="table-scroll">
      <table className="help-table help-table-sharing">
        <caption className="sr-only">閲覧共有と編集共有でできることの違い</caption>
        <thead><tr>
          <th scope="col">できること</th>
          <th scope="col">閲覧</th>
          <th scope="col">編集</th>
        </tr></thead>
        <tbody>
          {sharingCapabilityRows.map(row => <tr key={row.task}>
            <th scope="row">{row.task}</th>
            <td><Mark on={row.read} role="閲覧"/></td>
            <td><Mark on={row.write} role="編集"/></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Text type="supporting" color="secondary">個人への直接共有でも、グループ経由でも、この取引先で自分が持つ権限で決まります。編集が必要なときは、この取引先の主担当か管理者に依頼してください。</Text>
    <div className="help-grid help-grid-2">
      <Card variant="muted" padding={4}>
        <VStack gap={2}>
          <Heading level={3}>自動で付く共有と引き継ぎ</Heading>
          <ul className="help-people">
            <li><Text><b>新規登録時</b>：登録者と別の主担当には「編集」が自動で付きます（承認者・管理者はロールで全件見られるため共有は付きません）。</Text></li>
            <li><Text><b>主担当の交代</b>：新しい主担当に「編集」が付きます。<b>前の主担当の共有はそのまま残る</b>ので、不要なら引き継ぎ時に取り消してください。</Text></li>
          </ul>
        </VStack>
      </Card>
      <Card variant="muted" padding={4}>
        <VStack gap={2}>
          <Heading level={3}>管理者の例外と、変えられない行</Heading>
          <ul className="help-people">
            <li><Text><b>管理者（PL システム管理）の例外</b>：主担当が不在のときなどの引き継ぎのため、編集できない取引先でも他の人への共有を追加・変更・取消できます。ただし<b>自分自身や自分のいるチームへの付与はできません</b>。</Text></li>
            <li><Text><b>変えられない行</b>：「初期設定」「外部で設定」の行はアプリから変更・取消できません。また、取引先の所有者本人には全権限があるため共有の追加は不要です。</Text></li>
          </ul>
        </VStack>
      </Card>
    </div>
    <Banner
      status="info"
      title="「ロール」と「取引先の共有」は別です"
      description="「PL 利用者」を持っていても、共有されていない取引先は一覧に出ません。また、取引を終了した取引先はアーカイブから閲覧専用で開けますが、編集・追加・共有変更は「取引を再開」してから行います。"
    />
    <Banner
      status="info"
      title="既存の取引先に担当者や契約を追加できないとき"
      description="その会社の「編集」権限に加えて、会社へ紐づける権限（同じ部署など）が必要です。名刺の読み取り結果は「処理待ち」から再開できるため、権限が足りないときは主担当か管理者に相談してください。"
    />
  </Section>
}

const contractDeadlines: {field: string; meaning: string; mail: string}[] = [
  {field: '契約終了日', meaning: '契約が終わる日', mail: '30日前'},
  {field: '解約通知期限', meaning: '更新しないと相手に伝える締め切り', mail: '7日前'},
  {field: '更新判断期限', meaning: '社内で更新するか決める締め切り', mail: '前日'},
]

function ContractsSection() {
  return <Section id="contracts" number={4} title="契約と期限">
    <Text as="p">「取引先リスト」で会社の詳細を開き、「契約・期限」を選びます。その会社で自分が見られる契約が並びます。</Text>
    <FlowDiagram label="契約の流れ" steps={[
      {title: '契約を登録', detail: '契約名・種類・3つの期限', tone: 'accent'},
      {title: '期限が近づく', detail: '毎朝の通知メール'},
      {title: '更新か終了かを決める', detail: '「更新・終了判断」のボタン'},
      {title: '締結済み／終了', detail: '終了にした契約は変更できない', tone: 'success'},
    ]}/>
    <Heading level={3}>登録する</Heading>
    <Text as="p">「契約を登録」で、契約名・契約種類・3つの期限・自動更新・契約書のリンクを入れます。登録できるのは、その取引先を編集できる人です。契約種類の選択肢と並び順は、管理者が「設定」の「契約種類」で決めます（廃止は2回押しで確定し、「有効に戻す」で戻せます）。契約種類が1つも無いときは登録できないので、管理者に追加を頼んでください。</Text>
    <div className="table-scroll">
      <table className="help-table help-table-sharing">
        <caption className="sr-only">契約の3つの期限と通知メール</caption>
        <thead><tr><th scope="col">期限</th><th scope="col">意味</th><th scope="col">通知メール</th></tr></thead>
        <tbody>
          {contractDeadlines.map(row => <tr key={row.field}><th scope="row">{row.field}</th><td>{row.meaning}</td><td>{row.mail}</td></tr>)}
        </tbody>
      </table>
    </div>
    <Text type="supporting" color="secondary">期限は空でも登録できます。空の期限には通知メールが届きません。解約通知期限と更新判断期限は、契約終了日より後にはできません。</Text>
    <Text as="p">締結済みの契約で、過ぎた期限には「〇〇を過ぎています」、30日以内の期限には「〇〇まであと何日」が契約名の下に出ます。</Text>
    <Heading level={3}>更新・終了を決める、内容を直す</Heading>
    <Text as="p">「締結済み」の契約には、更新・終了判断のボタンが出ます。「判断」で「更新（締結済み）」か「終了」を選びます。更新するときは、新しい契約終了日と期限も入れ直してください（終了日が今のままだと、画面に注意が出ます）。契約名・期限・リンクの書き間違いも、同じ画面で直せます。</Text>
    <Text as="p">保存・申請されるのは、今の契約から変えた項目だけです。何も変えていないときは保存・申請できません。承認者には、変えた項目だけが届きます。</Text>
    <table className="help-table help-table-sharing">
      <caption className="sr-only">更新・終了判断のボタンの違い</caption>
      <thead><tr><th scope="col">ボタン</th><th scope="col">動き</th></tr></thead>
      <tbody>
        <tr><th scope="row">更新・終了判断を申請</th><td>契約の変更に承認が必要な設定のとき。承認されると契約に反映されます（流れは「申請の流れ」）。</td></tr>
        <tr><th scope="row">更新・終了判断を登録</th><td>承認が不要な設定のとき。保存するとすぐ契約に反映されます。</td></tr>
      </tbody>
    </table>
    <Text as="p">どちらのボタンになるかは、管理者が「設定」の「承認が必要な変更」で決めます。「終了」にした契約には、ボタンが出ません。</Text>
    <Banner status="info" title="契約は、取引先と同じ人が見られます" description="取引先を見られる人は、その取引先の契約も見られます。取引先を編集できる人は、契約も変更できます。「この契約は閲覧専用です。」と出る契約は、見るだけで変更できません。変更が必要なときは主担当に相談してください。"/>
  </Section>
}

function BoardSection() {
  return <Section id="board" number={5} title="掲示板と通知メール">
    <Heading level={3}>掲示板</Heading>
    <Text as="p">取引先と担当者の詳細にある「掲示板」タブで、連絡事項を残せます。1回200文字までです。</Text>
    <Text as="p">書き込めるのは、その取引先や担当者を編集できる人です。閲覧だけの人は読むことができます。</Text>
    <Banner status="info" title="投稿した本文は編集できません（削除のみ可能）" description="誤って投稿した場合は、投稿した本人または管理者が削除ボタン（2回押し）で消せます。削除した投稿は元に戻せません。"/>
    <Heading level={3}>通知メール</Heading>
    <Text as="p">毎朝、次のことをメールで知らせます。契約の通知は取引先の主担当に届きます（主担当が無効なら、契約の所有者。ふつうは契約を登録した人）。「締結済み」の契約だけで、「終了」にした契約には届きません。処理されていない名刺の通知は、名刺を受け付けた人に届きます。</Text>
    <table className="help-table help-table-sharing">
      <caption className="sr-only">毎朝の通知メール</caption>
      <thead><tr><th scope="col">内容</th><th scope="col">いつ</th></tr></thead>
      <tbody>
        <tr><th scope="row">契約終了日が近い</th><td>30日前</td></tr>
        <tr><th scope="row">解約通知期限が近い</th><td>7日前</td></tr>
        <tr><th scope="row">更新判断期限が近い</th><td>前日</td></tr>
        <tr><th scope="row">処理されていない名刺がある</th><td>受け付けてから3日後</td></tr>
      </tbody>
    </table>
    <Text type="supporting" color="secondary">メールのリンクから、その取引先の「契約・期限」や名刺の確認画面を直接開けます。承認された申請が反映できなかったときは、申請者にもメールが届きます。</Text>
  </Section>
}

type PeopleState<T> = {status: 'loading'} | {status: 'ready'; value: T} | {status: 'error'}

function usePeople<T>(load: (() => Promise<T>) | undefined): PeopleState<T> {
  const [state, setState] = useState<PeopleState<T>>({status: 'loading'})
  useEffect(() => {
    if (!load) return
    let cancelled = false
    load().then(value => { if (!cancelled) setState({status: 'ready', value}) }).catch(() => { if (!cancelled) setState({status: 'error'}) })
    return () => { cancelled = true }
  }, [load])
  return state
}

function PeopleList({people, empty}: {people: PersonSummary[]; empty: string}) {
  if (!people.length) return <Text type="supporting" color="secondary">{empty}</Text>
  return <ul className="help-people">
    {people.map(person => <li key={person.id}>
      <PersonName userId={person.id} name={person.name}/>
      {person.jobTitle && <Text type="supporting" color="secondary"> {person.jobTitle}</Text>}
    </li>)}
  </ul>
}

const roleRows: {task: string; user: boolean; approver: boolean; admin: boolean}[] = [
  {task: '取引先・担当者・契約・掲示板を登録・編集する（共有された範囲）', user: true, approver: false, admin: false},
  {task: 'すべての取引先・担当者・契約・掲示板・申請を見る', user: false, approver: true, admin: true},
  {task: 'どの取引先でも共有を管理する（自分・自チーム以外）', user: false, approver: false, admin: true},
  {task: '変更を申請する、自分の下書きを取り下げる', user: true, approver: false, admin: false},
  {task: '申請を承認・却下・差戻しする', user: false, approver: true, admin: false},
  {task: '承認が必要な変更・契約種類を設定する', user: false, approver: false, admin: true},
  {task: '提出中の申請を理由付きで取り消す', user: false, approver: false, admin: true},
  {task: '削除した担当者を復元する、退職者を在籍に戻す※', user: false, approver: false, admin: true},
]

function Mark({on, role}: {on: boolean; role: string}) {
  return on
    ? <span className="help-mark help-mark-on"><Check size={18} strokeWidth={2.2} aria-hidden="true"/><span className="sr-only">{role}はできる</span></span>
    : <span className="help-mark"><Minus size={16} strokeWidth={1.8} aria-hidden="true"/><span className="sr-only">{role}はできない</span></span>
}

function RolesSection({peopleApi}: {peopleApi?: PeopleApi}) {
  const approvers = usePeople<PersonSummary[]>(peopleApi?.listApprovers)
  const admins = usePeople<PersonSummary[]>(peopleApi?.listAdministrators)
  return <Section id="roles" number={2} title="承認者と管理者">
    <Heading level={3}>3つのセキュリティロール</Heading>
    <div className="table-scroll">
      <table className="help-table help-table-roles">
        <caption className="sr-only">セキュリティロールと担当する仕事</caption>
        <thead><tr><th scope="col">ロール</th><th scope="col">誰が何をするか</th></tr></thead>
        <tbody>
          <tr><th scope="row">PL 利用者</th><td>日々の台帳業務を担当する人。取引先・担当者・契約・名刺を扱い、編集できる取引先や契約の変更を申請します。</td></tr>
          <tr><th scope="row">PL 承認</th><td>変更内容を判断する人。申請の確認・承認・却下・差戻しを行い、すべての取引先・担当者・契約・投稿を閲覧できます（編集や共有の変更はしません）。</td></tr>
          <tr><th scope="row">PL システム管理</th><td>PartnerLedgerの運用ルールと引き継ぎを管理する人。承認設定と契約種類の管理、提出中の申請の取消、担当者の復元、どの取引先でも他者への共有管理を行います。</td></tr>
        </tbody>
      </table>
    </div>
    <Text type="supporting" color="secondary">ロールは担当する仕事の種類を決めます。「閲覧」「編集」は取引先ごとの共有レベルです。同じ「PL 利用者」でも、取引先によってできる操作が変わります。</Text>
    <div className="help-grid help-grid-2">
      <Card variant="muted" padding={4}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center"><UserCheck size={20} strokeWidth={1.8} aria-hidden="true"/><Heading level={3}>承認者</Heading></HStack>
          <Text type="supporting" color="secondary">「PL 承認」 を持つ人です（ユーザーへ直接でも、チーム経由でも同じ）。申請が提出されるたびに、その時点の承認者一人ひとりへ承認依頼が届きます。</Text>
          {!peopleApi ? null : approvers.status === 'loading' ? <Loading label="承認者を読み込んでいます…"/>
            : approvers.status === 'error' ? <Text type="supporting" color="secondary" role="status">承認者を読み込めませんでした。</Text>
            : <PeopleList people={approvers.value} empty="承認者がいません。このままでは申請を提出しても承認依頼が届きません。環境の管理者に割り当てを頼んでください。"/>}
          <Text type="supporting" color="secondary">チーム（Microsoft 365 グループなど）経由で付けた場合、一度もこのアプリ（環境）を開いていない人には承認依頼が届かず、ここにも出ません。</Text>
        </VStack>
      </Card>
      <Card variant="muted" padding={4}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center"><ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true"/><Heading level={3}>管理者</Heading></HStack>
          <Text type="supporting" color="secondary">「PL システム管理」 を持つ人です（ユーザーへ直接でも、チーム経由でも同じ。環境のシステム管理者も同じ操作ができますが、この一覧には出ません）。すべての取引先・担当者・契約・申請を閲覧でき（編集はしません）、設定の変更や、申請の取消、削除・退職した人を戻す操作ができます。</Text>
          {!peopleApi ? null : admins.status === 'loading' ? <Loading label="管理者を読み込んでいます…"/>
            : admins.status === 'error' ? <Text type="supporting" color="secondary" role="status">管理者を読み込めませんでした。</Text>
            : <PeopleList people={admins.value} empty="「PL システム管理」を持つ人がいません。環境の管理者に割り当てを頼んでください。"/>}
        </VStack>
      </Card>
    </div>
    <Text type="supporting" color="secondary">名前にマウスを乗せる（スマホではタップする）と、メールアドレスと連絡の手段が出ます。</Text>
    <div className="table-scroll">
      <table className="help-table help-table-sharing">
        <caption className="sr-only">役割ごとにできること</caption>
        <thead><tr>
          <th scope="col">できること</th>
          <th scope="col"><HStack gap={1} vAlign="center" hAlign="center"><Users size={16} aria-hidden="true"/>利用者</HStack></th>
          <th scope="col"><HStack gap={1} vAlign="center" hAlign="center"><UserCheck size={16} aria-hidden="true"/>承認者</HStack></th>
          <th scope="col"><HStack gap={1} vAlign="center" hAlign="center"><ShieldCheck size={16} aria-hidden="true"/>管理者</HStack></th>
        </tr></thead>
        <tbody>
          {roleRows.map(row => <tr key={row.task}>
            <th scope="row">{row.task}</th>
            <td><Mark on={row.user} role="利用者"/></td>
            <td><Mark on={row.approver} role="承認者"/></td>
            <td><Mark on={row.admin} role="管理者"/></td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Text type="supporting" color="secondary">承認者や管理者も、ふだんの登録・編集には「利用者」のロールを使います。（※ 担当者の復元・在籍に戻す操作には、その担当者の編集権限または環境のシステム管理者権限も必要です）</Text>
  </Section>
}

function Steps({items}: {items: ReactNode[]}) {
  return <ol className="help-steps">
    {items.map((item, index) => <li key={index}><span className="help-step-number" aria-hidden="true">{index + 1}</span><div>{item}</div></li>)}
  </ol>
}

function ChangeSection() {
  return <Section id="change" number={6} title="承認者・管理者の変え方">
    <div className="help-grid help-grid-2">
      <Card variant="muted" padding={4}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center"><UserCheck size={20} strokeWidth={1.8} aria-hidden="true"/><Heading level={3}>承認者を変える</Heading></HStack>
          <Badge variant="neutral" label="環境の管理者が行う"/>
          <Steps items={[
            <Text>Power Platform 管理センター → 環境 → 設定 → ユーザー + アクセス許可 → ユーザー</Text>,
            <Text>対象の人を開き、「セキュリティ ロールの管理」で 「PL 承認」 を付ける・外す（承認者をまとめて管理しているチームがあれば、そのチームのメンバーを変えてもよい）</Text>,
            <Text>後任にアプリを共有し、一度アプリを開いてもらう。この画面の承認者の一覧に後任が出たら、通常の提出を再開する</Text>,
          ]}/>
          <Banner status="warning" title="交代前の依頼は元の宛先に残ります" description="承認依頼の宛先は、提出した時点の承認者で決まります。処理できない依頼は管理者が取り消し、申請者が出し直します。"/>
        </VStack>
      </Card>
      <Card variant="muted" padding={4}>
        <VStack gap={3}>
          <HStack gap={2} vAlign="center"><ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true"/><Heading level={3}>管理者を変える</Heading></HStack>
          <Badge variant="neutral" label="環境の管理者が行う"/>
          <Steps items={[
            <Text>Power Platform 管理センター → 環境 → 設定 → ユーザー + アクセス許可 → ユーザー</Text>,
            <Text>対象の人を開き、「セキュリティ ロールの管理」</Text>,
            <Text>「PL システム管理」 にチェックを付ける（外すときは外す）</Text>,
          ]}/>
          <Banner status="warning" title="少なくとも1人は管理者を残してください" description="チーム経由で付けた場合、一度もこのアプリ（環境）を開いていない人は管理者として表示されません。"/>
        </VStack>
      </Card>
    </div>
  </Section>
}

const requestStates: {state: string; variant: 'neutral' | 'info' | 'success' | 'warning' | 'error'; meaning: string; next: string}[] = [
  {state: '下書き', variant: 'neutral', meaning: 'まだ提出していない', next: '「提出する」か「取り下げる」'},
  {state: '提出中', variant: 'info', meaning: '承認者の判断待ち', next: '待つ。止めたいときは管理者に取消を頼む'},
  {state: '差戻し', variant: 'warning', meaning: '承認者が直しを求めた', next: '「修正して再提出」か「取り下げる」'},
  {state: '反映済み', variant: 'success', meaning: '承認され、反映された', next: 'なし'},
  {state: '却下', variant: 'error', meaning: '承認者が却下した', next: '必要なら見直して新しく申請'},
  {state: '取消', variant: 'neutral', meaning: '取り下げ・管理者の取消・21日応答なし', next: '必要なら新しく申請'},
  {state: '反映失敗', variant: 'error', meaning: '承認待ちの間に状況が変わり、反映を止めた', next: '理由を読み、必要なら申請し直す'},
]

function RequestsSection() {
  return <Section id="requests" number={7} title="申請の流れ">
    <FlowDiagram label="申請の基本の流れ" steps={[
      {title: '変更申請', detail: '取引先や契約の画面から', tone: 'accent'},
      {title: '提出中', detail: '承認者へ依頼が届く（Teams・Outlook）'},
      {title: '承認', detail: '誰か1人が応答すれば決まる'},
      {title: '反映済み', detail: '自動で反映される', tone: 'success'},
    ]}/>
    <Banner
      status="info"
      title="承認の回答期限は、承認依頼ごとに21日間です"
      description="承認依頼が出てから21日間（土日・祝日を含む）回答がないと、提出中の申請は自動で「取消」になります。下書きや差戻し中はこの期限の対象外で、再提出すると新しい承認依頼の期限が始まります。期限切れ後の回答は反映されないため、必要なら申請し直してください。"
    />
    <div className="help-branches" aria-label="提出中からの分かれ道">
      <Text weight="semibold">提出中からの分かれ道</Text>
      <ul>
        <li><Badge variant="warning" label="差戻し"/><Text>直して再提出すると、また「提出中」へ</Text></li>
        <li><Badge variant="error" label="却下"/><Text>反映されない</Text></li>
        <li><Badge variant="neutral" label="取消"/><Text>管理者の取消、または21日間応答がないとき</Text></li>
        <li><Badge variant="error" label="反映失敗"/><Text>承認待ちの間に、申請した項目や設定が変わったとき</Text></li>
      </ul>
    </div>
    <div className="table-scroll">
      <table className="help-table help-table-states">
        <caption className="sr-only">申請の状態と、申請者ができること</caption>
        <thead><tr><th scope="col">状態</th><th scope="col">意味</th><th scope="col">申請者ができること</th></tr></thead>
        <tbody>
          {requestStates.map(row => <tr key={row.state}>
            <th scope="row"><Badge variant={row.variant} label={row.state}/></th>
            <td>{row.meaning}</td>
            <td>{row.next}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <Banner status="info" title="同じ対象・同じ種類の申請は、1件が終わるまで次を出せません" description="二重の申請を防ぐためです。下書きを取り下げれば、すぐに出し直せます。"/>
  </Section>
}

const importTasks: {task: string; who: string; point: string}[] = [
  {task: '運用管理者アカウントで3つの接続を作る', who: '環境管理者', point: 'データ・承認・Office 365 Outlook'},
  {task: 'ソリューションをインポートし、接続参照を割り当てる', who: '環境管理者', point: '環境変数はありません'},
  {task: 'ロールを割り当てる', who: '環境管理者', point: '利用者に PL 利用者と Basic User、承認者に PL 承認、管理者に PL システム管理（直接でもチーム経由でもよい）'},
  {task: '契約種類を登録する', who: '管理者（アプリの設定）', point: '1つも無いと契約を登録できない'},
  {task: '承認・名刺読み取り・担当者共有の3フローがオンか確かめる', who: '環境管理者', point: '日次通知の2つはインポート後にオフの場合があります。使うときは接続と通知先を確認してから両方をオンにします。'},
  {task: 'アプリを利用者と承認者に共有する', who: '環境管理者', point: '承認者にも共有（依頼のリンクから開くため）'},
  {task: '受入シナリオで確かめる', who: '環境管理者・利用者代表', point: '登録・重複の警告・申請と承認・取消・名刺・再開'},
]

function ImportSection() {
  return <Section id="import" number={8} title="インポート後にやること">
    <Text type="supporting" color="secondary">ソリューションを新しい環境へ入れたときの、管理者向けのチェックリストです。詳しい手順はインポート手順書にあります。</Text>
    <ol className="help-checklist">
      {importTasks.map((item, index) => <li key={item.task}>
        <span className="help-step-number" aria-hidden="true">{index + 1}</span>
        <div className="help-checklist-body">
          <Text weight="semibold">{item.task}</Text>
          <HStack gap={2} vAlign="center" wrap="wrap"><Badge variant="neutral" label={item.who}/><Text type="supporting" color="secondary">{item.point}</Text></HStack>
        </div>
      </li>)}
    </ol>
  </Section>
}

export function HelpView({peopleApi, initialSection}: {peopleApi?: PeopleApi; initialSection?: SectionId}) {
  useEffect(() => {
    if (initialSection) scrollToSection(initialSection)
  }, [initialSection])
  return <VStack gap={5} className="help-view">
    <Card padding={5} elevation="low">
      <VStack gap={4}>
        <VStack gap={1}>
          <Heading level={2}>ヘルプ</Heading>
          <Text type="supporting" color="secondary">知りたいことを選ぶと、その場所へ移ります。</Text>
        </VStack>
        <nav aria-label="ヘルプの目次" className="help-toc">
          {sections.map((section, index) => <button key={section.id} type="button" className="help-toc-item" onClick={() => scrollToSection(section.id)}>
            <span className="help-section-number" aria-hidden="true">{index + 1}</span>
            <span><b>{section.title}</b><small>{section.summary}</small></span>
          </button>)}
        </nav>
      </VStack>
    </Card>
    <BasicsSection/>
    <RolesSection peopleApi={peopleApi}/>
    <SharingSection/>
    <ContractsSection/>
    <BoardSection/>
    <ChangeSection/>
    <RequestsSection/>
    <ImportSection/>
  </VStack>
}
