import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import { hashPassword } from './password.js';

if (config.dbPath !== ':memory:') fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    floor TEXT NOT NULL,
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    equipment TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY,
    room_id INTEGER NOT NULL REFERENCES rooms(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    attendees INTEGER NOT NULL,
    date TEXT NOT NULL,
    start_min INTEGER NOT NULL,
    end_min INTEGER NOT NULL CHECK (end_min > start_min),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    cancelled_at TEXT
  );
  CREATE INDEX IF NOT EXISTS bookings_room_day ON bookings (room_id, date) WHERE cancelled_at IS NULL;
  CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id, date);

  -- กันจองซ้อนที่ระดับฐานข้อมูล ต่อให้มีหลาย process ก็ไม่หลุด
  CREATE TRIGGER IF NOT EXISTS no_overlap_insert BEFORE INSERT ON bookings
  WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.room_id = NEW.room_id AND b.date = NEW.date
    AND b.cancelled_at IS NULL AND b.start_min < NEW.end_min AND b.end_min > NEW.start_min)
  BEGIN SELECT RAISE(ABORT, 'ROOM_TAKEN'); END;

  CREATE TRIGGER IF NOT EXISTS no_overlap_update BEFORE UPDATE OF room_id, date, start_min, end_min ON bookings
  WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.id <> NEW.id AND b.room_id = NEW.room_id AND b.date = NEW.date
    AND b.cancelled_at IS NULL AND b.start_min < NEW.end_min AND b.end_min > NEW.start_min)
  BEGIN SELECT RAISE(ABORT, 'ROOM_TAKEN'); END;
`);

/** สร้างแอดมินคนแรกและห้องตัวอย่างเมื่อฐานข้อมูลยังว่าง */
export async function seed() {
  if (!db.prepare('SELECT 1 FROM users').get()) {
    const generated = !config.adminPassword;
    const password = config.adminPassword || crypto.randomBytes(9).toString('base64url');
    db.prepare("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'admin')")
      .run('ผู้ดูแลระบบ', config.adminEmail, await hashPassword(password));
    console.log(`\nสร้างบัญชีแอดมินแล้ว\n  อีเมล:    ${config.adminEmail}`);
    console.log(generated ? `  รหัสผ่าน: ${password}  (แสดงครั้งเดียว จดไว้แล้วเปลี่ยนหลังเข้าสู่ระบบ)\n`
      : '  รหัสผ่าน: ตามที่ตั้งใน ADMIN_PASSWORD\n');
  }
  if (!db.prepare('SELECT 1 FROM rooms').get()) {
    const add = db.prepare('INSERT INTO rooms (name, type, floor, capacity, equipment) VALUES (?, ?, ?, ?, ?)');
    for (const [name, type, floor, cap, eq] of [
      ['ห้อง 201', 'ห้องทำงานเดี่ยว', '2', 1, []],
      ['ห้อง 202', 'ห้องทำงานเดี่ยว', '2', 2, ['ไวท์บอร์ด']],
      ['ห้อง 301', 'ห้องทำงานทีม', '3', 6, ['จอทีวี', 'ไวท์บอร์ด']],
      ['ห้อง 302', 'ห้องทำงานทีม', '3', 8, ['จอทีวี', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์']],
      ['ห้อง 401', 'ห้องประชุม', '4', 12, ['โปรเจกเตอร์', 'กล้องประชุมออนไลน์']],
      ['ห้อง 402', 'ห้องประชุม', '4', 20, ['โปรเจกเตอร์', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์', 'ไมโครโฟน']],
    ]) add.run(name, type, floor, cap, JSON.stringify(eq));
  }
}
