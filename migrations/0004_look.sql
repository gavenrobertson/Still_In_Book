-- How a player's page looks: the pieces on their little board, and its colors. JSON, checked by worker/look.ts.
ALTER TABLE users ADD COLUMN look TEXT;
