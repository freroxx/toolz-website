import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import crypto from 'crypto';

/**
 * Toolz News admin API — `POST/GET /api/news-admin?action=...`
 * Same-origin JSON API for the /admin/news SPA.
 * Auth: NEWS_ADMIN_PASSWORD (Vercel env) -> HMAC session cookie + CSRF.
 *
 * Also serves image uploads at `POST ?action=image` (migrated from
 * /api/news-image): base64 → ImgBB via server-side IMGBB_API_KEY.
 */

const PRIORITIES = ['info', 'feature', 'fix', 'promo', 'critical'] as const;
const STATUSES = ['draft', 'published', 'archived'] as const;
const FREQS = ['once', 'every_launch', 'daily', 'weekly', 'interval'] as const;
export const DEFAULT_HOSTS = [
  'toolz-app.vercel.app',
  'toolz.vercel.app',
  'frerox.vercel.app',
  'downloadz.vercel.app',
  'downloads.vercel.app',
  'discord.com',
  'discord.gg',
  'discord.media',
  'discord.net',
  'discordapp.com',
  'discordapp.net',
  'discord.me',
  'github.com',
  'github.io',
  'freroxx.github.io',
  'raw.githubusercontent.com',
  'gitlab.com',
  't.me',
  'telegram.org',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'i.ibb.co',
  'ibb.co',
];

function sha256(s: string): Buffer {
  return crypto.createHash('sha256').update(s).digest();
}

function newId(): string {
  return crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 12) || crypto.randomBytes(6).toString('hex');
}

// clientIp is imported from ./_lib/http.js below (x-real-ip / last XFF
// entry; the first X-Forwarded-For entry is client-spoofable).

function ipHash(ip: string): string {
  return crypto.createHash('sha256').update(`news-audit:${ip}`).digest('hex').slice(0, 16);
}

function parseCookies(req: VercelRequest): Record<string, string> {
  const out: Record<string, string> = {};
  const h = req.headers.cookie;
  if (!h) return out;
  for (const part of String(h).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const raw = part.slice(i + 1).trim();
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(raw);
    } catch {
      out[part.slice(0, i).trim()] = raw;
    }
  }
  return out;
}

function semverOk(v: string): boolean {
  return /^\d+(\.\d+){0,2}(-[A-Za-z0-9.+-]+)?$/.test(v.trim());
}

export function urlOk(u: string, allowed: string[]): string | null {
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    return 'must be a valid URL';
  }
  if (/^(javascript|data|file):/i.test(u)) return 'forbidden scheme';
  if (parsed.protocol !== 'https:' && !(u.startsWith('toolz://') || u.startsWith('discord://'))) return 'must be https://, toolz:// or discord://';
  const host = parsed.hostname.toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return 'IP hosts not allowed';
  if (parsed.protocol === 'https:' && allowed.length > 0) {
    // Bare 'vercel.app' must never widen this to every *.vercel.app host,
    // even if a stored config list re-introduces it. Explicit project
    // subdomains in DEFAULT_HOSTS still pass.
    const ok = allowed.some((h) => h !== 'vercel.app' && (host === h || host.endsWith(`.${h}`)));
    if (!ok) return `host not allowlisted (${host})`;
  }
  if (u.length > 500) return 'URL too long';
  return null;
}

function sanitizeBody(s: string): string {
  return String(s || '').replace(/<[^>]*>/g, '').slice(0, 2000);
}

interface Draft {
  [k: string]: unknown;
}

