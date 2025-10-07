
const express = require('express');
const prisma = require('../../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { z } = require('zod');
const multer = require('multer');
const sharp = require('sharp');
const { randomUUID } = require('crypto');
const { uploadToS3, deleteFromS3 } = require('../utils/s3');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// ---------- validation ----------
const createBookSchema = z.object({
  title: z.string().min(1),
  author: z.string().min(1),
  ISBN: z.string().min(4),
  priceCents: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  coverImageUrl: z.string().url().optional()
}).refine(d => d.priceCents !== undefined || d.price !== undefined, {
  message: 'Provide priceCents or price'
});

const updateBookSchema = z.object({
  title: z.string().min(1).optional(),
  author: z.string().min(1).optional(),
  ISBN: z.string().min(4).optional(),
  priceCents: z.number().int().nonnegative().optional(),
  price: z.number().nonnegative().optional(),
  coverImageUrl: z.string().url().optional()
}).refine(d => Object.keys(d).length > 0, {
  message: 'At least one field to update is required'
});

// ---------- helpers ----------
function toCents(input) {
  if (typeof input?.priceCents === 'number') return input.priceCents;
  if (typeof input?.price === 'number') return Math.round(input.price * 100);
  return undefined;
}
function presentBook(b) {
  return { ...b, price: b.price / 100 };
}
function uniqueErr(e, res) {
  if (e?.code === 'P2002') {
    return res.status(409).json({ error: 'Unique constraint failed (likely ISBN or email already exists)' });
  }
  throw e;
}

// ---------- public browsing ----------
router.get('/', async (req, res) => {
  const {
    q,
    author,
    sortBy = 'createdAt',
    order = 'desc',
    page = '1',
    pageSize = '10',
    includeDeleted = 'false'
  } = req.query;

  const isLibrarian = req.user?.role === 'LIBRARIAN';
  const showDeleted = includeDeleted === 'true' && isLibrarian;

  const where = {
    ...(showDeleted ? {} : { isDeleted: false }),
    AND: [
      q ? {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { author: { contains: q, mode: 'insensitive' } },
          { ISBN: { contains: q, mode: 'insensitive' } }
        ]
      } : {},
      author ? { author: { contains: author, mode: 'insensitive' } } : {}
    ]
  };

  const orderBy = {};
  orderBy[sortBy] = order.toLowerCase() === 'asc' ? 'asc' : 'desc';

  const p = Math.max(parseInt(page, 10) || 1, 1);
  const take = Math.min(Math.max(parseInt(pageSize, 10) || 10, 1), 100);
  const skip = (p - 1) * take;

  const [items, total] = await prisma.$transaction([
    prisma.book.findMany({
      where, orderBy, skip, take,
      select: { id: true, title: true, author: true, ISBN: true, price: true, coverImageUrl: true, isDeleted: true, createdAt: true }
    }),
    prisma.book.count({ where })
  ]);

  res.json({
    items: items.map(presentBook),
    page: p,
    pageSize: take,
    total,
    totalPages: Math.ceil(total / take)
  });
});

// ---------- librarian only: create book ----------
router.post('/', requireAuth, requireRole('LIBRARIAN'), async (req, res) => {
  try {
    const parsed = createBookSchema.parse(req.body);
    const price = toCents(parsed);

    const book = await prisma.book.create({
      data: {
        title: parsed.title,
        author: parsed.author,
        ISBN: parsed.ISBN,
        price,
        coverImageUrl: parsed.coverImageUrl
      }
    });

    res.json(presentBook(book));
  } catch (e) {
    uniqueErr(e, res);
  }
});

// ---------- upload book cover to S3 ----------
router.post('/:id/cover', requireAuth, requireRole('LIBRARIAN'), upload.single('cover'), async (req, res) => {
  try {
    const book = await prisma.book.findUnique({ where: { id: req.params.id } });
    if (!book) return res.status(404).json({ error: 'Book not found' });

    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const uuid = randomUUID();
    const mainKey = `covers/${req.params.id}-${uuid}.webp`;
    const thumbKey = `covers/thumbs/${req.params.id}-${uuid}.webp`;

    // Resize + convert
    const mainBuffer = await sharp(req.file.buffer)
      .rotate()
      .resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    const thumbBuffer = await sharp(req.file.buffer)
      .rotate()
      .resize({ width: 300, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();

    // Upload to S3
    const mainUrl = await uploadToS3(mainBuffer, mainKey, 'image/webp');
    const thumbUrl = await uploadToS3(thumbBuffer, thumbKey, 'image/webp');

    // Delete old cover if exists
    if (book.coverImageUrl) {
      const oldKey = book.coverImageUrl.split('.com/')[1];
      await deleteFromS3(oldKey);
    }

    const updated = await prisma.book.update({
      where: { id: book.id },
      data: { coverImageUrl: mainUrl }
    });

    return res.status(201).json({
      ok: true,
      book: presentBook(updated),
      coverImageUrl: mainUrl,
      thumbUrl
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to upload cover' });
  }
});

// ---------- delete cover ----------
router.delete('/:id/cover', requireAuth, requireRole('LIBRARIAN'), async (req, res) => {
  try {
    const book = await prisma.book.findUnique({ where: { id: req.params.id } });
    if (!book) return res.status(404).json({ error: 'Book not found' });

    if (book.coverImageUrl) {
      const key = book.coverImageUrl.split('.com/')[1];
      await deleteFromS3(key);
    }

    await prisma.book.update({
      where: { id: book.id },
      data: { coverImageUrl: null }
    });

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete cover' });
  }
});

module.exports = router;
