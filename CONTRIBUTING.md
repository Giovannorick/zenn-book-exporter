# Contributing

Thank you for helping improve `zenn-book-exporter`.

## Local setup

1. Install Node.js 20 LTS or newer.
2. Run `npm install`.
3. Run `npx playwright install chromium` when testing live browser exports.

## Verification before opening a pull request

Run these commands from the repository root:

```powershell
npm run check
npm test
node export.mjs --help
```

All three commands must pass before you open a pull request.

## Pull request and branch guardrails

This repository enforces manual review and strict read-only CI:

- **No auto-merge or auto-pull.** Pull requests never merge automatically. Every change requires explicit maintainer approval via [`.github/CODEOWNERS`](.github/CODEOWNERS).
- **Read-only workflows.** GitHub Actions runs with `permissions: contents: read` on `pull_request` and `push` to `main`. Never add `pull_request_target`, auto-approve bots, or write-scoped tokens.
- **No session artifacts.** Never commit `.zenn-browser-profile/`, `.env*`, or exported `*.pdf` files.

## Recommended GitHub repository lock settings

After pushing this repository to GitHub, lock `main` in **Settings -> Branches -> Branch protection rules** (or via `gh api`):

- Require a pull request before merging (`required_approving_review_count: 1`).
- Require review from Code Owners (`require_code_owner_reviews: true`).
- Dismiss stale pull request approvals when new commits are pushed.
- Require status checks to pass before merging (`verify` job from [`.github/workflows/ci.yml`](.github/workflows/ci.yml)).
- Require conversation resolution before merging.
- Disable **Allow auto-merge** in repository settings.
- Restrict force pushes and branch deletions.
