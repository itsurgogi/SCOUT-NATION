-- Current-value-only Scout Nation database. No history tables are created.
CREATE TABLE IF NOT EXISTS games (
  universe_id TEXT PRIMARY KEY,
  root_place_id TEXT NOT NULL,
  name TEXT NOT NULL,
  creator_name TEXT,
  genre TEXT,
  player_count INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  favorites INTEGER NOT NULL DEFAULT 0,
  max_players INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_games_name_lower ON games(lower(name));
CREATE TABLE IF NOT EXISTS game_social_links (
  universe_id TEXT PRIMARY KEY,
  discord_url TEXT,
  status TEXT NOT NULL DEFAULT 'unverified',
  checked_at TEXT
);
CREATE TABLE IF NOT EXISTS game_name_grams (
  gram TEXT NOT NULL,
  universe_id TEXT NOT NULL,
  PRIMARY KEY (gram, universe_id)
);
