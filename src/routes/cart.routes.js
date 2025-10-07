const express = require('express');
const prisma = require('../../db');
const { requireAuth } = require('../middleware/auth');
const { z } = require('zod');

const router = express.Router();

// ---------- helpers ----------
async function ensureOpenCart(userId) {
  let cart = await prisma.cart.findFirst({ where: { userId, status: 'OPEN' } });
  if (!cart) cart = await prisma.cart.create({ data: { userId } });
  return cart;
}

function presentCart(cart) {
  const items = cart.items.map((ci) => ({
    bookId: ci.bookId,
    title: ci.book.title,
    author: ci.book.author,
    ISBN: ci.book.ISBN,
    coverImageUrl: ci.book.coverImageUrl,
    priceCents: ci.book.price,
    price: ci.book.price / 100,
    qty: ci.qty,
    lineTotalCents: ci.qty * ci.book.price,
    lineTotal: (ci.qty * ci.book.price) / 100
  }));
  const subtotalCents = items.reduce((s, i) => s + i.lineTotalCents, 0);
  return {
    id: cart.id,
    status: cart.status,
    items,
    subtotalCents,
    subtotal: subtotalCents / 100
  };
}

// ---------- view current cart ----------
router.get('/', requireAuth, async (req, res) => {
  const cart = await ensureOpenCart(req.user.id);
  const full = await prisma.cart.findUnique({
    where: { id: cart.id },
    include: { items: { include: { book: true } } }
  });
  return res.json(presentCart(full));
});

// ---------- add item (increments if exists) ----------
const addItemSchema = z.object({ bookId: z.string().min(1), qty: z.number().int().positive().default(1) });

router.post('/items', requireAuth, async (req, res) => {
  try {
    const { bookId, qty } = addItemSchema.parse(req.body);
    const cart = await ensureOpenCart(req.user.id);

    const book = await prisma.book.findUnique({ where: { id: bookId } });
    if (!book || book.isDeleted) return res.status(400).json({ error: 'Book not available' });

    await prisma.cartItem.upsert({
      where: { cartId_bookId: { cartId: cart.id, bookId } },
      create: { cartId: cart.id, bookId, qty },
      update: { qty: { increment: qty } }
    });

    const full = await prisma.cart.findUnique({
      where: { id: cart.id },
      include: { items: { include: { book: true } } }
    });
    return res.status(201).json(presentCart(full));
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors });
    throw e;
  }
});

// ---------- set quantity ----------
const setQtySchema = z.object({ qty: z.number().int() });

router.patch('/items/:bookId', requireAuth, async (req, res) => {
  try {
    const { qty } = setQtySchema.parse(req.body);
    const cart = await ensureOpenCart(req.user.id);
    const bookId = req.params.bookId;

    if (qty <= 0) {
      await prisma.cartItem.deleteMany({ where: { cartId: cart.id, bookId } });
    } else {
      await prisma.cartItem.upsert({
        where: { cartId_bookId: { cartId: cart.id, bookId } },
        create: { cartId: cart.id, bookId, qty },
        update: { qty }
      });
    }

    const full = await prisma.cart.findUnique({
      where: { id: cart.id },
      include: { items: { include: { book: true } } }
    });
    return res.json(presentCart(full));
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors });
    throw e;
  }
});

// ---------- remove item ----------
router.delete('/items/:bookId', requireAuth, async (req, res) => {
  const cart = await ensureOpenCart(req.user.id);
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id, bookId: req.params.bookId } });
  const full = await prisma.cart.findUnique({
    where: { id: cart.id },
    include: { items: { include: { book: true } } }
  });
  return res.json(presentCart(full));
});

// ---------- checkout ----------
const checkoutSchema = z.object({
  dueInDays: z.number().int().positive().max(60).optional()
});

router.post('/checkout', requireAuth, async (req, res) => {
  try {
    const { dueInDays = 14 } = checkoutSchema.parse(req.body || {});
    const cart = await ensureOpenCart(req.user.id);

    const full = await prisma.cart.findUnique({
      where: { id: cart.id },
      include: { items: { include: { book: true } } }
    });
    if (!full.items.length) return res.status(400).json({ error: 'Cart is empty' });

    const totalCents = full.items.reduce((sum, i) => sum + (i.qty * i.book.price), 0);
    const returnDate = new Date(Date.now() + dueInDays * 24 * 60 * 60 * 1000);

    const result = await prisma.$transaction(async (tx) => {
      const issue = await tx.issue.create({
        data: {
          userId: req.user.id,
          returnDate,
          totalCents,
          items: { create: full.items.map(i => ({ bookId: i.bookId, qty: i.qty, priceCentsAtIssue: i.book.price })) }
        },
        include: { items: true }
      });

      await tx.cart.update({ where: { id: cart.id }, data: { status: 'CHECKED_OUT' } });
      const newCart = await tx.cart.create({ data: { userId: req.user.id } });

      return { issue, newCartId: newCart.id };
    });

    return res.status(201).json({
      ok: true,
      issueId: result.issue.id,
      totalCents,
      total: totalCents / 100,
      returnDate,
      newCartId: result.newCartId
    });
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors });
    throw e;
  }
});

module.exports = router;
