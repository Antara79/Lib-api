const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

// GET all books
const getBooks = async (req, res) => {
  try {
    const books = await prisma.book.findMany();
    res.json({
      items: books,
      page: 1,
      pageSize: books.length,
      total: books.length,
      totalPages: 1
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// POST a new book (librarian only)
const createBook = async (req, res) => {
  try {
    const { title, author, ISBN, price } = req.body;
    const book = await prisma.book.create({
      data: { title, author, ISBN, price: parseFloat(price) },
    });
    res.json(book);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = { getBooks, createBook };
