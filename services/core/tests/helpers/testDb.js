const Database = require('better-sqlite3');

//=============================================================================
// Builds a test database with the same two tables as services/data/schema.sql.
// products: [{ productId, category, name, architecture, specs, imageUrl }]
// offers:   [{ productId, storeName, storeUrl, price, priceStatus, dateCollected }]
// specs:    [{ productId, specName, valueText, valueNumber }]
// Offers get offer_id 1, 2, 3... in the order given.
//=============================================================================
function createTestDb(filePath, { products = [], offers = [], specs = [] } = {}) {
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
        CREATE TABLE product_specs (
      product_id TEXT NOT NULL,
      spec_name TEXT NOT NULL,
      value_text TEXT,
      value_number REAL,
      unit TEXT,
      PRIMARY KEY (product_id, spec_name)
    );
  `);

  const addProduct = db.prepare(
    'INSERT INTO products (product_id, category, name, architecture, specs, image_url) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const addOffer = db.prepare(
    `INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
    const addSpec = db.prepare(
    'INSERT INTO product_specs (product_id, spec_name, value_text, value_number) VALUES (?, ?, ?, ?)'
  );

  db.transaction(() => {
    products.forEach((p) =>
      addProduct.run(p.productId, p.category, p.name, p.architecture ?? null, p.specs ?? null, p.imageUrl ?? null)
    );
    offers.forEach((o) =>
      addOffer.run(o.productId, o.storeName, o.storeUrl, o.price ?? null, o.priceStatus, o.dateCollected ?? null)
    );
    specs.forEach((s) => 
      addSpec.run(s.productId, s.specName, s.valueText ?? null, s.valueNumber ?? null)
    );
  })();

  db.close();
}

//=============================================================================
// Keeps DB_PATH clean: setting process.env.X = undefined stores "undefined".
//=============================================================================
function setDbPath(value) {
  if (value === undefined) {
    delete process.env.DB_PATH;
  } else {
    process.env.DB_PATH = value;
  }
}

module.exports = { createTestDb, setDbPath };
