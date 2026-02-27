import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH =
  process.env.DB_PATH || path.join(__dirname, "..", "data", "contacts.db");

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    throw new Error("Database not initialized. Call initDb() first.");
  }
  return db;
}

export async function initDb(): Promise<void> {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS Contact (
      id          INTEGER  PRIMARY KEY AUTOINCREMENT,
      phoneNumber TEXT,
      email       TEXT,
      linkedId    INTEGER  REFERENCES Contact(id) ON DELETE SET NULL,
      linkPrecedence TEXT NOT NULL CHECK(linkPrecedence IN ('primary', 'secondary')),
      createdAt   DATETIME NOT NULL DEFAULT (datetime('now')),
      updatedAt   DATETIME NOT NULL DEFAULT (datetime('now')),
      deletedAt   DATETIME
    );

    CREATE INDEX IF NOT EXISTS idx_contact_email       ON Contact(email)       WHERE email IS NOT NULL AND deletedAt IS NULL;
    CREATE INDEX IF NOT EXISTS idx_contact_phone       ON Contact(phoneNumber) WHERE phoneNumber IS NOT NULL AND deletedAt IS NULL;
    CREATE INDEX IF NOT EXISTS idx_contact_linkedId    ON Contact(linkedId)    WHERE linkedId IS NOT NULL;
  `);

  console.log(`📦 Database initialized at ${DB_PATH}`);
}

/** Return a raw better-sqlite3 Database for testing with an in-memory DB */
export function createInMemoryDb(): Database.Database {
  const memDb = new Database(":memory:");
  memDb.pragma("foreign_keys = ON");
  memDb.exec(`
    CREATE TABLE IF NOT EXISTS Contact (
      id          INTEGER  PRIMARY KEY AUTOINCREMENT,
      phoneNumber TEXT,
      email       TEXT,
      linkedId    INTEGER  REFERENCES Contact(id) ON DELETE SET NULL,
      linkPrecedence TEXT NOT NULL CHECK(linkPrecedence IN ('primary', 'secondary')),
      createdAt   DATETIME NOT NULL DEFAULT (datetime('now')),
      updatedAt   DATETIME NOT NULL DEFAULT (datetime('now')),
      deletedAt   DATETIME
    );
  `);
  return memDb;
}

export { db };
