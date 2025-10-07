
const express = require('express');
const prisma = require('../../db'); // make sure this exports PrismaClient instance
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

// GET /api/issues/mine  (already working)
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const issues = await prisma.issue.findMany({
      where: { userId: req.user.id },
      include: { items: { include: { book: true } } },
      orderBy: { issueDate: 'desc' },
    });
    res.json(issues);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch issues' });
  }
});

// GET /api/issues/:id
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const issue = await prisma.issue.findUnique({
      where: { id: req.params.id },
      include: { items: { include: { book: true } } },
    });

    if (!issue) {
      return res.status(404).json({ error: 'Issue not found' });
    }

    // Only allow access if the user owns it or is a librarian
    if (issue.userId !== req.user.id && req.user.role !== 'LIBRARIAN') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    res.json(issue);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch issue' });
  }
});

// POST /api/issues/:id/return
router.post('/:id/return', requireAuth, async (req, res) => {
  try {
    const issue = await prisma.issue.findUnique({
      where: { id: req.params.id },
    });

    if (!issue) return res.status(404).json({ error: 'Issue not found' });

    // Only the user who borrowed or librarian can return
    if (issue.userId !== req.user.id && req.user.role !== 'LIBRARIAN') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Update closedAt if not already returned
    if (issue.closedAt) {
      return res.status(400).json({ error: 'Issue already returned' });
    }

    const updated = await prisma.issue.update({
      where: { id: req.params.id },
      data: { closedAt: new Date() },
      include: { items: { include: { book: true } } },
    });

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to return issue' });
  }
});

module.exports = router;
