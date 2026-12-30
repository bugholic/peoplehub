import * as SQLite from 'expo-sqlite';

/**
 * The phone's local database (`peoplehub.db`). Screens read and write here; only the sync engine in
 * `lib/sync/engine.ts` (and the punch drain in `lib/punch-drain.ts`) talk to the API.
 *
 * Tables (all scoped by an `owner` / employee+org key so another account on the same phone never sees them):
 * - `punch_outbox`      v1: attendance punches waiting to sync (see `punch-outbox.ts`).
 * - `resource_cache`    v2: last server response per GET path (`key`), what every screen renders from.
 * - `mutation_outbox`   v2: self-service writes waiting to sync, replayed in order with `Idempotency-Key = id`.
 * - `sync_meta`         v2: small key/value state, e.g. the signed-in identity for the background task.
 */

const SCHEMA_VERSION = 2;
export const DATABASE_NAME = 'peoplehub.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL');
  const current = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = current?.user_version ?? 0;
  if (version >= SCHEMA_VERSION) return;

  if (version < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS punch_outbox (
        client_id   TEXT PRIMARY KEY NOT NULL,
        employee_id TEXT NOT NULL,
        org_id      TEXT NOT NULL,
        action      TEXT NOT NULL CHECK (action IN ('check-in', 'check-out')),
        occurred_at TEXT NOT NULL,
        latitude    REAL,
        longitude   REAL,
        accuracy    REAL,
        status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'failed')),
        attempts    INTEGER NOT NULL DEFAULT 0,
        last_error  TEXT
      );
      CREATE INDEX IF NOT EXISTS punch_outbox_owner ON punch_outbox (employee_id, org_id, occurred_at);
    `);
    version = 1;
  }

  if (version < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS resource_cache (
        owner      TEXT NOT NULL,
        key        TEXT NOT NULL,
        data       TEXT NOT NULL,
        fetched_at INTEGER NOT NULL,
        read_at    INTEGER NOT NULL,
        PRIMARY KEY (owner, key)
      );
      CREATE INDEX IF NOT EXISTS resource_cache_read ON resource_cache (owner, read_at);

      CREATE TABLE IF NOT EXISTS mutation_outbox (
        id         TEXT PRIMARY KEY NOT NULL,
        owner      TEXT NOT NULL,
        kind       TEXT NOT NULL,
        payload    TEXT NOT NULL,
        status     TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'failed')),
        attempts   INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS mutation_outbox_owner ON mutation_outbox (owner, created_at);

      CREATE TABLE IF NOT EXISTS sync_meta (
        key   TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `);
    version = 2;
  }

  await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async (db) => {
      await migrate(db);
      return db;
    });
    // A failed open must not be cached forever.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}
