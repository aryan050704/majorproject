const path = require('path');
const fs = require('fs');
let Database;
try { Database = require('better-sqlite3'); } catch (_) { Database = null; }

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'app.sqlite');

function getDb() {
  if (!Database) throw new Error('better-sqlite3 not installed. Run: npm i better-sqlite3');
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS optimizations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      mode TEXT,
      goal TEXT,
      tones TEXT,
      original_text TEXT,
      original_tokens INTEGER,
      chosen_source TEXT,
      optimized_text TEXT,
      optimized_tokens INTEGER,
      tokens_saved_pct REAL,
      time_ms INTEGER,
      llm_calls INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      optimization_id INTEGER NOT NULL,
      user_id INTEGER,
      rating INTEGER,
      accepted INTEGER,
      comment TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY(optimization_id) REFERENCES optimizations(id)
    );
  `);
}

module.exports = { getDb, DB_PATH };
