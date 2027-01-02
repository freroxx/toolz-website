# Device Specs System

Canonical page: https://toolz-app.vercel.app/docs/specs-system
Source: website-docs/specs-system.md

---

# Device Specs System

How the Toolz website and app resolve, cache, and search device
specifications. Data source is GSMArena device pages; attribution is
shown on the [specs page](/specs). This document describes the server
pipeline in `api/_lib/gsmarena.ts` and its callers. Client-facing
contracts live in the [API reference](api-reference.md).

## Source data

- **Quicksearch catalog**: GSMArena's public quicksearch index (about
  6,244 phones and tablets, auto-discovered `quicksearch-<id>.jpg` with
  default `quicksearch-83281.jpg`) provides `devId`, brand, model name,
  keywords, alt name, and image per device. It is cached in Redis for 7
  days (with 10% TTL jitter) under `cache:gsm_quicksearch_catalog:<hash>`
  with singleflight fetch coalescing. Catalog rows are the identity
  authority for by-id lookups.
- **Google Play & MobileModels identity sync**: `sync-devices` pulls
  Google Play's official UTF-16LE `supported_devices.csv` (preserving
  `ro.product.device` codenames) with `pbakondy` JSON as fallback. The
  scheduled GitHub Actions workflow (`scripts/build-specs-snapshot.mjs`)
  combines quicksearch, Play CSV, `KHwang9883/MobileModels`, and optional
  `sitemaps/phones.xml` (`ENABLE_SITEMAP_SYNC=1`) into immutable gzipped
  **GitHub Releases** bundles (Tier 0 `identity`, Tier 1 `summary`,
  Tier 2 `full`, and per-brand NDJSON) and publishes `catalog:manifest`
  plus persistent `devmap:v2:*` and `codename:v2:*` dictionaries.
- **Device pages**: spec sheets are parsed from GSMArena HTML tables
  (preserving `<br>` line breaks and continuation rows, plus `data-spec`
  attributes into additive `meta`) by a Cheerio extractor. Challenged
  pages rotate across configured ScraperAPI keys using smart escalation:
  direct -> plain (1 credit) -> `premium=true` (10 credits) ->
  `render=true&premium=true` (25 credits), with optional daily credit
  budget tracking (`SCRAPER_DAILY_CREDIT_BUDGET`).

## Redis data model

| Key | Contents |
|---|---|
| `specs:url:<devId>` | Full spec payload JSON + additive `meta` (`status`, `updatedAt`, `dict_v`, hardware summary). Status-aware refresh: `Rumored`/`Upcoming` refresh after 10d, `Available` after 180d, `Discontinued` persistent |
| `specs:index` | Sorted set of `<matched_device.lower>\|<devId>` members, score `-Number(devId)` (stable newest-ID-first for `ZRANGE offset offset+limit-1`) |
| `specs:enriched` | Set of enriched `devId`s for 1-command `SMISMEMBER` existence checks |
| `specs:index_names` | Hash of devId to matched device name (rename cleanup) |
| `specs:index:complete` | Marker set by the index backfill; gates the fast ZSET read path |
| `url_map:<lowered query>` | Alias from a past successful query to a device page URL, `30d ± 10%` jitter |
| `devmap:v2:<code.lower>`, `codename:v2:<device.lower>` | Persistent (no TTL) collision-safe candidate arrays ranked by source authority (`gsm_misc > play_csv > mobile_models > heuristic`) |
| `device:<code.lower>` | Legacy codename dictionary maintained during migration (`NX` on non-authoritative writes) |
| `qmiss:<sha1>`, `codemiss:<code>` | Short-lived jittered negative markers (20m / 10m) avoiding repeated miss lookups |
| `telemetry:misses` | Capped top-500 sorted set of unresolved user queries feeding admin visibility |
| `catalog:manifest` | Latest GitHub Releases offline bundle manifest with SHA-256 checksums |
| `lock:specs:id:<devId>` | Unified scrape lock across by-model (re-keyed post-discovery), by-id, seeder, and bot, 25s TTL with Upstash key-locking Lua release |
| `scraper:key:<fingerprint>`, `scraper:credits:<YYYY-MM-DD>` | ScraperAPI key health state and daily credit usage counter (48h TTL) |

Payload writes update the sheet, index member, name hash, alias
mappings, and dictionary codenames together, with one wrinkle: NX
(by-id/seeder/bot) writes set the sheet first and only pipeline the
rest when they win the race; an NX loser pipelines alias mappings only
and leaves the winner's index and dictionary writes standing. Writes
are sanity-gated before they happen (at least 3 spec rows), and reads
validate shape (`isValidPayload`); invalid cached payloads are evicted
(sheet deleted always; index member removed only when a matched device
name can be reconstructed for it, best effort; name hash entry
removed) so the next lookup re-scrapes cleanly instead of serving
corruption forever.

## Read paths

**Enriched-first staging.** `/api/spec` serves payloads first
(`devices`), then catalog index entries (`indexDevices`) with an
`enriched` existence flag. Until the index marker exists, it falls back
to scanning `specs:url:*` keys. A background backfill (below) reconciles
the sorted set from the sheet keys and sets the marker; afterwards the
requested payload slice is loaded per request, although the full member
list is still ranged and sorted per request on the unfiltered path.

**Single device by name.** Cache tiers in order: alias map, alias target
payload, then (under lock) dictionary translation, catalog scoring, and
GSMArena site search as the last tier. Catalog scoring is token based
with exact-name and exact-alt-name bonuses on top, so inputs like
`galaxys24ultra`, `iphone16`, and `ZTE RedMagic Astra` resolve to the
right device without exact typing. Spaced queries keep digit-token
eligibility rules (`Pixel 8` never resolves to a lone `8a`).

