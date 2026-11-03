const path = require('path');
const Database = require('better-sqlite3');

//==============================================================================
// DB_PATH is resolved relative to where the server is started (services/core).
//==============================================================================
function getDbPath() {
  return path.resolve(process.cwd(), process.env.DB_PATH || '../data/rigradar.db');
}

//===================================================================
// Opens the catalogue read-only. Throws if the file does not exist.
//===================================================================
function openDb() {
  return new Database(getDbPath(), { readonly: true, fileMustExist: true });
}

module.exports = { getDbPath, openDb };