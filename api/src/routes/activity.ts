import { Router } from 'express';
import { requireAuth, requireSuperAdmin } from '../auth';
import { prisma } from '../db';

/* What managers and others did that is worth keeping a record of. */
export const activityRouter = Router();
activityRouter.use(requireAuth, requireSuperAdmin);

const LABELS: Record<string, string> = {
  reveal_pan: 'viewed the full PAN of',
  reveal_bankAccount: 'viewed the full bank account number of',
  allow_task_assign: 'allowed task assigning for',
  stop_task_assign: 'stopped task assigning for',
  edit_account: 'edited the account of',
  download_storage_file: 'downloaded a personal file of',
  contact_set_status: 'changed the status of a website message',
  contact_delete: 'deleted a website message',
  give_hr: 'gave HR work to',
  server_restart: 'restarted the app server',
  allow_control_center: 'gave Control center access to',
  stop_control_center: 'removed Control center access from',
  stop_hr: 'took HR work away from',
  document_create: 'drafted a document for',
  document_send: 'sent a document to',
  document_withdraw: 'withdrew a document sent to',
  document_delete: 'deleted a draft document for',
  bug_report_set_status: 'changed the status of a bug report',
  bug_report_delete: 'deleted a bug report',
};

const CODE_ACTIONS: Record<string, string> = {
  create: 'created an activation code', delete: 'deleted an activation code', delete_phone: 'deleted a used activation code',
  revoke: 'revoked an activation code', revoke_phone: 'revoked a used activation code', unrevoke: 'restored an activation code',
};

/** Product actions look like "nandi_code_revoke" or "vasuki_settings:39900p/30d". */
function describe(action: string) {
  if (LABELS[action]) return LABELS[action];
  const product = /^(nandi|vasuki)_(?:code_([a-z_]+)|(settings))/.exec(action);
  if (!product) return action.replace(/_/g, ' ');
  const name = product[1] === 'nandi' ? 'Nandi' : 'Vasuki';
  return `${product[3] ? 'changed the price settings' : CODE_ACTIONS[product[2]] ?? 'changed a code'} (${name})`;
}

activityRouter.get('/', async (_req, res) => {
  const [rows, users] = await Promise.all([
    prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const names = new Map(users.map((u) => [u.id, u.name]));
  res.json({
    activity: rows.map((r) => ({
      id: r.id,
      actor: names.get(r.actorId) ?? 'Removed account',
      action: describe(r.action),
      // Only people are named; other targets are internal ids or codes.
      target: names.get(r.targetId) ?? '',
      at: r.createdAt.toISOString(),
    })),
  });
});
