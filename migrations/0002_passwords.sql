-- Accounts just for this site: an email address and a password.
CREATE TABLE passwords (
  user_id   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email     TEXT NOT NULL UNIQUE,              -- trimmed and in lower case
  salt      TEXT NOT NULL,
  hash      TEXT NOT NULL,                     -- of what the browser made from the password; we never receive the password
  confirmed INTEGER NOT NULL DEFAULT 0         -- 1 once a link sent to the address has been used
);
-- Belongs to the address, not the account, so nothing done to an account can cancel someone else's link or the limits on sending.
CREATE TABLE resets (
  hash    TEXT PRIMARY KEY,                    -- SHA-256 of the emailed code
  about   TEXT NOT NULL,                       -- SHA-256 of the address
  asker   TEXT NOT NULL,                       -- SHA-256 of the network that asked
  created INTEGER NOT NULL,
  used    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX resets_about ON resets(about, created);
-- Set when this session has proved it may add Google: the state of that one attempt, and when it lapses.
ALTER TABLE sessions ADD COLUMN linking TEXT;
ALTER TABLE sessions ADD COLUMN linking_until INTEGER;
