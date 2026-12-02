# SheetSpeed data map

**No spreadsheet, Doc or Slide content is sent to a SheetSpeed server.** Dressler Labs does not receive Google access tokens. Evidence: the published Privacy Policy, DPA Annex A, and the live Chrome Web Store package 0.4.6 r65, published 2026-11-19 (SHA-256 `6f24355f5201f6148045847fb53fc68772523068285911fee5c65837aef8138a`; main at `c72ec7e`).

Chrome extension 0.4.8 can send anonymous product telemetry to `https://sheetspeed.agi-jarvis.com/v1/telemetry`. Allowlisted fields: schema version (`v`), a local random UUID (`install_id`, stored only in `chrome.storage.local` and never synced), `session_ping` or `shortcut_used`, surface (`sheets`, `docs`, or `slides`), shortcut command ID, outcome (`ok` or `fail`), OS family, extension version, and UTC date (`ts_day`). Never collected: spreadsheet, document, or slide contents, URLs, document IDs, emails, accounts, cookies, or IP addresses. IP addresses and User-Agent headers are discarded at the edge and are never stored or logged. Records are kept for 24 months. On by default, with a Settings opt-out and “Reset anonymous ID”. `telemetryEnabled: false` disables all telemetry network requests and deletes the local identifier. The request is a credential-less CORS fetch. There is no `host_permissions` list. SheetSpeed for Excel on Mac v0.1.3 (Build 6) sends no telemetry. The binary is signed with an Apple Developer ID and notarized by Apple, uses Hardened Runtime with empty entitlements (no Hardened Runtime exceptions), is not App Sandboxed, and links zero network frameworks (`CFNetwork` / `URLSession`) and zero non-Apple URLs, verifiable with `otool -L` and `strings`. SHA-256 of `SheetSpeed-Mac.zip` is `f78b9ef9c60441738f38aabed79fe7df91f3482753fbf8d494b4a67f8cafebc2`. Verify with `shasum -a 256 SheetSpeed-Mac.zip`.

```mermaid
flowchart LR
  User[User in Chrome]
  Page[Open Google Sheet / Doc / Slide]
  Ext[SheetSpeed extension]
  Local[Chrome local storage]
  Sync[Chrome sync if enabled]
  GAPI[Google Sheets / Slides / Drive APIs]
  CWS[Chrome Web Store]
  CF[Cloudflare plus website]
  Tel[Telemetry Worker and D1]
  Mail[Google Workspace mailbox]
  User --> Ext --> Page
  Ext --> Local
  Ext -.-> Sync
  Ext -->|after consent| GAPI
  Ext -.->|0.4.8 if telemetry is on| Tel
  User --> CWS
  User --> CF
  User -->|support email| Mail
```

A renderable copy is in `data-flow.mmd`. If an SVG or PNG is present beside this file, it was generated from that source.

## Data map

