# zenn-book-exporter

[English](README.md) | 日本語

公開または購入済みの Zenn Book を、Playwright と `pdf-lib` を使って 1 つの A4 PDF にエクスポートするツールです。

## エクスポートの進行フロー

1. **手動ログインとチャプター収集。** 通常の Chromium ウィンドウを開き、必要な場合のみ手動でログインしたあと、対象 Book 配下のチャプター URL を収集します。
2. **ヘッドレスでの A4 レンダリング。** 保存したローカルプロファイルをヘッドレスで開き直し、不要なメディアやトラッキング通信を遮断したうえで各チャプターを A4 PDF として描画します（失敗時は 1 回自動リトライします）。
3. **PDF 結合と出力。** 全チャプターのページを結合し、`output/Cursor-pstack-book.pdf` へ保存します（`output/` ディレクトリは自動作成されます）。完了後、チャプター数・総ページ数・ファイルサイズを表示します。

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

2. デフォルトの Book をエクスポートします:

```bash
npm run export
```

3. 開いた Chromium ウィンドウで Zenn Book の表示を確認し（ログインを求められた場合はブラウザ上で手動ログインし）、ターミナルに戻って Enter を押します。完了後、`output/Cursor-pstack-book.pdf` に PDF が保存されます。

### CLI オプションと環境変数

| フラグ | 環境変数 | デフォルト値 | 説明 |
| :--- | :--- | :--- | :--- |
| `--url <url>` | `ZENN_BOOK_URL` | `https://zenn.dev/sc30gsw/books/7ff701b9811d04` | エクスポート対象の Zenn Book URL |
| `--out <path>` | `ZENN_OUT_PDF` | `output/Cursor-pstack-book.pdf` | 出力先 PDF パス |
| `--profile <dir>` | `ZENN_PROFILE_DIR` | `.zenn-browser-profile` | Chromium プロファイル保存先 |
| `--skip-login` | `ZENN_SKIP_LOGIN=1` | `false` | 手動ログイン確認をスキップして既存プロファイルを使用 |
| `--help`, `-h` | — | — | ヘルプを表示して終了 |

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
