# Attribution / NOTICE

This repository is an **unofficial community patch** of the Chrome extension
**Gemini Deep Research Exporter (Markdown)**.

## Original work

- **Name:** Gemini Deep Research Exporter (Markdown)
- **Publisher:** tinysoft.online (developer e-mail listed on the store: admin@tinysoft.online)
- **Chrome Web Store ID:** `cihgcaoagikkalihppohhhhlkafeaomc`
- **Store listing:** https://chromewebstore.google.com/detail/gemini-deep-research-expo/cihgcaoagikkalihppohhhhlkafeaomc
- **Base version used:** 0.2.0 (published 2026-01-31)
- **Privacy policy published by the original author:** https://xiaozhewei.github.io/privacy_policy/gemini_exporter.html

The original extension's code, icons, and locale strings (everything in the
store package v0.2.0) remain the property of their original author(s). The
store package did not include a LICENSE file; therefore this repository does
**not** claim ownership over those original parts and cannot grant rights to
them beyond what the original author permits.

## Scope of this fork

The following are new in this fork and are released under the MIT License (see
`LICENSE`):

- Compatibility with Gemini's December 2026 "islands" React UI:
  - new panel/title/source-card detection (`side-panel-deep-research-content`,
    `deep-research-report-title`, `source-card-*`);
  - structured report extraction, cleanup of UI chrome / thinking accordion,
    references list rebuilt from source cards, duplicate title handling;
  - fallback to structured extraction when a selection covers the whole panel.
- Readable rewrite of `src/content.js` (original 0.2.0 behavior preserved).
- Coexistence wrapper id and stylesheet offset rule.
- Documentation (`README.md`, `NOTICE.md`, `LICENSE`) and tests (`tests/`).

## Disclaimer

This project is **not affiliated with, sponsored by, or endorsed by**
tinysoft.online, the original author, or Google. "Gemini" is a trademark of
Google LLC. If you are the original author and would like attribution changed
or this fork removed, please open an issue in this repository.