| Data element | Source | Where it is processed | Where it is stored | Retention | Who can access it | Vendor |
| --- | --- | --- | --- | --- | --- | --- |
| Visible formula text, selection, menu/control state (Sheets/Slides) | Open Google page | Content script in the user’s browser | Not stored, except as needed for the command in memory | For the command only | The user, on that device | None (local). The document itself stays in Google. |
| Docs menu, toolbar and key-tip state | Open Google Docs page | Content script in the user’s browser | Not stored; document text is not read, stored or sent | For the command only | The user, on that device | None (local) |
| Keyboard events (shortcut matching) | User input | Extension in the browser | At most the latest modifier/event metadata for local diagnostics on the device | Until cleared or overwrite | The user, on that device | None (local) |
| Spreadsheet cells, formulas, formatting used by an optional Google-connected tool | Google Sheets API, after consent | User’s browser; request goes to Google | Not on a SheetSpeed server. Undo snapshots may be stored locally (below) | Google retains the file under the user’s/org’s Google account | The user; Google as the user’s document host; not Dressler Labs | Google LLC (Sheets API) |
| Slide elements and temporary PNG for Refresh from Sheets | Google Slides and Drive APIs, after extra consent, and only if the user has opted in and the `slidesLinkShare` policy is not `false` | User’s browser; brief anyone-with-link share on a temp Drive file | Temporary file in the **user’s** Drive, then deleted if cleanup succeeds | Intended to be minutes or less; leftovers possible if the browser dies mid-refresh | Anyone with the link while the share is active; then the user and Google | Google LLC (Slides, Drive) |
| Google access token | Chrome `identity` after consent | Used only in the browser to call Google APIs | Chrome-managed token cache, not a SheetSpeed server | Until disconnect, revoke, or Chrome clears it | The user, via Chrome; not Dressler Labs | Google LLC / Chrome |
| Shortcut settings, key-tip and QAT preferences | User in Settings | Extension | `chrome.storage.local`; also `chrome.storage.sync` key `sheetspeedSettings` if the user enables sync (off by default). An administrator can force sync off with `settingsSync`. Cell values are never synced. | Until changed, cleared, or uninstall | The user (and other devices on that Chrome profile if sync is on) | Google Chrome sync, only if enabled — not a Dressler Labs subprocessor |
| Anonymous install ID | Generated in the extension (Chrome extension 0.4.8) | Extension, and the telemetry Worker if a request is sent | `chrome.storage.local` only. Never synced. Deleted by “Reset anonymous ID”, the Settings opt-out, uninstall, or `telemetryEnabled: false`. | On the device until reset, opt-out, policy, or uninstall. Copies already sent are kept with the telemetry rows for 24 months. | The user on that device; Dressler Labs only as the stored telemetry identifier, not linked to an email | Cloudflare, Inc. (Workers and D1), when a request is sent |
| Anonymous product telemetry | Background service worker, credential-less CORS fetch, only if telemetry is on | First-party Worker at `https://sheetspeed.agi-jarvis.com/v1/telemetry` | Cloudflare D1. Daily rows: `install_id`, UTC date, surface, OS family, extension version. Shortcut counts: UTC date, shortcut command ID, surface, outcome, extension version, and a count. Shortcut counts do not store `install_id`. | 24 months | Dressler Labs. IP address and User-Agent are discarded at the edge and are not stored or logged. | Cloudflare, Inc. (Workers and D1) |
| Undo / recovery journals | Result of a edit from an optional Google-connected tool | Extension | `chrome.storage.local` (and related `transaction:` keys). Settings text says undo records expire after 30 days and are size-bounded | Until expiry, Clear undo history, or uninstall | The user, on that device | None (local) |
| Website visit technical data (IP, user-agent, URL, referrer) | Browser request to the site | Cloudflare edge, GitHub Pages origin, Google Fonts, Cloudflare Web Analytics | Vendor logs and analytics, under those vendors’ terms | Per those vendors’ policies | Dressler Labs (aggregate analytics); the vendors | Cloudflare, GitHub, Google Fonts |
| Support and procurement email | Sender to jarvis@agi-jarvis.com | Google Workspace | The operator’s Workspace mailbox | As needed to complete the request, then on request where law allows; not a SheetSpeed copy of the workbook | Philip Dressler (sole operator) | Google LLC (Workspace) |
| Account or card data | Not collected. SheetSpeed is free. | Not collected | Not applicable | Not applicable | Not applicable | None |
| Chrome Web Store install / listing interactions | User on the Store | Google | Google’s Store systems; publisher may see aggregate stats | Per Google | Google; publisher sees aggregates, not spreadsheet content | Google LLC (Chrome Web Store) |

**Special cases not in the Store product:** version 0.4.6 does not include a local companion app. The package has no local-companion permission, and Settings does not mention a local model. Customer content in the Store build is not sent to an AI model and is not used to train models (Privacy Policy).
