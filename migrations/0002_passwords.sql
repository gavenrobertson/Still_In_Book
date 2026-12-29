-- Accounts just for this site: an email address and a password.
CREATE TABLE passwords (
  user_id   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email     TEXT NOT NULL UNIQUE,              -- trimmed and in lower case
  salt      TEXT NOT NULL,
  hash      TEXT NOT NULL,                     -- of what the browser made from the password; we never receive the password
  confirmed INTEGER NOT NULL DEFAULT 0         -- 1 once a link sent to the address has been used
);
CREATE TABLE resets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hash    TEXT NOT NULL UNIQUE,                -- SHA-256 of the emailed code
  created INTEGER NOT NULL
);
