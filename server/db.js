// RWA Sewa — tiny file-backed DB for the scaffold.
// Locally: server/data/db.json (seeded from seed.json).
// On Vercel/serverless the project filesystem is read-only, so we fall back to /tmp
// (data then resets on cold starts — acceptable for the demo; production = Supabase/Postgres,
// see docs/DATABASE.md). Swap this module later; routes only call loadDB()/saveDB().
const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const SEED_PATH = path.join(DATA_DIR, "seed.json");
const TMP_PATH = path.join("/tmp", "rwa-sewa-db.json");
let DB_PATH = path.join(DATA_DIR, "db.json");
let memoryDB = null;

function seedDB() {
  return JSON.parse(fs.readFileSync(SEED_PATH, "utf8"));
}

function loadDB() {
  if (memoryDB) return memoryDB;
  for (const p of [DB_PATH, TMP_PATH]) {
    try {
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf8"));
    } catch (e) { /* try next location / seed */ }
  }
  const seed = seedDB();
  saveDB(seed);
  return seed;
}

function saveDB(db) {
  memoryDB = db;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  } catch (e) {
    try { fs.writeFileSync(TMP_PATH, JSON.stringify(db, null, 2)); DB_PATH = TMP_PATH; }
    catch (e2) { /* in-memory only (memoryDB above) */ }
  }
}

function uid(prefix) {
  return prefix + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

module.exports = { loadDB, saveDB, uid };
