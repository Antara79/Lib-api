const express = require('express');
const prisma = require('../../db');
const { requireAuth } = require('../middleware/auth');
const { z } = require('zod');

const router = express.Router();

const addSchema = z.object({ bookId: z.string().min(1) });

function presentSaved(si) {
  const b = si.book;
  return {
    bookId: si.bookId,
    savedAt: si.createdAt,
    title: b.title,
    author: b.author,
    ISBN: b.ISBN,
    coverImageUrl: b.coverImageUrl,
    isDeleted: b.isDeleted,
    priceCents: b.price,
    price: b.price / 100
  };
}

router.get('/', requireAuth, async (req, res) => {
  const items = await prisma.savedItem.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    include: { book: true }
  });
  res.json({ items: items.map(presentSaved) });
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const { bookId } = addSchema.parse(req.body || {});
    const book = await prisma.book.findUnique({ where: { id: bookId } });
    if (!book || book.isDeleted) return res.status(400).json({ error: 'Book not available' });

    const item = await prisma.savedItem.upsert({
      where: { userId_bookId: { userId: req.user.id, bookId } },
      create: { userId: req.user.id, bookId },
      update: {}
    });
    const withBook = await prisma.savedItem.findUnique({
      where: { id: item.id },
      include: { book: true }
    });
    res.status(201).json({ saved: presentSaved(withBook) });
  } catch (e) {
    if (e.name === 'ZodError') return res.status(400).json({ error: e.errors });
    throw e;
  }
});

router.delete('/:bookId', requireAuth, async (req, res) => {
  await prisma.savedItem.deleteMany({ where: { userId: req.user.id, bookId: req.params.bookId } });
  res.json({ ok: true });
});

router.post('/:bookId/toggle', requireAuth, async (req, res) => {
  const bookId = req.params.bookId;
  const existing = await prisma.savedItem.findFirst({ where: { userId: req.user.id, bookId } });
  if (existing) {
    await prisma.savedItem.delete({ where: { id: existing.id } });
    return res.json({ ok: true, removed: true });
  }

  const book = await prisma.book.findUnique({ where: { id: bookId } });
  if (!book || book.isDeleted) return res.status(400).json({ error: 'Book not available' });

  const created = await prisma.savedItem.create({ data: { userId: req.user.id, bookId } });
  const withBook = await prisma.savedItem.findUnique({ where: { id: created.id }, include: { book: true } });
  return res.status(201).json({ ok: true, saved: presentSaved(withBook) });
});

module.exports = router;