function validateItem(d: Draft, allowed: string[], isPatch = false): { errors: string[]; item: Record<string, unknown> } {
  const errors: string[] = [];
  const item: Record<string, unknown> = {};
  const need = (k: string) => !isPatch || d[k] !== undefined;

  if (need('title')) {
    const t = String(d.title ?? '').trim();
    if (t.length < 3 || t.length > 120) errors.push('title must be 3-120 chars');
    else item.title = t;
  }
  if (need('body')) {
    const b = sanitizeBody(String(d.body ?? ''));
    if (b.trim().length < 1) errors.push('body required');
    else item.body = b;
  }
  if (d.imageUrl !== undefined) {
    const s = d.imageUrl === null ? '' : String(d.imageUrl).trim();
    if (s === '') {
      // Explicit clear (patch) or default (create).
      item.imageUrl = null;
    } else if (!s.toLowerCase().startsWith('https://')) {
      errors.push('imageUrl must be an https:// URL (Coil cannot render toolz:// images)');
    } else {
      const e = urlOk(s, allowed);
      if (e) errors.push(`imageUrl: ${e}`);
      else item.imageUrl = s;
    }
  } else if (!isPatch) item.imageUrl = null;
  if (d.actionUrl !== undefined) {
    const s = d.actionUrl === null ? '' : String(d.actionUrl).trim();
    if (s === '') {
      item.actionUrl = null;
      item.actionLabel = null;
    } else {
      const e = urlOk(s, allowed);
      if (e) errors.push(`actionUrl: ${e}`);
      else item.actionUrl = s;
      const l = String(d.actionLabel ?? '').trim().slice(0, 50);
      item.actionLabel = l || null;
    }
  } else if (!isPatch) {
    item.actionUrl = null;
    item.actionLabel = null;
  }
  if (need('priority')) {
    if (!(PRIORITIES as readonly string[]).includes(String(d.priority))) errors.push('bad priority');
    else item.priority = String(d.priority);
  }
  if (need('status')) {
    if (!(STATUSES as readonly string[]).includes(String(d.status))) errors.push('bad status');
    else item.status = String(d.status);
  }
  for (const k of ['pinned', 'dismissible', 'showInHistory', 'requiresAction', 'notify', 'disappearing'] as const) {
    if (d[k] !== undefined) item[k] = !!d[k];
    else if (!isPatch) item[k] = k === 'dismissible' || k === 'showInHistory' || k === 'notify' ? true : false;
  }
  if (item.requiresAction && item.priority !== 'critical' && need('priority')) {
    // requiresAction only meaningful for critical; coerce off otherwise when full create
    if (!isPatch) item.requiresAction = false;
  }
  for (const k of ['publishAt', 'expiresAt'] as const) {
    if (d[k] !== undefined) {
      const s = d[k] === null ? '' : String(d[k]).trim();
      if (s === '') {
        // Explicit clear (patch) or default (create).
        item[k] = null;
      } else {
        const t = Date.parse(s);
        if (!Number.isFinite(t)) errors.push(`${k} must be ISO date`);
        else item[k] = new Date(t).toISOString();
      }
    } else if (!isPatch) item[k] = null;
  }
  if (item.publishAt && item.expiresAt && Date.parse(String(item.expiresAt)) <= Date.parse(String(item.publishAt))) {
    errors.push('expiresAt must be after publishAt');
  }
  for (const k of ['minAppVersion', 'maxAppVersion'] as const) {
    if (d[k] !== undefined) {
      const s = d[k] === null ? '' : String(d[k]).trim();
      if (s === '') item[k] = null;
      else if (!semverOk(s)) errors.push(`${k} must be semver`);
      else item[k] = s;
    } else if (!isPatch) item[k] = null;
  }
  for (const k of ['onlyVersions', 'excludedVersions'] as const) {
    if (d[k] !== undefined) {
      const arr = Array.isArray(d[k]) ? (d[k] as unknown[]) : String(d[k] ?? '').split(',').map((s) => String(s).trim()).filter(Boolean);
      if (arr.length > 30) errors.push(`${k} max 30`);
      const cleaned = arr.map((s) => String(s).trim()).filter((s) => s.length > 0 && s.length <= 32);
      item[k] = cleaned;
    } else if (!isPatch) item[k] = [];
  }
  if (d.delaySeconds !== undefined) {
    const n = Number(d.delaySeconds);
    if (!Number.isFinite(n) || n < 0 || n > 3600) errors.push('delaySeconds 0-3600');
    else item.delaySeconds = Math.floor(n);
  } else if (!isPatch) item.delaySeconds = 0;
  if (d.frequency !== undefined) {
    if (!(FREQS as readonly string[]).includes(String(d.frequency))) errors.push('bad frequency');
    else item.frequency = String(d.frequency);
  } else if (!isPatch) item.frequency = 'once';
  if (d.intervalHours !== undefined) {
    if (d.intervalHours === null || String(d.intervalHours).trim() === '') item.intervalHours = null;
    else {
      const n = Number(d.intervalHours);
      if (!Number.isFinite(n) || n < 1 || n > 720) errors.push('intervalHours 1-720');
      else item.intervalHours = Math.floor(n);
    }
  } else if (!isPatch) item.intervalHours = null;
  if (d.maxImpressions !== undefined) {
    if (d.maxImpressions === null || String(d.maxImpressions).trim() === '') item.maxImpressions = null;
    else {
      const n = Number(d.maxImpressions);
      if (!Number.isFinite(n) || n < 1 || n > 100) errors.push('maxImpressions 1-100');
      else item.maxImpressions = Math.floor(n);
    }
  } else if (!isPatch) item.maxImpressions = null;

  const raw = JSON.stringify(item);
  if (raw.length > 8192) errors.push('item exceeds 8KB');
  return { errors, item };
}

async function allowedHosts(redis: Redis): Promise<string[]> {
  try {
    const cfg = await redis.get<unknown>('news:config');
    const extra = (cfg as { allowedHosts?: unknown })?.allowedHosts;
    const list = Array.isArray(extra) ? extra.map((s) => String(s).toLowerCase()) : [];
    return [...new Set([...DEFAULT_HOSTS, ...list])];
  } catch {
    return [...DEFAULT_HOSTS];
  }
}

/** Non-blocking SCAN with KEYS fallback. Caps results to avoid huge payloads. */
async function scanMatch(redis: Redis, pattern: string, cap = 500): Promise<string[]> {
  try {
    const r = redis as unknown as {
      scan?: (cursor: number, opts?: { match?: string; count?: number }) => Promise<unknown>;
      keys?: (p: string) => Promise<string[]>;
    };
    if (typeof r.scan === 'function') {
      const out: string[] = [];
      let cursor = 0;
      for (let i = 0; i < 20; i++) {
        const res = (await r.scan(cursor, { match: pattern, count: 200 })) as unknown;
        let next = 0;
        let batch: string[] = [];
        if (Array.isArray(res) && res.length >= 2) {
          next = Number(res[0]);
          batch = (res[1] as string[]) ?? [];
        }
        out.push(...batch);
        if (!Number.isFinite(next) || next === 0) break;
        cursor = next;
        if (out.length >= cap) break;
      }
      return out.slice(0, cap);
    }
    if (typeof r.keys === 'function') return ((await r.keys(pattern)) ?? []).slice(0, cap);
    return [];
  } catch {
    return [];
  }
}

