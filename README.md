# Toolz Website

The official website and backend for [Toolz](https://github.com/freroxx/toolz),
a free open-source Android utility suite (51 tools in 6 categories, one APK,
Android 8.0+, GPL-3.0). This repository contains the marketing site, the
tools catalog, downloads, a live phone-spec catalog, news, and the public
JSON APIs the Android app consumes. Live site: <https://toolz-app.vercel.app>

- [Live site](https://toolz-app.vercel.app) ·
  [Toolz Android app repo](https://github.com/freroxx/toolz) ·
  [Documentation](https://toolz-app.vercel.app/docs) ·
  [llms.txt](https://toolz-app.vercel.app/llms.txt) ·
  [llms-full.txt](https://toolz-app.vercel.app/llms-full.txt)

## What is here

| Route | Purpose |
|---|---|
| `/` | Landing page with live download count and real app screenshots |
| `/tools` | Full tools catalog synced from the app repo (`?q=`, `?cat=`, `?tool=` deep links) |
| `/downloads` | Latest release, per-architecture APKs, live download counter, changelog |
| `/specs` | Phone spec catalog: search by name or codename, filter by brand, compare up to 3 devices (`/spec` is an alias) |
| `/news` | Release notes and project announcements behind the app news feed |
| `/docs`, `/docs/:slug` | Project documents and feature notes (see Documentation below) |
| `/privacy`, `/security`, `/cookies` | Legal pages |
| `/admin/device-finder`, `/admin/sync`, `/admin/news`, `/admin/skins` | Authenticated admin consoles |

## Architecture

Static Vite + React + TypeScript SPA, plus Vercel serverless functions.
Redis (Upstash) is the only stateful dependency. The deployment uses
exactly 10 functions; the Hobby plan caps deployments at 12, so the
seeder, Device Finder bot, and scraper-key admin fold into
`sync-devices` by action parameter instead of separate functions.

| Function | Public surface | Purpose |
|---|---|---|
| `spec` | `GET /api/spec` | Catalog browsing/search (staged enriched + index paging) |
| `specs` | `GET /api/specs` | Single-device lookup by model or codename (app contract) |
| `devicebot` | `GET /api/devicebot` | Public device API: by-id, by-query, brand lists, HTML mode |
| `releases` | `GET /api/releases` | GitHub releases plus the app update manifest, ETag cached |
| `models` | `GET /api/models` | AI provider/model catalog the app fetches on launch |
| `news` | `GET /api/news`, `?action=version`, `?action=rss` | News feed, version counter, RSS (also at `/api/news-rss`) |
| `news-admin` | `/api/news-admin?action=...` | News publishing console API (session + CSRF) |
| `skins` | `GET /api/skins`, admin actions | Published skins, submission status, moderation |
| `info` | `GET /api/info` | Service descriptor listing the public endpoints |
| `sync-devices` | admin actions | Device dictionary sync, seeder, bot, scraper-key admin |

Cron jobs (all authenticated with `CRON_SECRET`):

| Schedule | Job |
|---|---|
| `0 0 1,15 * *` | Device dictionary sync |
| `0 3 * * *` | Spec seeder batch (also rebuilds indexes) |
| `0 4 * * *` | Scraper key due-probe checks |

Key subsystems, documented in depth in [`website-docs/specs-system.md`](website-docs/specs-system.md):

- **Specs pipeline**: GSMArena quicksearch catalog (about 6,190 devices)
  plus per-device sheets cached in Redis (`specs:url:<devId>`), a sorted-set
  index, an alias map, and a codename dictionary learned from each sheet's
  Misc model codes. Lookups coalesce on per-device locks; fuzzy matching
  handles compact, spaced, and codename input, with post-resolution
  contradiction guards so a codename query cannot bind to the wrong
  sibling when the resolved page lists Misc model codes.
- **Scraper key pool**: every `SCRAPER_API_KEY_*` environment secret joins
  automatically. Exhausted keys park with escalating cooldowns (1h to 24h)
  and are skipped until a probe proves them healthy; status and controls
  live in the Device Finder admin panel.
- **Sync pipeline**: catalog, docs, legal pages, logo, and screenshots sync
  from the Toolz app repo into `src/generated/` and `public/app/` (local
  sibling checkout first, GitHub in CI). Website-local docs from
  `website-docs/` merge into the same docs index.

## Public APIs

Full contracts, parameters, and examples: [API reference](website-docs/api-reference.md)
(rendered at `/docs/api-reference`). Headlines:

```bash
# Spec sheet by name or codename (fuzzy, cache-backed)
curl "https://toolz-app.vercel.app/api/specs?model=NP05J"

# Catalog browsing, enriched phase then index phase
curl "https://toolz-app.vercel.app/api/spec?brand=Apple&offset=0&limit=60&indexLimit=0"
curl "https://toolz-app.vercel.app/api/spec?brand=Apple&offset=119&limit=60&indexOffset=0&indexLimit=120"

# By-id lookup and brand listing
curl "https://toolz-app.vercel.app/api/devicebot?id=13317"
curl "https://toolz-app.vercel.app/api/devicebot?q=samsung&limit=20"
```

Single-device lookups are rate-limited on the scrape path (60/min/IP);
first-tier alias-map and by-id cache hits skip the limiter, while
discovered-URL rechecks and lock-waiter hits are counted. Specification
data is sourced from GSMArena; see the attribution on the specs page.

## Documentation and LLM access

Human-readable docs render at [`/docs`](https://toolz-app.vercel.app/docs)
with search and per-page table of contents. Sources:

- **Synced from the app repo**: project documents (README, Privacy,
  Security, Accessibility, Contributing, Code of Conduct) and feature
  notes (Whisper, Password Vault, Purge Shot, and others).
- **Website-maintained** (`website-docs/` in this repo):
  [API reference](website-docs/api-reference.md),
  [specs system](website-docs/specs-system.md) (internal architecture),
  and [deployment](website-docs/deployment.md) (environment variables,
  crons, sync and CSP rules).

Machine-readable surfaces, regenerated on every build by
`scripts/generate-crawler-files.mjs`:

- [`/llms.txt`](https://toolz-app.vercel.app/llms.txt): link index of all
  public pages, tools, documents, and legal pages for AI agents.
- [`/llms-full.txt`](https://toolz-app.vercel.app/llms-full.txt): this
  README plus the full markdown of every document in one fetch.
- Per-document Markdown twins at `/docs/<slug>.md` (for example
  `/docs/api-reference.md`), generated from the same source as the
  rendered pages, for fetchers that do not run JavaScript.
- [`/sitemap.xml`](https://toolz-app.vercel.app/sitemap.xml) and
  [`/robots.txt`](https://toolz-app.vercel.app/robots.txt): crawlers are
  welcome; only admin pages and non-content API endpoints are disallowed.

## Development

Prerequisites: Node.js 20+ and npm. Bun is used for the sync scripts.

```bash
git clone https://github.com/freroxx/toolz-website.git
cd toolz-website
npm install
npm run dev        # http://localhost:8080
```

| Script | Purpose |
|---|---|
| `npm run dev` | Frontend dev server |
| `npm run build` | Production build (syncs app data, regenerates crawler files, bundles) |
| `npm run preview` | Preview the production build |
| `npm test` | Unit test suite (vitest, includes API handler and pipeline tests) |
| `npm run lint` | ESLint |
| `npm run typecheck` / `typecheck:api` | TypeScript checks (app / api) |
| `npm run check:csp` | Verify the CSP inline-script hash matches `index.html` |
| `bun run sync:app` | Sync catalog, docs, and assets from `../toolz` (or GitHub in CI) |
| `bun run sync:check` | Fail if committed generated files drift from sources |
| `npm run crawler:gen` | Regenerate sitemap, llms files, and document Markdown twins only |

Frontend-only development works with no environment variables. Full
backend behavior needs an Upstash Redis pair. The complete environment
list (admin passwords, cron secret, internal signing secret, scraper
keys) is in the [deployment document](website-docs/deployment.md).

## Deployment notes

- **Function cap**: stay at or under 12 deployed functions. New endpoints
  should fold into existing handlers by action parameter.
- **CSP hash**: `vercel.json` pins the boot script in `index.html` by
  SHA-256. Editing that script without recomputing the hash breaks the
  boot shell in production only. Run `npm run check:csp` after any edit.
- **Cron auth**: set `CRON_SECRET` or all three cron jobs silently 401.
- **Internal signing**: set `INTERNAL_AUTH_SECRET` (at least 32 random
  characters) so internal self-calls rate-limit per user. Unset means
  the safe shared-bucket fallback.

## Contributing and policies

- [Contributing](CONTRIBUTING.md) · [Security policy](SECURITY.md) ·
  [Accessibility statement](ACCESSIBILITY.md) ·
  [Code of conduct](CODE_OF_CONDUCT.md)
- Bugs in the Android app belong in the
  [toolz repo](https://github.com/freroxx/toolz); website and API issues
  belong here.

## Support & Contribution for the Toolz App

| | |
|---|---|
|**Releases** | [github.com/freroxx/toolz/releases](https://github.com/freroxx/toolz/releases) |
|**Discord** | [discord.gg/aAswRUerwh](https://discord.gg/aAswRUerwh) |
|**Early Access** | Alpha APKs shared in the Discord server (community channel, not maintained in this repo) |

Found a bug or have a feature suggestion? Open an issue or pull request, or post in the Discord server.

---

## Legal

Distributed under the GNU General Public License v3.0; see
[`LICENSE`](LICENSE). Toolz is not affiliated with Google, GitHub,
Vercel, or GSMArena. All trademarks belong to their respective owners
and are used descriptively only. Specification content is attributed to
GSMArena. External links are provided for convenience; their content is
outside this project's control.
