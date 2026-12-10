-- One-time migration: keep only each game's latest values and the latest Discord status.
-- The most recent snapshot is copied into games before all historical rows are deleted.

CREATE TABLE IF NOT EXISTS games (universe_id TEXT PRIMARY KEY,root_place_id TEXT NOT NULL,name TEXT NOT NULL,creator_name TEXT,genre TEXT,last_seen TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT,universe_id TEXT NOT NULL,captured_at TEXT NOT NULL,playing INTEGER NOT NULL DEFAULT 0,visits INTEGER NOT NULL DEFAULT 0,favorites INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS game_social_links (
  universe_id TEXT PRIMARY KEY,
  discord_url TEXT,
  status TEXT NOT NULL DEFAULT 'unverified',
  player_count INTEGER NOT NULL DEFAULT 0,
  visits INTEGER NOT NULL DEFAULT 0,
  favorites INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE games_current (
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

INSERT INTO games_current (
  universe_id, root_place_id, name, creator_name, genre,
  player_count, visits, favorites, max_players
)
SELECT
  g.universe_id,
  g.root_place_id,
  g.name,
  g.creator_name,
  g.genre,
  COALESCE((SELECT s.playing FROM snapshots s WHERE s.universe_id=g.universe_id ORDER BY s.captured_at DESC,s.id DESC LIMIT 1),0),
  COALESCE((SELECT s.visits FROM snapshots s WHERE s.universe_id=g.universe_id ORDER BY s.captured_at DESC,s.id DESC LIMIT 1),0),
  COALESCE((SELECT s.favorites FROM snapshots s WHERE s.universe_id=g.universe_id ORDER BY s.captured_at DESC,s.id DESC LIMIT 1),0),
  0
FROM games g;

CREATE TABLE game_social_links_current (
  universe_id TEXT PRIMARY KEY,
  discord_url TEXT,
  status TEXT NOT NULL DEFAULT 'unverified'
);

INSERT INTO game_social_links_current(universe_id,discord_url,status)
SELECT universe_id,discord_url,status
FROM game_social_links;

DROP TABLE IF EXISTS snapshots;
DROP TABLE IF EXISTS monitor_runs;
DROP TABLE IF EXISTS roblox_oauth_accounts;
DROP TABLE IF EXISTS scout_activity;
DROP TABLE IF EXISTS search_history;
DROP TABLE IF EXISTS recent_searches;
DROP TABLE IF EXISTS recently_viewed_games;
DROP TABLE IF EXISTS login_history;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS notification_history;
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS game_history;
DROP TABLE IF EXISTS deleted_games;
DROP TABLE IF EXISTS scout_accounts;
DROP TABLE IF EXISTS invitation_passes;
DROP TABLE games;
ALTER TABLE games_current RENAME TO games;

DROP TABLE game_social_links;
ALTER TABLE game_social_links_current RENAME TO game_social_links;

CREATE INDEX IF NOT EXISTS idx_games_name_lower ON games(lower(name));
CREATE TABLE IF NOT EXISTS game_name_grams (
  gram TEXT NOT NULL,
  universe_id TEXT NOT NULL,
  PRIMARY KEY (gram, universe_id)
);
DROP INDEX IF EXISTS idx_snapshots_game_time;
DROP INDEX IF EXISTS idx_snapshots_time;
