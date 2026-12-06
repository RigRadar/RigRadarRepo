const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const Database = require('better-sqlite3');
const { createTestDb, setDbPath } = require('./helpers/testDb');

jest.mock('../../ai', () => ({ recommend: jest.fn() }));
const ai = require('../../ai');
const app = require('../src/app');

//=============================================================================
// Small catalogue for the fallback.
//   gpu_1 cheapest at 300 (two stores), gpu_2 at 450, gpu_3 at 900
//   cool_1 is a CPU Cooler, so "cpu cooler" must not match CPU
//=============================================================================
const catalogue = {
  products: [
    { productId: 'gpu_1', category: 'GPU', name: 'Budget GPU' },
    { productId: 'gpu_2', category: 'GPU', name: 'Mid GPU' },
    { productId: 'gpu_3', category: 'GPU', name: 'Top GPU' },
    { productId: 'cool_1', category: 'CPU Cooler', name: 'Tower Cooler' },
  ],
  offers: [
    { productId: 'gpu_1', storeName: 'StoreA', storeUrl: 'http://a/1', price: 320, priceStatus: 'old', dateCollected: '2026-11-05' },
    { productId: 'gpu_1', storeName: 'StoreB', storeUrl: 'http://b/1', price: 300, priceStatus: 'old', dateCollected: '2026-11-04' },
    { productId: 'gpu_2', storeName: 'StoreA', storeUrl: 'http://a/2', price: 450, priceStatus: 'research_only' },
    { productId: 'gpu_3', storeName: 'StoreA', storeUrl: 'http://a/3', price: 900, priceStatus: 'old', dateCollected: '2026-11-05' },
    { productId: 'cool_1', storeName: 'StoreA', storeUrl: 'http://a/4', price: 40, priceStatus: 'old', dateCollected: '2026-11-05' },
  ],
};

const aiMatch = {
  status: 'matched',
  code: null,
  message: null,
  criteria: { category: 'GPU', budget: { amount: 500, currency: 'EUR', inclusive: false }, requirements: [], preferences: [] },
  recommendations: [
    {
      productId: 'gpu_1',
      name: 'Budget GPU',
      category: 'GPU',
      score: 1,
      maxScore: 1,
      reasons: ['GPU product from the stored catalogue.'],
      assumptions: [],
      limitations: ['Preferred VRAM could not be checked.'],
      explanationTrace: { productId: 'gpu_1', offer: { offerId: 7 }, preferences: [] },
      specifications: { vramGb: 12 },
      offer: { sourceName: 'StoreB', storeUrl: 'http://b/1', price: 300, currency: 'EUR', priceStatus: 'live', dateCollected: '2026-11-29' },
    },
  ],
};

function post(body) {
  return request(app).post('/api/recommend').send(body);
}

