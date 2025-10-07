const prisma = require('../src/db');
const bcrypt = require('bcryptjs');

async function main() {
  const email = 'admin@example.com';
  const password = 'password123';

  // If it exists, exit quietly
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log('Admin already exists:', existing.email);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  // IMPORTANT: field is "password", role is "LIBRARIAN"
  const admin = await prisma.user.create({
    data: { email, password: passwordHash, role: 'LIBRARIAN' },
    select: { id: true, email: true, role: true }
  });

  console.log('Admin created:', admin);
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });