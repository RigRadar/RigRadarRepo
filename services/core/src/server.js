require('dotenv').config();

const app = require('./app');
const { getDbPath, openDb } = require('./db');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`RigRadar API listening on port ${PORT}`);

  // Startup check: confirm the configured database can be opened.
  // The server keeps running either way. The health route (T2) reports the status.
  try {
    const db = openDb();
    db.close();
    console.log(`Database OK: ${getDbPath()}`);
  } catch (err) {
    console.warn(`Database not available at ${getDbPath()}`);
  }
});