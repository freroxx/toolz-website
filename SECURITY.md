# Security Policy

If you find a security issue on the Toolz website (`toolz-app.vercel.app`) or its backend serverless endpoints (`/api/*`, including `/api/news-admin`, `/api/skins` admin actions, `/reset` and `/api/spec` / `/api/specs`), please report it responsibly so it can be fixed. Admin endpoints are authenticated with server-side passwords (`NEWS_ADMIN_PASSWORD` / `SKINS_ADMIN_PASSWORD` / `SYNC_PASSWORD`) and must never be brute-forced beyond a handful of attempts — report suspected weaknesses instead of testing lockouts at scale.

## Reporting

- **Email**: `frerox.toolz@gmail.com`
- **Subject**: `[SECURITY] toolz-website report`

Please do not open public issues. Include details of the vulnerability (SSRF, XSS, token leakage, etc.) and steps or a script to reproduce.

I will acknowledge your email as soon as possible and push a fix to production once verified.

## Backend notes

- Auth-failure lockouts and rate limits key IPv6 clients by their /64 prefix, not the full address. This stops per-address budget resets when a client rotates addresses inside its /64. Tradeoff: unrelated users sharing a /64 also share one lockout/rate budget. IPv4 keying is unchanged.
- News URLs are validated on save against an explicit host allowlist. Existing stored items keep rendering as-is; only new saves are validated, so audit stored content when tightening the allowlist.
- Missing server configuration and upstream upload failures return generic client errors; detailed causes stay in server logs only.

## Safe Harbor

Security research conducted in good faith without accessing private data, disrupting service, or publishing 0-days prematurely is protected and will not face legal retaliation.
