// 見た目の確認用（開発専用）の見本データ。人名・会社名・連絡先はすべて架空。
// 長い値・空の値・各状態を混ぜて、崩れや折り返しを確かめられるようにしている。
// 列名・選択肢の値は、アプリ側の読み取りパーサー（partnerDirectory.ts など）が厳密に検査する形に合わせている。
// 画面が増えたら、ここに表を足す（足りない表は console に「見本なし」と出る）。
const FV = '@OData.Community.Display.V1.FormattedValue'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
type Row = Record<string, unknown>

export const PREVIEW_USER_ID = id(1)
/** fakePowerAppsApp.ts の getContext().user.objectId と同じ値（本人の特定に使われる）。 */
export const PREVIEW_USER_OBJECT_ID = '00000000-0000-4000-8000-0000000000aa'

const users = [
  { id: PREVIEW_USER_ID, name: '確認 太郎' },
  { id: id(2), name: '見本 花子' },
  { id: id(3), name: 'サンプル 一郎' },
  { id: id(4), name: 'とても長い氏名の見本ユーザー 山田 太郎左衛門' },
]
const teams = [
  { id: id(51), name: '営業部（Security グループ）', type: 2 },
  { id: id(52), name: '全社共有 Microsoft 365 グループ', type: 3 },
  { id: id(53), name: '経理チーム', type: 2 },
]

// ---- 取引先 ----
const tradingCodes = { '未承認': 100000000, '取引中': 100000001, '休止中': 100000002, '終了': 100000003 } as const
type Trading = keyof typeof tradingCodes
// [名前, 業種, 住所, 電話, 取引状態, 主担当の番号（-1 = 主担当なし）, statecode]
const partnerSeeds: Array<[string, string, string, string, Trading, number, number]> = [
  ['株式会社見本商事', '卸売', '東京都千代田区丸の内一丁目1番1号 見本ビルディング23階', '03-0000-0001', '取引中', 0, 0],
  ['テスト2株式会社', 'ソフトウェア', '大阪府大阪市北区', '06-0000-0002', '未承認', 1, 0],
  ['とても長い名前の株式会社サンプルホールディングスジャパン国際物流サービス', '物流', '', '', '休止中', 2, 0],
  ['Example Trading Co., Ltd.', '貿易', '福岡県福岡市', '092-000-0004', '取引中', -1, 0],
  ['合同会社ひなた物産', '食品', '北海道札幌市中央区大通西〇丁目〇番地 サンプルタワー 12階 1201号室 総務課宛', '011-000-0005', '取引中', 3, 0],
  ['有限会社アルファ・ブラボー', '', '', '', '未承認', 0, 0],
  ['旧・株式会社終了商会', '小売', '愛知県名古屋市', '052-000-0007', '終了', 1, 0],
  ['廃止済み株式会社レガシーシステムズインターナショナル', 'IT', '', '03-0000-0008', '終了', 2, 1],
]
const partnerId = (index: number) => id(100 + index)

