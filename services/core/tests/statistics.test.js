const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const Database = require('better-sqlite3');
const app = require('../src/app');
const { createTestDb, setDbPath } = require('./helpers/testDb');

//=============================================================================
// Small catalogue with known prices so every statistic has an exact answer.
//   cpu_1  AMD    two stores: 300 and 330 (gap 10%)
//   cpu_2  Intel  one store:  200
//   gpu_1  NVIDIA two stores: 500 and 750 (gap 50%)
//   gpu_2  AMD    one store:  400, plus a listing with no price
//   ram_1  no brand, one store: 100
//=============================================================================
const catalogue = {
  products: [
    { productId: 'cpu_1', category: 'CPU', name: 'AMD Ryzen 7 100%_Edition' },
    { productId: 'cpu_2', category: 'CPU', name: 'Intel Core i5' },
    { productId: 'gpu_1', category: 'GPU', name: 'NVIDIA RTX 4070' },
    { productId: 'gpu_2', category: 'GPU', name: 'AMD Radeon RX 7800' },
    { productId: 'ram_1', category: 'RAM', name: 'Kingston Fury 32GB' },
  ],
  offers: [
    { productId: 'cpu_1', storeName: 'StoreA', storeUrl: 'http://a/1', price: 300, priceStatus: 'old' },
    { productId: 'cpu_1', storeName: 'StoreB', storeUrl: 'http://b/1', price: 330, priceStatus: 'research_only' },
    { productId: 'cpu_2', storeName: 'StoreA', storeUrl: 'http://a/2', price: 200, priceStatus: 'old' },
    { productId: 'gpu_1', storeName: 'StoreA', storeUrl: 'http://a/3', price: 500, priceStatus: 'live' },
    { productId: 'gpu_1', storeName: 'StoreB', storeUrl: 'http://b/3', price: 750, priceStatus: 'old' },
    { productId: 'gpu_2', storeName: 'StoreA', storeUrl: 'http://a/4', price: 400, priceStatus: 'old' },
    { productId: 'gpu_2', storeName: 'StoreB', storeUrl: 'http://b/4', priceStatus: 'missing' },
    { productId: 'ram_1', storeName: 'StoreA', storeUrl: 'http://a/5', price: 100, priceStatus: 'old' },
  ],
  specs: [
    { productId: 'cpu_1', specName: 'brand', valueText: 'AMD' },
    { productId: 'cpu_2', specName: 'brand', valueText: 'Intel' },
    { productId: 'gpu_1', specName: 'gpu_brand', valueText: 'NVIDIA' },
    { productId: 'gpu_2', specName: 'gpu_brand', valueText: 'AMD' },
  ],
};

async function getStatistic(query) {
  const res = await request(app).get(`/api/statistics/${query}`);
  return { status: res.status, body: res.body, stat: res.body.data };
}

