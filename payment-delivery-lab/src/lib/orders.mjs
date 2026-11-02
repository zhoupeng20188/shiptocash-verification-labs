import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// Separate connections use the same durable state, not an in-memory seen-set.
function connect(dir) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'orders.sqlite'));
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = FULL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        store TEXT NOT NULL, id TEXT NOT NULL, product TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('paid', 'revoked')),
        updated_at TEXT NOT NULL,
        PRIMARY KEY(store, id)
      );
      CREATE TABLE IF NOT EXISTS events (
        fingerprint TEXT PRIMARY KEY, store TEXT NOT NULL, order_id TEXT NOT NULL,
        event TEXT NOT NULL
      );
    `);
    return db;
  } catch (error) { db.close(); throw error; }
}

export function applyEvent(dir, order, fingerprint) {
  const db = connect(dir);
  try {
    db.exec('BEGIN IMMEDIATE');
    const apply = () => {
      if (db.prepare('SELECT 1 FROM events WHERE fingerprint=?').get(fingerprint)) return 'duplicate';
      const prior = db.prepare('SELECT * FROM orders WHERE store=? AND id=?').get(order.store, order.id);
      if (prior && prior.product !== order.product) throw new Error('Order identity conflict');
      let outcome;
      if (order.event === 'order_refunded') {
        // Store a tombstone even if the refund arrives before order_created.
        db.prepare(`INSERT INTO orders VALUES (?, ?, ?, 'revoked', ?)
          ON CONFLICT(store,id) DO UPDATE SET state='revoked', updated_at=MAX(updated_at,excluded.updated_at)`)
          .run(order.store, order.id, order.product, order.updatedAt);
        outcome = 'revoked';
      } else if (prior?.state === 'revoked') {
        outcome = 'ignored_revoked';
      } else if (prior && order.updatedAt <= prior.updated_at) {
        outcome = 'ignored_stale';
      } else {
        db.prepare(`INSERT INTO orders VALUES (?, ?, ?, 'paid', ?)
          ON CONFLICT(store,id) DO UPDATE SET updated_at=excluded.updated_at`)
          .run(order.store, order.id, order.product, order.updatedAt);
        outcome = prior ? 'updated' : 'granted';
      }
      db.prepare('INSERT INTO events VALUES (?, ?, ?, ?)')
        .run(fingerprint, order.store, order.id, order.event);
      return outcome;
    };
    try { const outcome = apply(); db.exec('COMMIT'); return outcome; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  } finally { db.close(); }
}

export function getOrder(dir, store, id) {
  const db = connect(dir);
  try { return db.prepare('SELECT * FROM orders WHERE store=? AND id=?').get(store, id); }
  finally { db.close(); }
}
