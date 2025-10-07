// test.js
const prisma = require('./db');

async function main() {
  // Create a sample user
  const user = await prisma.user.create({
    data: {
      email: 'john.doe@example.com',
      password: '$2b$10$VxVn3mZxj8U0m8EwIYc0ke1qI5dF7yS6Zk3fD1lVbV7QxK3p9H2T.', // bcrypt hashed password (example)
      role: 'CUSTOMER',
    },
  });

  // Create a sample book
  const book = await prisma.book.create({
    data: {
      title: 'Practical JavaScript',
      author: 'John Smith',
      ISBN: '978-1234567890',
      price: 1999, // ₹19.99
    },
  });

  console.log('Sample user created:', user);
  console.log('Sample book created:', book);
}

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
