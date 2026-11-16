const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const Database = require('better-sqlite3');
const app = require('../src/app');
const { createTestDb, setDbPath } = require('./helpers/testDb');

//=============================================================================
// Products covering each case: several offers, mixed price statuses,
// missing details and image, and a product with no offers.
//=============================================================================
const catalogue = {
  products: [
    { productId: 'gpu_1', category: 'GPU', name: 'NVIDIA RTX 4070', architecture: 'Ada', specs: '12GB GDDR6X', imageUrl: 'http://img/gpu_1.png' },
    { productId: 'gpu_2', category: 'GPU', name: 'AMD Radeon RX 7800 XT', architecture: null, specs: null, imageUrl: '' },
    { productId: 'ram_1', category: 'RAM', name: 'Kingston Fury Beast 32GB', specs: 'DDR5', imageUrl: 'http://img/ram_1.png' },
    { productId: 'case_1', category: 'Case', name: 'Fractal North', specs: 'ATX', imageUrl: 'http://img/case_1.png' },
  ],
  offers: [
    { productId: 'gpu_1', storeName: 'Amazon DE', storeUrl: 'http://amazon/1', price: 649, priceStatus: 'research_only' },
    { productId: 'gpu_1', storeName: 'The IT Store', storeUrl: 'http://itstore/1', price: 599, priceStatus: 'live', dateCollected: '2026-11-03' },
    { productId: 'gpu_1', storeName: 'PC Foundry', storeUrl: 'http://pcf/1', price: 579, priceStatus: 'old', dateCollected: '2026-09-01' },
    { productId: 'gpu_2', storeName: 'PC Foundry', storeUrl: 'http://pcf/2', price: 529, priceStatus: 'old', dateCollected: '2026-09-01' },
    { productId: 'ram_1', storeName: 'PC Foundry', storeUrl: 'http://pcf/3', priceStatus: 'missing' },
    { productId: 'ram_1', storeName: 'Amazon DE', storeUrl: 'http://amazon/2', price: 99, priceStatus: 'live', dateCollected: '2026-11-04' },
  ],
};

describe('GET /api/products/:productId', () => {
  const originalDbPath = process.env.DB_PATH;
  let tmpDir;
  let dbPath;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-details-'));
    dbPath = path.join(tmpDir, 'catalogue.db');
    createTestDb(dbPath, catalogue);
  });

  afterAll(() => {
    setDbPath(originalDbPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    setDbPath(dbPath);
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  //===========================================================================
  // Known products
  //===========================================================================
  describe('known products', () => {
    test('returns the specifications, image, every offer with its source, and the cheapest live price', async () => {
      const res = await request(app).get('/api/products/gpu_1');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        productId: 'gpu_1',
        category: 'GPU',
        name: 'NVIDIA RTX 4070',
        architecture: 'Ada',
        specs: '12GB GDDR6X',
        imageUrl: 'http://img/gpu_1.png',
        cheapestLivePrice: 599,
        offers: [
          { id: 3, storeName: 'PC Foundry', storeUrl: 'http://pcf/1', price: 579, currency: 'EUR', priceStatus: 'old', dateCollected: '2026-09-01' },
          { id: 2, storeName: 'The IT Store', storeUrl: 'http://itstore/1', price: 599, currency: 'EUR', priceStatus: 'live', dateCollected: '2026-11-03' },
          { id: 1, storeName: 'Amazon DE', storeUrl: 'http://amazon/1', price: 649, currency: 'EUR', priceStatus: 'research_only', dateCollected: null },
        ],
      });
    });

    test('the cheapest live price ignores cheaper old or research-only prices', async () => {
      const res = await request(app).get('/api/products/gpu_1');

      expect(res.body.data.offers[0].price).toBe(579);
      expect(res.body.data.cheapestLivePrice).toBe(599);
    });

    test('offers with no price are listed last and labelled missing', async () => {
      const res = await request(app).get('/api/products/ram_1');

      expect(res.body.data.offers.map((offer) => offer.id)).toEqual([6, 5]);
      expect(res.body.data.offers[1].priceStatus).toBe('missing');
      expect(res.body.data.offers[1].price).toBeNull();
      expect(res.body.data.cheapestLivePrice).toBe(99);
    });

    test('missing details and image are returned as null, not guessed', async () => {
      const res = await request(app).get('/api/products/gpu_2');

      expect(res.status).toBe(200);
      expect(res.body.data.architecture).toBeNull();
      expect(res.body.data.specs).toBeNull();
      expect(res.body.data.imageUrl).toBeNull();
      expect(res.body.data.cheapestLivePrice).toBeNull();
    });

    test('a product with no offers returns an empty offer list', async () => {
      const res = await request(app).get('/api/products/case_1');

      expect(res.status).toBe(200);
      expect(res.body.data.offers).toEqual([]);
      expect(res.body.data.cheapestLivePrice).toBeNull();
    });
  });

  //===========================================================================
  // Unknown and invalid products
  //===========================================================================
  describe('unknown and invalid products', () => {
    test('an unknown product returns 404 PRODUCT_NOT_FOUND', async () => {
      const res = await request(app).get('/api/products/gpu_999');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
      expect(res.body.error.message).toContain('gpu_999');
    });

    test.each([
      ['bad%20id'],
      ['gpu_1%27%20OR%20%271%27%3D%271'],
      ['a'.repeat(51)],
      ['%3Cscript%3E'],
    ])('/api/products/%s returns 400 INVALID_PRODUCT_ID', async (id) => {
      const res = await request(app).get(`/api/products/${id}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PRODUCT_ID');
    });
  });

  //===========================================================================
  // Database errors
  //===========================================================================
  describe('database errors', () => {
    test('a missing database file returns 503 and exposes no raw error or path', async () => {
      const missingPath = path.join(tmpDir, 'does-not-exist.db');
      setDbPath(missingPath);

      const res = await request(app).get('/api/products/gpu_1');
      const body = JSON.stringify(res.body);

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(body).not.toContain(missingPath);
      expect(body).not.toMatch(/sqlite|ENOENT|stack|cannot open/i);
    });

    test('a database without the expected tables returns 503', async () => {
      const noTablePath = path.join(tmpDir, 'no-table.db');
      new Database(noTablePath).close();
      setDbPath(noTablePath);

      const res = await request(app).get('/api/products/gpu_1');

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(JSON.stringify(res.body)).not.toMatch(/sqlite|no such table/i);
    });
  });

  //===========================================================================
  // Real catalogue (skipped when services/data/rigradar.db is not there)
  //===========================================================================
  describe('real catalogue', () => {
    const realDb = path.resolve(__dirname, '../../data/rigradar.db');
    const maybe = fs.existsSync(realDb) ? test : test.skip;

    maybe('a known product from the checked-in database returns its details', async () => {
      setDbPath(realDb);

      const res = await request(app).get('/api/products/cpu_01');

      expect(res.status).toBe(200);
      expect(res.body.data.productId).toBe('cpu_01');
      expect(res.body.data.offers.length).toBeGreaterThan(0);
    });
  });
});
