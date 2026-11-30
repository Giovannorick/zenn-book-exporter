# zenn-book-exporter

[English](README.md) | 日本語

公開または購入済みの Zenn Book を、Playwright と `pdf-lib` を使って 1 つの A4 PDF にエクスポートするツールです。

## エクスポートの進行フロー

1. **手動ログインとチャプター収集。** 通常の Chromium ウィンドウを開き、必要な場合のみ手動でログインしたあと、書籍タイトル・著者・対象 Book 配下のチャプター URL を収集します。
2. **ヘッドレスでのレンダリング。** 保存したローカルプロファイルをヘッドレスで開き直し、不要なメディアやトラッキング通信を遮断したうえで各チャプターを PDF（`A4` または `Letter`）として描画します（失敗時は 1 回自動リトライします）。
3. **表紙・概要・目次・しおり生成と PDF 結合。** 書籍タイトル・著者・カバー画像を使った表紙ページ、書籍説明文の概要（Synopsis）ページ、クリック可能なページ番号付き目次ページと PDF しおり（`/Outlines`）を付与して圧縮結合し、`output/<slug>.pdf` へ保存します。`--keep-chapters` 指定時は各チャプター PDF と `manifest.json` も保存します。

## 開発者向けガイド (DX)

### 動作要件

- Node.js 20 LTS 以上
- Playwright 用 Chromium
- インターネット接続

### クイックスタート

1. 依存パッケージと Chromium をインストールします:

```bash
npm install
npx playwright install chromium
```

2. エクスポーターを実行し、プロンプトに任意の Zenn Book URL を貼り付けます（または `--url` で直接指定します）:

```bash
npm run export
```

3. 開いた Chromium ウィンドウで Zenn Book の表示を確認し（ログインを求められた場合はブラウザ上で手動ログインし）、ターミナルに戻って Enter を押します。完了後、`output/<slug>.pdf` に PDF が保存されます。

### CLI オプションと環境変数

| フラグ                      | 環境変数                              | デフォルト値            | 説明                                                 |
| :-------------------------- | :------------------------------------ | :---------------------- | :--------------------------------------------------- |
| `--url <url>`               | `ZENN_BOOK_URL`                       | 実行時にプロンプト入力  | エクスポート対象の Zenn Book URL                     |
| `--out <path>`              | `ZENN_OUT_PDF`                        | `output/<slug>.pdf`     | 出力先 PDF パス                                      |
| `--profile <dir>`           | `ZENN_PROFILE_DIR`                    | `.zenn-browser-profile` | Chromium プロファイル保存先                          |
| `--paper-size <A4\|Letter>` | `ZENN_PAPER_SIZE`                     | `A4`                    | PDF 用紙サイズ                                       |
| `--concurrency <n>`         | `ZENN_CONCURRENCY`                    | `12`                    | 並列チャプター描画ワーカー数（`1`〜`16`）            |
| `--executable-path <path>`  | `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | —                       | 既存の Chrome / Chromium 実行ファイルパス            |
| `--keep-chapters`           | —                                     | `false`                 | 各チャプター PDF と `manifest.json` を個別保存       |
| `--no-cover`                | —                                     | `false`                 | 表紙ページ生成をスキップ                             |
| `--no-toc`                  | —                                     | `false`                 | 目次ページ生成をスキップ（PDF しおりは維持）         |
| `--skip-login`              | `ZENN_SKIP_LOGIN=1`                   | `false`                 | 手動ログイン確認をスキップして既存プロファイルを使用 |
| `--help`, `-h`              | —                                     | —                       | ヘルプを表示して終了                                 |

任意の Book を指定する例:

```bash
node export.mjs --url https://zenn.dev/<author>/books/<slug> --out output/my-book.pdf
```

### 検証コマンド

```bash
npm run check
npm test
```

## エージェント向けガイド (AX)

このリポジトリで作業するコーディングエージェントは、最初に [`AGENTS.md`](AGENTS.md) を参照してください。モジュール境界、不変条件、検証コマンド、Playwright 周りの注意点を記載しています。

主なエントリーポイント:

- `export.mjs` は `isMainModule` ガードにより、テストから安全に純粋関数（`parseCliArgs`、`buildBookConfig`、`getChapterLinks`、`isMainModule`）をインポートできます。
- `test/export.test.mjs` は `node --test` による高速なオフライン単体テストです。
- `.github/CODEOWNERS` と `.github/workflows/ci.yml` により、メンテナー承認必須・読み取り専用 CI を強制しています。

## トラブルシューティング

- **`'node' is not recognized`**: Node.js 20 LTS 以上をインストールし、ターミナルを再起動してください。
- **Playwright ブラウザが見つからない**: `npx playwright install chromium` を実行してください。
- **`No chapter links found`**: 開いたブラウザ上で Book ページが表示されているか確認し、`npm run export` を再実行してください。
- **`Expected Zenn content container .znc`**: Zenn の DOM 構造が変更された可能性があります。ブラウザでチャプターページを確認し、`export.mjs` の `CONTENT_SELECTOR` を更新してください。

## セキュリティと著作権

- このツールは Zenn のパスワードを要求・取得・保存しません。ブラウザのセッション情報はローカルの `.zenn-browser-profile/` に保存されます。
- 出力された PDF は `output/` 配下に保存され、`.gitignore` により Git 管理対象から除外されます。個人でのオフライン閲覧用途に限定し、著者の著作権と Zenn の利用規約を遵守してください。無断再配布は禁止です。
- ライセンスは [MIT](LICENSE) です。
