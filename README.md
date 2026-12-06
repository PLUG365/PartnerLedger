# PartnerLedger

PartnerLedger は、取引先・担当者・契約・名刺をひとつの台帳で管理する Power Platform アプリです。会社名や取引状態、契約の更新など、重要な変更には承認を設定できます。

[![PartnerLedger の紹介動画（YouTube）](https://img.youtube.com/vi/gunjysWkuTg/hqdefault.jpg)](https://www.youtube.com/watch?v=gunjysWkuTg)

[紹介動画を見る（1分53秒・日本語字幕）](https://www.youtube.com/watch?v=gunjysWkuTg)

*English summary is at the [end of this page](#english-summary).*

## はじめに

| やりたいこと | 読む資料 |
| --- | --- |
| 自分の Power Platform 環境に導入する | [配布版（GitHub Releases）](https://github.com/PLUG365/PartnerLedger/releases)・[インポート手順](docs/import-guide.md) |
| アプリの使い方を知る | [利用者・承認者・管理者向けの説明書](docs/user-manual.md) |
| 閲覧・編集・承認の権限を確認する | [権限の概要](docs/access.md)・[共有の具体例](docs/sharing-scenarios.md) |
| 動作を検証する、ソースを改造する | [開発手順](docs/development.md) |

導入には Dataverse と Code Apps が使える Power Platform 環境が必要です。配布版を使う場合は、リリースの添付ファイルにあるマネージドソリューション（zip）と、その版のリリースノートや手順を確認してください。この README とリンク先の文書は main ブランチの内容です。

## できること

- 取引先・担当者・契約を登録し、一覧や検索で探せます。
- 名刺画像を AI Builder で読み取り、内容と既存の取引先を確認してから登録できます。
- 会社名・取引状態・主担当・契約更新などの変更を申請できます。承認者は Teams、Outlook、Power Automate の承認センターなどから応答できます。
- 取引先ごとに閲覧・編集の共有範囲を設定し、掲示板で商談メモや引き継ぎ事項を共有できます。
- 契約期限が近づいたときや、名刺が処理されずに残っているときにメールで知らせます。取引終了や退職でアーカイブされた情報も参照できます。

PC・スマホのブラウザや Power Apps モバイルアプリで利用できます。

## 開発

| 構成 | 内容 |
| --- | --- |
| [Power Apps Code App](apps/pc) | React・TypeScript・Vite で作った画面 |
| [Dataverse ソリューション](solutions/PartnerLedger) | テーブル、セキュリティロール、Power Automate フロー |
| [Dataverse プラグイン](plugins) | C# による入力検査、承認の反映、共有の管理 |

Node.js 22.12 以降の 22 系、24 系、または 26 以上を使います。リポジトリのルートで実行します。

```sh
npm ci
npm run dev
npm run check
```

`npm run check` は、公開前の検査（環境の URL やテナント固有のアドレスなどが入っていないか）、型、lint、テスト、ビルドを順に行います。環境につながなくても通ります。プラグインは `plugins` で `dotnet test` を実行します。

Windows では、長いファイル名に対応するため `git clone -c core.longpaths=true https://github.com/PLUG365/PartnerLedger.git` を使うか、短いフォルダに複製してください。

詳しくは [開発手順](docs/development.md)、[要件定義](docs/requirements.md)、[データ設計](docs/data-model-design.md)、[通知フローの導入](docs/notification-deployment.md) を参照してください。

## ライセンス

[MIT License](LICENSE)

## English summary

PartnerLedger is a Power Platform app for managing business partners, their contacts, contracts and business cards in one place. Important changes (company name, trading status, main owner, contract renewal decisions, and so on) go through an approval before they are applied. Approvers can approve, reject or send a request back for changes, and their comments are shown to the requester.

- **UI**: a Power Apps Code App (React, TypeScript, Vite) in `apps/pc`, for PC and mobile browsers and the Power Apps mobile app.
- **Data**: Dataverse tables shipped in the `solutions/PartnerLedger` solution.
- **Server logic**: Dataverse plug-ins (C#, .NET Framework 4.6.2) in `plugins`, which validate input, apply approved changes and manage record sharing.
- **Approvals, notifications, business cards**: five Power Automate flows. Reviewers can respond in the Power Automate approvals center, and individually assigned requests can also be handled in supported Outlook clients or Teams. Business cards are read with the AI Builder business card reader.
- **Security**: three security roles plus per-partner sharing. No dedicated application user is required.

For installation, see [Releases](https://github.com/PLUG365/PartnerLedger/releases) for the managed solution package and use the instructions for your release. The [import guide on main](docs/import-guide.md) is in Japanese. For development, run `npm ci` and `npm run check` at the repository root and see the [development guide](docs/development.md).

[Demo video with Japanese captions](https://www.youtube.com/watch?v=gunjysWkuTg)

The documentation is written in Japanese. Licensed under the [MIT License](LICENSE).
