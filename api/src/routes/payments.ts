import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import type { NandiOrder, Prisma } from '@prisma/client';
import { nandirankPayments, nandirankMoney, type NandiRankPayments, type RankRow } from '../nandirankPayments';
import { showCode } from '../productLicence';
import { productOf } from '../products';

/* One list of what customers pay for everything NandiVex sells: the apps sold from this platform, and NandiRank,
   which takes its own payments and is asked for them. Each source fills the same shape, so the Payments page never
   needs a page per product. */

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth, requireManager);

type PaymentRow = {
  id: string;
  product: string;
  name: string;
  email: string;
  phone: string;
  amount: number; // rupees
  paid: boolean;
  refunded: boolean;
  renewal: boolean;
  paymentId: string;
  code: string; // the activation code, or NandiRank's receipt number
  createdAt: string;
};

/** What one product has brought in altogether and this month. Counted from every payment, not only the listed ones. */
type Total = { product: string; count: number; amount: number; monthCount: number; monthAmount: number };

/** The first moment of the month as it is in India. */
function startOfMonth() {
  const india = new Date(Date.now() + 330 * 60_000);
  return new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), 1) - 330 * 60_000);
}

function appRow(o: NandiOrder): PaymentRow {
  const product = productOf(o.product);
  return {
    id: `${product.key}-${o.id}`,
    product: product.name,
    name: o.name,
    email: o.email,
    phone: o.phone || '',
    amount: o.amountPaise / 100,
    paid: o.status === 'paid',
    refunded: false,
    renewal: Boolean(o.renewCode),
    paymentId: o.paymentId || '',
    code: o.code ? showCode(o.code, product.prefix) : '',
    createdAt: o.createdAt.toISOString(),
  };
}

/** The apps sold with activation codes: every purchase started on nandivex.com. Free trials are not payments. */
async function appPayments() {
  const sum = (since?: Date) =>
    prisma.nandiOrder.groupBy({ by: ['product'], where: { status: 'paid', createdAt: since && { gte: since } }, _sum: { amountPaise: true }, _count: { _all: true } });
  const [orders, all, month] = await Promise.all([
    prisma.nandiOrder.findMany({ where: { status: { in: ['paid', 'created'] } }, orderBy: { createdAt: 'desc' }, take: 500 }),
    sum(),
    sum(startOfMonth()),
  ]);
  const rows: PaymentRow[] = orders.map(appRow);
  const totals: Total[] = all.map((t) => {
    const thisMonth = month.find((m) => m.product === t.product);
    return {
      product: productOf(t.product).name,
      count: t._count._all,
      amount: (t._sum.amountPaise ?? 0) / 100,
      monthCount: thisMonth?._count._all ?? 0,
      monthAmount: (thisMonth?._sum.amountPaise ?? 0) / 100,
    };
  });
  return { rows, totals };
}

function rankRow(p: RankRow): PaymentRow {
  return {
    id: `nandirank-${p.id}`,
    product: 'NandiRank',
    name: p.user.name,
    email: p.user.email,
    phone: '',
    amount: p.amountPaise / 100,
    paid: p.status === 'CAPTURED',
    refunded: p.status === 'REFUNDED' || p.status === 'PENDING_REFUND',
    renewal: false,
    paymentId: p.providerPaymentId || '',
    code: `PRK-R-${String(p.receiptNo).padStart(6, '0')}`,
    createdAt: p.createdAt,
  };
}

function fromNandiRank({ payments, all, month }: NandiRankPayments) {
  const rows = payments.map(rankRow);
  const totals: Total[] = [{ product: 'NandiRank', count: all.payments, amount: all.amountPaise / 100, monthCount: month.payments, monthAmount: month.amountPaise / 100 }];
  return { rows, totals };
}

paymentsRouter.get('/', async (_req, res) => {
  const [apps, rank] = await Promise.all([appPayments(), nandirankPayments()]);
  const sources = rank.state === 'ok' ? [apps, fromNandiRank(rank.data)] : [apps];
  res.json({
    payments: sources.flatMap((s) => s.rows).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    totals: sources.flatMap((s) => s.totals),
    nandirank: rank.state === 'ok'
      ? { state: rank.state, trainers: rank.data.trainersPaise / 100, company: rank.data.platformPaise / 100 }
      : { state: rank.state },
  });
});

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).or(z.literal('')).default('');
const listQuery = z.object({
  status: z.enum(['paid', 'refunded', 'unpaid']).default('paid'),
  product: z.enum(['', 'Nandi', 'Vasuki', 'NandiRank']).default(''),
  from: month,
  to: month,
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  size: z.coerce.number().int().min(1).max(100).default(25),
  all: z.enum(['', '1']).default(''), // every matching row, for the download
});

/** The first moment of a month in India, "2026-12"; `add` moves whole months on. */
function monthStart(value: string, add = 0) {
  if (!value) return undefined;
  const [y, m] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + add, 1) - 330 * 60_000);
}

