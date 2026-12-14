import { Router } from 'express';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { nandirankPayments, type NandiRankPayments } from '../nandirankPayments';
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

/** The apps sold with activation codes: every purchase started on nandivex.com. Free trials are not payments. */
async function appPayments() {
  const sum = (since?: Date) =>
    prisma.nandiOrder.groupBy({ by: ['product'], where: { status: 'paid', createdAt: since && { gte: since } }, _sum: { amountPaise: true }, _count: { _all: true } });
  const [orders, all, month] = await Promise.all([
    prisma.nandiOrder.findMany({ where: { status: { in: ['paid', 'created'] } }, orderBy: { createdAt: 'desc' }, take: 500 }),
    sum(),
    sum(startOfMonth()),
  ]);
  const rows: PaymentRow[] = orders.map((o) => {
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
  });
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

function fromNandiRank({ payments, all, month }: NandiRankPayments) {
  const rows: PaymentRow[] = payments.map((p) => ({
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
  }));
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
