-- Finding other players, and linking a Chess.com account.
ALTER TABLE users ADD COLUMN listed_at INTEGER;  -- when they last chose to be listed
CREATE INDEX users_listed ON users(listed_at) WHERE listed = 1;
CREATE TABLE chess (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name    TEXT NOT NULL COLLATE NOCASE,        -- as Chess.com writes it
  player  INTEGER NOT NULL,                    -- Chess.com's own number for the player, which outlives a change of name
  code    TEXT,                                -- what they put in their Location to show it's theirs; empty once linked
  begun   INTEGER NOT NULL,
  linked  INTEGER NOT NULL DEFAULT 0,
  rating  INTEGER,
  pace    TEXT,                                -- which rating it is: rapid, blitz, bullet or daily
  checked INTEGER
);
CREATE UNIQUE INDEX chess_player ON chess(player) WHERE linked = 1;
CREATE TABLE reports (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- who reported it
  about   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,  -- whose username it was
  name    TEXT NOT NULL COLLATE NOCASE,        -- the username they had then
  reason  TEXT NOT NULL,
  network TEXT,                                -- a keyed hash of the network it came from, so one person counts once; cleared after 30 days
  created INTEGER NOT NULL,
  PRIMARY KEY (user_id, about, name)
);
CREATE INDEX reports_about ON reports(about);
-- Usernames nobody may show or choose. Delete a row to give the name back.
CREATE TABLE barred (
  name    TEXT PRIMARY KEY COLLATE NOCASE,
  created INTEGER NOT NULL
);
