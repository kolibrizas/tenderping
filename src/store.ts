import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { BadgeSnapshot, Coverage, Profile } from "./types.ts";

export type AppDb = DatabaseSync;

interface UserRow {
  id: string;
  phone: string | null;
  chat_id: string | null;
  status: string;
}

interface PrefRow {
  summary: string;
  keywords: string;
  cpv: string;
  naics: string;
  coverage: string;
  cadence: string;
  digest_hour: number;
  digest_tz: string;
  last_digest_on: string | null;
  watch_from: string | null;
}

export interface StoredUser {
  id: string;
  phone: string | null;
  chatId: string | null;
  status: string;
  profile: Profile | null;
  lastDigestOn: string | null;
  watchFrom: string | null;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function openDatabase(file: string): AppDb {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT,
      chat_id TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      summary TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]',
      cpv TEXT NOT NULL DEFAULT '[]',
      naics TEXT NOT NULL DEFAULT '[]',
      coverage TEXT NOT NULL DEFAULT '[]',
      cadence TEXT NOT NULL DEFAULT 'daily',
      digest_hour INTEGER NOT NULL DEFAULT 8,
      digest_tz TEXT NOT NULL DEFAULT 'UTC',
      last_digest_on TEXT,
      watch_from TEXT
    );
    CREATE TABLE IF NOT EXISTS turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      direction TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sent_alerts (
      user_id TEXT NOT NULL,
      tender_id TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (user_id, tender_id)
    );
    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      received_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS brain_badge (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      mode TEXT NOT NULL,
      label TEXT NOT NULL,
      model TEXT,
      latency_ms INTEGER,
      tokens_per_sec REAL,
      updated_at TEXT NOT NULL
    );
  `);
  return db;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function getUser(db: AppDb, id: string): StoredUser | null {
  const user = db.prepare("SELECT id, phone, chat_id, status FROM users WHERE id = ?").get(id) as UserRow | undefined;
  if (!user) return null;
  const pref = db.prepare(
    "SELECT summary, keywords, cpv, naics, coverage, cadence, digest_hour, digest_tz, last_digest_on, watch_from FROM preferences WHERE user_id = ?"
  ).get(id) as PrefRow | undefined;
  return {
    id: user.id,
    phone: user.phone,
    chatId: user.chat_id,
    status: user.status,
    lastDigestOn: pref?.last_digest_on ?? null,
    watchFrom: pref?.watch_from ?? null,
    profile: pref
      ? {
          summary: pref.summary,
          keywords: parseJson<string[]>(pref.keywords, []),
          cpv: parseJson<string[]>(pref.cpv, []),
          naics: parseJson<string[]>(pref.naics, []),
          coverage: parseJson<Coverage[]>(pref.coverage, []),
          cadence: pref.cadence === "instant" ? "instant" : "daily",
          digestHour: pref.digest_hour,
          digestTz: pref.digest_tz,
        }
      : null,
  };
}

export function ensureUser(db: AppDb, id: string, phone: string | null, digestTz: string): StoredUser {
  const existing = getUser(db, id);
  if (existing) return existing;
  const stamp = nowIso();
  db.prepare("INSERT INTO users (id, phone, chat_id, status, created_at, updated_at) VALUES (?, ?, NULL, 'need_profile', ?, ?)").run(
    id,
    phone,
    stamp,
    stamp
  );
  db.prepare(
    "INSERT INTO preferences (user_id, summary, keywords, cpv, naics, coverage, cadence, digest_hour, digest_tz) VALUES (?, '', '[]', '[]', '[]', '[]', 'daily', 8, ?)"
  ).run(id, digestTz);
  return getUser(db, id) as StoredUser;
}

export function setStatus(db: AppDb, id: string, status: string): void {
  db.prepare("UPDATE users SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), id);
}

export function setChat(db: AppDb, id: string, chatId: string | null): void {
  if (!chatId) return;
  db.prepare("UPDATE users SET chat_id = ?, updated_at = ? WHERE id = ?").run(chatId, nowIso(), id);
}

export function saveProfile(db: AppDb, id: string, profile: Profile, watchFrom: string | null): void {
  db.prepare(
    `UPDATE preferences
     SET summary = ?, keywords = ?, cpv = ?, naics = ?, coverage = ?, cadence = ?, digest_hour = ?, digest_tz = ?, watch_from = COALESCE(?, watch_from)
     WHERE user_id = ?`
  ).run(
    profile.summary,
    JSON.stringify(profile.keywords),
    JSON.stringify(profile.cpv),
    JSON.stringify(profile.naics),
    JSON.stringify(profile.coverage),
    profile.cadence,
    profile.digestHour,
    profile.digestTz,
    watchFrom,
    id
  );
}

export function setCadence(db: AppDb, id: string, cadence: "daily" | "instant", hour: number): void {
  db.prepare("UPDATE preferences SET cadence = ?, digest_hour = ? WHERE user_id = ?").run(cadence, hour, id);
}

export function addTurn(db: AppDb, userId: string, direction: "in" | "out", body: string): void {
  db.prepare("INSERT INTO turns (user_id, direction, body, created_at) VALUES (?, ?, ?, ?)").run(
    userId,
    direction,
    body.slice(0, 2000),
    nowIso()
  );
}

export interface PublicTurn {
  id: number;
  direction: string;
  text: string;
  at: string;
}

export function recentTurns(db: AppDb, limit = 5): PublicTurn[] {
  const rows = db
    .prepare("SELECT id, direction, body, created_at FROM turns ORDER BY id DESC LIMIT ?")
    .all(limit) as Array<{ id: number; direction: string; body: string; created_at: string }>;
  return rows
    .reverse()
    .map((row) => ({ id: Number(row.id), direction: row.direction, text: row.body, at: row.created_at }));
}

export function sentIds(db: AppDb, userId: string): string[] {
  const rows = db.prepare("SELECT tender_id FROM sent_alerts WHERE user_id = ?").all(userId) as Array<{ tender_id: string }>;
  return rows.map((row) => row.tender_id);
}

/** Tender ids most recently sent to the user, newest batch first, in the order they were sent. */
export function recentSentIds(db: AppDb, userId: string, limit: number): string[] {
  const latest = db.prepare("SELECT MAX(sent_at) AS at FROM sent_alerts WHERE user_id = ?").get(userId) as { at: string | null };
  if (!latest?.at) return [];
  const rows = db
    .prepare("SELECT tender_id FROM sent_alerts WHERE user_id = ? AND sent_at = ? ORDER BY rowid ASC LIMIT ?")
    .all(userId, latest.at, limit) as Array<{ tender_id: string }>;
  return rows.map((row) => row.tender_id);
}

let batchCounter = 0;

export function markSent(db: AppDb, userId: string, tenderIds: string[]): void {
  const stmt = db.prepare("INSERT OR IGNORE INTO sent_alerts (user_id, tender_id, sent_at) VALUES (?, ?, ?)");
  // One stamp per batch, with a counter so two batches in the same millisecond stay apart.
  batchCounter += 1;
  const stamp = `${nowIso()}#${String(batchCounter).padStart(8, "0")}`;
  for (const tenderId of tenderIds) stmt.run(userId, tenderId, stamp);
}

