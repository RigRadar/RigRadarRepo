const express = require('express');
const { openDb } = require('../db');

const router = express.Router();

//============================================================================
// GET /api/health
// Reports whether the API is running and whether the database can be opened.
//============================================================================
router.get('/health', (req, res) => {
  const result = {
    api: 'ok',
    database: 'ok',
    message: 'API and database are running.',
  };

  let db;
  try {
    db = openDb();
    db.prepare('SELECT 1').get();
  } catch (err) {
    // Full error stays in the server log only. It is never sent to the client.
    console.error('Health check: database unavailable:', err.message);
    result.database = 'unavailable';
    result.message = 'API is running, but the database could not be opened.';
    return res.status(503).json(result);
  } finally {
    if (db) db.close();
  }

  return res.status(200).json(result);
});

module.exports = router;