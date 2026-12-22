# Security overview (no SOC 2)

**One page for a security reviewer.** SheetSpeed is a Chrome extension operated by Philip Dressler, doing business as Dressler Labs. Contact: jarvis@agi-jarvis.com. This page covers Chrome extension 0.4.9.

## What we do not have

We do **not** have a SOC 2 report. We also do not have ISO 27001, a third-party penetration-test report, a named DPO, cyber-insurance claims in this pack, SSO, or SCIM. We do not attach another vendor’s audit as if it were ours, and we do not have a certification timeline to publish.

## Compensating controls we actually have

- **Spreadsheet, Doc and Slide content never reaches a SheetSpeed server.** Dressler Labs does not receive the user’s Google access token. That is the main control.
- **Shortcuts need no Google API access.** Shortcuts and key tips run on the open Google page in the browser.
- **Optional Google-connected tools, after user consent, call Google APIs from the browser only** (`sheets.googleapis.com`, and `slides.googleapis.com` for Refresh from Sheets). Google Drive host permissions have been removed. Chrome holds the OAuth token.
- **No `<all_urls>`.** Content scripts are limited to Google Sheets, Docs and Slides document and create URLs. The Store package does not include remote code and does not include page-content analytics.
- **Manifest V3** with `script-src 'self'` in the extension CSP.
- **Required permissions** are `storage`, `activeTab`, and `identity` only. There is no `host_permissions` list and no local-companion permission. The optional hosts are <code>sheets.googleapis.com</code> and <code>slides.googleapis.com</code>. They are requested only when a user explicitly enables optional Google-connected tools. Google Drive host permissions have been removed. The extension does not include a checkout library.
- **Public documents:** Privacy, Terms, a DPA and a subprocessor list, with a 72-hour notice target for a personal-data breach of data Dressler Labs actually holds.
- **Admin rollback:** allow, block, or force-install on a small OU first (Store ID `ljlmgielacploapelnjhodicgbjipcaa`). Uninstall deletes extension storage on that Chrome profile. There is no vendor copy of workbooks to delete.
- **Operator access:** a sole proprietor; no employees with access to customer spreadsheet content, because that content is not hosted here.

## Known caveats to disclose

- Refresh from Sheets is off by default. If a user opts in, Chrome extension 0.4.9 copies or downloads the updated PNG locally on the device. It does not upload a PNG to Google Drive or create a shared link. Google Drive OAuth scopes and Drive host permissions have been removed. An administrator can force it off with the `slidesLinkShare` policy.
- `chrome.storage.sync` for settings is off by default. If the user turns it on, it lives in the user’s Chrome profile, not in a Dressler Labs system. An administrator can force it off with the `settingsSync` policy.
- Version 0.4.6 does not include a local companion app, and Settings does not mention a local model. Treat Store capability as **no AI**.
- There is no published change-of-control clause and no source-code escrow.
- Website visits hit Cloudflare (including a Web Analytics beacon), GitHub Pages, and Google Fonts. Support mail is Google Workspace.
- Chrome extension 0.4.8 can send anonymous product telemetry to `https://sheetspeed.agi-jarvis.com/v1/telemetry` (Cloudflare Workers and D1). It is sent only when enabled. It is off by default (strictly opt-in) starting in Chrome extension 0.4.10, and opt-out in Settings in 0.4.8 and 0.4.9. When telemetry is off, no `install_id` is generated or stored and no telemetry requests are sent. Allowlisted fields: schema version (`v`), a local random UUID (`install_id`, stored only in `chrome.storage.local` and never synced, and only while telemetry is on), `session_ping` or `shortcut_used`, surface (`sheets`, `docs`, or `slides`), shortcut command ID, outcome (`ok` or `fail`), OS family, extension version, and UTC date (`ts_day`). It never includes spreadsheet, document, or slide contents, URLs, document IDs, emails, accounts, or cookies. IP addresses and User-Agent headers are discarded at the edge and are never stored or logged. Records are kept for 24 months. It is off by default (strictly opt-in) starting in Chrome extension 0.4.10, and opt-out in Settings in 0.4.8 and 0.4.9. Settings has a toggle and a “Reset anonymous ID” button. When telemetry is off, no `install_id` is generated or stored and no telemetry requests are sent. Administrators can lock telemetry org-wide with the `telemetryEnabled` managed policy, alongside `settingsSync`, `slidesLinkShare`, and `googleApiTools`. `telemetryEnabled` set to `false` disables all telemetry network requests and deletes any local identifier. The request is a credential-less CORS fetch, and there is still no `host_permissions` list. Spreadsheet content still never reaches a SheetSpeed server. SheetSpeed for Excel on Mac v0.1.3 (Build 6) sends no telemetry. The binary is signed with an Apple Developer ID and notarized by Apple, uses Hardened Runtime with empty entitlements (no Hardened Runtime exceptions), is not App Sandboxed, and links zero network frameworks (`CFNetwork` / `URLSession`) and zero non-Apple URLs, verifiable with `otool -L` and `strings`. SHA-256 of `SheetSpeed-Mac.zip` is `f78b9ef9c60441738f38aabed79fe7df91f3482753fbf8d494b4a67f8cafebc2`. Verify with `shasum -a 256 SheetSpeed-Mac.zip`.

## How to review

Start at the trust hub, then the IT FAQ, permission inventory, data map, Workspace admin guide, and the legal pages. Questionnaires are answered on request from the same facts. Do not treat this overview as a certification.

Last updated 2 December 2026.