/** One page of payments from every product, newest first, with the count and total of everything that matches. */
paymentsRouter.get('/list', async (req, res) => {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'That list cannot be shown.' });
  const { status, product, from, to, q, page, size, all } = parsed.data;
  // The newest page * size from each source are enough to fill this page of the two merged.
  const take = all ? undefined : page * size;

  const has = { contains: q, mode: 'insensitive' as const };
  const where: Prisma.NandiOrderWhereInput = {
    // Refunds are not recorded for the apps.
    status: status === 'paid' ? 'paid' : status === 'unpaid' ? 'created' : { in: [] },
    product: product ? product.toLowerCase() : undefined,
    createdAt: { gte: monthStart(from), lt: monthStart(to, 1) },
    OR: q ? [{ name: has }, { email: has }, { phone: has }, { paymentId: has }, { code: { contains: q.replaceAll('-', ''), mode: 'insensitive' } }] : undefined,
  };
  const wantsApps = product !== 'NandiRank';
  const wantsRank = !product || product === 'NandiRank';
  const [orders, totals, rank] = await Promise.all([
    wantsApps ? prisma.nandiOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take }) : [],
    wantsApps ? prisma.nandiOrder.aggregate({ where, _count: { _all: true }, _sum: { amountPaise: true } }) : null,
    wantsRank ? nandirankMoney<{ count: number; sumPaise: number; rows: RankRow[] }>('transactions', { status, from, to, q, take: take ? String(take) : 'all' }) : null,
  ]);
  const data = rank?.state === 'ok' ? rank.data : null;
  const rows = [...orders.map(appRow), ...(data?.rows.map(rankRow) ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return res.json({
    rows: all ? rows : rows.slice((page - 1) * size, page * size),
    count: (totals?._count._all ?? 0) + (data?.count ?? 0),
    sum: (totals?._sum.amountPaise ?? 0) + (data?.sumPaise ?? 0), // paise
    rankMissing: Boolean(rank && rank.state !== 'ok'),
  });
});

type MonthRow = { product: string; month: string; count: number; collected: number; refunded: number; trainers: number };

/** Money by product and month, in paise, added up by the databases: all the Payments page needs for its figures. */
paymentsRouter.get('/summary', async (_req, res) => {
  const [apps, rank] = await Promise.all([
    prisma.$queryRaw<{ product: string; month: string; count: number; collected: number }[]>`
      SELECT product, to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS month,
             count(*)::int AS count, sum("amountPaise")::float8 AS collected
      FROM "NandiOrder" WHERE status = 'paid' GROUP BY 1, 2`,
    nandirankMoney<{ months: Omit<MonthRow, 'product'>[]; owedPaise: number; payableNowPaise: number }>('summary'),
  ]);
  const rows: MonthRow[] = [
    ...apps.map((r) => ({ ...r, product: productOf(r.product).name, refunded: 0, trainers: 0 })),
    ...(rank.state === 'ok' ? rank.data.months.map((r) => ({ ...r, product: 'NandiRank' })) : []),
  ];
  res.json({
    rows,
    owed: rank.state === 'ok' ? rank.data.owedPaise : 0,
    payableNow: rank.state === 'ok' ? rank.data.payableNowPaise : 0,
    rankMissing: rank.state !== 'ok',
  });
});

/** NandiRank's exams with what each took in between two months. */
paymentsRouter.get('/exams', async (req, res) => {
  const parsed = z.object({ from: month, to: month }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Choose the months again.' });
  const rank = await nandirankMoney<unknown[]>('exams', parsed.data);
  if (rank.state !== 'ok') return res.status(502).json({ error: 'NandiRank did not answer. Try again.' });
  return res.json(rank.data);
});

/** Who paid for one exam, a page at a time. */
paymentsRouter.get('/exams/:id/payers', async (req, res) => {
  const parsed = z.object({ from: month, to: month, page: z.coerce.number().int().min(1).max(100_000).default(1), size: z.coerce.number().int().min(1).max(100).default(10) }).safeParse(req.query);
  const id = z.string().uuid().safeParse(req.params.id);
  if (!parsed.success || !id.success) return res.status(400).json({ error: 'That list cannot be shown.' });
  const { from, to, page, size } = parsed.data;
  const rank = await nandirankMoney<{ count: number; rows: RankRow[] }>('transactions', { status: 'sold', examId: id.data, from, to, take: String(size), skip: String((page - 1) * size) });
  if (rank.state !== 'ok') return res.status(502).json({ error: 'NandiRank did not answer. Try again.' });
  return res.json({ count: rank.data.count, rows: rank.data.rows.map((p) => ({ id: p.id, name: p.user.name, email: p.user.email, purpose: p.purpose, status: p.status, paise: p.amountPaise, createdAt: p.createdAt })) });
});
