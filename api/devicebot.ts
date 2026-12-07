import type { VercelRequest, VercelResponse } from '@vercel/node';
import { methodGuard, sendError } from './_lib/http.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!methodGuard(req, res, ['GET', 'POST'])) return;
  return sendError(res, 410, 'Legacy devicebot HTML console has been retired. Use /spec instead.');
}
