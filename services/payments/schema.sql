PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS plans (
  id       TEXT PRIMARY KEY,
  days     INTEGER NOT NULL,
  price    REAL    NOT NULL,
  currency TEXT    NOT NULL DEFAULT 'USD',
  active   INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS payments (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL,
  plan_id             TEXT NOT NULL REFERENCES plans(id),
  provider            TEXT NOT NULL,
  provider_payment_id TEXT,
  amount              REAL NOT NULL,
  currency            TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending',
  checkout_data       TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at             TEXT,
  UNIQUE (provider, provider_payment_id)
);

CREATE TABLE IF NOT EXISTS outbox (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type      TEXT NOT NULL,
  payload         TEXT NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL DEFAULT (datetime('now')),
  delivered_at    TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_outbox_pending
  ON outbox (delivered_at, next_attempt_at);

INSERT OR IGNORE INTO plans (id, days, price, currency)
VALUES ('premium_monthly', 30, 12.50, 'USD');
