-- Deneme surumunun hesapsiz tablolari kalkar.
DROP TABLE reminders;
DROP TABLE devices;

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  -- Her esitlemede artar; cihazlar "bundan sonrasini ver" diye sorar.
  seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY, -- oturum anahtarinin SHA-256 ozeti
  account_id TEXT NOT NULL,
  label TEXT NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions (account_id);

CREATE TABLE records (
  account_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL, -- JSON; silinen kayit 'null'
  updated_at INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
) WITHOUT ROWID;
CREATE INDEX records_seq ON records (account_id, seq);

CREATE TABLE devices (
  id TEXT PRIMARY KEY, -- sessions.id
  account_id TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
);
CREATE INDEX devices_account ON devices (account_id);

CREATE TABLE reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL
);
CREATE INDEX reminders_at ON reminders (at);
CREATE INDEX reminders_device ON reminders (device_id);

CREATE TABLE attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  resets_at INTEGER NOT NULL
);
