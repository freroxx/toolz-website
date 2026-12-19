import type { VercelRequest, VercelResponse } from '@vercel/node';
import { Redis } from '@upstash/redis';
import crypto from 'crypto';

/**
 * Toolz Skins — public feed `GET /api/skins` + community submit `POST /api/skins`.
 * GET serves published skins from Upstash Redis. Fail-open (degraded empty).
 * POST creates a draft for admin review (rate-limited, validated).
 *
 * Also serves the admin ops at `?action=`:
 * login/logout/list/create/update/publish/unpublish/archive/delete,
 * authed by SKINS_ADMIN_PASSWORD (Vercel env) -> HMAC session cookie + CSRF.
 */

const FEED_VERSION = 1;
const MAX_ITEMS = 100;

const BUILT_IN_ICONS = new Set([
  'liquid-glass',
  'midnight', 'mono-grey', 'grape-haze', 'grape-deep', 'lagoon',
  'legacy-citrus', 'legacy-ocean', 'legacy-night',
  'paper-light', 'paper-dark', 'citrus-pop', 'ocean-pop', 'royal', 'rose',
  'mint', 'sand', 'slate', 'snow', 'carbon', 'cobalt', 'sunset', 'forest',
  'lavender', 'peach', 'crimson', 'ember', 'arctic', 'dusk', 'moss', 'amber',
  'bubblegum', 'tangerine', 'lime', 'teal-pop', 'sky', 'indigo-pop',
  'violet-haze', 'mocha', 'olive', 'rose-gold', 'storm', 'crimson-deep',
  'system-auto', 'dynamic-glow', 'custom',
]);

const BUILT_IN_FONTS = new Set([
  'system', 'bricolage-grotesque', 'plus-jakarta-sans', 'dm-sans', 'outfit',
  'atkinson-hyperlegible', 'fraunces', 'roboto-flex', 'figtree', 'urbanist',
  'sora', 'manrope', 'space-grotesk', 'inter', 'nunito', 'quicksand',
  'comfortaa', 'rubik', 'fredoka', 'lexend', 'work-sans', 'noto-sans',
  'newsreader', 'lora', 'jetbrains-mono', 'ibm-plex-mono',
  'syne', 'instrument-serif', 'silkscreen', 'unbounded', 'playfair-display',
  'caveat', 'chakra-petch', 'albert-sans', 'righteous',
]);

function normalizeFontId(raw: unknown): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || s === 'system') return 'system';
  return BUILT_IN_FONTS.has(s) ? s : 'system';
}

function newId(): string {
  return crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 12) || crypto.randomBytes(6).toString('hex');
}

function cleanStr(v: unknown, max: number): string {
  return String(v ?? '').replace(/<[^>]*>/g, '').trim().slice(0, max);
}

function validSkin(s: any): string | null {
  if (!s || typeof s !== 'object') return 'bad payload';
  const name = cleanStr(s.name, 32);
  if (name.length < 3) return 'Name too short';
  if (!['SYSTEM', 'LIGHT', 'DARK'].includes(String(s.themeMode || '').toUpperCase())) return 'Bad themeMode (use SYSTEM, LIGHT or DARK)';
  if (typeof s.dynamicColor !== 'boolean') return 'Bad dynamicColor';
  if (!BUILT_IN_ICONS.has(String(s.iconPresetId || ''))) return `Unknown icon "${cleanStr(s.iconPresetId, 32)}"`;
  const shape = String(s.iconShape || 'HEXAGON').toUpperCase();
  if (!['HEXAGON', 'OCTAGON', 'CIRCLE', 'PILL'].includes(shape)) return 'Bad iconShape';
  if (s.fontId != null && String(s.fontId).trim() !== '' && !BUILT_IN_FONTS.has(String(s.fontId).trim().toLowerCase())) {
    return `Unknown font "${cleanStr(s.fontId, 32)}"`;
  }
  return null;
}

