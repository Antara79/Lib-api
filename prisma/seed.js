const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const prisma = new PrismaClient();

const users = [
  { email: 'librarian@example.com', role: 'LIBRARIAN' },
  { email: 'alice@example.com', role: 'CUSTOMER' },
  { email: 'bob@example.com', role: 'CUSTOMER' }
];

const books = [
  ['Clean Code', 'Robert C. Martin', '9780132350884', 2999],
  ['The Pragmatic Programmer', 'Andrew Hunt', '9780201616224', 3499],
  ['Refactoring', 'Martin Fowler', '9780201485677', 3799],
  ['Design Patterns', 'Erich Gamma', '9780201633610', 4199],
  ['JavaScript: The Good Parts', 'Douglas Crockford', '9780596517748', 1999],
  ['You Don’t Know JS', 'Kyle Simpson', '9781491904244', 2499],
  ['Eloquent JavaScript', 'Marijn Haverbeke', '9781593279509', 2199],
  ['Introduction to Algorithms', 'Cormen', '9780262033848', 5999]
];

async function main() {
  console.log('Clearing existing data...');
  await prisma.issueItem.deleteMany();
  await prisma.issue.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.savedItem.deleteMany();
  await prisma.book.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash('password123', 12);

  console.log('Creating users...');
  const [lib, alice, bob] = await Promise.all(
    users.map(u => prisma.user.create({
      data: { email: u.email, password: passwordHash, role: u.role }
    }))
  );

  console.log('Creating books...');
  const bookRows = await Promise.all(
    books.map(([title, author, ISBN, price]) =>
      prisma.book.create({ data: { title, author, ISBN, price } })
    )
  );

  function pick(n, arr) {
    const copy = [...arr];
    const out = [];
    for (let i = 0; i < n && copy.length; i++) {
      const idx = Math.floor(Math.random() * copy.length);
      out.push(copy.splice(idx, 1)[0]);
    }
    return out;
  }

  console.log('Creating sample issues...');
  const now = Date.now();

  async function makeIssue(userId, daysOffset, closed = false) {
    const chosen = pick(3, bookRows); 
    const items = chosen.map(b => ({
      bookId: b.id,
      qty: 1 + Math.floor(Math.random() * 2),
      priceCentsAtIssue: b.price
    }));
    const total = items.reduce((s, it) => s + it.qty * it.priceCentsAtIssue, 0);
    const issueDate = new Date(now - Math.abs(daysOffset) * 24 * 60 * 60 * 1000);
    const returnDate = new Date(issueDate.getTime() + 14 * 24 * 60 * 60 * 1000);
    const closedAt = closed ? new Date(issueDate.getTime() + 7 * 24 * 60 * 60 * 1000) : null;

    return prisma.issue.create({
      data: {
        userId,
        issueDate,
        returnDate,
        totalCents: total,
        closedAt,
        items: { create: items }
      }
    });
  }

  await Promise.all([
    makeIssue(alice.id, 3, false),
    makeIssue(alice.id, 25, true),
    makeIssue(bob.id, 40, true),
    makeIssue(bob.id, 1, false)
  ]);

  console.log('Seed complete.');
  console.log('Login users:');
  console.log('- librarian@example.com / password123');
  console.log('- alice@example.com     / password123');
  console.log('- bob@example.com       / password123');
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