const partners: Row[] = partnerSeeds.map(([name, industry, address, phone, status, ownerIndex, state], i) => {
  const owner = ownerIndex >= 0 ? users[ownerIndex] : undefined
  return {
    pl_partnerid: partnerId(i), pl_name: name, pl_industry: industry, pl_address: address, pl_phone: phone,
    pl_tradingstatuscode: tradingCodes[status], pl_tradingstatuscodename: status, [`pl_tradingstatuscode${FV}`]: status,
    pl_aclversion: 1, pl_registeredat: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00Z`,
    _pl_mainownerlookup_value: owner?.id ?? null, pl_mainownerlookupname: owner?.name ?? null, [`_pl_mainownerlookup_value${FV}`]: owner?.name ?? null,
    _pl_registeredbylookup_value: users[0].id, pl_registeredbylookupname: users[0].name, [`_pl_registeredbylookup_value${FV}`]: users[0].name,
    _ownerid_value: (owner ?? users[0]).id, [`_ownerid_value${FV}`]: (owner ?? users[0]).name,
    _createdby_value: users[0].id, [`_createdby_value${FV}`]: users[0].name,
    statecode: state,
  }
})

// ---- 担当者 ----
const contactStatus = { '在籍': 100000000, '休職': 100000001, '退職': 100000002, '削除済み': 100000003 } as const
type ContactStatus = keyof typeof contactStatus
// [氏名, 取引先の番号, 部署・役職, メール, 電話, 在籍状態, statecode, 削除理由?]
const contactSeeds: Array<[string, number, string, string, string, ContactStatus, number, string?]> = [
  ['見本 次郎', 0, '営業部 部長', 'jiro@example.invalid', '03-0000-1001', '在籍', 0],
  ['サンプル 三郎', 1, '', '', '', '在籍', 0],
  ['とても長い氏名の確認用担当者さんのお名前', 0, '経営企画本部 デジタルトランスフォーメーション推進室 室長代理', 'long.name.contact@example.invalid', '090-0000-1003', '在籍', 0],
  ['確認 四季', 0, '総務部', 'shiki@example.invalid', '', '休職', 0],
  ['見本 五郎', 4, '代表取締役', 'goro@example.invalid', '011-000-1005', '在籍', 0],
  ['退職済み 六郎', 0, '元・営業部', 'rokuro@example.invalid', '03-0000-1006', '退職', 0],
  ['アーカイブ 七海', 6, '元・店長', '', '052-000-1007', '退職', 1],
  ['誤登録 八郎', 0, '営業部', 'hachiro@example.invalid', '03-0000-1008', '削除済み', 1, '名刺取込時に誤って二重登録したため削除しました（長文折り返し確認用のサンプル理由テキスト）。'],
]
const contactId = (index: number) => id(200 + index)
const contacts: Row[] = contactSeeds.map(([name, partnerIndex, role, email, phone, status, state, deletedReason], i) => ({
  pl_contactid: contactId(i), pl_name: name, _pl_partnerlookup_value: partnerId(partnerIndex),
  pl_partnerlookupname: partnerSeeds[partnerIndex][0], [`_pl_partnerlookup_value${FV}`]: partnerSeeds[partnerIndex][0],
  pl_departmentrole: role, pl_email: email, pl_phone: phone,
  pl_statuscode: contactStatus[status], pl_statuscodename: status, [`pl_statuscode${FV}`]: status,
  pl_registeredat: `2026-11-${String(20 + i).padStart(2, '0')}T09:00:00Z`,
  _createdby_value: i === 0 ? PREVIEW_USER_ID : users[1].id,
  [`_createdby_value${FV}`]: i === 0 ? users[0].name : users[1].name,
  ...(status === '削除済み' ? {
    pl_deletedreason: deletedReason ?? '誤登録',
    pl_deletedat: '2026-11-28T09:00:00Z',
    _pl_deletedbylookup_value: PREVIEW_USER_ID,
    pl_deletedbylookupname: users[0].name,
    [`_pl_deletedbylookup_value${FV}`]: users[0].name,
  } : {}),
  statecode: state,
}))

// ---- 契約種類・契約 ----
const contractTypes: Row[] = [
  { pl_contracttypeid: id(600), pl_name: '業務委託契約', pl_displayorder: 10, pl_lifecyclecode: 'service', pl_selectable: true, statecode: 0, statuscode: 1 },
  { pl_contracttypeid: id(601), pl_name: '秘密保持契約（NDA）', pl_displayorder: 20, pl_lifecyclecode: 'nda', pl_selectable: true, statecode: 0, statuscode: 1 },
  { pl_contracttypeid: id(602), pl_name: '売買基本契約書および個別取引に関する覚書（長い名前の確認用）', pl_displayorder: 30, pl_lifecyclecode: '', pl_selectable: true, statecode: 0, statuscode: 1 },
  { pl_contracttypeid: id(603), pl_name: '選択不可の契約種類', pl_displayorder: 40, pl_lifecyclecode: 'hidden', pl_selectable: false, statecode: 0, statuscode: 1 },
  { pl_contracttypeid: id(604), pl_name: '廃止した契約種類', pl_displayorder: 50, pl_lifecyclecode: 'retired', pl_selectable: false, statecode: 1, statuscode: 2 },
]
const contractStatus = { '締結済み': 100000000, '終了': 100000001 } as const
// [名前, 取引先の番号, 契約種類の番号（-1 = なし）, 状態（null = 未設定）, 終了日, 通知期限, 判断期限, 自動更新, リンク]
const contractSeeds: Array<[string, number, number, keyof typeof contractStatus | null, string, string, string, boolean | null, string]> = [
  ['見本商事 業務委託契約（2026年度）', 0, 0, '締結済み', '2027-03-31', '2027-01-31', '2027-02-15', true, 'https://example.invalid/contracts/0001'],
  ['見本商事 秘密保持契約', 0, 1, '締結済み', '2026-12-15', '2026-12-01', '2026-12-05', false, ''],
  ['見本商事と株式会社サンプルホールディングスジャパンの間の売買基本契約書および個別取引に関する覚書', 0, 2, '終了', '2026-06-30', '', '', null, 'https://example.invalid/contracts/with/a/very/long/path/that/should/not/break/the/layout/0003?token=sample'],
  ['種類未設定の契約', 0, -1, null, '', '', '', null, ''],
  ['ひなた物産 業務委託契約', 4, 0, '締結済み', '2027-09-30', '', '', false, ''],
]
const contracts: Row[] = contractSeeds.map(([name, partnerIndex, typeIndex, status, endDate, noticeDate, decisionDate, autoRenew, link], i) => ({
  pl_contractid: id(500 + i), pl_name: name,
  _pl_partnerlookup_value: partnerId(partnerIndex), pl_partnerlookupname: partnerSeeds[partnerIndex][0], [`_pl_partnerlookup_value${FV}`]: partnerSeeds[partnerIndex][0],
  _pl_contracttypelookup_value: typeIndex >= 0 ? contractTypes[typeIndex].pl_contracttypeid : null,
  pl_contracttypelookupname: typeIndex >= 0 ? contractTypes[typeIndex].pl_name : null,
  [`_pl_contracttypelookup_value${FV}`]: typeIndex >= 0 ? contractTypes[typeIndex].pl_name : null,
  pl_contractstatuscode: status ? contractStatus[status] : null, pl_contractstatuscodename: status, [`pl_contractstatuscode${FV}`]: status,
  pl_enddate: endDate || null, pl_noticedate: noticeDate || null, pl_decisiondate: decisionDate || null,
  pl_autorenew: autoRenew, pl_link: link || null, statecode: 0,
}))

// ---- 承認申請・提出版 ----
const ownerChange = (partnerIndex: number, attribute: string, value: unknown) => JSON.stringify({
  schemaVersion: 1, target: { entity: 'pl_partner', id: partnerId(partnerIndex) }, changes: [{ attribute, value }],
})
const contractChange = (index: number, changes: Array<{ attribute: string; value: unknown }>) => JSON.stringify({
  schemaVersion: 1, target: { entity: 'pl_contract', id: id(500 + index) }, changes,
})
// [申請名, 種別, 状態, 取引先の番号, 申請者の番号, 申請日時, 取消理由, 提出版（状態, 版, 変更内容）, 差戻し後の未提出の修正版]
type Submission = { status: string; version: number; json?: string; comment?: string }
const requestSeeds: Array<{ name: string; type: string; status: string; partner: number; user: number; at: string; reason?: string; submissions: Submission[] }> = [
  { name: '会社名の変更（見本商事）', type: 'partner.company-name', status: '下書き', partner: 0, user: 0, at: '2026-11-27T09:30:00Z',
    submissions: [{ status: '下書き', version: 1, json: ownerChange(0, 'pl_name', '株式会社見本商事ホールディングス') }] },
  { name: '取引状態の変更（テスト2）', type: 'partner.trading-status', status: '差戻し', partner: 1, user: 0, at: '2026-11-26T10:00:00Z',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(1, 'pl_tradingstatuscode', 100000001) }, { status: '下書き', version: 2, json: ownerChange(1, 'pl_tradingstatuscode', 100000002) }] },
  { name: '住所の変更（サンプルホールディングスジャパン）', type: 'partner.address', status: '差戻し', partner: 2, user: 1, at: '2026-11-25T08:00:00Z',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(2, 'pl_address', '東京都港区芝公園四丁目2番8号 見本タワー 45階（旧住所から移転）') }] },
  { name: '代表電話の変更（Example Trading）', type: 'partner.phone', status: '提出中', partner: 3, user: 0, at: '2026-11-24T14:15:00Z',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(3, 'pl_phone', '092-000-9999') }] },
  { name: '主担当の変更（ひなた物産）', type: 'partner.main-owner', status: '提出中', partner: 4, user: 2, at: '2026-11-23T11:00:00Z',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(4, 'pl_mainownerlookup', users[1].id) }] },
  { name: '契約の更新判断（見本商事 業務委託契約）', type: 'contract.update', status: '承認済み', partner: 0, user: 1, at: '2026-11-22T09:00:00Z',
    submissions: [{ status: '承認済み', version: 1, json: contractChange(0, [{ attribute: 'pl_contractstatuscode', value: 100000000 }, { attribute: 'pl_enddate', value: '2028-03-31T00:00:00.000Z' }, { attribute: 'pl_autorenew', value: true }, { attribute: 'pl_link', value: 'https://example.invalid/contracts/0001/renewed' }]) }] },
  { name: '会社名の変更（反映済み）', type: 'partner.company-name', status: '反映済み', partner: 0, user: 0, at: '2026-11-20T09:00:00Z',
    submissions: [{ status: '承認済み', version: 1, json: ownerChange(0, 'pl_name', '株式会社見本商事') }] },
  { name: '取引状態の変更（終了）', type: 'partner.trading-status', status: '却下', partner: 6, user: 0, at: '2026-11-19T09:00:00Z',
    submissions: [{ status: '却下', version: 1, comment: '取引先から回答が届いてから、もう一度申請してください。', json: ownerChange(6, 'pl_tradingstatuscode', 100000003) }] },
  { name: '取引の再開（終了商会）', type: 'partner.trading-status', status: '提出中', partner: 6, user: 0, at: '2026-11-28T09:00:00Z',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(6, 'pl_tradingstatuscode', 100000001) }] },
  { name: '住所の変更（取消）', type: 'partner.address', status: '取消', partner: 4, user: 2, at: '2026-11-18T09:00:00Z', reason: '承認者が長期休職中のため、いったん取り消して再申請する。理由が長い場合の折り返し確認用の文章です。',
    submissions: [{ status: '提出済み', version: 1, json: ownerChange(4, 'pl_address', '北海道札幌市北区') }] },
  { name: '代表電話の変更（反映失敗）', type: 'partner.phone', status: '反映失敗', partner: 0, user: 0, at: '2026-11-17T09:00:00Z', reason: '対象の取引先が別の申請で更新されていたため反映できませんでした。',
    submissions: [{ status: '承認済み', version: 1, json: ownerChange(0, 'pl_phone', '03-0000-7777') }] },
  { name: '提出版を読めない申請（変更内容なし）', type: 'partner.phone', status: '提出中', partner: 5, user: 0, at: '2026-11-16T09:00:00Z', submissions: [] },
]
const requests: Row[] = requestSeeds.map((seed, i) => ({
  pl_requestid: id(300 + i), pl_name: seed.name, pl_requesttypecode: seed.type, pl_requeststatuscode: seed.status,
  pl_cancellationreason: seed.reason ?? null, pl_requestedat: seed.at,
  _pl_partnerlookup_value: partnerId(seed.partner), [`_pl_partnerlookup_value${FV}`]: partnerSeeds[seed.partner][0],
  _pl_requestinguserlookup_value: users[seed.user].id, [`_pl_requestinguserlookup_value${FV}`]: users[seed.user].name,
  _pl_approverteamlookup_value: teams[0].id, [`_pl_approverteamlookup_value${FV}`]: teams[0].name,
  statecode: 0,
}))
const submissionVersions: Row[] = requestSeeds.flatMap((seed, i) => seed.submissions.map((submission, j) => ({
  pl_submissionversionid: id(400 + i * 10 + j), pl_name: `${seed.name} 第${submission.version}版`, pl_submissionstatuscode: submission.status,
  pl_versionnumber: submission.version, pl_fixedat: seed.at, pl_submittedat: submission.status === '下書き' ? null : seed.at,
  pl_changesetjson: submission.json ?? null, _pl_requestlookup_value: id(300 + i), statecode: 0,
  pl_decisioncomment: submission.comment ?? null,
})))

// ---- 共有設定 ----
// [利用者の番号 / チームの番号, 種類, 権限, 状態, 保護経路, PL管理]
const shareSeeds: Array<{ kind: 'User' | 'Team'; index: number; access: 'Read' | 'Write'; status: 'Active' | 'Revoked'; protectedPath?: boolean; managed?: boolean }> = [
  { kind: 'User', index: 0, access: 'Write', status: 'Active', protectedPath: true },
  { kind: 'User', index: 1, access: 'Read', status: 'Active' },
  { kind: 'Team', index: 0, access: 'Read', status: 'Active', managed: true },
  { kind: 'User', index: 3, access: 'Write', status: 'Active' },
  { kind: 'Team', index: 1, access: 'Read', status: 'Revoked' },
]
const partnerShareSettings: Row[] = shareSeeds.map((seed, i) => {
  const principal = seed.kind === 'User' ? users[seed.index] : teams[seed.index]
  const lookup = seed.kind === 'User' ? 'userprincipal' : 'teamprincipal'
  return {
    pl_partnersharesettingid: id(700 + i), _pl_partnerlookup_value: partnerId(0),
    pl_principalkindcode: seed.kind === 'User' ? 100000000 : 100000001,
    [`_pl_${lookup}lookup_value`]: principal.id, [`pl_${lookup}lookupname`]: principal.name, [`_pl_${lookup}lookup_value${FV}`]: principal.name,
    pl_accesslevelcode: seed.access === 'Read' ? 100000000 : 100000001,
    pl_settingstatuscode: seed.status === 'Active' ? 100000000 : 100000001,
    pl_requestkey: `preview-share-${i}`, pl_isprotectedmanagementpath: Boolean(seed.protectedPath), pl_ismanagedprojection: Boolean(seed.managed),
    statecode: 0, createdon: `2026-11-0${i + 1}T09:00:00Z`,
  }
})

// ---- 掲示板 ----
const post = (n: number, partnerIndex: number, contactKey: string | undefined, authorIndex: number, at: string, body: string): Row => ({
  pl_bulletinpostid: id(800 + n), pl_body: body, pl_contactkey: contactKey ?? null, pl_name: `post-${n}`, pl_registeredat: at,
  pl_requestkey: `preview-post-${n}`, _createdby_value: users[authorIndex].id, [`_createdby_value${FV}`]: users[authorIndex].name,
  createdon: at, _pl_partnerlookup_value: partnerId(partnerIndex), statecode: 0,
})
const bulletinPosts: Row[] = [
  post(1, 0, undefined, 0, '2026-11-27T10:00:00Z', '来期の契約更新について、先方の経理担当と日程を調整しました。\n12月10日に訪問予定です。'),
  post(2, 0, undefined, 1, '2026-11-26T16:30:00Z', '短いメモ。'),
  post(3, 0, undefined, 3, '2026-11-25T09:00:00Z', 'とても長い投稿の確認用です。'.repeat(12) + ' https://example.invalid/a/very/long/url/that/has/no/spaces/and/should/wrap/or/scroll/without/breaking/the/layout/abcdefghijklmnopqrstuvwxyz'),
  post(4, 0, undefined, 2, '2026-11-20T09:00:00Z', '初回の打ち合わせ内容を共有します。'),
  post(5, 0, contactId(0), 0, '2026-11-27T11:00:00Z', '見本 次郎さんは平日の午前中が連絡しやすい。'),
  post(6, 0, contactId(0), 1, '2026-11-21T11:00:00Z', 'メールより電話を好む。'),
]

// ---- 名刺の取込（処理待ち・確認） ----
const batchSeeds: Array<[string, string]> = [['batch-001', '受付完了'], ['batch-002', '処理中'], ['batch-003', '一部失敗'], ['batch-004', '完了']]
const captureBatches: Row[] = batchSeeds.map(([key, status], i) => ({ pl_capturebatchid: id(900 + i), pl_batchkey: key, pl_batchstatuscode: status, statecode: 0 }))
// [状態, バッチの番号, 登録者の番号, 登録日時]
const captureSeeds: Array<[string, number, number, string]> = [
  ['未登録', 0, 0, '2026-11-28T08:00:00Z'],
  ['処理中', 1, 0, '2026-11-28T07:30:00Z'],
  ['確認待ち', 0, 0, '2026-11-27T17:00:00Z'],
  ['確認待ち', 3, 1, '2026-11-27T15:00:00Z'],
  ['失敗', 2, 0, '2026-11-27T12:00:00Z'],
  ['結果不明', 2, 0, '2026-11-26T12:00:00Z'],
  ['失敗', 2, 3, '2026-11-26T09:00:00Z'],
  ['登録済み', 3, 0, '2026-11-25T09:00:00Z'],
]
const cardCaptures: Row[] = captureSeeds.map(([status, batchIndex, userIndex, at], i) => ({
  pl_cardcaptureid: id(1000 + i), pl_capturekey: `capture-${String(i + 1).padStart(3, '0')}`, pl_capturestatuscode: status,
  _pl_capturebatchlookup_value: id(900 + batchIndex), pl_currentversionnumber: 1, pl_receivedat: at, pl_registeredat: at,
  _createdby_value: users[userIndex].id, [`_createdby_value${FV}`]: users[userIndex].name, statecode: 0,
}))
// 確認待ちの2枚（番号2・3）に、入力版・OCR結果・確認版を付ける。
const reviewCaptureIndexes = [2, 3]
const cardInputVersions: Row[] = reviewCaptureIndexes.map((captureIndex, i) => ({
  pl_cardinputversionid: id(1100 + i), _pl_cardcapturelookup_value: id(1000 + captureIndex), pl_versionnumber: 1,
  pl_inputstatecode: '固定済み', pl_imagestatecode: '画像到着確認済み', statecode: 0,
}))
const ocrFields = [
  { companyName: '株式会社見本商事', department: '営業部', jobTitle: '部長', fullName: '見本 次郎', lastName: '見本', firstName: '次郎',
    email: 'jiro@example.invalid', businessPhone: '03-0000-0001', mobilePhone: '090-0000-1001', fax: '03-0000-0002', website: 'https://example.invalid/',
    addressPostalCode: '100-0000', fullAddress: '東京都千代田区丸の内一丁目1番1号 見本ビルディング23階' },
  { companyName: 'サンプル未登録システムズ株式会社 グローバルソリューション事業本部', department: 'エンタープライズ営業統括部 第二営業部 第三課', jobTitle: 'シニアマネージャー兼プロジェクトリーダー',
    fullName: '新規 花子', email: 'hanako.shinki.with.a.very.long.address@example.invalid', businessPhone: '06-0000-3333',
    fullAddress: '大阪府大阪市北区梅田〇丁目〇番〇号 サンプルグランドタワー 38階 エンタープライズ営業統括部気付' },
]
const ocrJobs: Row[] = reviewCaptureIndexes.map((_, i) => ({
  pl_ocrjobid: id(1200 + i), _pl_cardinputversionlookup_value: id(1100 + i), pl_jobkey: `ocr-job-${i + 1}`, pl_attemptnumber: 1,
  pl_jobstatuscode: '成功', pl_ocrresultjson: JSON.stringify(ocrFields[i]), statecode: 0,
}))
const businessCardReviews: Row[] = reviewCaptureIndexes.map((_, i) => ({
  pl_businesscardreviewid: id(1300 + i), _pl_cardinputversionlookup_value: id(1100 + i), pl_name: `review-${i + 1}`,
  pl_reviewstatuscode: i === 0 ? '確認編集中' : '確認確定', pl_reviewedat: i === 0 ? null : '2026-11-27T16:00:00Z',
  pl_correctedfieldsjson: i === 0 ? null : JSON.stringify({ ...ocrFields[i], department: 'エンタープライズ営業統括部' }), statecode: 0,
}))

// ---- 承認設定（版2が現行、版1は非アクティブ） ----
const settings: Row[] = [
  { pl_settingsid: id(1400), pl_name: '承認設定 版1', pl_settingsversion: 1, statecode: 1, statuscode: 2,
    pl_policyjson: JSON.stringify({ schemaVersion: 1, companyName: true, tradingStatus: true, address: true, phone: true, contractUpdate: true }) },
  { pl_settingsid: id(1401), pl_name: '承認設定 版2', pl_settingsversion: 2, statecode: 0, statuscode: 1,
    pl_policyjson: JSON.stringify({ schemaVersion: 2, companyName: true, tradingStatus: true, address: false, phone: false, contractUpdate: true, mainOwner: false }) },
]

/** URL に ?contractUpdateDirect=1 を付けたときの承認設定（契約の更新が承認不要 → 直接更新フォームを見る用）。 */
export const directContractUpdateSettings: Row[] = [
  { ...settings[1], pl_name: '承認設定 版3', pl_settingsversion: 3,
    pl_policyjson: JSON.stringify({ schemaVersion: 2, companyName: true, tradingStatus: true, address: false, phone: false, contractUpdate: false, mainOwner: false }) },
]

export const tables: Record<string, Row[]> = {
  systemusers: [
    ...users.map((u, i) => ({
      systemuserid: u.id, fullname: u.name, internalemailaddress: `user${i + 1}@example.invalid`, isdisabled: false, applicationid: null, accessmode: 0,
      jobtitle: ['営業部 部長', '経理課', '', '海外事業本部 デジタルトランスフォーメーション推進室 室長代理'][i] || null,
      // 本人（確認 太郎）だけ、承認の取消を管理者として行える見本にする。
      azureactivedirectoryobjectid: i === 0 ? PREVIEW_USER_OBJECT_ID : id(90 + i), __isadmin: i === 0,
      // 承認グループのメンバー（一度でも環境を開いた人）の見本。
      __approvalmember: i === 1 || i === 3,
    })),
    { systemuserid: id(20), fullname: 'サポート用アカウント（共有先に出ない）', internalemailaddress: '', isdisabled: false, applicationid: null, accessmode: 3, azureactivedirectoryobjectid: id(120), __isadmin: false },
    { systemuserid: id(21), fullname: '無効なユーザー', internalemailaddress: '', isdisabled: true, applicationid: null, accessmode: 0, azureactivedirectoryobjectid: id(121), __isadmin: false },
  ],
  teams: [
    ...teams.map(t => ({ teamid: t.id, name: t.name, teamtype: t.type, azureactivedirectoryobjectid: id(130 + Number(t.id.slice(-2))) })),
    { teamid: id(54), name: '所有者チーム（共有先に出ない）', teamtype: 0, azureactivedirectoryobjectid: null },
    { teamid: id(55), name: '承認グループ（見本）', teamtype: 3, azureactivedirectoryobjectid: id(155), __approverteam: true },
  ],
  pl_partners: partners,
  pl_contacts: contacts,
  pl_contracttypes: contractTypes,
  pl_contracts: contracts,
  pl_requests: requests,
  pl_submissionversions: submissionVersions,
  pl_partnersharesettings: partnerShareSettings,
  pl_bulletinposts: bulletinPosts,
  pl_capturebatchs: captureBatches,
  pl_cardcaptures: cardCaptures,
  pl_cardinputversions: cardInputVersions,
  pl_ocrjobs: ocrJobs,
  pl_businesscardreviews: businessCardReviews,
  pl_settingses: settings,
}