/** Canonical look identity — mirrors SkinDto.fingerprint() on Android. */
export function skinFingerprint(s: any): string {
  const shape = String(s.iconShape || 'HEXAGON').toUpperCase();
  const canonShape = shape === 'HEXAGON' ? 'OCTAGON' : shape === 'PILL' ? 'CIRCLE' : shape;
  return [
    String(s.themeMode || 'SYSTEM').toUpperCase(),
    String(!!s.dynamicColor),
    String(s.primary ?? -1),
    String(s.secondary ?? -1),
    String(s.gradient !== false),
    String(s.iconPresetId || ''),
    String(s.iconAdaptTheme !== false),
    String(s.iconFollowDynamic !== false),
    canonShape,
    String(s.iconGradient !== false),
    String(s.iconBg ?? -1),
    String(s.iconFg ?? -1),
    String(s.iconStroke ?? -1),
    normalizeFontId(s.fontId),
  ].join('|');
}

async function rateLimited(redis: any, ip: string, key: string, limit = 60): Promise<boolean> {
  try {
    const minute = new Date().toISOString().slice(0, 16);
    const k = `skins:rl:${key}:${bucketIp(ip)}:${minute}`;
    const n = await redis.incr(k);
    if (n === 1) await redis.expire(k, 90).catch(() => {});
    return n > limit;
  } catch { return false; }
}

// clientIp is imported from ./_lib/http.js below (x-real-ip / last XFF
// entry; the first X-Forwarded-For entry is client-spoofable).

function parseCookies(req: VercelRequest): Record<string, string> {
  const out: Record<string, string> = {};
  const h = req.headers.cookie;
  if (!h) return out;
  for (const part of String(h).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
    catch { out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  }
  return out;
}

function sha256(s: string): Buffer {
  return crypto.createHash('sha256').update(s).digest();
}

/** Admin session (SKINS_ADMIN_PASSWORD + skins_admin_session cookie, separate from news). */
async function requireAdminSession(req: VercelRequest, redis: any): Promise<{ ok: boolean; csrf?: string }> {
  const secret = process.env.SKINS_ADMIN_PASSWORD || '';
  if (!secret) return { ok: false };
  const raw = parseCookies(req)['skins_admin_session'];
  if (!raw) return { ok: false };
  const dot = raw.lastIndexOf('.');
  if (dot < 0) return { ok: false };
  const tokenId = raw.slice(0, dot);
  const mac = raw.slice(dot + 1);
  const expect = crypto.createHmac('sha256', secret).update(tokenId).digest('hex');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return { ok: false };
  } catch { return { ok: false }; }
  const sess = await redis.get(`skins_admin_session:${tokenId}`);
  const obj = typeof sess === 'string' ? safeParse(sess) : sess;
  if (!obj || typeof obj !== 'object' || !obj.csrf) return { ok: false };
  return { ok: true, csrf: obj.csrf };
}

