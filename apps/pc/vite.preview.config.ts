// 見た目の確認用（開発専用）：Power Apps SDK の境目（getClient / getContext）だけを見本データに差し替え、
// アプリ全体を手元のブラウザで動かす。Dataverse には一切つながない。本番ビルド（vite.config.ts）には影響しない。
// 起動：npm run preview:ui  → http://127.0.0.1:5174/
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

const fake = (file: string) => fileURLToPath(new URL(`./src/preview/${file}`, import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^@microsoft\/power-apps\/data$/, replacement: fake('fakePowerAppsData.ts') },
      { find: /^@microsoft\/power-apps\/app$/, replacement: fake('fakePowerAppsApp.ts') },
    ],
  },
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
})
