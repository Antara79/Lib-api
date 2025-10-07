
const express = require('express');
const prisma = require('../../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { z } = require('zod');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const router = express.Router();

// -------------------- Admin Login --------------------
const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4)
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = adminLoginSchema.parse(req.body);

    const admin = await prisma.user.findUnique({ where: { email } });

    if (!admin || admin.role !== 'ADMIN') {
      return res.status(401).json({ error: 'Invalid credentials or not an admin' });
    }

    const valid = await bcrypt.compare(password, admin.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: admin.id, role: admin.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({ ok: true, token });
  } catch (err) {
    console.error(err);
    res.status(400).json({ error: 'Invalid input or failed login' });
  }
});

// -------------------- Existing Routes --------------------
function parseWindow(q) {
  const to = q.to ? new Date(q.to) : new Date();
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - 90 * 24 * 60 * 60 * 1000); // default 90d
  return { from, to };
}

router.get('/stats', requireAuth, requireRole('LIBRARIAN'), async (req, res) => {
  const { from, to } = parseWindow(req.query);

  const [usersTotal, librarians, booksActive, booksDeleted, issuesCount, issueAgg] = await prisma.$transaction([
    prisma.user.count(),
    prisma.user.count({ where: { role: 'LIBRARIAN' } }),
    prisma.book.count({ where: { isDeleted: false } }),
    prisma.book.count({ where: { isDeleted: true } }),
    prisma.issue.count({ where: { issueDate: { gte: from, lte: to } } }),
    prisma.issue.aggregate({ _sum: { totalCents: true }, where: { issueDate: { gte: from, lte: to } } })
  ]);

  res.json({
    window: { from, to },
    users: { total: usersTotal, librarians },
    books: { active: booksActive, deleted: booksDeleted },
    issues: { count: issuesCount, revenueCents: issueAgg._sum.totalCents || 0, revenue: (issueAgg._sum.totalCents || 0) / 100 }
  });
});

const reportSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().positive().max(100).default(10),
  includeNever: z.coerce.boolean().default(false)
});

router.get('/reports/issued', requireAuth, requireRole('LIBRARIAN'), async (req, res) => {
  const { order, limit, includeNever } = reportSchema.parse(req.query);
  const { from, to } = parseWindow(req.query);

  const grouped = await prisma.issueItem.groupBy({
    by: ['bookId'],
    _sum: { qty: true },
    where: { issue: { issueDate: { gte: from, lte: to } } }
  });

  const ids = grouped.map(g => g.bookId);
  const books = await prisma.book.findMany({
    where: { id: { in: ids } },
    select: { id: true, title: true, author: true, ISBN: true, isDeleted: true, price: true }
  });
  const bookMap = new Map(books.map(b => [b.id, b]));

  let items = grouped
    .map(g => ({ bookId: g.bookId, totalQty: g._sum.qty || 0, ...bookMap.get(g.bookId) }))
    .filter(i => !!i.title)
    .sort((a, b) => order === 'desc' ? (b.totalQty - a.totalQty) : (a.totalQty - b.totalQty));

  if (includeNever) {
    const neverBooks = await prisma.book.findMany({
      where: { id: { notIn: ids }, isDeleted: false },
      select: { id: true, title: true, author: true, ISBN: true, isDeleted: true, price: true }
    });
    const zeros = neverBooks.map(b => ({ bookId: b.id, totalQty: 0, ...b }));
    items = [...items, ...zeros].sort((a, b) => order === 'desc' ? (b.totalQty - a.totalQty) : (a.totalQty - b.totalQty));
  }

  res.json({
    window: { from, to },
    order,
    items: items.slice(0, limit).map(i => ({
      bookId: i.bookId,
      title: i.title,
      author: i.author,
      ISBN: i.ISBN,
      isDeleted: i.isDeleted,
      priceCents: i.price,
      price: i.price / 100,
      totalQty: i.totalQty
    }))
  });
});

module.exports = router;
