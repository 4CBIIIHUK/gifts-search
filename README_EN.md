# Telegram Gifts Hunter 0.3.0 — Glass Edition

A Windows desktop application built with Rust + Tauri 2. It queries the Swift Gifts partner aggregator and the Portals Partner API, sorts live Telegram collectible gift listings by TON price, and monitors new listings with desktop notifications.

## Integrations
- Swift Gifts Public API aggregator: MRKT, Portals, Tonnel, Swift and on-chain providers (Fragment, Getgems, MarketApp), subject to upstream enablement. Requires `X-API-KEY`.
- Portals Partner API direct adapter. Requires `Authorization: partners <token>`.

The application does not fabricate listings and does not automate purchases. Listing links open the provider's Telegram Mini App when `webapp_url` is provided, otherwise the direct listing page.

Telegram's native resale API (`payments.getResaleStarGifts`) is a separate user-only MTProto method and is not included in this 0.3.0 build. Gates Market is also not wired because a documented public partner listing API was not established for this build. See README_RU.md for details and setup.
