// 見た目の確認用（開発専用）の見本データ。人名・会社名・連絡先はすべて架空。
// 長い値・空の値・各状態を混ぜて、崩れや折り返しを確かめられるようにしている。
const FV = '@OData.Community.Display.V1.FormattedValue'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const PREVIEW_USER_ID = id(1)
const users = [
  { id: PREVIEW_USER_ID, name: '確認 太郎' },
  { id: id(2), name: '見本 花子' },
  { id: id(3), name: 'サンプル 一郎' },
]

const tradingCodes = { '未承認': 100000000, '取引中': 100000001, '休止中': 100000002, '終了': 100000003 } as const
const partnerSeeds: Array<[string, string, string, string, keyof typeof tradingCodes]> = [
  ['株式会社見本商事', '卸売', '東京都千代田区丸の内一丁目1番1号 見本ビルディング23階', '03-0000-0001', '取引中'],
  ['テスト2株式会社', 'ソフトウェア', '大阪府大阪市北区', '06-0000-0002', '未承認'],
  ['とても長い名前の株式会社サンプルホールディングスジャパン国際物流サービス', '物流', '', '', '休止中'],
  ['Example Trading Co., Ltd.', '貿易', '福岡県福岡市', '092-000-0004', '取引中'],
]

export const tables: Record<string, Record<string, unknown>[]> = {
  systemusers: users.map(u => ({ systemuserid: u.id, fullname: u.name, internalemailaddress: '', isdisabled: false, applicationid: null, accessmode: 0 })),
  pl_partners: partnerSeeds.map(([name, industry, address, phone, status], i) => {
    const owner = users[i % users.length]
    return {
      pl_partnerid: id(100 + i), pl_name: name, pl_industry: industry, pl_address: address, pl_phone: phone,
      pl_tradingstatuscode: tradingCodes[status], pl_tradingstatuscodename: status, [`pl_tradingstatuscode${FV}`]: status,
      pl_aclversion: 1, pl_registeredat: `2026-11-${String(10 + i).padStart(2, '0')}T09:00:00Z`,
      _pl_mainownerlookup_value: owner.id, pl_mainownerlookupname: owner.name, [`_pl_mainownerlookup_value${FV}`]: owner.name,
      _pl_registeredbylookup_value: users[0].id, pl_registeredbylookupname: users[0].name, [`_pl_registeredbylookup_value${FV}`]: users[0].name,
      _ownerid_value: owner.id, [`_ownerid_value${FV}`]: owner.name,
      _createdby_value: users[0].id, [`_createdby_value${FV}`]: users[0].name,
      statecode: 0,
    }
  }),
  pl_contacts: [
    ['見本 次郎', 0, '営業部 部長', 'jiro@example.invalid', '03-0000-1001'],
    ['サンプル 三郎', 1, '', '', ''],
    ['とても長い氏名の確認用担当者さんのお名前', 0, '経営企画本部 デジタルトランスフォーメーション推進室 室長代理', 'long.name.contact@example.invalid', '090-0000-1003'],
  ].map(([name, partnerIndex, role, email, phone], i) => ({
    pl_contactid: id(200 + i), pl_name: name, _pl_partnerlookup_value: id(100 + Number(partnerIndex)),
    pl_partnerlookupname: partnerSeeds[Number(partnerIndex)][0], [`_pl_partnerlookup_value${FV}`]: partnerSeeds[Number(partnerIndex)][0],
    pl_departmentrole: role, pl_email: email, pl_phone: phone,
    pl_statuscode: 100000000, pl_statuscodename: '在籍', [`pl_statuscode${FV}`]: '在籍',
    pl_registeredat: '2026-11-20T09:00:00Z', statecode: 0,
  })),
}
