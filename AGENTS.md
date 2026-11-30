# AGENTS.md

Instructions for coding agents working in `zenn-book-exporter`.

## Architecture and entry points

- `export.mjs` owns CLI parsing (`parseCliArgs`), book URL configuration (`buildBookConfig`), chapter link extraction (`getChapterLinks`), and Playwright lifecycle.
- `src/pdf.mjs` owns HTML table-of-contents rendering (`buildTocHtml`), PDF `/Outlines` bookmark creation (`addPdfOutlines`), and compressed merging (`mergeChapterPdfs`).
- `test/export.test.mjs` holds unit tests using `node:test` and `node:assert/strict`.
- `.github/workflows/ci.yml` runs syntax checks, unit tests, and repository guardrail checks on `main` and `pull_request`.

## Non-negotiable invariants

1. **Module import safety.** `main()` only runs when `isMainModule(import.meta.url, process.argv[1])` is true. Never add top-level `readline`, network, or browser side effects that execute on import.
2. **Boundary parsing.** Validate CLI flags and URLs inside `parseCliArgs` and `buildBookConfig` before launching Playwright.
3. **No credential collection.** Authentication stays manual in the visible Chromium window. Never add password prompts, cookie exfiltration, or CAPTCHA bypass logic.
4. **No auto-merge or unsafe triggers.** Never add `pull_request_target`, auto-merge workflows, or write permissions to `.github/workflows/`.
5. **No committed artifacts.** Never stage `.zenn-browser-profile/`, `node_modules/`, `output/`, or `*.pdf`.

## Verification commands

Run these after every edit:

```bash
npm run check
npm test
node export.mjs --help
```

## Gotchas

- `npm run export` launches a real Chromium window via Playwright and requires `npx playwright install chromium` first.
- Zenn chapter content is detected via the `.znc` selector and `https://zenn.dev` origin check in `export.mjs`. If Zenn changes its DOM, update the selector in one place (`CONTENT_SELECTOR`) and verify against a real book page.
- On Windows PowerShell, use `Get-ChildItem` instead of Unix `ls -la`.
