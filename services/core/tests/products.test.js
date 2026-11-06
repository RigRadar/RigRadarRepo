const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const Database = require('better-sqlite3');
const app = require('../src/app');

// Setting process.env.X = undefined stores the string "undefined", so restore carefully.
function setDbPath(value) {
  if (value === undefined) {
    delete process.env.DB_PATH;
  } else {
    process.env.DB_PATH = value;
  }
}

// Same columns as the table built by services/data/import_catalogue.py
function createDb(filePath, rowCount) {
  const db = new Database(filePath);
  db.exec(`
    CREATE TABLE products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id VARCHAR(50) NOT NULL,
      category VARCHAR(50) NOT NULL,
      name VARCHAR(255) NOT NULL,
      architecture VARCHAR(50),
      specs TEXT,
      store_name VARCHAR(100) NOT NULL,
      price DECIMAL(10, 2) NOT NULL,
      avg_rating DECIMAL(2, 1),
      image_url TEXT,
      store_url TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  const insert = db.prepare(`
    INSERT INTO products
      (product_id, category, name, architecture, specs, store_name, price, avg_rating, image_url, store_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (let i = 1; i <= rowCount; i++) {
    insert.run(`P${i}`, 'CPU', `Test CPU ${i}`, 'Universal', `${i} cores`, 'TestStore', 100 + i, 4.5, `http://img/${i}.png`, `http://shop/${i}`);
  }
  db.close();
}

describe('GET /api/products', () => {
  const originalDbPath = process.env.DB_PATH;
  let tmpDir;
  let dbWith45;
  let emptyDb;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-products-'));
    dbWith45 = path.join(tmpDir, 'full.db');
    emptyDb = path.join(tmpDir, 'empty.db');
    createDb(dbWith45, 45);
    createDb(emptyDb, 0);
  });

  afterAll(() => {
    setDbPath(originalDbPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    // The route logs real errors server-side; keep test output clean.
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('normal results', () => {
    beforeEach(() => setDbPath(dbWith45));

    test('defaults to page 1 with 20 listings and returns the agreed page format', async () => {
      const res = await request(app).get('/api/products');

      expect(res.status).toBe(200);
      expect(res.body.page).toBe(1);
      expect(res.body.pageSize).toBe(20);
      expect(res.body.total).toBe(45);
      expect(res.body.totalPages).toBe(3);
      expect(res.body.data).toHaveLength(20);
    });

    test('maps database fields to camelCase API fields', async () => {
      const res = await request(app).get('/api/products?pageSize=1');

      expect(res.body.data[0]).toEqual({
        id: 1,
        productId: 'P1',
        category: 'CPU',
        name: 'Test CPU 1',
        architecture: 'Universal',
        specs: '1 cores',
        storeName: 'TestStore',
        price: 101,
        avgRating: 4.5,
        imageUrl: 'http://img/1.png',
        storeUrl: 'http://shop/1',
      });
    });

    test('returns the requested page in a stable order', async () => {
      const res = await request(app).get('/api/products?page=2&pageSize=10');

      expect(res.status).toBe(200);
      expect(res.body.data.map((p) => p.id)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    });

    test('last page can be shorter than pageSize', async () => {
      const res = await request(app).get('/api/products?page=3&pageSize=20');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(5);
    });

    test('a page past the end returns an empty list, not an error', async () => {
      const res = await request(app).get('/api/products?page=99');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.total).toBe(45);
    });
  });

  describe('empty result', () => {
    test('an empty catalogue returns 200 with no listings', async () => {
      setDbPath(emptyDb);

      const res = await request(app).get('/api/products');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.total).toBe(0);
      expect(res.body.totalPages).toBe(0);
    });
  });

  describe('invalid page values', () => {
    beforeEach(() => setDbPath(dbWith45));

    test.each([
      ['page=0'],
      ['page=-1'],
      ['page=abc'],
      ['page=1.5'],
      ['page='],
      ['page=1&page=2'],
      ['pageSize=0'],
      ['pageSize=101'],
      ['pageSize=abc'],
      ['pageSize=-5'],
      ["page=1;DROP TABLE products"],
    ])('%s returns 400 with a clear message', async (queryString) => {
      const res = await request(app).get(`/api/products?${queryString}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PAGINATION');
      expect(typeof res.body.error.message).toBe('string');
    });
  });

  describe('database errors', () => {
    test('a missing database file returns 503 and exposes no raw error or path', async () => {
      const missingPath = path.join(tmpDir, 'does-not-exist.db');
      setDbPath(missingPath);

      const res = await request(app).get('/api/products');
      const body = JSON.stringify(res.body);

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(body).not.toContain(missingPath);
      expect(body).not.toMatch(/sqlite|ENOENT|stack|cannot open|no such table/i);
    });

    test('a database without a products table returns 503 and exposes no raw error', async () => {
      const noTablePath = path.join(tmpDir, 'no-table.db');
      new Database(noTablePath).close();
      setDbPath(noTablePath);

      const res = await request(app).get('/api/products');
      const body = JSON.stringify(res.body);

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(body).not.toMatch(/sqlite|no such table/i);
    });
  });
});