const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const { createTestDb, setDbPath } = require('./helpers/testDb');

//=============================================================================
// Small catalogue with known values so each filter has an exact expected result.
// Offer ids follow the order of the offers list (1 to 8).
//=============================================================================
const catalogue = {
  products: [
    { productId: 'cpu_1', category: 'CPU', name: 'AMD Ryzen 7 7800X3D', architecture: 'Ryzen', specs: 'AM5, 8-Core', imageUrl: 'http://img/cpu_1.png' },
    { productId: 'cpu_2', category: 'CPU', name: 'Intel Core i5-14600K', architecture: 'Intel', specs: 'LGA1700', imageUrl: 'http://img/cpu_2.png' },
    { productId: 'gpu_1', category: 'GPU', name: 'NVIDIA RTX 4070', specs: '12GB', imageUrl: '' },
    { productId: 'gpu_2', category: 'GPU', name: 'AMD Radeon RX 7800 XT', specs: '16GB', imageUrl: 'http://img/gpu_2.png' },
    { productId: 'ram_1', category: 'RAM', name: 'Kingston 100% Fury_Beast 32GB', specs: 'DDR5', imageUrl: 'http://img/ram_1.png' },
  ],
  offers: [
    { productId: 'cpu_1', storeName: 'Amazon DE', storeUrl: 'http://amazon/1', price: 389, priceStatus: 'live', dateCollected: '2026-11-01' },
    { productId: 'cpu_1', storeName: 'PC Foundry', storeUrl: 'http://pcf/1', price: 375, priceStatus: 'live', dateCollected: '2026-11-02' },
    { productId: 'cpu_2', storeName: 'Amazon DE', storeUrl: 'http://amazon/2', price: 299, priceStatus: 'live', dateCollected: '2026-11-01' },
    { productId: 'gpu_1', storeName: 'The IT Store', storeUrl: 'http://itstore/1', price: 599, priceStatus: 'live', dateCollected: '2026-11-03' },
    { productId: 'gpu_1', storeName: 'Amazon DE', storeUrl: 'http://amazon/3', price: 649, priceStatus: 'research_only' },
    { productId: 'gpu_2', storeName: 'PC Foundry', storeUrl: 'http://pcf/2', price: 529, priceStatus: 'old', dateCollected: '2026-09-01' },
    { productId: 'ram_1', storeName: 'PC Foundry', storeUrl: 'http://pcf/3', priceStatus: 'missing' },
    { productId: 'ram_1', storeName: 'Amazon DE', storeUrl: 'http://amazon/4', price: 99, priceStatus: 'live', dateCollected: '2026-11-04' },
  ],
};

async function getIds(query) {
  const res = await request(app).get(`/api/products?pageSize=100&${query}`);
  expect(res.status).toBe(200);
  return res.body.data.map((listing) => listing.id);
}