export function clearSent(db: AppDb, userId: string): void {
  db.prepare("DELETE FROM sent_alerts WHERE user_id = ?").run(userId);
}

export function rememberEvent(db: AppDb, eventId: string): boolean {
  const result = db.prepare("INSERT OR IGNORE INTO webhook_events (event_id, received_at) VALUES (?, ?)").run(eventId, nowIso());
  return Number(result.changes) === 1;
}

export function saveBadge(db: AppDb, badge: BadgeSnapshot): void {
  db.prepare(
    `INSERT INTO brain_badge (id, mode, label, model, latency_ms, tokens_per_sec, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       mode = excluded.mode,
       label = excluded.label,
       model = excluded.model,
       latency_ms = excluded.latency_ms,
       tokens_per_sec = excluded.tokens_per_sec,
       updated_at = excluded.updated_at`
  ).run(badge.mode, badge.label, badge.model, badge.latencyMs, badge.tokensPerSec, nowIso());
}

export function readBadge(db: AppDb): BadgeSnapshot {
  const row = db
    .prepare("SELECT mode, label, model, latency_ms, tokens_per_sec FROM brain_badge WHERE id = 1")
    .get() as
    | { mode: string; label: string; model: string | null; latency_ms: number | null; tokens_per_sec: number | null }
    | undefined;
  if (!row || row.mode !== "live") {
    return { mode: "offline", label: "offline fallback", model: null, latencyMs: null, tokensPerSec: null };
  }
  return {
    mode: "live",
    label: row.label,
    model: row.model,
    latencyMs: row.latency_ms,
    tokensPerSec: row.tokens_per_sec,
  };
}

export function listAlertUsers(db: AppDb, cadence: "daily" | "instant"): StoredUser[] {
  const rows = db
    .prepare(
      `SELECT u.id FROM users u
       JOIN preferences p ON p.user_id = u.id
       WHERE u.status = 'active' AND p.cadence = ? AND u.phone IS NOT NULL`
    )
    .all(cadence) as Array<{ id: string }>;
  return rows.map((row) => getUser(db, row.id)).filter((user): user is StoredUser => !!user);
}

export function markDigest(db: AppDb, userId: string, day: string, watchFrom: string): void {
  db.prepare("UPDATE preferences SET last_digest_on = ?, watch_from = ? WHERE user_id = ?").run(day, watchFrom, userId);
}

export function touchWatch(db: AppDb, userId: string, watchFrom: string): void {
  db.prepare("UPDATE preferences SET watch_from = ? WHERE user_id = ?").run(watchFrom, userId);
}
