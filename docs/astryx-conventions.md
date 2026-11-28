# astryx 移行の実装規約（PartnerLedger）

この文書は、PartnerLedger（`apps/pc`）を `@astryxdesign/core`（0.7.17 固定）へ全面移行するときの共通ルールです。UIデザイン基準（DADS 準拠、`.ai/UIデザイン基準.md`）を最優先とします。

## 1. 基本方針
- **見た目だけを astryx へ置き換え、業務ロジック・API・状態遷移・権限判定は変えない。**
- 各画面の `export` 名・props 型・画面文言（業務上の見出し・ラベル・エラー文言・禁止用語の回避）は維持する。
- **外部フォントを読み込まない**（システムフォント固定）。`reset.css` は読み込まない。
- **タッチ端末の入力欄は 16px 以上**（`App.css` の `@media (pointer: coarse)` で担保。個別スタイルで `font-size` を上書きしない）。
- **長い文字列の横はみ出しを防ぐ**：グリッド・フレックスの子に `min-width: 0`、長文・URL・メールアドレスには `overflow-wrap: anywhere`。

## 2. テーマと数値（`apps/pc/src/ui/astryxTheme.ts`）
`App` 全体が `<AstryxRoot mode={theme}>`（`ja-JP` 辞書 + `dadsTheme`）で包まれています。個別画面で再度 `<Theme>` や `<InternationalizationProvider>` で包む必要はありません。

| 用途 | ライト | ダーク |
|---|---|---|
| 背景 / 面・カード | `#F7F8FA` / `#FFFFFF` | `#111827` / `#1F2937` |
| 本文 / 補助文字 | `#1A1A1A` / `#525252` | `#F9FAFB` / `#CBD5E1` |
| 主色 / 主色上の文字 | `#0031D8` / `#FFFFFF` | `#66A6FF` / `#071A38` |
| 危険色 / 危険色上の文字 | `#B3261E` / `#FFFFFF` | `#FFB4AB` / `#3B0B08` |
| 入力枠（`--color-border-emphasized`） / 区切り（`--color-border`） | `#666666` / `#D3D6DD` | `#94A3B8` / `#4B5563` |

- 文字サイズ（px 固定）：本文 `15px`、補助 `13px`、見出し `17px`、画面タイトル `20px`、大見出し `24px`。
- 角丸：操作 `8px`（`--radius-element`）、カード `12px`（`--radius-container`）。
- フォーカス枠：`1.5px`・`offset 2px`、入力欄の内側リング（`--shadow-inset-selected`）は `none`。

## 3. コンポーネント対応表（`@astryxdesign/core/*`）

| 用途 | astryx 部品 | 主な props・注意点 |
|---|---|---|
| カード・パネル | `Card` | `padding={4 \| 5 \| 6}`、`variant="default" \| "muted"` |
| 押せるカード | `<button className="astryx-card-button"><Card ...>` | `ClickableCard` は内部に1×1px隠しボタンを置くためネイティブ `<button>` で `Card` を包む |
| 縦・横の並び | `VStack`, `HStack` | `gap={2 \| 3 \| 4 \| 5}`、`hAlign`、`vAlign`、`wrap` |
| 見出し | `Heading` | `level={2 \| 3 \| 4}`（画面内で `<h1>` を増やさない箇所に注意） |
| 本文・補助文 | `Text` | `type="body" \| "supporting"`、`color="primary" \| "secondary" \| "error"`、`weight="semibold"` |
| 区切り線 | `Divider` | 水平区切りに使用 |
| ボタン | `Button` | `label` 必須、`variant="primary" \| "secondary" \| "ghost" \| "destructive"`、`size="sm" \| "md"`、`type="button" \| "submit"`、`isDisabled`、`isLoading`、`icon`（`title` prop は非対応） |
| アイコンボタン | `IconButton` | `label`（aria-label）必須、`icon`、`variant="ghost" \| "secondary"` |
| テキスト入力 | `TextInput` | `label` 必須、`value`、`onChange={(value) => ...}`（イベントではなく文字列）、`type="text" \| "tel" \| "email" \| "url"`、`isRequired`、`isDisabled`、`description`、`status={{ type: 'error', message }}` |
| 複数行入力 | `TextArea` | `label` 必須、`value`、`onChange={(value) => ...}`、`rows`、`isRequired`、`isDisabled` |
| 単一選択 | `Selector` | `label` 必須、`options={[{ value, label }]}`、`value`、`onChange={(value) => ...}`、`presentation="adaptive"`（スマホで下シート表示）、`isRequired`、`isDisabled`、`placeholder` |
| 日付入力 | `DateInput` または標準 `<input type="date">` | 日付入力の `YYYY-MM-DD` 変換を壊さないこと。既存 `<input type="date">` を `Field` で包むのも可 |
| チェックボックス | `CheckboxInput` | `label`、`value={boolean}`、`onChange={(checked) => ...}`、`isDisabled` |
| ラジオ選択 | `RadioList`, `RadioListItem` | `label`、`value`、`onChange`、`orientation` |
| 状態バッジ | `Badge` | `label`、`variant="neutral" \| "info" \| "success" \| "warning" \| "error"` |
| 警告・通知・エラー | `Banner` | `status="info" \| "warning" \| "error" \| "success"`、`title`、`description` |
| 空状態 | `EmptyState` | `title`、`description`、`icon`、`actions`、`isCompact` |
| タブ | `TabList`, `Tab` | `value`、`onChange`、`Tab` は `value` と `label`（必要に応じて `endContent`）。デフォルトで `<button>` として描画される |
| 読み込み中 | `Spinner` | 共通部品 `Loading`（`screens/shared/components.tsx`）を優先利用 |
| パンくず | `Breadcrumbs`, `BreadcrumbItem` | `App.tsx` で共通使用 |

