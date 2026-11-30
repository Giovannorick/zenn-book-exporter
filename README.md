# zenn-book-exporter

English | [日本語](README.ja.md)

Export a publicly accessible or purchased Zenn book to a single A4 PDF using Playwright and `pdf-lib`.

## Export progress and stages

1. **Manual login and chapter discovery.** Opens a visible Chromium window so you can sign in manually if Zenn requires it, then collects all chapter links under the book URL.
2. **Headless A4 rendering.** Reopens your saved local profile headlessly, blocks non-essential media and tracking requests, loads chapter images, and prints each chapter to A4 PDF with one automatic retry on transient failure.
3. **PDF merge and output.** Merges all chapter pages into `output/Cursor-pstack-book.pdf` (creating `output/` automatically) and prints chapter count, page count, and file size.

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

2. Export the default book or pass your own Zenn book URL:

```bash
npm run export
```

3. Sign in manually if Zenn asks in the opened Chromium window, then press Enter in the terminal. Find the generated PDF in `output/Cursor-pstack-book.pdf`.

### CLI options and environment variables

| Flag | Environment variable | Default | Description |
| :--- | :--- | :--- | :--- |
| `--url <url>` | `ZENN_BOOK_URL` | `https://zenn.dev/sc30gsw/books/7ff701b9811d04` | Zenn book URL to export |
| `--out <path>` | `ZENN_OUT_PDF` | `output/Cursor-pstack-book.pdf` | Output PDF file path |
| `--profile <dir>` | `ZENN_PROFILE_DIR` | `.zenn-browser-profile` | Persistent Chromium profile directory |
| `--skip-login` | `ZENN_SKIP_LOGIN=1` | `false` | Skip the headful login prompt and reuse the saved profile |
| `--help`, `-h` | — | — | Print usage and exit |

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
