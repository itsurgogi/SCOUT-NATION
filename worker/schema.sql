-- Run this once against the Scout Nation D1 database.
CREATE TABLE IF NOT EXISTS games (
  universe_id TEXT PRIMARY KEY,
  root_place_id TEXT NOT NULL,
  name TEXT NOT NULL,
  creator_name TEXT,
  genre TEXT,
  last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  universe_id TEXT NOT NULL,
  captured_at TEXT NOT NULL,
  playing INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  favorites INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (universe_id) REFERENCES games(universe_id)
);
CREATE INDEX IF NOT EXISTS idx_snapshots_game_time ON snapshots(universe_id, captured_at);
CREATE INDEX IF NOT EXISTS idx_snapshots_time ON snapshots(captured_at);
CREATE TABLE IF NOT EXISTS monitor_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_at TEXT NOT NULL,
  games_seen INTEGER NOT NULL DEFAULT 0
);
