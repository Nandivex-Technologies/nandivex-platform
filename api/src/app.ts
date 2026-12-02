import 'express-async-errors';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { publicOrigins, webOrigins } from './config';
import { prisma } from './db';
import { authRouter } from './routes/auth';
import { careersRouter, publicCareersRouter } from './routes/careers';
import { contactRouter, publicContactRouter } from './routes/contact';
import { employeesRouter } from './routes/employees';
import { nandiCodesRouter } from './routes/nandiCodes';
import { paymentsRouter } from './routes/payments';
import { publicNandiRouter, razorpayWebhookRouter } from './routes/nandiPurchase';
import { notificationsRouter } from './routes/notifications';
import { notificationSettingsRouter } from './routes/notificationSettings';
import { profileRouter } from './routes/profile';
import { rolesRouter } from './routes/roles';
import { storageRouter } from './routes/storage';
import { tasksRouter } from './routes/tasks';
import { updatesRouter } from './routes/updates';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  // Broad per-IP ceiling on every route. Sensitive routes (login, password reset, forms) have tighter limits of their own.
  app.use(rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/health',
    message: { error: 'Too many requests. Please wait a moment and try again.' },
  }));
  // Public endpoints for the marketing website (nandivex.com): no cookies, and only the website's origins may call them.
  app.use('/public/careers', cors({ origin: publicOrigins, methods: ['GET', 'POST'] }), publicCareersRouter);
  app.use('/public/contact', cors({ origin: publicOrigins, methods: ['POST'] }), publicContactRouter);
  app.use('/public/nandi', cors({ origin: publicOrigins, methods: ['GET', 'POST'] }), publicNandiRouter);
  app.use('/webhooks/razorpay', razorpayWebhookRouter);
  app.use(cors({ origin: webOrigins, credentials: true }));
  // Cookie-authenticated routes: a state-changing request from any other site is refused (CSRF defence in depth,
  // on top of SameSite=Lax cookies and the CORS allow-list).
  app.use((req, res, next) => {
    const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS';
    const origin = req.headers.origin;
    if (!safe && origin && !webOrigins.includes(origin)) return res.status(403).json({ error: 'Request blocked.' });
    // No Origin header: browsers still say where the request came from. Anything not from our own site is refused.
    const site = req.headers['sec-fetch-site'];
    if (!safe && !origin && (site === 'cross-site' || site === 'same-site')) return res.status(403).json({ error: 'Request blocked.' });
    next();
  });
  // A material edit can carry descriptions and legacy text for up to 20 items.
  app.patch('/tasks/:id', express.json({ limit: '300kb' }));
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  app.get('/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.use('/auth', authRouter);
  app.use('/employees', employeesRouter);
  app.use('/profile', profileRouter);
  app.use('/notifications', notificationsRouter);
  app.use('/notification-settings', notificationSettingsRouter);
  app.use('/roles', rolesRouter);
  app.use('/careers', careersRouter);
  app.use('/contact-messages', contactRouter);
  app.use('/nandi-codes', nandiCodesRouter);
  app.use('/payments', paymentsRouter);
  app.use('/tasks', tasksRouter);
  app.use('/updates', updatesRouter);
  app.use('/storage', storageRouter);

  app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = (err as { status?: number })?.status;
    if (status === 413) return res.status(413).json({ error: 'That file is too large.' });
    if (status === 400) return res.status(400).json({ error: 'Could not read that request.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}