describe('POST /api/recommend', () => {
  const originalDbPath = process.env.DB_PATH;
  const originalTimeout = process.env.RECOMMEND_TIMEOUT_MS;
  let tmpDir;
  let dbPath;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-recommend-'));
    dbPath = path.join(tmpDir, 'catalogue.db');
    createTestDb(dbPath, catalogue);
  });

  afterAll(() => {
    setDbPath(originalDbPath);
    if (originalTimeout === undefined) delete process.env.RECOMMEND_TIMEOUT_MS;
    else process.env.RECOMMEND_TIMEOUT_MS = originalTimeout;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    setDbPath(dbPath);
    ai.recommend.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  //===========================================================================
  // Checking the request
  //===========================================================================
  describe('checking the request', () => {
    test.each([
      [{}, 'INVALID_REQUEST'],
      [{ request: '   ' }, 'INVALID_REQUEST'],
      [{ request: 42 }, 'INVALID_REQUEST'],
      [{ request: 'a'.repeat(2001) }, 'INVALID_REQUEST'],
      [{ request: 'a gpu', category: 'Monitor' }, 'INVALID_CATEGORY'],
      [{ request: 'a gpu', budget: 0 }, 'INVALID_BUDGET'],
      [{ request: 'a gpu', budget: '400' }, 'INVALID_BUDGET'],
      [{ request: 'a gpu', budget: 100001 }, 'INVALID_BUDGET'],
    ])('%j returns 400 %s without calling the AI', async (body, code) => {
      const res = await post(body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe(code);
      expect(ai.recommend).not.toHaveBeenCalled();
    });
  });

  //===========================================================================
  // AI results
  //===========================================================================
  describe('AI results', () => {
    test('a match returns the AI recommendations in the flat shape', async () => {
      ai.recommend.mockResolvedValue(aiMatch);

      const res = await post({ request: 'A GPU under €500' });

      expect(res.status).toBe(200);
      expect(ai.recommend).toHaveBeenCalledWith('A GPU under €500', expect.objectContaining({ timeoutMs: expect.any(Number) }));
      expect(res.body.data).toEqual({
        source: 'ai',
        status: 'matched',
        message: null,
        criteria: aiMatch.criteria,
        recommendations: [
          {
            productId: 'gpu_1',
            name: 'Budget GPU',
            category: 'GPU',
            price: 300,
            currency: 'EUR',
            storeName: 'StoreB',
            storeUrl: 'http://b/1',
            priceStatus: 'live',
            dateCollected: '2026-11-29',
            score: 1,
            maxScore: 1,
            reasons: ['GPU product from the stored catalogue.'],
            assumptions: [],
            limitations: ['Preferred VRAM could not be checked.'],
            explanationTrace: aiMatch.recommendations[0].explanationTrace,
          },
        ],
      });
    });

    test('assumptions stay labelled and separate from factual reasons', async () => {
      const result = structuredClone(aiMatch);
      result.recommendations[0].assumptions = ['Example explicitly labelled assumption.'];
      ai.recommend.mockResolvedValue(result);
      const res = await post({ request: 'A GPU under €500' });
      expect(res.body.data.recommendations[0].assumptions).toEqual(['Example explicitly labelled assumption.']);
      expect(res.body.data.recommendations[0].reasons).toEqual(aiMatch.recommendations[0].reasons);
    });

    test('older AI results without explanation metadata still work', async () => {
      const result = structuredClone(aiMatch);
      delete result.recommendations[0].assumptions;
      delete result.recommendations[0].limitations;
      delete result.recommendations[0].explanationTrace;
      ai.recommend.mockResolvedValue(result);
      const res = await post({ request: 'A GPU under €500' });
      expect(res.body.data.recommendations[0]).toMatchObject({ assumptions: [], limitations: [], explanationTrace: null });
    });

    test('a clarification from the AI is passed on as it is', async () => {
      ai.recommend.mockResolvedValue({ status: 'clarification_required', code: 'missing_category', criteria: null, recommendations: [], message: 'Which part?' });

      const res = await post({ request: 'something fast' });

      expect(res.body.data).toMatchObject({ source: 'ai', status: 'clarification_required', message: 'Which part?', recommendations: [] });
    });

    test('a no-match from the AI is passed on as it is', async () => {
      ai.recommend.mockResolvedValue({ status: 'no_match', code: 'NO_MATCH', criteria: aiMatch.criteria, recommendations: [], message: 'No eligible products.' });

      const res = await post({ request: 'A GPU under €10' });

      expect(res.body.data).toMatchObject({ source: 'ai', status: 'no_match', recommendations: [] });
    });

    test('an AI error that is not a service failure returns 400', async () => {
      ai.recommend.mockResolvedValue({ status: 'error', code: 'INVALID_DATE', criteria: null, recommendations: [], message: 'Bad date.' });

      const res = await post({ request: 'A GPU' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_DATE');
    });
  });

  //===========================================================================
  // Fallback
  //===========================================================================
  describe('fallback', () => {
    test('the AI being unavailable falls back to the cheapest products under the budget', async () => {
      ai.recommend.mockResolvedValue({ status: 'error', code: 'MODEL_UNAVAILABLE', criteria: null, recommendations: [], message: 'Down.' });

      const res = await post({ request: 'I need a gaming GPU under €500' });
      const { data } = res.body;

      expect(res.status).toBe(200);
      expect(data).toMatchObject({ source: 'fallback', fallbackReason: 'AI_ERROR', status: 'matched', criteria: { category: 'GPU', budget: 500 } });
      expect(data.recommendations.map((r) => [r.productId, r.price, r.storeName])).toEqual([
        ['gpu_1', 300, 'StoreB'],
        ['gpu_2', 450, 'StoreA'],
      ]);
      expect(data.recommendations[0].reasons.join(' ')).toContain('within your €500.00 budget');
      expect(data.recommendations[1].priceStatus).toBe('research_only');
      expect(data.recommendations[0]).toMatchObject({
        assumptions: [],
        limitations: ['This price search checks category and budget only. Other requested specifications have not been checked.'],
        explanationTrace: null,
      });
    });

    test('the AI throwing falls back', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'a gpu' });

      expect(res.body.data).toMatchObject({ source: 'fallback', fallbackReason: 'AI_ERROR', status: 'matched' });
      expect(res.body.data.recommendations).toHaveLength(3);
    });

    test('the AI taking too long falls back with AI_TIMEOUT', async () => {
      process.env.RECOMMEND_TIMEOUT_MS = '50';
      ai.recommend.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(aiMatch), 500)));

      const res = await post({ request: 'a gpu' });
      delete process.env.RECOMMEND_TIMEOUT_MS;

      expect(res.body.data).toMatchObject({ source: 'fallback', fallbackReason: 'AI_TIMEOUT' });
    });

    test('no recently checked prices falls back using the AI criteria', async () => {
      ai.recommend.mockResolvedValue({
        status: 'no_match',
        code: 'NO_ELIGIBLE_OFFERS',
        criteria: { category: 'GPU', budget: { amount: 350, currency: 'EUR', inclusive: true } },
        recommendations: [],
        message: 'No recent prices.',
      });

      const res = await post({ request: 'graphics card for three hundred and fifty' });

      expect(res.body.data).toMatchObject({ source: 'fallback', fallbackReason: 'NO_RECENT_PRICES', criteria: { category: 'GPU', budget: 350 } });
      expect(res.body.data.recommendations.map((r) => r.productId)).toEqual(['gpu_1']);
    });

    test('category and budget in the body are used by the fallback', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'anything', category: 'GPU', budget: 1000 });

      expect(res.body.data.criteria).toEqual({ category: 'GPU', budget: 1000 });
      expect(res.body.data.recommendations).toHaveLength(3);
    });

    test('"cpu cooler" matches CPU Cooler, not CPU', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'a cheap cpu cooler' });

      expect(res.body.data.criteria.category).toBe('CPU Cooler');
      expect(res.body.data.recommendations.map((r) => r.productId)).toEqual(['cool_1']);
    });

    test('no category asks the user which part they want', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'something for my pc under 200 euro' });

      expect(res.body.data).toMatchObject({ source: 'fallback', status: 'clarification_required', criteria: { category: null, budget: 200 } });
    });

    test('two categories ask the user which part they want', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'a gpu and a power supply' });

      expect(res.body.data.status).toBe('clarification_required');
    });

    test('nothing under the budget returns no_match', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));

      const res = await post({ request: 'a GPU under €100' });

      expect(res.body.data).toMatchObject({ status: 'no_match', recommendations: [] });
      expect(res.body.data.message).toContain('€100.00');
    });
  });

  //===========================================================================
  // Database errors
  //===========================================================================
  describe('database errors', () => {
    test('the fallback failing to read the database returns 503 with no raw error', async () => {
      ai.recommend.mockRejectedValue(new Error('boom'));
      const noTablePath = path.join(tmpDir, 'no-table.db');
      new Database(noTablePath).close();
      setDbPath(noTablePath);

      const res = await post({ request: 'a gpu' });

      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
      expect(JSON.stringify(res.body)).not.toMatch(/sqlite|no such table/i);
    });
  });
});
