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

describe('GET /api/health', () => {
  const originalDbPath = process.env.DB_PATH;
  let tmpDir;
  let validDbPath;

  beforeAll(() => {
    // Build a tiny throwaway SQLite file so the tests do not depend on the
    // real rigradar.db (which is gitignored and may not exist on other machines or in CI).
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-health-'));
    validDbPath = path.join(tmpDir, 'test.db');
    const db = new Database(validDbPath);
    db.exec('CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT)');
    db.close();
  });

  afterAll(() => {
    setDbPath(originalDbPath);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    // The route logs the real error server-side; keep test output clean.
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('returns 200 and reports api and database ok when the database opens', async () => {
    setDbPath(validDbPath);

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.api).toBe('ok');
    expect(res.body.database).toBe('ok');
    expect(typeof res.body.message).toBe('string');
  });

  test('returns 503 with a clear message when the database file is missing', async () => {
    const missingPath = path.join(tmpDir, 'does-not-exist.db');
    setDbPath(missingPath);

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.api).toBe('ok');
    expect(res.body.database).toBe('unavailable');
    expect(res.body.message).toMatch(/database could not be opened/i);
  });

  test('does not leak raw database errors or file paths in the response', async () => {
    const missingPath = path.join(tmpDir, 'does-not-exist.db');
    setDbPath(missingPath);

    const res = await request(app).get('/api/health');
    const body = JSON.stringify(res.body);

    expect(body).not.toContain(missingPath);
    expect(body).not.toMatch(/sqlite|ENOENT|stack|cannot open/i);
  });

  test('returns 503 when the file exists but is not a valid database', async () => {
    const badPath = path.join(tmpDir, 'not-a-database.db');
    fs.writeFileSync(badPath, 'this is definitely not a sqlite file');
    setDbPath(badPath);

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body.database).toBe('unavailable');
  });
});