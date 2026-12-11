// Opens the SQLite database, creates tables and seeds demo data on first launch.
import * as SQLite from 'expo-sqlite';
import { CONFIG } from '../config';
import { nowMin, todayStr } from '../utils/time';
import { bookingsTableSql, DROP_SQL, SCHEMA_SQL } from './schema';
import { seedDatabase } from './seed';

import { hashPassword, newSalt } from '../services/passwordHasher';
import { DEMO_PASSWORD, USERS } from './demoAccounts';

async function syncDemoUsers(database: SQLite.SQLiteDatabase): Promise<void> {
  for (const user of USERS) {
    const existing = await database.getFirstAsync<{ id: string }>(
      'SELECT id FROM users WHERE id = ?',
      user.id
    );

    if (!existing) continue;

    const salt = newSalt();
    const hash = await hashPassword(DEMO_PASSWORD, salt);

    await database.runAsync(
      `UPDATE users
       SET name = ?, email = ?, role = ?, password_hash = ?, salt = ?
       WHERE id = ?`,
      user.name,
      user.email,
      user.role,
      hash,
      salt,
      user.id
    );
  }
}

/**
 * Bump this whenever the schema changes, and add a migration below so existing
 * accounts and bookings are kept. Versions older than MIN_MIGRATABLE are re-seeded.
 * v1: first version · v2: passwords + team accounts · v3: check-in + no-show release
 */
const DB_VERSION = 3;
const MIN_MIGRATABLE = 2;

let db: SQLite.SQLiteDatabase | null = null;

/** Lazily opens the database so plain unit tests never touch native code. */
export function getDb(): SQLite.SQLiteDatabase {
  if (!db) db = SQLite.openDatabaseSync('roombook.db');
  return db;
}

/** Called once from the root layout before any screen renders. */
export async function initDatabase(): Promise<void> {
  // Open asynchronously first: in the browser, SQLite runs in a web worker that
  // must finish loading before any query. (On phones this is just as fast.)
  if (!db) db = await SQLite.openDatabaseAsync('roombook.db');
  const database = db;
  const row = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version < MIN_MIGRATABLE) {
    await resetDatabase();
    return;
  }
  if (version < 3) await migrateToV3(database);
  await database.execAsync(SCHEMA_SQL);
  await syncDemoUsers(database);
}

/**
 * v2 → v3: adds `checked_in_at` and the 'released' status. SQLite can't change a CHECK
 * constraint in place, so the bookings table is rebuilt and every row copied across.
 * Bookings whose check-in window had already closed are treated as attended
 * (check-in didn't exist yet), so they aren't suddenly released as no-shows.
 */
async function migrateToV3(database: SQLite.SQLiteDatabase): Promise<void> {
  const cols = 'id, room_id, user_id, date, start_min, end_min, purpose, attendees, status, created_at, cancelled_at';
  await database.execAsync('PRAGMA foreign_keys = OFF');
  try {
    await database.withTransactionAsync(async () => {
      await database.execAsync(bookingsTableSql('bookings_v3'));
      await database.runAsync(
        `INSERT INTO bookings_v3 (${cols}, checked_in_at)
         SELECT ${cols},
           CASE WHEN status = 'confirmed' AND (date < ? OR (date = ? AND start_min + ? <= ?)) THEN ? ELSE NULL END
         FROM bookings`,
        todayStr(), todayStr(), CONFIG.checkInGraceMin, nowMin(), new Date().toISOString(),
      );
      await database.execAsync('DROP TABLE bookings; ALTER TABLE bookings_v3 RENAME TO bookings;');
      await database.execAsync('PRAGMA user_version = 3');
    });
  } finally {
    await database.execAsync('PRAGMA foreign_keys = ON');
  }
}

/** Drops everything and re-seeds. Runs automatically when DB_VERSION goes up. */
export async function resetDatabase(): Promise<void> {
  const database = getDb();
  await database.execAsync(DROP_SQL);
  await database.execAsync(SCHEMA_SQL);
  await seedDatabase(database);
  await database.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
}
