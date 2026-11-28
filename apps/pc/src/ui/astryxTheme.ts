// astryx の neutral テーマに、UIデザイン基準（DADS準拠）の数値を当てる。値を変えるときは docs/astryx-conventions.md も直す。
// 色は [ライト, ダーク] の組で指定する。フォントは外部フォントを読み込まず、端末のシステムフォントにする。
import { defineTheme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral'

const systemFont = 'system-ui, -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif'

export const dadsTheme = defineTheme({
  name: 'dads',
  extends: neutralTheme,
  tokens: {
    '--font-family-body': systemFont,
    '--font-family-heading': systemFont,
    '--color-background-body': ['#F7F8FA', '#111827'],
    '--color-background-surface': ['#FFFFFF', '#1F2937'],
    '--color-background-card': ['#FFFFFF', '#1F2937'],
    '--color-text-primary': ['#1A1A1A', '#F9FAFB'],
    '--color-text-secondary': ['#525252', '#CBD5E1'],
    '--color-accent': ['#0031D8', '#66A6FF'],
    '--color-on-accent': ['#FFFFFF', '#071A38'],
    '--color-text-accent': ['#0031D8', '#66A6FF'],
    // astryx：--color-border はカード・区切り線、--color-border-emphasized は入力欄の枠。
    // DADS：区切りは薄く（#D3D6DD）、入力欄の境界は濃く（#666666）。
    '--color-border': ['#D3D6DD', '#4B5563'],
    '--color-border-emphasized': ['#666666', '#94A3B8'],
    '--color-error': ['#B3261E', '#FFB4AB'],
    // 文字の大きさ：astryx は rem 基準で、PartnerLedger の :root は14pxのため14/16倍に縮む（本文12.25px・補足10.5pxを計測）。
    // UIデザイン基準「道具の画面」の値を px で固定する（本文15・補助13・見出し17・画面タイトル20）。
    '--text-body-size': '15px',
    '--text-label-size': '15px',
    '--text-supporting-size': '13px',
    '--text-heading-2-size': '20px',
    '--text-heading-3-size': '17px',
    '--radius-element': '8px',
    '--radius-container': '12px',
  },
})