/** Secure flag only on https (localhost dev is http — Secure would drop the cookie). */
function sessionCookie(tokenId: string, mac: string, maxAge: number, req: VercelRequest): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? '');
  const hostname = String(req.headers.host ?? req.headers['x-forwarded-host'] ?? '').split(':')[0].toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || process.env.NODE_ENV === 'development';
  const secure = !isLocal && (proto.includes('https') || process.env.NODE_ENV === 'production' || proto === '');
  // Empty proto (direct node/vitest) defaults to Secure in prod, plain locally.
  return `news_admin_session=${tokenId}.${mac}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

function clearSessionCookie(req: VercelRequest): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? '');
  const hostname = String(req.headers.host ?? req.headers['x-forwarded-host'] ?? '').split(':')[0].toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || process.env.NODE_ENV === 'development';
  const secure = !isLocal && (proto.includes('https') || process.env.NODE_ENV === 'production' || proto === '');
  return `news_admin_session=; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=0`;
}

export interface FeedHealthItem {
  id: string;
  title: string;
  status: string;
  publishAt: string | null;
  expiresAt: string | null;
  liveOnPublicFeed: boolean;
  reason: string;
}

function verdictFor(raw: unknown): FeedHealthItem | null {
  const item = (typeof raw === 'string' ? safeJsonParse(raw) : raw) as Record<string, unknown> | null;
  if (!item || typeof item !== 'object' || typeof item.id !== 'string') return null;
  const now = Date.now();
  const status = String(item.status ?? '');
  const publishAt = typeof item.publishAt === 'string' ? item.publishAt : null;
  const expiresAt = typeof item.expiresAt === 'string' ? item.expiresAt : null;
  if (status !== 'published') {
    return {
      id: item.id, title: String(item.title ?? '(untitled)'), status,
      publishAt, expiresAt, liveOnPublicFeed: false,
      reason: status === 'draft' ? 'draft (not published)' : status === 'archived' ? 'archived' : `status=${status}`,
    };
  }
  if (publishAt) {
    const t = Date.parse(publishAt);
    if (Number.isFinite(t) && now < t) {
      return { id: item.id, title: String(item.title ?? ''), status, publishAt, expiresAt, liveOnPublicFeed: false, reason: `scheduled at ${publishAt}` };
    }
  }
  if (expiresAt) {
    const t = Date.parse(expiresAt);
    if (Number.isFinite(t) && now >= t) {
      return { id: item.id, title: String(item.title ?? ''), status, publishAt, expiresAt, liveOnPublicFeed: false, reason: `expired at ${expiresAt}` };
    }
  }
  return { id: item.id, title: String(item.title ?? ''), status, publishAt, expiresAt, liveOnPublicFeed: true, reason: 'live' };
}

function safeJsonParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

/**
 * Feed diagnostics for the admin panel: index size, payload counts and a
 * per-item verdict using the exact same rules as GET /api/news (status +
 * time window; version filtering is per-device and checked separately).
 */
async function feedHealth(redis: Redis): Promise<{
  indexSize: number;
  payloadCount: number;
  liveCount: number;
  feedVersion: number;
  nextTransitionAt: string | null;
  orphanIds: string[];
  items: FeedHealthItem[];
}> {
  const ids = (await redis.zrange<string[]>('news:index', 0, -1)) ?? [];
  const items: FeedHealthItem[] = [];
  const orphanIds: string[] = [];
  let payloadCount = 0;
  let nextTransitionAt: string | null = null;
  let nextMs = Number.POSITIVE_INFINITY;
  const now = Date.now();
  for (let i = 0; i < ids.length; i += 20) {
    const pipe = redis.pipeline();
    for (const id of ids.slice(i, i + 20)) pipe.get(`news:item:${id}`);
    const chunk = await pipe.exec();
    const slice = ids.slice(i, i + 20);
    (chunk as unknown[]).forEach((r, j) => {
      const v = (r as { result?: unknown })?.result ?? r;
      if (!v) {
        orphanIds.push(slice[j]);
        return;
      }
      payloadCount++;
      const verdict = verdictFor(v);
      if (verdict) {
        items.push(verdict);
        for (const iso of [verdict.publishAt, verdict.expiresAt]) {
          if (!iso) continue;
          const t = Date.parse(iso);
          if (Number.isFinite(t) && t > now && t < nextMs) { nextMs = t; nextTransitionAt = iso; }
        }
      }
      else orphanIds.push(slice[j]);
    });
  }
  items.sort((a, b) => Number(b.liveOnPublicFeed) - Number(a.liveOnPublicFeed));
  return {
    indexSize: ids.length,
    payloadCount,
    liveCount: items.filter((x) => x.liveOnPublicFeed).length,
    feedVersion: await currentFeedVersion(redis),
    nextTransitionAt,
    orphanIds,
    items,
  };
}

/**
 * Feed generation counter. Bumped on every mutation so devices and pages can
 * detect changes with a cheap version check instead of a full sync.
 * No TTL — the feed is meaningless without it.
 */
async function bumpFeedVersion(redis: Redis): Promise<number> {
  try {
    return await redis.incr('news:version');
  } catch {
    return -1;
  }
}

async function currentFeedVersion(redis: Redis): Promise<number> {
  try {
    const v = await redis.get<number>('news:version');
    return typeof v === 'number' ? v : -1;
  } catch {
    return -1;
  }
}

async function audit(redis: Redis, ip: string, action: string, id?: string, title?: string) {
  try {
    const key = `news:audit:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`;
    await redis.set(key, JSON.stringify({ ts: new Date().toISOString(), ip: ipHash(ip), action, id: id ?? null, title: title ?? null }), { ex: 90 * 86400 });
    const keys = await scanMatch(redis, 'news:audit:*', 600);
    if (Array.isArray(keys) && keys.length > 500) {
      keys.sort();
      const drop = keys.slice(0, keys.length - 500);
      for (let i = 0; i < drop.length; i += 100) await redis.del(...drop.slice(i, i + 100));
    }
  } catch { /* best effort */ }
}

async function requireSession(req: VercelRequest, redis: Redis, secret: string): Promise<{ ok: boolean; csrf?: string }> {
  const cookies = parseCookies(req);
  const raw = cookies['news_admin_session'];
  if (!raw) return { ok: false };
  const dot = raw.lastIndexOf('.');
  if (dot < 0) return { ok: false };
  const tokenId = raw.slice(0, dot);
  const mac = raw.slice(dot + 1);
  const expect = crypto.createHmac('sha256', secret).update(tokenId).digest('hex');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return { ok: false };
  } catch {
    return { ok: false };
  }
  const sess = await redis.get<{ csrf: string }>(`news_admin_session:${tokenId}`);
  if (!sess || typeof sess !== 'object' || !sess.csrf) return { ok: false };
  // Header preferred; JSON body fallback. Query-string CSRF is rejected (URL leak risk).
  const headerCsrf = (req.headers['x-csrf-token'] as string) || (req.body?.csrf as string);
  if (req.method !== 'GET' && !(typeof headerCsrf === 'string' && timingSafeEqualStr(headerCsrf, sess.csrf))) return { ok: false };
  // Sliding expiration: active admins stay logged in (best effort, 6h window).
  try { await redis.expire(`news_admin_session:${tokenId}`, 6 * 3600); } catch { /* ignore */ }
  return { ok: true, csrf: sess.csrf };
}

const MAX_PUBLISHED = 50;

async function countPublished(redis: Redis, excludeId?: string): Promise<number> {
  try {
    const ids = (await redis.zrange<string[]>('news:index', 0, -1)) ?? [];
    if (ids.length === 0) return 0;
    let n = 0;
    for (let i = 0; i < ids.length; i += 20) {
      const pipe = redis.pipeline();
      for (const id of ids.slice(i, i + 20)) pipe.get(`news:item:${id}`);
      const chunk = await pipe.exec();
      const slice = ids.slice(i, i + 20);
      (chunk as unknown[]).forEach((r, j) => {
        if (excludeId && slice[j] === excludeId) return;
        const v = (r as { result?: unknown })?.result ?? r;
        const obj = (typeof v === 'string' ? safeJsonParse(v) : v) as Record<string, unknown> | null;
        if (obj && String(obj.status ?? '') === 'published') n++;
      });
    }
    return n;
  } catch {
    return 0;
  }
}

function parsePartsLocal(v: string): number[] {
  const clean = String(v || '').trim().split('-')[0].split('+')[0];
  return clean.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
}

function compareVersionsLocal(a: string, b: string): number {
  const pa = parsePartsLocal(a);
  const pb = parsePartsLocal(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function versionEligibleLocal(item: Record<string, unknown>, appVersion: string): { ok: boolean; reason: string } {
  const av = (appVersion || '0.0.0').trim() || '0.0.0';
  const min = typeof item.minAppVersion === 'string' ? item.minAppVersion : null;
  const max = typeof item.maxAppVersion === 'string' ? item.maxAppVersion : null;
  const only = Array.isArray(item.onlyVersions) ? (item.onlyVersions as unknown[]).map(String) : [];
  const excl = Array.isArray(item.excludedVersions) ? (item.excludedVersions as unknown[]).map(String) : [];
  if (min && compareVersionsLocal(av, min) < 0) return { ok: false, reason: `requires ≥${min}` };
  if (max && compareVersionsLocal(av, max) > 0) return { ok: false, reason: `requires ≤${max}` };
  if (only.length > 0 && !only.includes(av)) return { ok: false, reason: `only ${only.join(', ')}` };
  if (excl.includes(av)) return { ok: false, reason: `excluded ${av}` };
  return { ok: true, reason: 'eligible' };
}

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// Direct image hosts only: bare ibb.co serves landing pages, not images,
// and CSP img-src + the docs renderer allowlist permit i.ibb.co alone.
const IMAGE_ALLOWED_HOSTS = ['i.ibb.co'];

/**
 * Image upload for the news editor (migrated from /api/news-image).
 * Caller must already be session+CSRF authed. Accepts a base64 image (raw
 * or data-URL) and forwards it to ImgBB with the server-side IMGBB_API_KEY.
 */
async function handleImageUpload(req: VercelRequest, res: VercelResponse) {
  if (!process.env.IMGBB_API_KEY) {
    console.error('[news-admin:image] IMGBB_API_KEY missing');
    return res.status(500).json({ error: 'Server configuration incomplete' });
  }

  let b64 = String(req.body?.image ?? '');
  const name = String(req.body?.name ?? 'toolz-news').slice(0, 80);
  if (!b64) return res.status(400).json({ error: 'image (base64) required.' });
  // Accept data URLs by stripping the prefix.
  const comma = b64.indexOf(',');
  if (b64.startsWith('data:') && comma >= 0) b64 = b64.slice(comma + 1);
  b64 = b64.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(b64)) return res.status(400).json({ error: 'Invalid base64 image.' });

  let bytes: Buffer;
  try {
    bytes = Buffer.from(b64, 'base64');
  } catch {
    return res.status(400).json({ error: 'Invalid base64 image.' });
  }
  if (bytes.length === 0 || bytes.length > IMAGE_MAX_BYTES) {
    return res.status(400).json({ error: `Image must be 1 byte–5 MB (got ${(bytes.length / 1024).toFixed(0)} KB).` });
  }

  const form = new URLSearchParams();
  form.set('key', process.env.IMGBB_API_KEY as string);
  form.set('image', b64);
  form.set('name', name);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30_000);
  try {
    const up = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: ctrl.signal,
    });
    const payload = (await up.json().catch(() => null)) as {
      success?: boolean;
      data?: { display_url?: string; delete_url?: string };
      error?: { message?: string };
    } | null;
    if (!up.ok || !payload?.success || !payload.data?.display_url) {
      console.error(`[news-admin:image] upstream rejected upload: HTTP ${up.status} ${payload?.error?.message || ''}`);
      return res.status(502).json({ error: 'Image upload failed' });
    }
    const url = payload.data.display_url;
    let host = '';
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return res.status(502).json({ error: 'Image host returned an invalid URL.' });
    }
    if (!IMAGE_ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
      return res.status(502).json({ error: 'Image host returned an unexpected host.' });
    }
    return res.status(200).json({ ok: true, url, deleteUrl: payload.data.delete_url ?? null });
  } catch (e: unknown) {
    console.error('[news-admin:image] upload error:', e);
    return res.status(500).json({ error: 'Internal error' });
  } finally {
    clearTimeout(timer);
  }
}

import { bucketIp, clientIp, guardAdminOrigin } from './_lib/http.js';
import { timingSafeEqualStr } from './_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (guardAdminOrigin(req, res)) return;
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const action = String(req.query.action ?? '');
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN || !process.env.NEWS_ADMIN_PASSWORD) {
    console.error('[news-admin] missing config: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, NEWS_ADMIN_PASSWORD');
    return res.status(500).json({ error: 'Server configuration incomplete' });
  }
  const SECRET = process.env.NEWS_ADMIN_PASSWORD as string;
  const redis = Redis.fromEnv();
  const ip = clientIp(req);
  const bucket = bucketIp(ip);
  const isLocal = process.env.NODE_ENV === 'development';

  try {
  // Ban check
  if (!isLocal) {
    try {
      const banned = await redis.get(`newsban:${bucket}`);
      if (banned) return res.status(403).json({ error: 'IP locked for 15 minutes after failed attempts.' });
    } catch { /* ignore */ }
  }

  // Login (no session needed)
  if (action === 'login' && req.method === 'POST') {
    if ((req.query.pw as string) !== undefined || (req.query.password as string) !== undefined) return res.status(400).json({ error: 'Password in URL is rejected. Use JSON body.' });
    const pw = String(req.body?.password ?? req.body?.pw ?? '');
    if (!pw) return res.status(400).json({ error: 'Password required.' });
    const ok = crypto.timingSafeEqual(sha256(pw.trim()), sha256(SECRET.trim()));
    if (!ok) {
      try {
        const fails = await redis.incr(`newsfails:${bucket}`);
        if (fails === 1) await redis.expire(`newsfails:${bucket}`, 900);
        if (fails >= 5) await redis.set(`newsban:${bucket}`, '1', { ex: 900 });
      } catch { /* ignore */ }
      // Generic message: don't leak remaining attempts to attackers.
      return res.status(401).json({ error: 'Invalid password.' });
    }
    try { await redis.del(`newsfails:${bucket}`); } catch { /* ignore */ }
    const tokenId = crypto.randomBytes(32).toString('hex');
    const mac = crypto.createHmac('sha256', SECRET).update(tokenId).digest('hex');
    const csrf = crypto.randomBytes(16).toString('hex');
    await redis.set(`news_admin_session:${tokenId}`, JSON.stringify({ csrf }), { ex: 6 * 3600 });
    res.setHeader('Set-Cookie', sessionCookie(tokenId, mac, 21600, req));
    await audit(redis, ip, 'login');
    return res.status(200).json({ ok: true, csrf });
  }

  // Everything else needs session
  const sess = await requireSession(req, redis, SECRET);
  if (!sess.ok) return res.status(401).json({ error: 'Unauthorized. Login at /admin/news.' });

  // POST-only logout: a GET logout would be a logout-CSRF via top-level
  // navigation. Cookie is SameSite=Strict as defense in depth; the admin
  // UI logs out with POST + CSRF header.
  if (action === 'logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    const tokenId = (cookies['news_admin_session'] || '').split('.')[0];
    if (tokenId) { try { await redis.del(`news_admin_session:${tokenId}`); } catch { /* ignore */ } }
    res.setHeader('Set-Cookie', clearSessionCookie(req));
    return res.status(200).json({ ok: true });
  }

  // Image upload (migrated from /api/news-image — same session+CSRF gate above).
  // POST ?action=image {image: base64|data-URL, name?} → {ok, url, deleteUrl}.
  if (action === 'image' && req.method === 'POST') {
    return handleImageUpload(req, res);
  }

  if (action === 'list' && req.method === 'GET') {
    const ids = await redis.zrange<string[]>('news:index', 0, -1);
    // Optional server-side pagination (backward compatible: defaults return all).
    const limitRaw = Number(req.query.limit ?? 0);
    const offsetRaw = Number(req.query.offset ?? 0);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 200) : (ids || []).length;
    const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0;
    const window = (ids || []).slice(offset, offset + limit);
    const keys = window.map((id) => `news:item:${id}`);
    const out: unknown[] = [];
    for (let i = 0; i < keys.length; i += 20) {
      const pipe = redis.pipeline();
      for (const k of keys.slice(i, i + 20)) pipe.get(k);
      const chunk = await pipe.exec();
      for (const r of chunk as unknown[]) {
        const v = (r as { result?: unknown })?.result ?? r;
        if (v) out.push(typeof v === 'string' ? JSON.parse(v as string) : v);
      }
    }
    return res.status(200).json({ items: out, count: out.length, csrf: sess.csrf });
  }

  if (action === 'audit' && req.method === 'GET') {
    const keys = await scanMatch(redis, 'news:audit:*', 500);
    keys.sort().reverse();
    const out: unknown[] = [];
    for (const k of keys.slice(0, 100)) {
      const v = await redis.get(k);
      out.push(typeof v === 'string' ? JSON.parse(v) : v);
    }
    return res.status(200).json({ audit: out });
  }

  if (action === 'feed-health' && req.method === 'GET') {
    return res.status(200).json(await feedHealth(redis));
  }

  // Remove index members whose payload is gone (failed/partial writes).
  if (action === 'repair-index' && req.method === 'POST') {
    const ids = (await redis.zrange<string[]>('news:index', 0, -1)) ?? [];
    const orphans: string[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const pipe = redis.pipeline();
      for (const id of ids.slice(i, i + 20)) pipe.get(`news:item:${id}`);
      const chunk = await pipe.exec();
      const slice = ids.slice(i, i + 20);
      (chunk as unknown[]).forEach((r, j) => {
        const v = (r as { result?: unknown })?.result ?? r;
        if (!v) orphans.push(slice[j]);
      });
    }
    if (orphans.length > 0) {
      for (let i = 0; i < orphans.length; i += 100) {
        await redis.zrem('news:index', ...orphans.slice(i, i + 100));
      }
      await bumpFeedVersion(redis);
    }
    await audit(redis, ip, 'repair-index');
    return res.status(200).json({ ok: true, removed: orphans.length, orphans });
  }

  const hosts = await allowedHosts(redis);

  if (action === 'create' && req.method === 'POST') {
    const { errors, item } = validateItem((req.body?.item ?? req.body ?? {}) as Draft, hosts);
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });
    if (String(item.status ?? 'draft') === 'published') {
      const n = await countPublished(redis);
      if (n >= MAX_PUBLISHED) return res.status(400).json({ error: `Published cap reached (${MAX_PUBLISHED}). Archive or delete an item first.` });
    }
    const now = new Date().toISOString();
    const full = { schemaVersion: 1, id: newId(), createdAt: now, updatedAt: now, ...item } as Record<string, unknown>;
    await redis.set(`news:item:${full.id}`, JSON.stringify(full));
    const pubRaw = full.publishAt as string | null;
    const score = pubRaw ? Date.parse(String(pubRaw)) : Date.parse(now);
    await redis.zadd('news:index', { score: Number.isFinite(score) ? score : Date.now(), member: String(full.id) });
    await bumpFeedVersion(redis);
    await audit(redis, ip, 'create', String(full.id), String(full.title ?? ''));
    const created = verdictFor(full);
    return res.status(200).json({ ok: true, item: full, visibility: created });
  }

  if ((action === 'update' || action === 'publish' || action === 'unpublish' || action === 'archive') && req.method === 'POST') {
    const id = String(req.body?.id ?? '');
    if (!id) return res.status(400).json({ error: 'id required' });
    const raw = await redis.get(`news:item:${id}`);
    if (!raw) return res.status(404).json({ error: 'not found' });
    const cur = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown>;
    let patch: Record<string, unknown> = {};
    if (action === 'publish') patch = { status: 'published' };
    else if (action === 'unpublish') patch = { status: 'draft' };
    else if (action === 'archive') patch = { status: 'archived' };
    else patch = ((req.body?.patch ?? req.body?.item ?? {}) as Record<string, unknown>);
    const { errors, item } = validateItem(patch as Draft, hosts, true);
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });
    const next = { ...cur, ...item, id, updatedAt: new Date().toISOString(), schemaVersion: 1 } as Record<string, unknown>;
    if (String(next.status ?? '') === 'published' && String(cur.status ?? '') !== 'published') {
      const n = await countPublished(redis, id);
      if (n >= MAX_PUBLISHED) return res.status(400).json({ error: `Published cap reached (${MAX_PUBLISHED}). Archive or delete an item first.` });
    }
    await redis.set(`news:item:${id}`, JSON.stringify(next));
    const nextPub = next.publishAt as string | null;
    if (nextPub) await redis.zadd('news:index', { score: Date.parse(String(nextPub)), member: id });
    await bumpFeedVersion(redis);
    await audit(redis, ip, action, id, String(next.title ?? ''));
    const updated = verdictFor(next);
    return res.status(200).json({ ok: true, item: next, visibility: updated });
  }

  if (action === 'delete' && req.method === 'POST') {
    const id = String(req.body?.id ?? '');
    if (!id) return res.status(400).json({ error: 'id required' });
    const rawDel = await redis.get(`news:item:${id}`);
    const delObj = (typeof rawDel === 'string' ? safeJsonParse(rawDel) : rawDel) as Record<string, unknown> | null;
    const delTitle = delObj ? String(delObj.title ?? '') : '';
    // 7-day trash copy so deletes are undoable from the admin panel.
    try {
      if (rawDel) await redis.set(`news:trash:${id}`, typeof rawDel === 'string' ? rawDel : JSON.stringify(rawDel), { ex: 7 * 86400 });
    } catch { /* best effort */ }
    await redis.del(`news:item:${id}`);
    await redis.zrem('news:index', id);
    // Tombstone so devices delete their cached copy on next sync (90 days).
    await redis.set(`news:tombstone:${id}`, new Date().toISOString(), { ex: 90 * 86400 });
    await bumpFeedVersion(redis);
    await audit(redis, ip, 'delete', id, delTitle || undefined);
    return res.status(200).json({ ok: true });
  }

  // Restore a recently deleted item from the 7-day trash.
  if (action === 'restore' && req.method === 'POST') {
    const id = String(req.body?.id ?? '');
    if (!id) return res.status(400).json({ error: 'id required' });
    const existing = await redis.get(`news:item:${id}`);
    if (existing) return res.status(400).json({ error: 'item already exists' });
    const trashed = await redis.get(`news:trash:${id}`);
    if (!trashed) return res.status(404).json({ error: 'nothing in trash for this id (7-day window expired?)' });
    const obj = (typeof trashed === 'string' ? safeJsonParse(trashed) : trashed) as Record<string, unknown> | null;
    if (!obj || typeof obj !== 'object') return res.status(400).json({ error: 'trashed payload corrupt' });
    if (String(obj.status ?? '') === 'published') {
      const n = await countPublished(redis, id);
      if (n >= MAX_PUBLISHED) return res.status(400).json({ error: `Published cap reached (${MAX_PUBLISHED}). Archive or delete an item first.` });
    }
    const next = { ...obj, id, updatedAt: new Date().toISOString(), schemaVersion: 1 } as Record<string, unknown>;
    await redis.set(`news:item:${id}`, JSON.stringify(next));
    const pubRaw = next.publishAt as string | null;
    const score = pubRaw ? Date.parse(String(pubRaw)) : Date.now();
    await redis.zadd('news:index', { score: Number.isFinite(score) ? score : Date.now(), member: id });
    try { await redis.del(`news:tombstone:${id}`); } catch { /* ignore */ }
    await bumpFeedVersion(redis);
    await audit(redis, ip, 'restore', id, String(next.title ?? ''));
    return res.status(200).json({ ok: true, item: next, visibility: verdictFor(next) });
  }

  // Bulk status changes: one round-trip for multi-select (max 50 ops).
  if (action === 'bulk' && req.method === 'POST') {
    const ops = req.body?.ops;
    if (!Array.isArray(ops) || ops.length === 0 || ops.length > 50) return res.status(400).json({ error: 'ops must be an array of 1-50 {action, id}' });
    const allowed = new Set(['publish', 'unpublish', 'archive', 'delete']);
    const results: { id: string; action: string; ok: boolean; error?: string }[] = [];
    for (const op of ops as unknown[]) {
      const o = (op ?? {}) as Record<string, unknown>;
      const opAction = String(o.action ?? '');
      const opId = String(o.id ?? '');
      if (!allowed.has(opAction) || !opId) { results.push({ id: opId, action: opAction, ok: false, error: 'bad op' }); continue; }
      try {
        if (opAction === 'delete') {
          const rawDel = await redis.get(`news:item:${opId}`);
          if (rawDel) {
            try { await redis.set(`news:trash:${opId}`, typeof rawDel === 'string' ? rawDel : JSON.stringify(rawDel), { ex: 7 * 86400 }); } catch { /* ignore */ }
          }
          await redis.del(`news:item:${opId}`);
          await redis.zrem('news:index', opId);
          await redis.set(`news:tombstone:${opId}`, new Date().toISOString(), { ex: 90 * 86400 });
          results.push({ id: opId, action: opAction, ok: true });
        } else {
          const raw = await redis.get(`news:item:${opId}`);
          if (!raw) { results.push({ id: opId, action: opAction, ok: false, error: 'not found' }); continue; }
          const cur = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown>;
          const status = opAction === 'publish' ? 'published' : opAction === 'unpublish' ? 'draft' : 'archived';
          if (status === 'published' && String(cur.status ?? '') !== 'published') {
            const n = await countPublished(redis, opId);
            if (n >= MAX_PUBLISHED) { results.push({ id: opId, action: opAction, ok: false, error: 'published cap reached' }); continue; }
          }
          const next = { ...cur, status, id: opId, updatedAt: new Date().toISOString(), schemaVersion: 1 };
          await redis.set(`news:item:${opId}`, JSON.stringify(next));
          results.push({ id: opId, action: opAction, ok: true });
        }
      } catch {
        results.push({ id: opId, action: opAction, ok: false, error: 'failed' });
      }
    }
    await bumpFeedVersion(redis);
    await audit(redis, ip, 'bulk', undefined, `${results.filter((r) => r.ok).length}/${results.length} ok`);
    return res.status(200).json({ ok: true, results });
  }

  // Full backup export (items + version + tombstones, no secrets).
  if (action === 'export' && req.method === 'GET') {
    const ids = (await redis.zrange<string[]>('news:index', 0, -1)) ?? [];
    const out: unknown[] = [];
    for (let i = 0; i < ids.length; i += 20) {
      const pipe = redis.pipeline();
      for (const id of ids.slice(i, i + 20)) pipe.get(`news:item:${id}`);
      const chunk = await pipe.exec();
      for (const r of chunk as unknown[]) {
        const v = (r as { result?: unknown })?.result ?? r;
        if (v) out.push(typeof v === 'string' ? JSON.parse(v as string) : v);
      }
    }
    const v = await currentFeedVersion(redis);
    const tombs = await scanMatch(redis, 'news:tombstone:*', 500);
    return res.status(200).json({ ok: true, exportedAt: new Date().toISOString(), v, count: out.length, items: out, tombstones: tombs.map((k) => k.replace(/^news:tombstone:/, '')) });
  }

  // Restore from a backup export (validates every item, caps at 200).
  if (action === 'import' && req.method === 'POST') {
    const arr = req.body?.items;
    if (!Array.isArray(arr) || arr.length === 0 || arr.length > 200) return res.status(400).json({ error: 'items must be an array of 1-200' });
    let written = 0;
    const errors: string[] = [];
    for (const rawItem of arr as unknown[]) {
      const draft = ((rawItem ?? {}) as Record<string, unknown>);
      const { errors: errs, item } = validateItem(draft as Draft, hosts);
      if (errs.length) { errors.push(`${String(draft.id ?? '?')}: ${errs.join('; ')}`); continue; }
      const id = typeof draft.id === 'string' && /^[A-Za-z0-9]{12}$/.test(draft.id) ? draft.id : newId();
      const existing = await redis.get(`news:item:${id}`);
      const toPublished = String(item.status ?? draft.status ?? 'draft') === 'published' && (!existing || String(((typeof existing === 'string' ? safeJsonParse(existing) : existing) as Record<string, unknown> | null)?.status ?? '') !== 'published');
      if (toPublished) {
        const n = await countPublished(redis, id);
        if (n >= MAX_PUBLISHED) { errors.push(`${id}: published cap reached`); continue; }
      }
      const now = new Date().toISOString();
      const full = { schemaVersion: 1, createdAt: now, updatedAt: now, ...item, id } as Record<string, unknown>;
      await redis.set(`news:item:${id}`, JSON.stringify(full));
      const pubRaw = full.publishAt as string | null;
      const score = pubRaw ? Date.parse(String(pubRaw)) : Date.parse(now);
      await redis.zadd('news:index', { score: Number.isFinite(score) ? score : Date.now(), member: id });
      written++;
    }
    if (written > 0) await bumpFeedVersion(redis);
    await audit(redis, ip, 'import', undefined, `${written} items`);
    return res.status(200).json({ ok: true, written, errors: errors.slice(0, 20) });
  }

  // Change history: recent mutating audit entries (version timeline).
  if (action === 'feed-history' && req.method === 'GET') {
    const keys = await scanMatch(redis, 'news:audit:*', 500);
    keys.sort().reverse();
    const out: unknown[] = [];
    for (const k of keys.slice(0, 200)) {
      const v = await redis.get(k);
      const obj = (typeof v === 'string' ? safeJsonParse(v) : v) as Record<string, unknown> | null;
      if (!obj) continue;
      const a = String(obj.action ?? '');
      if (!['create', 'update', 'publish', 'unpublish', 'archive', 'delete', 'restore', 'bulk', 'import', 'repair-index'].includes(a)) continue;
      out.push(obj);
      if (out.length >= 50) break;
    }
    return res.status(200).json({ ok: true, history: out });
  }

  // Dry-run simulator: no writes. Answers "would version X see this draft?"
  if (action === 'simulate' && req.method === 'POST') {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const draft = ((body.item ?? body.draft ?? {}) as Record<string, unknown>);
    const appVersion = String(body.appVersion ?? body.version ?? '0.0.0');
    const verdict = verdictFor({ status: draft.status ?? 'published', id: 'preview', title: draft.title ?? '', publishAt: (draft.publishAt as string | null) ?? null, expiresAt: (draft.expiresAt as string | null) ?? null });
    const elig = versionEligibleLocal(draft, appVersion);
    const live = (verdict?.liveOnPublicFeed ?? false) && elig.ok;
    const reasons: string[] = [];
    if (verdict && !verdict.liveOnPublicFeed) reasons.push(verdict.reason);
    if (!elig.ok) reasons.push(elig.reason);
    return res.status(200).json({ ok: true, live, verdict: verdict?.reason ?? 'unknown', eligible: elig, reasons, notify: draft.notify !== false, critical: draft.priority === 'critical' });
  }

  return res.status(400).json({ error: `Unknown action: ${action}` });
  } catch (e: unknown) {
    console.error('[news-admin] handler error:', e);
    return res.status(500).json({ error: 'Internal error' });
  }
}