**Single device by id.** Skips discovery entirely: catalog entry by
`devId`, cache read by devId, lock by devId, scrape the catalog-built
URL, NX-write under the same devId. This is the path index-row
enrichment uses, and it guarantees a successful scrape indexes under the
id the catalog uses.

## Codename correctness

Codename input (NP05J, SM-S928B) is where fuzzy resolution can bind to a
wrong sibling and then poison future lookups through the alias map.
Guards, all server-side in the by-name pipeline:

- A payload whose own Misc model codes contradict a codename query is
  never served for it (checked at every cache-hit return, after
  extraction, in the catalog SCAN matcher, and in the alias probe).
- Per path: the initial alias hit deletes the poisoned `url_map:<code>`
  binding and re-resolves from scratch; the recheck and lock-poll paths
  delete the binding and return miss with suggestions; after extraction
  the binding write is refused, any pre-existing binding is deleted, and
  the answer is miss with suggestions. The extracted sheet still files
  under its own devId, where it is correct.
- Alias writes are refused when the payload contradicts the query, so
  the binding can never be (re)created by the guarded path.
- Dictionary claiming is atomic: by-name writes claim codenames with
  SET NX (unowned only), cache-hit learning is claim-only, and the
  codename backfill is claim-only. Exact-identity writes (by-id, seeder,
  bot) remain authoritative overwrites.
- Contradictions stamp a 10-minute `codemiss:<code>` negative marker so
  repeats skip site-search rediscovery. `forceRefresh` bypasses it, and
  a healed dictionary entry clears it.
- Matching rules are conservative: exact normalized equality, a shared
  prefix of at least 6 chars (regional variants such as SM-A556E vs
  SM-A556B), or hyphen-segment containment (S928 shorthand inside
  SM-S928B). Single-segment near misses (NP05J vs NP05JA) still block.
  Spaced name queries never trigger the guard, and payloads with no
  listed Misc codes never block.

## Enrichment and indexing growth

Sheets index themselves: any successful by-name or by-id scrape writes
the payload and index member, so `totalInRedis` grows monotonically as
devices are looked up. Direct lookups from the website, app, and API
are foreground writers through the same pipeline. Three background
writers feed the index between lookups:

- **Website/app enrichment**: index rows on `/specs` (and the app
  catalog) auto-fetch by id near the viewport, concurrency 2, one retry,
  30 second pause on 429. Rows the server already reports as enriched
  are skipped by the background fetcher; tapping still loads the sheet.
- **Daily seeder**: `sync-devices?action=seed` walks the catalog with a
  shared cursor, scraping device pages directly (no proxy) in batches.
- **Device Finder bot**: the admin console version of the same walk,
  client-driven one device per request, sharing the seeder cursor.

Background backfills: the index backfill runs in the seeder pre-walk
and is also kicked opportunistically (fire-and-forget, throttled) by
`/api/spec` itself while its marker is missing; it rebuilds
`specs:index` from existing sheets. The codename dictionary backfill
runs in the seeder pre-walk (its own resumable implementation) and
lazily inside discovery when a codename dictionary lookup misses (the
pipeline implementation); both teach `device:<code>` from cached
payloads' Misc codes and both claim with SET NX. Cache hits also
self-heal the dictionary, claim-only.

## ScraperAPI key pool

Pages behind bot challenges go through ScraperAPI. Keys are discovered
from every environment variable matching `SCRAPER_API_KEY` or
`SCRAPER_API_KEY_<anything>`: add `SCRAPER_API_KEY_4`, `_5`, and so on
in Vercel, redeploy, and they join the pool automatically. Raw values
never reach Redis or responses; state is keyed by SHA-256 fingerprint
and the admin panel shows only a masked suffix.

Behavior:

- Proxy failures are classified from status and body: invalid key,
  credit/quota exhaustion, rate limit, transient.
- Credit-exhausted keys park with escalating delays (1h, 4h, 12h, 24h
  cap) and are skipped entirely until expiry or a healthy probe. Any
  success resets the ladder. Invalid keys park 24h. Rate-limit parks
  escalate from 20 minutes to a 60 minute cap across consecutive
  failures. Transient failures need 3 consecutive strikes before a
  5 minute park.
- API-check jobs probe keys account-first (the account endpoint reports
  remaining credits at zero scrape cost), falling back to one real
  scrape only when inconclusive. Due mode covers expired cooldowns and
  never-checked keys with no active cooldown, samples one random
  active key when nothing is due, and stops inside a 20 second budget.
  Runs daily by cron and on
  demand from the Device Finder panel, which shows per-key status,
  cooldown countdown, last error, counters, and credits left.
- Caller-aborted requests record nothing against a key, so client
  timeouts cannot park healthy keys.

## Internal call attribution

`/api/spec` resolves missed queries by calling `/api/specs` on the same
deployment. Those calls carry an HMAC signature over the end-user IP and
model (`INTERNAL_AUTH_SECRET`, at least 32 chars, 60 second skew,
single-use nonce), so scrape attempts count against the real user's
rate bucket instead of one bucket shared by all users. Unset or weak
secret means unsigned calls and the previous shared-bucket fallback;
never an error. See [deployment](deployment.md) for the env table.

## Failure behavior

- Extraction below the sanity threshold (fewer than 3 spec rows) is a
  failure, never cached: `extract_failed` upstream, 502 on `/api/specs`.
- Concurrent lookups of the same device coalesce on the per-device lock:
  waiters poll the cache and return the holder's result.
- Lock holders that lose an NX write race return the winner's cached
  payload when it can be read back; when it cannot, they return their
  own payload marked `cached: true` (the winner's write still filed the
  sheet under the device's own devId).
- Everything degrades to direct fetch when no proxy keys exist, and to
  cache-only reads when scraping is impossible.
