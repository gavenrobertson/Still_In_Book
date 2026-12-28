-- No email addresses, passwords or provider tokens are stored anywhere.
CREATE TABLE users (
  id      TEXT PRIMARY KEY,
  name    TEXT UNIQUE COLLATE NOCASE,          -- chosen by the player; empty until then
  listed  INTEGER NOT NULL DEFAULT 0,          -- 1 once they choose to appear in the community
  created INTEGER NOT NULL
);
CREATE TABLE identities (
  provider TEXT NOT NULL,
  subject  TEXT NOT NULL,                      -- the provider's own id for the person
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON identities(user_id);
CREATE TABLE sessions (
  hash    TEXT PRIMARY KEY,                    -- SHA-256 of the cookie, so a leaked table signs nobody in
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE playing (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job     TEXT NOT NULL CHECK (job IN ('white', 'e4', 'd4')),
  rank    INTEGER NOT NULL CHECK (rank IN (1, 2)),
  slug    TEXT NOT NULL,
  PRIMARY KEY (user_id, job, rank)
);
CREATE INDEX playing_slug ON playing(slug);
CREATE TABLE saved (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug    TEXT NOT NULL,
  moves   TEXT NOT NULL DEFAULT '',            -- empty for a whole opening
  created INTEGER NOT NULL,
  PRIMARY KEY (user_id, slug, moves)
);
CREATE TABLE practice (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug    TEXT NOT NULL,
  side    TEXT NOT NULL CHECK (side IN ('w', 'b')),
  moves   TEXT NOT NULL,
  name    TEXT NOT NULL,
  box     INTEGER NOT NULL,
  due     INTEGER NOT NULL,
  misses  INTEGER NOT NULL,
  at      INTEGER NOT NULL,
  PRIMARY KEY (user_id, slug, side, moves)
);
