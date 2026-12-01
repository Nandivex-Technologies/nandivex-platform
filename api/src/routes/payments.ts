import { Router } from 'express';
import { requireAuth, requireManager } from '../auth';
import { prisma } from '../db';
import { showCode } from '../nandiLicence';

/* One list of what customers pay for the products NandiVex sells from this platform. Each product adds its own
   source below and fills the same shape, so the Payments page never needs a page per product. (NandiRank has its own
   platform and its own payments, and is not part of this list.) */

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
  renewal: boolean;
  paymentId: string;
  code: string;
  createdAt: string;
};

/** Nandi: every purchase started on nandivex.com. Free trials are not payments. */
async function nandiPayments(): Promise<PaymentRow[]> {
  const rows = await prisma.nandiOrder.findMany({ where: { status: { in: ['paid', 'created'] } }, orderBy: { createdAt: 'desc' }, take: 500 });
  return rows.map((o) => ({
    id: `nandi-${o.id}`,
    product: 'Nandi',
    name: o.name,
    email: o.email,
    phone: o.phone || '',
    amount: o.amountPaise / 100,
    paid: o.status === 'paid',
    renewal: Boolean(o.renewCode),
    paymentId: o.paymentId || '',
    code: o.code ? showCode(o.code) : '',
    createdAt: o.createdAt.toISOString(),
  }));
}

paymentsRouter.get('/', async (_req, res) => {
  const sources = [nandiPayments()]; // add a product here when it starts selling from this platform
  const payments = (await Promise.all(sources)).flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ payments });
});
