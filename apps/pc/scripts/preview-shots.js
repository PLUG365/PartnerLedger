// 見た目の確認用（開発専用）：npm run preview:ui で立てた見本データのアプリを、Playwright で撮影する。
// Playwright MCP の browser_run_code_unsafe に filename で渡して使う（このファイルは関数式1つだけを持つ）。
// 出力先は Playwright サーバーの作業フォルダ直下の pl-preview/（リポジトリに入れない）。
// 画面を足すときは SCREENS に、メニューのボタン名（aria-label か表示文字）を足す。
async (page) => {
  const BASE = 'http://127.0.0.1:5174/'
  const DIR = 'pl-preview'
  const SCREENS = ['ホーム', '承認申請', '新規登録', '取引先リスト', '担当者リスト', 'アーカイブ', '設定']
  const DEVICES = [
    { name: 'm', schemes: ['light', 'dark'], options: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'pc', schemes: ['light'], options: { viewport: { width: 1366, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 } },
  ]
  const browser = page.context().browser()
  const shots = []
  const problems = []
  for (const device of DEVICES) {
    for (const scheme of device.schemes) {
      const ctx = await browser.newContext({ ...device.options, colorScheme: scheme, locale: 'ja-JP' })
      const p = await ctx.newPage()
      p.on('pageerror', e => problems.push(`${device.name}-${scheme} pageerror: ${e.message.slice(0, 200)}`))
      await p.goto(BASE, { waitUntil: 'networkidle' })
      for (const [index, screen] of SCREENS.entries()) {
        const nav = p.getByRole('button', { name: screen, exact: true }).first()
        if (!(await nav.count())) { problems.push(`${device.name}-${scheme}: メニュー「${screen}」が見つからない`); continue }
        await nav.click()
        await p.waitForTimeout(400)
        const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
        if (overflow > 0) problems.push(`${device.name}-${scheme}「${screen}」：ページが横に ${overflow}px はみ出している`)
        const path = `${DIR}/${device.name}-${scheme}-${String(index + 1).padStart(2, '0')}-${screen}.png`
        await p.screenshot({ path })
        shots.push(path)
      }
      await ctx.close()
    }
  }
  return { shots, problems }
}
