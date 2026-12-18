// LOCAL ONLY. 10,000 paid test orders each for Nandi and Vasuki, to try the Payments page with a lot of data.
//   add:    docker compose exec -T api node - [per product] < api/scripts/test-payments.cjs
//   remove: docker compose exec -T api node - remove < api/scripts/test-payments.cjs
const { PrismaClient } = require('@prisma/client');

if (!/@(db|localhost|127\.0\.0\.1):/.test(process.env.DATABASE_URL || '')) throw new Error('Not a local database.');
const prisma = new PrismaClient();
const PER_PRODUCT = Number(process.argv.find((a) => /^\d+$/.test(a)) || 10_000);
const from = Date.parse('2026-04-01T00:00:00+05:30');
const to = Date.now();
const FIRST = ['Aarav', 'Aditi', 'Aman', 'Ananya', 'Anjali', 'Arjun', 'Bhavna', 'Chetan', 'Deepak', 'Divya', 'Farhan', 'Gauri', 'Harsh', 'Ishaan', 'Jyoti', 'Kabir', 'Kiran', 'Lavanya', 'Manoj', 'Meera', 'Mohit', 'Nandini', 'Naveen', 'Neha', 'Om', 'Pallavi', 'Pranav', 'Priya', 'Rahul', 'Rashmi', 'Rohan', 'Sakshi', 'Sandeep', 'Sneha', 'Suresh', 'Tanya', 'Uday', 'Vandana', 'Vikram', 'Zoya'];
const LAST = ['Sharma', 'Verma', 'Gupta', 'Singh', 'Patel', 'Reddy', 'Nair', 'Iyer', 'Joshi', 'Mishra', 'Yadav', 'Kumar', 'Mehta', 'Chauhan', 'Das', 'Khan', 'Bose', 'Pandey', 'Shetty', 'Rao', 'Jain', 'Saxena', 'Thakur', 'Kulkarni'];
// A name and an address that look like a real person's, different for every number.
const person = (i) => {
  const first = FIRST[(i * 7) % FIRST.length];
  const last = LAST[(i * 11 + Math.floor(i / FIRST.length)) % LAST.length];
  const mail = ['gmail.com', 'gmail.com', 'gmail.com', 'yahoo.in', 'outlook.com'][i % 5];
  return { name: first + ' ' + last, email: first.toLowerCase() + '.' + last.toLowerCase() + (i + 11) + '@' + mail };
};

(async () => {
  const mine = { razorpayOrderId: { startsWith: 'loadtest_' } };
  const { count } = await prisma.nandiOrder.deleteMany({ where: mine });
  if (process.argv.includes('remove')) return console.log(`removed ${count} test orders`);
  for (const product of ['nandi', 'vasuki']) {
    const rows = Array.from({ length: PER_PRODUCT }, (_, i) => ({
      product,
      ...person(i * 2 + (product === 'nandi' ? 0 : 1)),
      phone: `+91 ${['98', '99', '97', '88', '70'][i % 5]}${String(10000000 + ((i * 7919) % 89999999))}`,
      razorpayOrderId: `loadtest_${product}_${i + 1}`,
      paymentId: `pay_loadtest_${product}_${i + 1}`,
      amountPaise: 19900,
      validDays: 30,
      status: 'paid',
      createdAt: new Date(from + Math.floor(((to - from) * i) / PER_PRODUCT)),
    }));
    for (let i = 0; i < rows.length; i += 2000) await prisma.nandiOrder.createMany({ data: rows.slice(i, i + 2000) });
  }
  console.log(`added ${PER_PRODUCT} test orders each for Nandi and Vasuki`);
})().finally(() => prisma.$disconnect());
