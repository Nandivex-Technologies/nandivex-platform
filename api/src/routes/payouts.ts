import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { config } from '../config';

/* Trainer payouts and refunds for NandiRank. The money books stay in NandiRank; this only passes a founder's,
   co-founder's or admin's decision to it, with a key that the browser never sees. */

export const payoutsRouter = Router();
payoutsRouter.use(requireAuth, requireManager);

// The route parameter is checked here, with a plain pattern, right before it goes into the request address.
async function ask(req: Request, res: Response, path: string, body?: unknown, recordId?: string) {
  if (recordId !== undefined) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(recordId)) return res.status(400).json({ error: 'That record is not valid.' });
    path = path.replace(':id', recordId);
  }
  if (!config.NANDIRANK_ACTIONS_KEY) return res.status(503).json({ error: 'Payouts are not connected to NandiRank yet.' });
  try {
    const answer = await fetch(new URL(`money${path}`, config.NANDIRANK_SUMMARY_URL), {
      method: req.method,
      headers: {
        'x-portal-key': config.NANDIRANK_ACTIONS_KEY,
        'x-portal-actor': encodeURIComponent(req.user!.email),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await answer.json().catch(() => ({}))) as { message?: string | string[] };
    if (answer.ok) return res.json(data);
    console.error('NandiRank refused', req.method, path, answer.status, data.message);
    const said = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    // 404 with no reason means the key is wrong; do not pass that on as "not found".
    const reason = said && said !== 'Not Found' ? said : '';
    return res.status(answer.status === 404 && !reason ? 502 : answer.status).json({ error: reason || 'NandiRank did not accept that.' });
  } catch (err) {
    console.error('could not reach NandiRank', err);
    return res.status(502).json({ error: 'NandiRank did not answer. Check the list before trying again.' });
  }
}

const id = z.string().uuid();
const checked = (value: string, res: Response) => {
  const ok = id.safeParse(value);
  if (!ok.success) res.status(400).json({ error: 'That record is not valid.' });
  return ok.success;
};

payoutsRouter.get('/', (req, res) => ask(req, res, ''));
payoutsRouter.get('/:id/statement', (req, res) => checked(req.params.id, res) && ask(req, res, '/payouts/:id/statement', undefined, req.params.id));
payoutsRouter.post('/', (req, res) => ask(req, res, '/payouts', req.body));
payoutsRouter.post('/trainers/:id/verify', (req, res) => checked(req.params.id, res) && ask(req, res, '/trainers/:id/verify-details', undefined, req.params.id));
payoutsRouter.post('/refunds/:id', (req, res) => checked(req.params.id, res) && ask(req, res, '/payments/:id/refund', req.body, req.params.id));
payoutsRouter.post('/:id/pay', (req, res) => checked(req.params.id, res) && ask(req, res, '/payouts/:id/pay', req.body, req.params.id));
payoutsRouter.post('/:id/reject', (req, res) => checked(req.params.id, res) && ask(req, res, '/payouts/:id/reject', req.body, req.params.id));
