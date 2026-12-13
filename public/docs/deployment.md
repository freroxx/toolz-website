# Deployment and Configuration

Canonical page: https://toolz-app.vercel.app/docs/deployment
Source: website-docs/deployment.md

---

# Deployment and Configuration

How this site is built, synced, and configured in production. Client
contracts are in the [API reference](api-reference.md); the specs
pipeline is documented in the [specs system](specs-system.md) document.

## Shape of the deployment

- Static Vite/React SPA served from `dist/`, plus Vercel serverless
  functions under `api/`. Exactly **10 functions** are deployed:
  `devicebot`, `info`, `models`, `news`, `news-admin`, `releases`,
  `skins`, `spec`, `specs`, `sync-devices`.
- The Vercel Hobby plan caps deployments at 12 functions, so secondary
  surfaces fold into existing handlers by action query parameter:
  `sync-devices` also hosts the seeder (`?action=seed`), the Device
  Finder bot (`?action=bot-*`), and the scraper key pool admin
  (`?action=scraper-*`). Public URLs like `/api/news-rss` are rewrites
  onto `news?action=rss`, not separate functions.
- Redis (Upstash) is the only stateful dependency: spec sheets, catalog
  and dictionary caches, news, skins, rate buckets, locks, and admin
  sessions.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Yes, for data endpoints | Redis connection. Without them, data endpoints fail closed or degrade per-handler |
| `SYNC_PASSWORD` | Yes, for admin sync | Password for sync-devices actions (device sync, seed, bot, scraper admin) |
| `CRON_SECRET` | Yes, for crons | Vercel cron bearer. Without it the three cron jobs below receive 401 and the work simply does not run |
| `INTERNAL_AUTH_SECRET` | No (recommended) | HMAC key for signed internal `/api/spec` to `/api/specs` calls, at least 32 characters. Unset or shorter means unsigned calls and the shared-bucket fallback. Signing also requires a deployment URL variable (below) |
| `SCRAPER_API_KEY`, `SCRAPER_API_KEY_1`, ... | No | ScraperAPI keys for challenge pages. Any `SCRAPER_API_KEY_*` name joins the pool automatically; unlimited count, see the specs system document |
| `SYNC_SESSION_SECRET` | No | Optional override for the sync admin cookie HMAC key (defaults to `SYNC_PASSWORD`) |
| `NEWS_ADMIN_PASSWORD` | Yes, for news admin | News console password |
| `SKINS_ADMIN_PASSWORD` | Yes, for skins admin | Skins console password |
| `IMGBB_API_KEY` | For news images | Image uploads from the news admin |
| `GITHUB_TOKEN` | No | Raises GitHub API limits for sync and releases fetching |
| `TOOLZ_SYNC_REF` | No | Branch/ref of the toolz repo to sync from in CI (default `master`) |
| `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` | Auto-set by Vercel | This deployment's host. Internal signing only happens when one is present; the hard-coded production fallback stays unsigned |
| `NODE_ENV` | Auto-set | Standard runtime env, read by framework code paths |

Never commit secret values. The repository contains no `.env` contract
beyond this table; set values in the Vercel dashboard per environment,
then redeploy (env changes apply to new deployments only).

## Cron jobs

Configured in `vercel.json`, all authenticated by `CRON_SECRET`:

| Schedule | Path | Job |
|---|---|---|
| `0 0 1,15 * *` | `/api/sync-devices` | Device dictionary sync from the pbakondy device list, filtered to phones/tablets against the GSMArena catalog brands |
| `0 3 * * *` | `/api/sync-devices?action=seed` | Spec seeder batch. Pre-walk backfills are conditional and time-sliced: the index backfill only runs while its marker is missing; the codename backfill only while its marker is missing |
| `0 4 * * *` | `/api/sync-devices?action=scraper-check&mode=due` | Scraper key due-probe job |

## Sync pipeline (app repo to website)

`bun run sync:app` copies the tool catalog, legal docs, all markdown
docs, logo, and curated screenshots from the Toolz app repo into
`src/generated/` and `public/app/`:

- Locally it reads the sibling `../toolz` checkout (working tree,
  including uncommitted edits) when present.
- In CI it fetches the toolz repo `master` over the GitHub API, or
  `TOOLZ_SYNC_REF` when set.
- `bun run sync:check` verifies committed generated files match the
  sources and the lock hashes in `src/generated/manifest.lock.json`.

Markdown docs land in `src/generated/docs.json` and render at `/docs`.
Sources, in order: toolz repo root `*.md` (project docs first: README,
PRIVACY, SECURITY, ACCESSIBILITY, CONTRIBUTING, CODE_OF_CONDUCT), toolz
repo `docs/*.md` (feature notes), then this repo's `website-docs/*.md`
(website-maintained docs, group `project`). Hidden files are excluded;
on a slug collision the earlier source wins. Website docs live in the
website repo on purpose: they describe website behavior and must not
depend on app-repo state.

`npm run build` runs sync (`--if-local`) and then
`scripts/generate-crawler-files.mjs`, which regenerates
`public/sitemap.xml`, `public/llms.txt`, `public/llms-full.txt`, and
per-document Markdown twins under `public/docs/<slug>.md`. Inputs are
the generated JSON files plus this repo's root `README.md`, which leads
`llms-full.txt` as its first section. Generation is deterministic and
idempotent; twins for removed or renamed docs are pruned.

## Content Security Policy

`vercel.json` serves a strict CSP. The boot fallback script in
`index.html` is pinned by SHA-256 hash (`script-src 'self'`
plus the one hash). Any edit to that inline script must recompute the
hash and pass `npm run check:csp`, or the boot shell breaks in
production while looking fine locally.

## Local development

```bash
npm install
npm run dev        # frontend dev server on port 8080 (vite.config.ts)
npm test           # full unit suite (vitest)
npm run build      # production build (sync + crawler files + vite)
npm run lint       # eslint
npm run typecheck  # app types; npm run typecheck:api for api/
```

Frontend-only development works without any env vars (data endpoints
degrade). Full backend behavior needs Upstash env vars in a local `.env`
or the Vercel CLI env pair.
