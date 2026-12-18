import 'express-async-errors';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { publicOrigins, webOrigins } from './config';
import { prisma } from './db';
import { activityRouter } from './routes/activity';
import { announcementsRouter } from './routes/announcements';
import { authRouter } from './routes/auth';
import { issuesRouter } from './routes/issues';
import { meetingsRouter } from './routes/meetings';
import { livekitWebhookRouter } from './meetingRoom';
import { standupsRouter } from './routes/standups';
import { searchRouter } from './routes/search';
import { controlCenterRouter } from './routes/controlCenter';
import { reportsRouter } from './routes/reports';
import { bugReportsRouter, publicBugReportRouter } from './routes/bugReports';
import { contactRouter, publicContactRouter } from './routes/contact';
import { documentLinkRouter, documentsRouter } from './routes/documents';
import { employeesRouter } from './routes/employees';
import { productCodesRouter } from './routes/productCodes';
import { paymentsRouter } from './routes/payments';
import { payoutsRouter } from './routes/payouts';
import { publicProductRouter, razorpayWebhookRouter } from './routes/productPurchase';
import { products } from './products';
import { notificationsRouter } from './routes/notifications';
import { notificationSettingsRouter } from './routes/notificationSettings';
import { profileRouter } from './routes/profile';
import { rolesRouter } from './routes/roles';
import { storageRouter } from './routes/storage';
import { companyFilesRouter } from './routes/companyFiles';
import { tasksRouter } from './routes/tasks';
import { guestMeetingsRouter } from './routes/guestMeetings';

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
  app.use('/public/contact', cors({ origin: publicOrigins, methods: ['GET', 'POST'] }), publicContactRouter);
  // Bug reports come from inside the apps, not from a browser, so no CORS origin is allowed.
  for (const product of Object.values(products)) app.use(`/public/${product.key}/bug-reports`, publicBugReportRouter(product));
  for (const product of Object.values(products)) app.use(`/public/${product.key}`, cors({ origin: publicOrigins, methods: ['GET', 'POST'] }), publicProductRouter(product));
  app.use('/webhooks/razorpay', razorpayWebhookRouter);
  app.use('/webhooks/livekit', livekitWebhookRouter);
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
  // A whiteboard page can hold pictures.
  app.put('/meetings/:id/board/:page', express.json({ limit: '3mb' }));
  app.post('/guest-meetings/:id/board/:page', express.json({ limit: '3mb' }));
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
  app.use('/documents', documentsRouter);
  app.use('/document-links', documentLinkRouter);
  app.use('/employees', employeesRouter);
  app.use('/profile', profileRouter);
  app.use('/notifications', notificationsRouter);
  app.use('/notification-settings', notificationSettingsRouter);
  app.use('/roles', rolesRouter);
  app.use('/contact-messages', contactRouter);
  app.use('/bug-reports', bugReportsRouter);
  for (const product of Object.values(products)) app.use(`/${product.key}-codes`, productCodesRouter(product));
  app.use('/payments', paymentsRouter);
  app.use('/payouts', payoutsRouter);
  app.use('/tasks', tasksRouter);
  app.use('/storage', storageRouter);
  app.use('/company-files', companyFilesRouter);
  app.use('/announcements', announcementsRouter);
  app.use('/activity', activityRouter);
  app.use('/reports', reportsRouter);
  app.use('/issues', issuesRouter);
  app.use('/search', searchRouter);
  app.use('/control-center', controlCenterRouter);
  app.use('/standups', standupsRouter);
  app.use('/meetings', meetingsRouter);
  // No account: the meeting's guest link is checked on each request.
  app.use('/guest-meetings', guestMeetingsRouter);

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
