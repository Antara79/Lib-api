
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const savedRoutes = require('./src/routes/saved.routes');
const adminRoutes = require('./src/routes/admin.routes');
const authRoutes = require('./src/routes/auth.routes');
const bookRoutes = require('./src/routes/books.routes');
const cartRoutes = require('./src/routes/cart.routes');
const issueRoutes = require('./src/routes/issues.routes');

const app = express();
app.use(cors());
app.use(express.json());

// Health check routes
app.get('/', (_req, res) => res.status(200).send('OK'));
app.get('/health', (_req, res) => res.json({ ok: true }));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/books', bookRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/saved', savedRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/issues', issueRoutes);

// 404 fallback
app.use((req, res) => res.status(404).json({ error: `Not found: ${req.method} ${req.path}` }));

// Listen on EB-provided PORT (AL2023 default is 8080)
const PORT = Number(process.env.PORT || 8080);
const HOST = '0.0.0.0';
app.listen(PORT, HOST, () => console.log(`Server listening on ${HOST}:${PORT}`));
