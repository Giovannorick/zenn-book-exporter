# zenn-book-exporter

English | [日本語](README.ja.md)

Export a publicly accessible or purchased Zenn book to a single A4 PDF using Playwright and `pdf-lib`.

## Export progress and stages

1. **Manual login and chapter discovery.** Opens a visible Chromium window so you can sign in manually if Zenn requires it, then collects the book title, author, and all chapter links under the book URL.
2. **Headless rendering.** Reopens your saved local profile headlessly, blocks non-essential media and tracking requests, loads chapter images, and prints each chapter to PDF (`A4` or `Letter`) with one automatic retry on transient failure.
3. **Cover, synopsis, table of contents, bookmarks, and merge.** Generates a cover page (using the book title, author, and cover image), a synopsis page from the book description, and a clickable Table of Contents page with exact page numbers, adds PDF sidebar bookmarks (`/Outlines`) for every chapter, compresses the merged PDF into `output/<slug>.pdf`, and optionally saves per-chapter PDFs and `manifest.json` with `--keep-chapters`.

## Developer experience (DX)

### Requirements

- Node.js 20 LTS or newer
- Chromium via Playwright
- Internet connection

### Quick start

1. Install dependencies and Chromium:

```bash
npm install
npx playwright install chromium
```

2. Run the exporter and paste any Zenn book URL when prompted (or pass `--url`):

```bash
npm run export
```

3. Sign in manually if Zenn asks in the opened Chromium window, then press Enter in the terminal. Find the generated PDF in `output/<slug>.pdf`.

### CLI options and environment variables

| Flag                        | Environment variable                  | Default                 | Description                                                     |
| :-------------------------- | :------------------------------------ | :---------------------- | :-------------------------------------------------------------- |
| `--url <url>`               | `ZENN_BOOK_URL`                       | Prompts interactively   | Zenn book URL to export                                         |
| `--out <path>`              | `ZENN_OUT_PDF`                        | `output/<slug>.pdf`     | Output PDF file path                                            |
| `--profile <dir>`           | `ZENN_PROFILE_DIR`                    | `.zenn-browser-profile` | Persistent Chromium profile directory                           |
| `--paper-size <A4\|Letter>` | `ZENN_PAPER_SIZE`                     | `A4`                    | PDF paper size                                                  |
| `--concurrency <n>`         | `ZENN_CONCURRENCY`                    | `12`                    | Parallel chapter workers (`1`–`16`)                             |
| `--executable-path <path>`  | `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | —                       | Custom Chrome/Chromium binary path                              |
| `--keep-chapters`           | —                                     | `false`                 | Save individual chapter PDFs and `manifest.json`                |
| `--no-cover`                | —                                     | `false`                 | Skip the generated cover page                                   |
| `--no-toc`                  | —                                     | `false`                 | Skip the generated Table of Contents page (keeps PDF bookmarks) |
| `--skip-login`              | `ZENN_SKIP_LOGIN=1`                   | `false`                 | Skip the headful login prompt and reuse the saved profile       |
| `--help`, `-h`              | —                                     | —                       | Print usage and exit                                            |

Example with custom options:

```bash
node export.mjs --url https://zenn.dev/<author>/books/<slug> --out output/my-book.pdf
```

### Verification

```bash
npm run check
npm test
```

## Agent experience (AX)

Coding agents working in this repository should read [`AGENTS.md`](AGENTS.md) first for module boundaries, invariants, verification commands, and Playwright gotchas.

Key entry points:

- `export.mjs` exports pure helpers (`parseCliArgs`, `buildBookConfig`, `getChapterLinks`, `isMainModule`) guarded by `isMainModule` so tests import without launching a browser.
- `test/export.test.mjs` runs fast offline unit tests via `node --test`.
- `.github/CODEOWNERS` and `.github/workflows/ci.yml` enforce maintainer review and read-only CI checks.

## Troubleshooting

- **`'node' is not recognized`**: Install Node.js 20 LTS or newer, then restart your terminal.
- **Playwright browser missing**: Run `npx playwright install chromium`.
- **`No chapter links found`**: Confirm the book page loaded in the browser window, then rerun `npm run export`.
- **`Expected Zenn content container .znc`**: Zenn may have changed its markup. Check the chapter URL in a browser and update `CONTENT_SELECTOR` in `export.mjs`.

## Security and copyright

- This tool never asks for, reads, or stores your Zenn password. Session cookies live locally in `.zenn-browser-profile/`.
- Exported PDFs are saved under `output/` and ignored by git. They are intended for personal offline reading only. Respect the author's copyright and Zenn's terms of service, and do not redistribute exported books without permission.
- Licensed under [MIT](LICENSE).
