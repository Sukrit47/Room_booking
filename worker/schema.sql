CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  floor TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  equipment TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
CREATE TRIGGER IF NOT EXISTS no_overlap_insert BEFORE INSERT ON bookings
WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.room_id=NEW.room_id AND b.date=NEW.date AND b.cancelled_at IS NULL AND b.start_min<NEW.end_min AND b.end_min>NEW.start_min)
BEGIN SELECT RAISE(ABORT, 'ROOM_TAKEN'); END;
CREATE TRIGGER IF NOT EXISTS no_overlap_update BEFORE UPDATE OF room_id,date,start_min,end_min ON bookings
WHEN EXISTS (SELECT 1 FROM bookings b WHERE b.id<>NEW.id AND b.room_id=NEW.room_id AND b.date=NEW.date AND b.cancelled_at IS NULL AND b.start_min<NEW.end_min AND b.end_min>NEW.start_min)
BEGIN SELECT RAISE(ABORT, 'ROOM_TAKEN'); END;