describe('GET /api/products with filters', () => {
  const originalDbPath = process.env.DB_PATH;
  let tmpDir;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-filters-'));
    const dbPath = path.join(tmpDir, 'catalogue.db');
    createTestDb(dbPath, catalogue);
    setDbPath(dbPath);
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
  // Single filters
  //===========================================================================
  describe('single filters', () => {
    test('category matches exactly, ignoring case', async () => {
      expect(await getIds('category=GPU')).toEqual([4, 5, 6]);
      expect(await getIds('category=gpu')).toEqual([4, 5, 6]);
    });

    test('search matches part of the product name, ignoring case', async () => {
      expect(await getIds('search=ryzen')).toEqual([1, 2]);
      expect(await getIds('search=7800')).toEqual([1, 2, 6]);
    });

    test('search treats % and _ as normal characters', async () => {
      expect(await getIds('search=100%25')).toEqual([7, 8]);
      expect(await getIds('search=_')).toEqual([7, 8]);
      expect(await getIds('search=%25')).toEqual([7, 8]);
    });

    test('store matches the store name exactly, ignoring case', async () => {
      expect(await getIds('store=Amazon%20DE')).toEqual([1, 3, 5, 8]);
      expect(await getIds('store=amazon%20de')).toEqual([1, 3, 5, 8]);
    });

    test('minPrice and maxPrice are inclusive and leave out listings with no price', async () => {
      expect(await getIds('minPrice=375&maxPrice=599')).toEqual([1, 2, 4, 6]);
      expect(await getIds('minPrice=0')).toEqual([1, 2, 3, 4, 5, 6, 8]);
      expect(await getIds('maxPrice=99.00')).toEqual([8]);
    });

    test('priceStatus returns only listings with that status', async () => {
      expect(await getIds('priceStatus=live')).toEqual([1, 2, 3, 4, 8]);
      expect(await getIds('priceStatus=research_only')).toEqual([5]);
      expect(await getIds('priceStatus=missing')).toEqual([7]);
    });

    test('empty filter values are ignored', async () => {
      expect(await getIds('category=&search=%20&minPrice=')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });

    test('unknown query parameters are ignored', async () => {
      expect(await getIds('colour=red')).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });
  });

  //===========================================================================
  // Combined filters, sorting and pagination
  //===========================================================================
  describe('combined filters, sorting and pagination', () => {
    test('filters combine with AND', async () => {
      expect(await getIds('category=CPU&store=Amazon%20DE&maxPrice=350')).toEqual([3]);
      expect(await getIds('category=GPU&priceStatus=live')).toEqual([4]);
    });

    test('sort=price_asc puts the cheapest first and listings with no price last', async () => {
      expect(await getIds('sort=price_asc')).toEqual([8, 3, 2, 1, 6, 4, 5, 7]);
    });

    test('sort=price_desc puts the most expensive first and listings with no price last', async () => {
      expect(await getIds('sort=price_desc')).toEqual([5, 4, 6, 1, 2, 3, 8, 7]);
    });

    test('sort=name orders by product name, then by listing id', async () => {
      expect(await getIds('sort=name')).toEqual([6, 1, 2, 3, 7, 8, 4, 5]);
    });

    test('total and totalPages count only the filtered listings', async () => {
      const res = await request(app).get('/api/products?category=CPU&pageSize=1&page=2');

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(3);
      expect(res.body.totalPages).toBe(3);
      expect(res.body.data.map((listing) => listing.id)).toEqual([2]);
    });

    test('no matches returns 200 with an empty list', async () => {
      const res = await request(app).get('/api/products?category=Monitor');

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.total).toBe(0);
      expect(res.body.totalPages).toBe(0);
    });

    test('SQL in a filter value is treated as text', async () => {
      const res = await request(app).get(`/api/products?category=${encodeURIComponent("CPU' OR '1'='1")}`);

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
    });

    test('listings include the image link (null when missing) and the source', async () => {
      const res = await request(app).get('/api/products?category=GPU&priceStatus=live');
      const [first] = res.body.data;

      expect(first.imageUrl).toBeNull();
      expect(first.storeName).toBe('The IT Store');
      expect(first.storeUrl).toBe('http://itstore/1');
      expect(first.currency).toBe('EUR');
    });
  });

  //===========================================================================
  // Invalid filter values
  //===========================================================================
  describe('invalid filter values', () => {
    test.each([
      ['minPrice=abc'],
      ['minPrice=-5'],
      ['maxPrice=1e5'],
      ['maxPrice=10.999'],
      ['minPrice=500&maxPrice=100'],
      ['priceStatus=cheap'],
      ['sort=random'],
      ['sort=price_asc&sort=name'],
      ['category=CPU&category=GPU'],
      [`search=${'a'.repeat(101)}`],
      [`store=${'b'.repeat(101)}`],
    ])('%s returns 400 INVALID_FILTER with a clear message', async (queryString) => {
      const res = await request(app).get(`/api/products?${queryString}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_FILTER');
      expect(typeof res.body.error.message).toBe('string');
      expect(res.body.error.message.length).toBeGreaterThan(0);
    });
  });
});
