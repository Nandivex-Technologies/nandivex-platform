import * as webpush from 'web-push';
import { config } from './config';
import { prisma } from './db';

/** Phone / desktop alerts (Web Push). Off, and harmless, until the VAPID keys are set. */
export const pushEnabled = Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY);

if (pushEnabled) webpush.setVapidDetails(config.VAPID_SUBJECT, config.VAPID_PUBLIC_KEY!, config.VAPID_PRIVATE_KEY!);

export interface PushMessage {
  title: string;
  body?: string;
  link?: string;
}

/** Sends the alert to every device of these people. Never throws; a dead device is forgotten. */
export async function sendPush(userIds: string[], message: PushMessage): Promise<void> {
  if (!pushEnabled || userIds.length === 0) return;
  try {
    const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: userIds } } });
    const payload = JSON.stringify({ title: message.title, body: message.body ?? '', link: message.link ?? '/home' });
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 60 * 60 * 24 });
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
          else console.error('push failed', status ?? err);
        }
      }),
    );
  } catch (err) {
    console.error('sendPush failed', err);
  }
}
