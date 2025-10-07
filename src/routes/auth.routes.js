const express = require('express');
const prisma = require('../../db');
const { hashPassword, verifyPassword } = require('../utils/hash');
const { signJwt } = require('../utils/jwt');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Register (always CUSTOMER)
router.post('/register', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { email, password: passwordHash }, // role defaults to CUSTOMER
      select: { id: true, email: true, role: true, createdAt: true }
    });

    const token = signJwt({ id: user.id, email: user.email, role: user.role });
    return res.status(201).json({ user, token });
  } catch (e) {
    console.error('register error', e);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'email and password required' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await verifyPassword(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const payload = { id: user.id, email: user.email, role: user.role };
    const token = signJwt(payload);
    return res.json({ user: payload, token });
  } catch {
    return res.status(500).json({ error: 'Login failed' });
  }
});

// Who am I
router.get('/me', requireAuth, async (req, res) => {
  const me = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, email: true, role: true, createdAt: true }
  });
  return res.json({ user: me });
});

// Example protected route (librarian-only)
router.get('/librarians-only', requireAuth, requireRole('LIBRARIAN'), (_req, res) => {
  res.json({ secret: 'Shhh. Librarians know where the dragons are.' });
});

module.exports = router;
