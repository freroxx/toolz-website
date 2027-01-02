# Toolz Website API Reference

Canonical page: https://toolz-app.vercel.app/docs/api-reference
Source: website-docs/api-reference.md

---

# Toolz Website API Reference

Base URL: `https://toolz-app.vercel.app`. All endpoints are read-only `GET`
unless noted. JSON responses carry permissive CORS headers. Errors use
`{ "error": "..." }` unless an endpoint documents otherwise. Specification
data is sourced from GSMArena and cached server-side in Redis; see the
[specs system](specs-system.md) document for how resolution, caching, and
codename lookup work.

Contents:

- [Service index: GET /api/info](#service-index-get-apiinfo)
- [Common spec payload](#common-spec-payload)
- [Catalog browsing: GET /api/spec](#catalog-browsing-get-apispec)
- [Single device by name: GET /api/specs](#single-device-by-name-get-apispecs)
- [Devicebot: GET /api/devicebot](#devicebot-get-apidevicebot)
- [Releases: GET /api/releases](#releases-get-apireleases)
- [AI model catalog: GET /api/models](#ai-model-catalog-get-apimodels)
- [News: GET /api/news](#news-get-apinews)
- [Skins: GET /api/skins](#skins-get-apiskins)
- [Admin endpoints](#admin-endpoints)
- [Rate limits](#rate-limits)

## Service index: GET /api/info

Returns `{ service, version, endpoints }` listing the public endpoints
with one-line descriptions. Cached publicly (`max-age=300,
s-maxage=3600`). Handy as a machine-readable starting point; this
document is the detailed contract.

## Common spec payload

Single-device endpoints return this shape. `specifications` is a map of
section name to key/value rows, exactly as extracted from the device page.

| Field | Type | Notes |
|---|---|---|
| `search_query` | string | What the caller asked for (or the catalog full name for by-id lookups) |
| `search_name` | string | Human name used for the search |
| `matched_device` | string | Final device name |
| `source_url` | string | Canonical GSMArena device page URL |
| `image` | string | Device image URL, may be empty |
| `specifications` | object | Section name to row map, for example `Display`, `Network`, `Misc` |
| `timing_ms` | number | Server-side resolution time in milliseconds |
| `cached` | boolean | True when served from the Redis cache without scraping |

## Catalog browsing: GET /api/spec

The staged catalog behind the [specs page](/specs) and the app catalog tab.
Results stream in two phases: enriched spec sheets first, then catalog
index entries (devices that may not have a sheet yet).

Query parameters:

| Parameter | Default | Meaning |
|---|---|---|
| `q` (aliases `model`, `search`) | empty | Text search. One character never filters and never auto-enriches (legacy gate) |
| `brand` | all brands | Brand filter, case-insensitive, for example `Apple` or `Samsung` |
| `offset` | 0 | Offset into the enriched devices list |
| `limit` | 200 (max 200) | Enriched page size |
| `indexOffset` | 0 | Offset into the catalog index list |
| `indexLimit` | none | Index page size. A present, parseable value enables the index segment; `0` returns `indexTotal` with zero entries (and forces `no-store`), which suits first specs-phase requests |
| `action` | none | Optional folded action: `manifest`, `delta`, `batch`, `facets`, or `download` (keeps deployment at 10/12 Vercel Hobby functions) |

Offline and sync actions on `/api/spec`:

- `GET /api/spec?action=manifest`: returns the latest v2 snapshot manifest (schemaVersion, counts, GitHub Releases URLs for Tier 0 `identity`, Tier 1 `summary`, Tier 2 `full`, and per-brand bundles with SHA-256 checksums, plus delta endpoint). Cached with ETag/304.
- `GET /api/spec?action=delta&since=<epochMsOrIso>&limit=500`: returns cached spec sheets updated after `since`, sorted oldest-first for incremental sync.
- `GET /api/spec?action=batch&ids=13649,12771,...`: fetches up to 50 cached sheets in one `MGET`, returning `missingIds` for uncached entries (never scrapes).
- `GET /api/spec?action=facets`: returns pre-computed brand counts and total catalog/enriched counts with ETag/304.
- `GET /api/spec?action=download&devId=13649`: returns a single cached sheet as a downloadable JSON attachment.

Response fields: `totalInRedis` (indexed sheet count), `count` and `total`
(enriched segment), `offset`, `limit`, `query`, `autoEnriched` (whether this
response populated itself from the single-device pipeline),
`attribution`, `devices` (full spec payloads), and when the index segment
is enabled, `indexTotal` plus `indexDevices` entries of the form
`{ devId, name, model, image, sourceUrl, enriched }`. The `enriched` flag
is a cache-existence check only: true means a sheet exists in Redis, even
if it has not been loaded into this response. `autoEnriched` is true when
this response populated itself without a scrape of its own: either the
alias-map probe found the sheet, or the single-device pipeline fetched
and cached it.

Behavior notes worth knowing:

- A text query with no cached match triggers one server-side single-device
  fetch (`/api/specs`), whose result is cached and may appear in the same
  response with `autoEnriched: true`. Exception on the index-marker path:
  the alias-map probe can satisfy the query from cache first, with no
  `/api/specs` fetch. Responses on those paths, and any response carrying
  an index segment, are `Cache-Control: no-store`.
- Brand filtering matches the catalog brand for index entries and the
  payload device name for enriched entries. Sub-brand aliases apply
  (Redmi and Poco count as Xiaomi).
- Codename queries are guarded: a cached payload whose own Misc model
  codes contradict the asked code is never served for that query. See the
  specs system document.

Examples:

```bash
# Enriched sheets, first page, Apple only
curl "https://toolz-app.vercel.app/api/spec?brand=Apple&offset=0&limit=60&indexLimit=0"

# Catalog index page (after the enriched segment is exhausted)
curl "https://toolz-app.vercel.app/api/spec?brand=Apple&offset=119&limit=60&indexOffset=0&indexLimit=120"
```

## Single device by name: GET /api/specs

The app-facing contract. Resolves any reasonable input (marketing name,
model token, codename) to one device and returns its full spec payload.

| Parameter | Meaning |
|---|---|
| `model` (required) | Name or codename, nonempty to 80 chars after trimming (a 1-char model enters lookup and usually 404s); URLs and HTML-shaped input are rejected with 400 |
| `refresh=1` | Honored only for admin/cron callers (`CRON_SECRET` bearer, `SYNC_PASSWORD` header, or valid sync admin session cookie). Silently ignored for public callers so shipped apps continue to work without exposing paid scrapes |

Matching is forgiving: case, spacing, compact forms (`galaxys24ultra`,
`iphone16`), market names, and common codenames all resolve. Resolution
order is URL alias map, device dictionary, catalog scoring (exact and
alt-name matches rank highest), then GSMArena site search. If a codename
query resolves to a page whose Misc codes contradict the code, the
endpoint returns 404 instead of the wrong device.

Statuses: `200` payload (cached hits include `ETag` and `304 Not Modified` support), `400` invalid model, `404` device not found (now includes `suggestions`),
`405` non-GET method, `429` rate limited, `500` internal failure,
`502` extraction failed (body includes `url` and `timing_ms`).

```bash
curl "https://toolz-app.vercel.app/api/specs?model=NP05J"
curl "https://toolz-app.vercel.app/api/specs?model=Samsung%20Galaxy%20S24%20Ultra"
```

## Devicebot: GET /api/devicebot

Public device lookup API with three modes. `id` takes precedence over `q`.

| Mode | Parameters | Returns |
|---|---|---|
| Index | no parameters | Endpoint descriptor as JSON (or an HTML form page with `format=html`) |
| By id | `id` (1 to 10 digits) | Full spec payload for that GSMArena catalog id, scraping and caching on miss |
| Single device | `q` (2 to 80 chars) | Full spec payload, or 404 with `suggestions` |
| Brand list | `q` set to exactly one catalog brand word, plus optional `limit` (default 20, max 100) and `offset` | Paged brand catalog; rows carry `enriched: true/false`, and the page opportunistically fills up to 10 missing sheets within a time budget |

`format=html` renders a zero-JavaScript HTML page for browsers and simple
fetchers, including an HTML error page for failures (one exception:
invalid brand-mode pagination parameters return the JSON error shape).
Errors in JSON mode use `{ "error": "..." }` with the matching HTTP status.

```bash
curl "https://toolz-app.vercel.app/api/devicebot?q=NP05J"
curl "https://toolz-app.vercel.app/api/devicebot?id=13317"
curl "https://toolz-app.vercel.app/api/devicebot?q=samsung&limit=20&offset=40"
curl "https://toolz-app.vercel.app/api/devicebot?q=galaxys24ultra&format=html"
```

## Releases: GET /api/releases

Aggregates the 15 most recent GitHub releases of `freroxx/toolz` with the
app update manifest (`update_manifest.json` on the default branch).
Response: `{ releases, manifest, cachedAt }`, cached 5 minutes in Redis
with ETag/304 support and `public, max-age=60, s-maxage=300` semantics.
Operates without Redis (direct GitHub fetch), degrading to uncached.

## AI model catalog: GET /api/models

The single source of truth for every AI provider and model the Toolz app
knows: provider list, model lists, recommended and fallback models,
retired-model replacements, vision and file support, endpoints, key
formats, and setup notes. The app fetches it on launch, caches it 24
hours on-device, and falls back to a bundled snapshot offline.
Maintainer rules for editing live in the handler source file header
(version bump requirements included). No parameters.

## News: GET /api/news

Query parameters: `appVersion` (or `app_version`) for version-aware
filtering, `preview=1` to bypass the short CDN/ETag caching (published
status always applies either way), `all=1` to skip version filtering.
Two action
variants: `?action=version` returns the generation counter the app polls,
and `?action=rss` returns the RSS feed, also published at the stable
`/api/news-rss` URL.

## Skins: GET /api/skins

Serves the published skin catalog (official skins plus approved community
skins) consumed by the app and the website skins pages. Query parameters:
`status=id1,id2,...` (max 50 ids) returns public status for the caller's
own submissions, with missing or removed ids reported in `removed`.
Draft skins are omitted from both lists while in review. Community
submissions are `POST` requests with a JSON body. On admin endpoints,
credentials in the URL query string are rejected outright with 400
(the skins admin login enforces this).

## Admin endpoints

Admin surfaces are not public APIs, but their shape matters for anyone
self-hosting or integrating. Mutations require authentication, with one
exception: `sync-devices?action=logout` is idempotent and clears the
presented cookie without auth. Passwords travel in JSON bodies or
headers, never URLs.

| Endpoint | Auth | Purpose |
|---|---|---|
| `/api/sync-devices` | Cron bearer, sync password (body `pw` or `X-Sync-Password` header), or admin cookie + CSRF | Device dictionary sync; folded actions: `seed` spec seeder, `bot-*` Device Finder bot, `scraper-*` key pool admin, plus `login`/`logout`/`sync-state` for the Sync Admin page |
| `/api/news-admin` | `NEWS_ADMIN_PASSWORD` session cookie + CSRF | News publishing, image upload, feed health and repair |
| `/api/skins` with `action` | `SKINS_ADMIN_PASSWORD` session | Skin moderation (list, create, update, publish, unpublish, archive, delete) |

The seed, bot, and scraper-key actions share the `sync-devices` function
to respect the Vercel Hobby 12-function deployment cap. Vercel cron jobs
authenticate with the `CRON_SECRET` bearer automatically. Failed password
attempts lock out per IP (5 failures, 15 minutes). See the
[deployment](deployment.md) document for the full environment list.

## Rate limits

Limits are per client IP per minute, keyed on edge-derived headers.

| Route | Limit | Notes |
|---|---|---|
| `/api/spec` | 60/min | Catalog paging and search |
| `/api/specs` and devicebot lookups | 60/min | Applied on cache miss (scrape path); cache hits are not counted |
| `/api/news` feed | 120/min | Version and RSS actions bypass the feed limiter |
| Skins submission status | 60/min (degraded response) | Degrades to an empty status payload instead of erroring |
| Skins submission create | 5/min | Community skin submissions |
| Internal self-calls | attributed to the signed end-user | See specs system document; unsigned when `INTERNAL_AUTH_SECRET` is not configured |

First-tier cache hits (alias map on the by-name path, direct read on the
by-id path) skip the limiter entirely. Hits found later, through the
discovered-URL recheck or by waiting on a concurrent scrape lock, are
counted.
