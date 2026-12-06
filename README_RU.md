# Telegram Gifts Hunter 0.4.0 — Glass Edition (без MTProto)

Windows desktop app (Rust + Tauri 2) for finding low-priced collectible Telegram gifts across supported marketplaces. UI languages: Russian / English.

## Current integrations

### Swift Gifts Public API aggregator
Aggregates the currently enabled providers behind one API: MRKT, Portals, Tonnel, Swift and on-chain providers (Fragment, Getgems, MarketApp). Exact provider availability may change upstream. API key is required (`X-API-KEY`). The API is a partner service and may have per-key rate limits. See https://partners.swiftgifts.tg/docs and https://doc.swiftgifts.tg/ru/api-reference/aggregator.

### Portals Partner API (direct adapter)
Optional direct integration using the Portals Partner API. It supports live listing search, max price, and price sorting. API key is obtained in Portals Mini App → Profile → Partner API. Header format: `Authorization: partners <token>`. See https://docs.portals.tg/developers/api/.

## Important scope notes
- This version does real HTTP requests to the two documented partner APIs; it does not fabricate sample listings.
- The app does not execute purchases or wallet transactions. It opens the listing's `webapp_url` where supplied, otherwise its marketplace link / `https://t.me/nft/<slug>`.
- - MTProto намеренно исключён: приложение не просит `api_id`, `api_hash`, код входа или пароль Telegram. Поэтому нативный Telegram resale market не сканируется.
- Прямой Portals API возвращает цену в GRAM (это не TON). Агрегатор Swift Gifts документирует цены в TON. Интерфейс показывает валюту каждого результата и единицу фильтра в зависимости от выбранного источника.
- Gates Market не подключён: публичная документация доступного API не найдена. Приложение не сканирует приватные endpoints и не обходит авторизацию. Tonnel сейчас является частью MRKT, поэтому не показывается как отдельный источник.
- "All markets" means all providers exposed by the selected API and currently enabled upstream, not every website on the internet. Partial upstream responses are reported by diagnostics when the API supplies metadata.

## API keys
Never send keys to anyone. Enter them in Settings inside the application.
- Swift Gifts key: https://partners.swiftgifts.tg/docs (partner API; key activation/route allow-list may apply).
- Portals key: open Portals Mini App → Profile → Partner API. Portals currently documents a free 1 request/second plan and paid higher tiers; review its current plan and limits before enabling frequent polling.

Keys are stored in the app's local configuration directory. Protect your Windows account and do not share the settings file.

## Run locally
Requirements: Windows 10/11 x64, Rust stable, Node.js 20+, Microsoft C++ Build Tools / WebView2 runtime.

```powershell
npm install
npm run tauri dev
```

For the installer:
```powershell
npm install
npm run tauri build
```
Output: `src-tauri/target/release/bundle/nsis/Telegram Gifts Hunter_0.3.0_x64-setup.exe` (depending on Tauri CLI output naming).

## GitHub Actions build
The workflow `.github/workflows/windows-installer.yml` builds the NSIS installer on `windows-latest` and uploads it as an artifact. This Linux workspace cannot produce a genuine Windows PE installer, so the checked-in source is not itself a Setup.exe.

## Security / trading safety
- Do not enter wallet seed phrases or private keys.
- No automatic purchases, no transaction signing.
- Listing links are untrusted external destinations; verify marketplace and price before buying.
- API keys are sent only to their documented provider endpoints over HTTPS.
- Price thresholds are filters, not guarantees that a listing remains available at click time.