describe('Statistics API', () => {
  const originalDbPath = process.env.DB_PATH;
  let tmpDir;
  let dbPath;
  let emptyDbPath;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-stats-'));
    dbPath = path.join(tmpDir, 'catalogue.db');
    emptyDbPath = path.join(tmpDir, 'empty.db');
    createTestDb(dbPath, catalogue);
    createTestDb(emptyDbPath);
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
  // GET /api/statistics
  //===========================================================================
  describe('GET /api/statistics', () => {
    test('lists every statistic with its chart type and filters', async () => {
      const res = await request(app).get('/api/statistics');

      expect(res.status).toBe(200);
      expect(res.body.data.map((s) => s.id)).toEqual([
        'avg-price-by-category',
        'price-distribution',
        'brand-comparison',
        'store-gap-by-category',
        'store-gap-scatter',
      ]);
      expect(res.body.data[1]).toEqual({
        id: 'price-distribution',
        title: 'Price distribution',
        chartType: 'histogram',
        filters: ['category', 'search'],
      });
    });
  });

  //===========================================================================
  // Normal results
  //===========================================================================
  describe('normal results', () => {
    test('avg-price-by-category uses each product once at its cheapest price', async () => {
      const { status, stat } = await getStatistic('avg-price-by-category');

      expect(status).toBe(200);
      expect(stat).toMatchObject({ chartType: 'bar', xLabel: 'Category', unit: 'EUR', n: 5 });
      expect(stat.data).toEqual({ labels: ['GPU', 'CPU', 'RAM'], values: [450, 250, 100] });
    });

    test('price-distribution puts every product in a bin', async () => {
      const { stat } = await getStatistic('price-distribution');
      const total = stat.data.bins.reduce((sum, b) => sum + b.count, 0);

      expect(stat.chartType).toBe('histogram');
      expect(total).toBe(5);
      expect(stat.data.bins[0].from).toBeLessThanOrEqual(100);
    });

    test('price-distribution puts a far outlier in a last open-ended bin', async () => {
      const outlierPath = path.join(tmpDir, 'outlier.db');
      const products = [];
      const offers = [];
      for (let i = 1; i <= 40; i++) {
        products.push({ productId: `p${i}`, category: 'GPU', name: `GPU ${i}` });
        offers.push({ productId: `p${i}`, storeName: 'S', storeUrl: 'http://s', price: i === 40 ? 30000 : 100 + i * 10, priceStatus: 'old' });
      }
      createTestDb(outlierPath, { products, offers });
      setDbPath(outlierPath);

      const { stat } = await getStatistic('price-distribution');
      const last = stat.data.bins[stat.data.bins.length - 1];

      expect(last).toEqual({ from: expect.any(Number), to: null, count: 1 });
      expect(stat.data.bins.reduce((sum, b) => sum + b.count, 0)).toBe(40);
    });

    test('brand-comparison defaults to CPU and reads the brand spec', async () => {
      const { stat } = await getStatistic('brand-comparison');

      expect(stat.n).toBe(2);
      expect(stat.data).toEqual({ labels: ['AMD', 'Intel'], values: [300, 200] });
    });

    test('brand-comparison for GPU reads the gpu_brand spec, any case', async () => {
      const { stat } = await getStatistic('brand-comparison?category=gpu');

      expect(stat.data).toEqual({ labels: ['NVIDIA', 'AMD'], values: [500, 400] });
    });

    test('store-gap-by-category only counts products sold in 2 or more stores', async () => {
      const { stat } = await getStatistic('store-gap-by-category');

      expect(stat.n).toBe(2);
      expect(stat.unit).toBe('%');
      expect(stat.data).toEqual({ labels: ['GPU', 'CPU'], values: [50, 10] });
      expect(stat.summary).toContain('30%');
    });

    test('store-gap-scatter gives one point per multi-store product and the average overpay', async () => {
      const { stat } = await getStatistic('store-gap-scatter');

      expect(stat.chartType).toBe('scatter');
      expect(stat.data.points).toEqual([
        { x: 300, y: 330, productId: 'cpu_1', name: 'AMD Ryzen 7 100%_Edition' },
        { x: 500, y: 750, productId: 'gpu_1', name: 'NVIDIA RTX 4070' },
      ]);
      expect(stat.summary).toContain('15%');
    });
  });

  //===========================================================================
  // Filters
  //===========================================================================
  describe('filters', () => {
    test('category narrows the products, ignoring case', async () => {
      const { stat } = await getStatistic('store-gap-scatter?category=gpu');

      expect(stat.data.points.map((p) => p.productId)).toEqual(['gpu_1']);
    });

    test('search matches part of the name and treats % and _ as text', async () => {
      expect((await getStatistic('avg-price-by-category?search=amd')).stat.n).toBe(2);
      expect((await getStatistic('avg-price-by-category?search=100%25_')).stat.n).toBe(1);
    });

    test('a filter the statistic does not list is ignored', async () => {
      const { stat } = await getStatistic('avg-price-by-category?category=CPU');

      expect(stat.n).toBe(5);
    });

    test('empty filter values are ignored', async () => {
      const { stat } = await getStatistic('price-distribution?category=&search=%20');

      expect(stat.n).toBe(5);
    });
  });

  //===========================================================================
  // Empty results
  //===========================================================================
  describe('empty results', () => {
    test.each([
      ['avg-price-by-category', { labels: [], values: [] }],
      ['price-distribution', { bins: [] }],
      ['brand-comparison', { labels: [], values: [] }],
      ['store-gap-by-category', { labels: [], values: [] }],
      ['store-gap-scatter', { points: [] }],
    ])('%s on an empty catalogue returns 200 with no data', async (id, empty) => {
      setDbPath(emptyDbPath);

      const { status, stat } = await getStatistic(id);

      expect(status).toBe(200);
      expect(stat.n).toBe(0);
      expect(stat.summary).toBeNull();
      expect(stat.data).toEqual(empty);
    });

    test('a category with no products returns 200 with no data', async () => {
      const { status, stat } = await getStatistic('price-distribution?category=Monitor');

      expect(status).toBe(200);
      expect(stat.data.bins).toEqual([]);
    });
  });

  //===========================================================================
  // Unknown statistics and invalid filters
  //===========================================================================
  describe('unknown statistics and invalid filters', () => {
    test('an unknown statistic returns 404 UNKNOWN_STATISTIC', async () => {
      const { status, body } = await getStatistic('price-by-colour');

      expect(status).toBe(404);
      expect(body.error.code).toBe('UNKNOWN_STATISTIC');
      expect(body.error.message).toContain('price-by-colour');
    });

    test.each([
      ['price-distribution?category=CPU&category=GPU'],
      [`price-distribution?search=${'a'.repeat(101)}`],
      ['brand-comparison?category=RAM'],
    ])('%s returns 400 INVALID_FILTER', async (query) => {
      const { status, body } = await getStatistic(query);

      expect(status).toBe(400);
      expect(body.error.code).toBe('INVALID_FILTER');
    });
  });

  //===========================================================================
  // Database errors
  //===========================================================================
  describe('database errors', () => {
    test('a missing database file returns 503 and exposes no raw error or path', async () => {
      const missingPath = path.join(tmpDir, 'does-not-exist.db');
      setDbPath(missingPath);

      const { status, body } = await getStatistic('avg-price-by-category');

      expect(status).toBe(503);
      expect(body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(JSON.stringify(body)).not.toContain(missingPath);
      expect(JSON.stringify(body)).not.toMatch(/sqlite|ENOENT|stack|cannot open/i);
    });

    test('a database without the expected tables returns 503', async () => {
      const noTablePath = path.join(tmpDir, 'no-table.db');
      new Database(noTablePath).close();
      setDbPath(noTablePath);

      const { status, body } = await getStatistic('store-gap-scatter');

      expect(status).toBe(503);
      expect(JSON.stringify(body)).not.toMatch(/no such table/i);
    });
  });

  //===========================================================================
  // Real catalogue (skipped when services/data/rigradar.db is not there)
  //===========================================================================
  describe('real catalogue', () => {
    const realDb = path.resolve(__dirname, '../../data/rigradar.db');
    const maybe = fs.existsSync(realDb) ? test : test.skip;

    maybe('every statistic works on the checked-in database', async () => {
      setDbPath(realDb);
      const list = await request(app).get('/api/statistics');

      for (const { id } of list.body.data) {
        const { status, stat } = await getStatistic(id);
        expect(status).toBe(200);
        expect(stat.n).toBeGreaterThan(0);
      }
    });
  });
});