/** Secure flag only on https (localhost dev is http — Secure would drop the cookie). */
function sessionCookie(tokenId: string, mac: string, maxAge: number, req: VercelRequest): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? '');
  const hostname = String(req.headers.host ?? req.headers['x-forwarded-host'] ?? '').split(':')[0].toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || process.env.NODE_ENV === 'development';
  const secure = !isLocal && (proto.includes('https') || process.env.NODE_ENV === 'production' || proto === '');
  return `skins_admin_session=${tokenId}.${mac}; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

function clearSessionCookie(req: VercelRequest): string {
  const proto = String(req.headers['x-forwarded-proto'] ?? '');
  const hostname = String(req.headers.host ?? req.headers['x-forwarded-host'] ?? '').split(':')[0].toLowerCase();
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost') || process.env.NODE_ENV === 'development';
  const secure = !isLocal && (proto.includes('https') || process.env.NODE_ENV === 'production' || proto === '');
  return `skins_admin_session=; HttpOnly; ${secure ? 'Secure; ' : ''}SameSite=Strict; Path=/; Max-Age=0`;
}

function needCsrf(req: VercelRequest, csrf: string): boolean {
  const got = String(req.headers['x-csrf-token'] || '');
  if (!got || !csrf) return false;
  return timingSafeEqualStr(got, csrf);
}

function validateSkinAdmin(d: any): { errors: string[]; clean: any } {
  const errors: string[] = [];
  const clean: any = {};
  const name = cleanStr(d.name, 32);
  if (name.length < 3) errors.push('name must be 3-32 chars');
  else clean.name = name;
  if (!['SYSTEM', 'LIGHT', 'DARK'].includes(String(d.themeMode || '').toUpperCase())) errors.push('bad themeMode');
  else clean.themeMode = String(d.themeMode).toUpperCase();
  clean.dynamicColor = !!d.dynamicColor;
  clean.primary = d.primary == null ? null : numOrNull(d.primary);
  clean.secondary = d.secondary == null ? null : numOrNull(d.secondary);
  clean.gradient = d.gradient !== false;
  if (!BUILT_IN_ICONS.has(String(d.iconPresetId || ''))) errors.push('Unknown icon');
  else clean.iconPresetId = String(d.iconPresetId);
  clean.iconAdaptTheme = d.iconAdaptTheme !== false;
  clean.iconGradient = d.iconGradient !== false;
  clean.iconBg = d.iconBg == null ? null : numOrNull(d.iconBg);
  clean.iconFg = d.iconFg == null ? null : numOrNull(d.iconFg);
  clean.iconStroke = d.iconStroke == null ? null : numOrNull(d.iconStroke);
  clean.iconFollowDynamic = d.iconFollowDynamic !== false;
  const shape = String(d.iconShape || 'HEXAGON').toUpperCase();
  if (!['HEXAGON', 'OCTAGON', 'CIRCLE', 'PILL'].includes(shape)) errors.push('Bad iconShape');
  else clean.iconShape = shape;
  if (d.fontId !== undefined) {
    const fid = String(d.fontId ?? '').trim().toLowerCase();
    if (fid && !BUILT_IN_FONTS.has(fid)) errors.push('Unknown font');
    else clean.fontId = fid || 'system';
  }
  if (d.status !== undefined) {
    if (!['draft', 'published', 'archived'].includes(String(d.status))) errors.push('bad status');
    else clean.status = String(d.status);
  }
  if (d.featured !== undefined) clean.featured = !!d.featured;
  if (d.author !== undefined) clean.author = cleanStr(d.author, 32) || null;
  if (d.description !== undefined) clean.description = cleanStr(d.description, 200) || null;
  return { errors, clean };
}

/** Admin ops. Routed by ?action=. */
async function handleAdmin(req: VercelRequest, res: VercelResponse, action: string, redis: any) {
  const ip = clientIp(req);
  const bucket = bucketIp(ip);
  const SECRET = process.env.SKINS_ADMIN_PASSWORD || '';

  // Ban check BEFORE login (mirrors news-admin). Previously this ran after
  // the login branch, so a banned IP could keep guessing passwords and a
  // correct guess succeeded despite the lockout — unlimited brute force.
  if (process.env.NODE_ENV !== 'development') {
    try {
      const banned = await redis.get(`skinsban:${bucket}`);
      if (banned) return res.status(403).json({ error: 'IP locked for 15 minutes after failed attempts.' });
    } catch { /* ignore */ }
  }

  // Login (no session needed).
  if (action === 'login' && req.method === 'POST') {
    if ((req.query.pw as string) !== undefined || (req.query.password as string) !== undefined) return res.status(400).json({ error: 'Password in URL is rejected. Use JSON body.' });
    if (!SECRET) {
      console.error('[skins] SKINS_ADMIN_PASSWORD missing');
      return res.status(500).json({ error: 'Server configuration incomplete' });
    }
    const pw = String((typeof req.body === 'string' ? safeParse(req.body) : req.body)?.password ?? '');
    if (!pw) return res.status(400).json({ error: 'Password required.' });
    let ok = false;
    try {
      ok = crypto.timingSafeEqual(sha256(pw.trim()), sha256(SECRET.trim()));
    } catch { ok = false; }
    if (!ok) {
      try {
        const fails = await redis.incr(`skinsfails:${bucket}`);
        if (fails === 1) await redis.expire(`skinsfails:${bucket}`, 900);
        if (fails >= 5) await redis.set(`skinsban:${bucket}`, '1', { ex: 900 });
      } catch { /* ignore */ }
      return res.status(401).json({ error: 'Invalid password.' });
    }
    try { await redis.del(`skinsfails:${bucket}`); } catch { /* ignore */ }
    const tokenId = crypto.randomBytes(32).toString('hex');
    const mac = crypto.createHmac('sha256', SECRET).update(tokenId).digest('hex');
    const csrf = crypto.randomBytes(16).toString('hex');
    await redis.set(`skins_admin_session:${tokenId}`, JSON.stringify({ csrf }), { ex: 6 * 3600 });
    res.setHeader('Set-Cookie', sessionCookie(tokenId, mac, 21600, req));
    return res.status(200).json({ ok: true, csrf });
  }

  // Session restore (own cookie, not the news one).
  if (req.method === 'GET' && action === 'list') {
    const s = await requireAdminSession(req, redis);
    if (!s.ok) return res.status(401).json({ error: 'Unauthorized' });
    const ids = (await redis.zrange('skins:index', 0, -1)) ?? [];
    if (ids.length === 0) {
      return res.status(200).json({ items: [], csrf: s.csrf });
    }
    const pipe = redis.pipeline();
    for (const id of ids.slice(0, 200)) pipe.get(`skins:item:${id}`);
    const raw = await pipe.exec();
    const items: any[] = [];
    for (const r of raw as unknown[]) {
      const v = (r as any)?.result ?? r;
      const it = typeof v === 'string' ? safeParse(v) : v;
      if (it && typeof it === 'object' && it.id) items.push(it);
    }
    items.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return res.status(200).json({ items, csrf: s.csrf });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  const s = await requireAdminSession(req, redis);
  if (!s.ok) return res.status(401).json({ error: 'Unauthorized' });

  if (action === 'logout') {
    const tokenId = (parseCookies(req)['skins_admin_session'] || '').split('.')[0];
    if (tokenId) { try { await redis.del(`skins_admin_session:${tokenId}`); } catch { /* ignore */ } }
    res.setHeader('Set-Cookie', clearSessionCookie(req));
    return res.status(200).json({ ok: true });
  }

  if (!needCsrf(req, s.csrf || '')) return res.status(403).json({ error: 'Bad CSRF' });
  const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body as any) || {};
  const bump = () => redis.incr('skins:version').catch(() => -1);

  if (action === 'create') {
    const { errors, clean } = validateSkinAdmin({ ...(body.item || {}), status: 'draft' });
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });
    const id = newId();
    const now = new Date().toISOString();
    const item = { schemaVersion: 1, id, ...clean, status: 'draft', featured: !!clean.featured, createdAt: now, updatedAt: now };
    await redis.set(`skins:item:${id}`, JSON.stringify(item));
    await redis.zadd('skins:index', { score: Date.now(), member: id });
    await bump();
    return res.status(200).json({ ok: true, item });
  }

  if (action === 'update') {
    const id = cleanStr(body.id, 64);
    if (!id) return res.status(400).json({ error: 'Missing id' });
    const cur = await redis.get(`skins:item:${id}`);
    const curObj = typeof cur === 'string' ? safeParse(cur) : cur;
    if (!curObj) return res.status(404).json({ error: 'Not found' });
    const { errors, clean } = validateSkinAdmin({ ...curObj, ...(body.patch || {}) });
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });
    const now = new Date().toISOString();
    const item = { ...curObj, ...clean, id, updatedAt: now };
    await redis.set(`skins:item:${id}`, JSON.stringify(item));
    await bump();
    return res.status(200).json({ ok: true, item });
  }

  const setStatus = async (ids: string[], status: string) => {
    const results: any[] = [];
    for (const rawId of ids.slice(0, 50)) {
      const id = cleanStr(rawId, 64);
      const cur = await redis.get(`skins:item:${id}`);
      const obj = typeof cur === 'string' ? safeParse(cur) : cur;
      if (!obj) { results.push({ id, ok: false }); continue; }
      obj.status = status;
      obj.updatedAt = new Date().toISOString();
      await redis.set(`skins:item:${id}`, JSON.stringify(obj));
      results.push({ id, ok: true });
    }
    await bump();
    return results;
  };

  if (['publish', 'unpublish', 'archive'].includes(action)) {
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [body.id].filter(Boolean);
    const status = action === 'publish' ? 'published' : action === 'archive' ? 'archived' : 'draft';
    const results = await setStatus(ids.map((x) => String(x)), status);
    return res.status(200).json({ ok: true, results });
  }

  if (action === 'delete') {
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [body.id].filter(Boolean);
    for (const rawId of ids.slice(0, 50)) {
      const id = cleanStr(rawId, 64);
      await redis.del(`skins:item:${id}`);
      await redis.zrem('skins:index', id);
    }
    await bump();
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ error: `Unknown action ${action}` });
}

import { applyPublicCors, bucketIp, clientIp, guardAdminOrigin } from './_lib/http.js';
import { timingSafeEqualStr } from './_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const adminAction = String(req.query.action || '');
  if (adminAction) {
    if (guardAdminOrigin(req, res)) return;
    if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN || !process.env.SKINS_ADMIN_PASSWORD) {
      console.error('[skins] missing config: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, SKINS_ADMIN_PASSWORD');
      return res.status(500).json({ error: 'Server configuration incomplete' });
    }
    const redis = Redis.fromEnv();
    try {
      return await handleAdmin(req, res, adminAction, redis);
    } catch (e) {
      console.error('[skins] admin error:', e);
      return res.status(500).json({ error: 'Admin operation failed' });
    }
  }

  applyPublicCors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    // Public status lookup for the app's own submissions (?status=id1,id2).
    // Returns published/archived only — drafts stay hidden until approved.
    // Missing/deleted ids come back in `removed` (client shows Not approved).
    const statusQuery = String(req.query.status || '').trim();
    if (statusQuery) {
      if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
        return res.status(200).json({ statuses: [], removed: [], degraded: true });
      }
      try {
        const redis = Redis.fromEnv();
        const ids = statusQuery.split(',').map((s) => cleanStr(s, 64)).filter(Boolean).slice(0, 50);
        if (ids.length === 0) return res.status(200).json({ statuses: [], removed: [] });
        // Same fail-open limiter as submit (local helper returns false on
        // Redis errors). Over the limit, answer with the degraded shape
        // this branch already uses instead of probing further ids.
        if (await rateLimited(redis, clientIp(req), 'status', 60)) {
          res.setHeader('Retry-After', '60');
          return res.status(200).json({ statuses: [], removed: [], degraded: true });
        }
        const pipe = redis.pipeline();
        for (const id of ids) pipe.get(`skins:item:${id}`);
        const raw = await pipe.exec();
        const statuses: { id: string; status: string }[] = [];
        const removed: string[] = [];
        (raw as unknown[]).forEach((r, i) => {
          const v = (r as any)?.result ?? r;
          const item = typeof v === 'string' ? safeParse(v) : v;
          if (!item || typeof item !== 'object' || !item.id) { removed.push(ids[i]); return; }
          if (item.status === 'draft') return; // still in review — no signal
          if (item.status === 'published' || item.status === 'archived') {
            statuses.push({ id: item.id, status: item.status });
          } else {
            removed.push(ids[i]);
          }
        });
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({ statuses, removed });
      } catch (e) {
        console.error('[skins] status error', e);
        return res.status(200).json({ statuses: [], removed: [], degraded: true });
      }
    }
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=120');
    if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
      return res.status(200).json({ version: FEED_VERSION, count: 0, skins: [], removedIds: [], v: -1, fetchedAt: new Date().toISOString(), degraded: true });
    }
    try {
      const redis = Redis.fromEnv();
      const [ids, feedV] = await Promise.all([
        redis.zrange<string[]>('skins:index', 0, -1),
        redis.get<number>('skins:version').catch(() => -1),
      ]);
      if (!ids || ids.length === 0) {
        return res.status(200).json({ version: FEED_VERSION, count: 0, skins: [], removedIds: [], v: typeof feedV === 'number' ? feedV : -1, fetchedAt: new Date().toISOString() });
      }
      const pipe = redis.pipeline();
      for (const id of ids.slice(0, 100)) pipe.get(`skins:item:${id}`);
      const raw = await pipe.exec();
      const out: any[] = [];
      for (const r of raw as unknown[]) {
        const v = (r as any)?.result ?? r;
        if (!v) continue;
        const item = typeof v === 'string' ? safeParse(v) : v;
        if (!item || typeof item !== 'object' || !item.id) continue;
        if (item.status !== 'published') continue;
        if (validSkin(item) !== null) continue;
        const { createdBy, ...pub } = item;
        out.push(pub);
      }
      out.sort((a, b) => (Number(b.featured) - Number(a.featured)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      return res.status(200).json({ version: FEED_VERSION, count: out.length, skins: out.slice(0, MAX_ITEMS), removedIds: [], v: typeof feedV === 'number' ? feedV : -1, fetchedAt: new Date().toISOString() });
    } catch (e) {
      console.error('[skins] feed error', e);
      return res.status(200).json({ version: FEED_VERSION, count: 0, skins: [], removedIds: [], v: -1, fetchedAt: new Date().toISOString(), degraded: true });
    }
  }

  if (req.method === 'POST') {
    // Community submit -> draft
    if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
      return res.status(200).json({ ok: false, error: 'Backend not configured yet' });
    }
    try {
      const redis = Redis.fromEnv();
      const ip = clientIp(req);
      if (await rateLimited(redis, ip, 'submit', 5)) {
        res.setHeader('Retry-After', '60');
        return res.status(429).json({ ok: false, error: 'Too many submits — try later' });
      }
      const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body as any);
      const name = cleanStr(body?.name, 32);
      const skin = body?.skin && typeof body.skin === 'object' ? body.skin : null;
      const candidate = { ...(skin || {}), name, status: 'draft' };
      const err = validSkin(candidate);
      if (err) return res.status(400).json({ ok: false, error: err });
      const fp = skinFingerprint(candidate);
      try {
        const ids = (await redis.zrange('skins:index', 0, -1)) ?? [];
        if (ids.length > 0) {
          const pipe = redis.pipeline();
          for (const existingId of ids.slice(0, 200)) pipe.get(`skins:item:${existingId}`);
          const raw = await pipe.exec();
          for (const r of raw as unknown[]) {
            const v = (r as any)?.result ?? r;
            const it = typeof v === 'string' ? safeParse(v) : v;
            if (it && typeof it === 'object' && it.id && skinFingerprint(it) === fp) {
              return res.status(409).json({ ok: false, error: `This look already exists as \"${cleanStr(it.name, 32)}\"`, existingName: cleanStr(it.name, 32) });
            }
          }
        }
      } catch { /* duplicate guard is best-effort */ }
      const id = newId();
      const now = new Date().toISOString();
      const item = {
        schemaVersion: 1,
        id,
        name,
        author: cleanStr(skin?.author, 32) || null,
        description: cleanStr(skin?.description, 200) || null,
        themeMode: String(candidate.themeMode || 'SYSTEM').toUpperCase(),
        dynamicColor: !!candidate.dynamicColor,
        primary: numOrNull(candidate.primary),
        secondary: numOrNull(candidate.secondary),
        gradient: candidate.gradient !== false,
        iconPresetId: String(candidate.iconPresetId),
        iconAdaptTheme: candidate.iconAdaptTheme !== false,
        iconFollowDynamic: candidate.iconFollowDynamic !== false,
        iconShape: String(candidate.iconShape || 'HEXAGON').toUpperCase(),
        iconGradient: candidate.iconGradient !== false,
        iconBg: numOrNull(candidate.iconBg),
        iconFg: numOrNull(candidate.iconFg),
        iconStroke: numOrNull(candidate.iconStroke),
        fontId: normalizeFontId(candidate.fontId),
        featured: false,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
        createdBy: 'community',
      };
      await redis.set(`skins:item:${id}`, JSON.stringify(item));
      await redis.zadd('skins:index', { score: Date.now(), member: id });
      await redis.incr('skins:version').catch(() => {});
      return res.status(200).json({ ok: true, id });
    } catch (e) {
      console.error('[skins] submit error', e);
      return res.status(500).json({ ok: false, error: 'Submit failed' });
    }
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 4294967295) return null;
  return Math.floor(n);
}

function safeParse(s: string): any {
  try { return JSON.parse(s); } catch { return null; }
}
