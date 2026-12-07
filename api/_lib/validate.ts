import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { z } from 'zod';
import { sendError } from './http.js';

export function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  req: VercelRequest,
  res: VercelResponse,
): z.infer<T> | null {
  const raw = typeof req.body === 'string'
    ? (() => {
        try {
          return JSON.parse(req.body);
        } catch {
          return null;
        }
      })()
    : req.body;

  const result = schema.safeParse(raw);
  if (!result.success) {
    sendError(res, 400, 'Invalid request payload', {
      issues: result.error.issues.slice(0, 5).map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return null;
  }
  return result.data;
}

/** Validates a device model query token and rejects arbitrary URLs or HTML. */
export function sanitizeDeviceToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('://')) return null;
  if (/[<>`"'\\]/.test(trimmed)) return null;
  return trimmed;
}
