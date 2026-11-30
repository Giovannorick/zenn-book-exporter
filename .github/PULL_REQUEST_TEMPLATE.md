## Why

<!-- State the problem this change solves and link the related issue. -->

## What changed

<!-- List the modified files and summarize the behavioral change. -->

## Verification

- [ ] `npm run check` passes.
- [ ] `npm test` passes.
- [ ] `node export.mjs --help` prints usage and exits with code 0.

## Guardrails

- [ ] No `.zenn-browser-profile/` session files, credentials, or exported `.pdf` files are included.
- [ ] No auto-merge, `pull_request_target`, or write-permission workflow triggers were added.
- [ ] Changes are scoped to the linked issue and ready for maintainer review.
