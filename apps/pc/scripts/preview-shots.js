// 見た目の確認用（開発専用）：npm run preview:ui で立てた見本データのアプリを、Playwright で撮影する。
// Playwright MCP の browser_run_code_unsafe に filename で渡して使う（このファイルは関数式1つだけを持つ）。
// 出力先は Playwright サーバーの作業フォルダ直下の pl-preview/（リポジトリに入れない）。
// UIライブラリの載せ替え前後の比較用：撮る画面・状態は STEPS に並べてある。足すときは末尾に足す
// （番号 NN は並び順で決まるので、途中に挟むと前回の画像との対応がずれる）。
// 戻り値：shots（撮った画像）／problems（横はみ出し・ページエラー・撮れなかった状態）／missingFixtures（見本が無い表）。
async (page) => {
  const BASE = 'http://127.0.0.1:5174/'
  const DIR = 'pl-preview'
  // 見本データの GUID（fixtures.ts の id(n) と同じ並び）
  const GUID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const DEVICES = [
    { name: 'm', schemes: ['light', 'dark'], options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'pc', schemes: ['light'], options: { viewport: { width: 1366, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } },
  ]
  const TALL_HEIGHT = 3000

  const nav = (label) => async (p) => {
    await p.keyboard.press('Escape')
    await p.getByRole('button', { name: label, exact: true }).first().click()
  }
  const openPartner = (name) => async (p) => {
    await nav('取引先リスト')(p)
    await p.getByRole('button', { name: `${name}の詳細を開く` }).click()
  }
  const openContact = (name) => async (p) => {
    await nav('担当者リスト')(p)
    await p.getByRole('button', { name: `${name}の詳細を開く` }).click()
  }
  const dialog = (p) => p.getByRole('dialog').last()
  const partnerTab = (partner, tab) => async (p) => {
    await openPartner(partner)(p)
    await dialog(p).getByRole('button', { name: tab, exact: true }).click()
  }
  const SHOMI = '株式会社見本商事'
  const LONG_PARTNER = 'とても長い名前の株式会社サンプルホールディングスジャパン国際物流サービス'
  const approvalCard = (text) => (p) => p.locator('article.approval-card').filter({ hasText: text })

  const STEPS = [
    // --- メニューの各画面 ---
    { name: 'ホーム', run: nav('ホーム') },
    { name: '承認申請', run: nav('承認申請') },
    { name: '新規登録', run: nav('新規登録') },
    { name: '取引先リスト', run: nav('取引先リスト') },
    { name: '担当者リスト', run: nav('担当者リスト') },
    { name: 'アーカイブ', run: nav('アーカイブ') },
    { name: '設定', run: nav('設定') },
    // --- 承認申請 ---
    { name: '承認-対応が必要', run: async (p) => { await nav('承認申請')(p); await p.getByRole('button', { name: /^対応が必要/ }).click() } },
    { name: '承認-承認待ち', run: async (p) => { await nav('承認申請')(p); await p.getByRole('button', { name: /^承認待ち/ }).click() } },
    { name: '承認-完了', run: async (p) => { await nav('承認申請')(p); await p.getByRole('button', { name: /^完了/ }).click() } },
    { name: '承認-リンクから開いた申請', url: `${BASE}?requestId=${GUID(301)}`, run: async () => {} },
    { name: '承認-取消の理由入力', run: async (p) => { await nav('承認申請')(p); await approvalCard('代表電話の変更（Example Trading）')(p).getByRole('button', { name: '取り消す' }).click() } },
    { name: '承認-修正して再提出フォーム', run: async (p) => { await nav('承認申請')(p); await approvalCard('住所の変更（サンプルホールディングスジャパン）')(p).getByRole('button', { name: '修正して再提出' }).click() } },
    // --- 取引先の詳細 ---
    { name: '取引先詳細-基本情報', run: openPartner(SHOMI) },
    { name: '取引先詳細-担当者', run: partnerTab(SHOMI, '担当者') },
    { name: '取引先詳細-契約・期限', run: partnerTab(SHOMI, '契約・期限') },
    { name: '取引先詳細-掲示板', run: partnerTab(SHOMI, '掲示板') },
    { name: '取引先詳細-共有設定', run: partnerTab(SHOMI, '共有設定') },
    { name: '取引先編集-会社名の変更申請', run: async (p) => { await openPartner(SHOMI)(p); await dialog(p).getByRole('button', { name: '会社名を変更申請' }).click() } },
    { name: '取引先編集-住所', run: async (p) => { await openPartner(SHOMI)(p); await dialog(p).getByRole('button', { name: '住所を編集' }).click() } },
    { name: '取引先編集-主担当', run: async (p) => { await openPartner(SHOMI)(p); await dialog(p).getByRole('button', { name: '主担当を編集' }).click() } },
    { name: '契約登録フォーム', run: async (p) => { await partnerTab(SHOMI, '契約・期限')(p); await dialog(p).getByRole('button', { name: '契約を登録' }).click() } },
    { name: '契約-更新判断の承認申請フォーム', run: async (p) => { await partnerTab(SHOMI, '契約・期限')(p); await dialog(p).getByRole('button', { name: '更新・終了判断を申請' }).first().click() } },
    { name: '契約-更新判断の直接登録フォーム', url: `${BASE}?contractUpdateDirect=1`, run: async (p) => { await partnerTab(SHOMI, '契約・期限')(p); await dialog(p).getByRole('button', { name: '更新・終了判断を登録' }).first().click() } },
    { name: '取引先詳細-長い名前・空の項目', run: openPartner(LONG_PARTNER) },
    { name: '取引先詳細-契約なし', run: partnerTab(LONG_PARTNER, '契約・期限') },
    { name: '取引先詳細-掲示板が空', run: partnerTab(LONG_PARTNER, '掲示板') },
    { name: '取引先詳細-共有設定が空', run: partnerTab(LONG_PARTNER, '共有設定') },
    // --- 担当者の詳細 ---
    { name: '担当者詳細-基本情報', run: openContact('見本 次郎') },
    { name: '担当者詳細-掲示板', run: async (p) => { await openContact('見本 次郎')(p); await dialog(p).getByRole('button', { name: '掲示板', exact: true }).click() } },
    { name: '担当者編集フォーム', run: async (p) => { await openContact('見本 次郎')(p); await dialog(p).getByRole('button', { name: '担当者を編集' }).click() } },
    { name: '担当者詳細-長い氏名・空の項目', run: openContact('とても長い氏名の確認用担当者さんのお名前') },
    { name: '担当者詳細-空の項目', run: openContact('サンプル 三郎') },
    // --- アーカイブ・登録フォーム・名刺 ---
    { name: 'アーカイブ-退職した担当者', run: async (p) => { await nav('アーカイブ')(p); await p.getByRole('button', { name: /^退職・取引終了の担当者/ }).click() } },
    { name: '登録-取引先を登録フォーム', run: async (p) => { await nav('新規登録')(p); await p.getByRole('button', { name: /取引先を登録/ }).click() } },
    { name: '登録-担当者を登録フォーム', run: async (p) => { await nav('新規登録')(p); await p.getByRole('button', { name: /担当者を登録/ }).click() } },
    { name: '登録-名刺で登録', run: async (p) => { await nav('新規登録')(p); await p.getByRole('button', { name: /名刺で登録/ }).click() } },
    { name: '名刺確認-確認編集中・既存の取引先あり', run: async (p) => { await nav('ホーム')(p); await p.getByRole('button', { name: '確認する' }).nth(0).click() } },
    { name: '名刺確認-確認確定済み・新規の取引先', run: async (p) => { await nav('ホーム')(p); await p.getByRole('button', { name: '確認する' }).nth(1).click() } },
    { name: 'ホーム-一覧から外す確認', run: async (p) => { await nav('ホーム')(p); await p.getByRole('button', { name: '一覧から外す' }).first().click() } },
    // --- ヘッダー・一覧の状態 ---
    { name: 'ヘッダー検索の結果', run: async (p) => { await p.getByRole('combobox', { name: '取引先・担当者を検索' }).fill('見本'); await p.getByRole('listbox', { name: '検索結果' }).waitFor() } },
    { name: 'ユーザーメニュー', run: async (p) => { await p.getByRole('button', { name: /サインイン中/ }).click() } },
    { name: '取引先リスト-検索結果なし', run: async (p) => { await nav('取引先リスト')(p); await p.getByRole('textbox', { name: '取引先を検索' }).fill('該当しない文字列') } },
  ]

  const browser = page.context().browser()
  const shots = []
  const problems = []
  const missing = new Set()
  for (const device of DEVICES) {
    for (const scheme of device.schemes) {
      const tag = `${device.name}-${scheme}`
      const ctx = await browser.newContext({ ...device.options, colorScheme: scheme, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
      const p = await ctx.newPage()
      p.on('pageerror', e => problems.push(`${tag} pageerror: ${e.message.slice(0, 200)}`))
      p.on('console', msg => {
        const text = msg.text()
        if (text.includes('見本なし')) missing.add(text.replace(/^\[preview data\]\s*/, '').slice(0, 120))
        if (text.includes('filter を評価できない')) problems.push(`${tag} ${text.slice(0, 200)}`)
      })
      for (const [index, step] of STEPS.entries()) {
        const label = `${tag}-${String(index + 1).padStart(2, '0')}-${step.name}`
        try {
          await p.goto(step.url ?? BASE, { waitUntil: 'networkidle' })
          await p.waitForTimeout(300)
          await step.run(p)
          await p.waitForTimeout(600)
          // 画面内でスクロールする作り（一覧・パネル）は、撮る間だけ画面を縦に伸ばして中身を全部写す。
          // 下の余白まで写さないよう、文字や部品がある一番下までで切る。
          const { width, height } = device.options.viewport
          await p.setViewportSize({ width, height: TALL_HEIGHT })
          await p.waitForTimeout(300)
          const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
          if (overflow > 0) problems.push(`${label}：ページが横に ${overflow}px はみ出している`)
          const panelOverflow = await p.evaluate(() => [...document.querySelectorAll('[role=dialog]')].map(el => el.scrollWidth - el.clientWidth).filter(n => n > 0).length)
          if (panelOverflow > 0) problems.push(`${label}：パネルの中身が横にはみ出している`)
          const errorShown = await p.locator('[role=alert]').filter({ hasText: /読み込めませんでした|取得できませんでした/ }).count()
          if (errorShown > 0) problems.push(`${label}：エラー表示が出ている`)
          const bottom = await p.evaluate(() => {
            let max = 0
            for (const el of document.querySelectorAll('main *, [role=dialog] *, [role=listbox] *')) {
              if (el.children.length || el.className.toString().includes('backdrop')) continue
              const r = el.getBoundingClientRect()
              if (r.width > 0 && r.height > 0) max = Math.max(max, r.bottom)
            }
            return max
          })
          const clipHeight = Math.max(height, Math.min(TALL_HEIGHT, Math.ceil(bottom) + 32))
          const path = `${DIR}/${label}.png`
          await p.screenshot({ path, clip: { x: 0, y: 0, width, height: clipHeight }, animations: 'disabled', caret: 'hide' })
          shots.push(path)
          await p.setViewportSize({ width, height })
        } catch (e) {
          problems.push(`${label}：撮れなかった（${String(e.message).split('\n')[0].slice(0, 160)}）`)
        }
      }
      await ctx.close()
    }
  }
  return { count: shots.length, shots, problems, missingFixtures: [...missing] }
}