## 4. 必ず守る落とし穴と注意点
1. **`Banner` の中にボタン（`children`）を入れない**：astryx の `Banner` は `children` を入れると開閉式（折りたたみ）になり、ボタンが隠れることがある。操作ボタンは必ず `Banner` の外に `HStack` 等で常時表示する。
2. **エラーの `Banner` には `role="alert"` を付ける**：`Banner` はデフォルトで `role="alert"` を付けないため、読み込み失敗や送信失敗などエラー表示には必ず `role="alert"` を渡す。
3. **`TextInput` / `TextArea` / `Selector` の `onChange` は値そのもの**：`event.target.value` ではなく `(value: string) => ...` を受け取る。
4. **`Button` の `isDisabled` は `aria-disabled="true"` になる**：HTML の `disabled` 属性ではなく `aria-disabled` を使う仕様。
5. **既存のテスト（`App.test.tsx`, `DataverseBusinessCardReview.test.tsx`）と撮影スクリプト（`scripts/preview-shots.js`）が依存する目印を守る**：
   - 詳細ドロワー・確認モーダルは `role="dialog"` を維持する。
   - 承認カードは `<article className="approval-card">` を維持する。
   - 一覧の行先頭ボタンは `RowOpenButton`（`className="row-open-button"`、`aria-label="${name}の詳細を開く"`）を維持する。
   - ボタン・タブのアクセシブル名（`確認する`、`一覧から外す`、`もう一度登録`、`基本情報`、`担当者`、`契約・期限`、`掲示板`、`共有設定`、`担当者を編集`、`契約を登録`、`更新・終了判断を申請`、`更新・終了判断を登録`、`取り消す`、`取り下げる`、`修正して再提出`、`提出する` など）を変えない。
   - 取引先詳細・担当者詳細の `LivePartnerDetail` / `LiveContactDetail` 内の編集・契約フォームへの遷移と閉じるボタン（`Escape` で閉じる動作）を維持する。
   - 禁止用語（`モック`, `Dataverse`, `標準CRUD`, `冪等`, `要求キー`, `Custom API`, `ACL版`, `PartnerId`, `ContactId`, `デモ`, `架空` 等）を画面文言に出さない。
   - `App.test.tsx` が `renderToStaticMarkup`（単体描画）でチェックする構造を極力維持し、astryx 部品化で HTML タグ構造だけ変わる場合（例：`CheckboxInput` の `aria-disabled`、`TabList` の `aria-current`、`Selector` のボタン化など）は、理由を報告する（テストの業務検証は絶対に緩めない）。
6. **共有ファイル（`App.tsx`, `App.css`, `index.css`, `ui/*`, `TableControls.tsx`, `HeaderTools.tsx`）はサブエージェントから編集しない**：画面固有の調整が必要な場合は完了報告に明記し、統合担当がまとめる。
