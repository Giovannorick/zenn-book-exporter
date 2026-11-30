# Security policy

## Credential and session handling

- `zenn-book-exporter` never prompts for, reads, or stores Zenn passwords.
- Manual sign-in happens inside your local Chromium window.
- Browser session cookies are stored locally in `.zenn-browser-profile/`, which is ignored by `.gitignore` and blocked by CI. Never share or commit that directory.

## Reporting a vulnerability

Do not open a public issue for security vulnerabilities or leaked session artifacts. Contact the maintainer directly via GitHub private vulnerability reporting on this repository.
