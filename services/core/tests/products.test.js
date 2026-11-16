const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const Database = require('better-sqlite3');
const app = require('../src/app');

//=============================================================================
// Test helpers
//=============================================================================

function setDbPath(value) {
  if (value === undefined) {
    delete process.env.DB_PATH;
  } else {
    process.env.DB_PATH = value;
  }
}

//=============================================================================
// Builds a database with the same two tables as services/data/schema.sql.
// 30 products. 45 offers: every product has one, products 1 to 15 have a second.
// Offer 1 is research_only, offer 2 has no price.
//=============================================================================
function createDb(filePath, withData) {
  const db = new Database(filePath);
  db.exec(`
    CREATE TABLE products (
      product_id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      architecture TEXT,
      specs TEXT,
      image_url TEXT
    );
    CREATE TABLE price_offers (
      offer_id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      store_link TEXT NOT NULL,
      price REAL,
      currency TEXT NOT NULL DEFAULT 'EUR',
      price_status TEXT NOT NULL CHECK(price_status IN ('live', 'old', 'research_only', 'missing')),
      date_collected TEXT,
      FOREIGN KEY (product_id) REFERENCES products(product_id)
    );
  `);

  if (withData) {
    const addProduct = db.prepare(
      'INSERT INTO products (product_id, category, name, architecture, specs, image_url) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const addOffer = db.prepare(
      `INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    for (let i = 1; i <= 30; i++) {
      addProduct.run(`P${i}`, 'CPU', `Test CPU ${i}`, 'Universal', `${i} cores`, `http://img/${i}.png`);
    }
    for (let i = 1; i <= 30; i++) {
      addOffer.run(`P${i}`, 'StoreA', `http://shop-a/${i}`, 100 + i, 'live', '2026-11-01');
    }
    for (let i = 1; i <= 15; i++) {
      addOffer.run(`P${i}`, 'StoreB', `http://shop-b/${i}`, 90 + i, 'live', '2026-11-01');
    }
    db.prepare("UPDATE price_offers SET price_status = 'research_only', date_collected = NULL WHERE offer_id = 1").run();
    db.prepare("UPDATE price_offers SET price_status = 'missing', price = NULL, date_collected = NULL WHERE offer_id = 2").run();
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
    createDb(dbWith45, true);
    createDb(emptyDb, false);
  });

  afterAll(() => {
    setDbPath(originalDbPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  //===========================================================================
  // Normal results
  //===========================================================================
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

    test('total counts listings (offers), not products', async () => {
      const res = await request(app).get('/api/products?pageSize=100');

      expect(res.body.total).toBe(45);
      expect(res.body.data).toHaveLength(45);
      const distinctProducts = new Set(res.body.data.map((p) => p.productId));
      expect(distinctProducts.size).toBe(30);
    });

    test('maps database fields to camelCase API fields', async () => {
      const res = await request(app).get('/api/products?page=3&pageSize=1');

      expect(res.body.data[0]).toEqual({
        id: 3,
        productId: 'P3',
        category: 'CPU',
        name: 'Test CPU 3',
        architecture: 'Universal',
        specs: '3 cores',
        storeName: 'StoreA',
        price: 103,
        priceStatus: 'live',
        dateCollected: '2026-11-01',
        avgRating: null,
        imageUrl: 'http://img/3.png',
        storeUrl: 'http://shop-a/3',
      });
    });

    test('keeps research-only and missing-price listings and labels them, never as live', async () => {
      const res = await request(app).get('/api/products?pageSize=2');

      expect(res.body.data[0].priceStatus).toBe('research_only');
      expect(res.body.data[0].dateCollected).toBeNull();
      expect(res.body.data[1].priceStatus).toBe('missing');
      expect(res.body.data[1].price).toBeNull();
    });

    test('the same product from two stores has two ids but one productId', async () => {
      const res = await request(app).get('/api/products?pageSize=100');
      const listingsForP5 = res.body.data.filter((p) => p.productId === 'P5');

      expect(listingsForP5).toHaveLength(2);
      expect(listingsForP5[0].id).not.toBe(listingsForP5[1].id);
      expect(listingsForP5.map((p) => p.storeName).sort()).toEqual(['StoreA', 'StoreB']);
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

  //===========================================================================
  // Empty result
  //===========================================================================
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

  //===========================================================================
  // Invalid page values
  //===========================================================================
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
      ['page=1;DROP TABLE products'],
    ])('%s returns 400 with a clear message', async (queryString) => {
      const res = await request(app).get(`/api/products?${queryString}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PAGINATION');
      expect(typeof res.body.error.message).toBe('string');
    });
  });

  //===========================================================================
  // Database errors
  //===========================================================================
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

    test('a database without the expected tables returns 503 and exposes no raw error', async () => {
      const noTablePath = path.join(tmpDir, 'no-table.db');
      new Database(noTablePath).close();
      setDbPath(noTablePath);

      const res = await request(app).get('/api/products');
      const body = JSON.stringify(res.body);

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(body).not.toMatch(/sqlite|no such table|price_offers/i);
    });
  });

  //===========================================================================
  // Real catalogue (skipped when services/data/rigradar.db is not there)
  //===========================================================================
  describe('real catalogue', () => {
    const realDb = path.resolve(__dirname, '../../data/rigradar.db');
    const maybe = fs.existsSync(realDb) ? test : test.skip;

    maybe('the checked-in database serves a valid first page', async () => {
      setDbPath(realDb);

      const res = await request(app).get('/api/products?pageSize=5');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(5);
      expect(res.body.total).toBeGreaterThan(0);
      expect(['live', 'old', 'research_only', 'missing']).toContain(res.body.data[0].priceStatus);
    });
  });
});
