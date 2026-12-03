CREATE SCHEMA IF NOT EXISTS classroom;
REVOKE ALL ON SCHEMA classroom FROM PUBLIC;
CREATE TABLE IF NOT EXISTS classroom.sessions (
 id text PRIMARY KEY, config jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS classroom.participants (
 token_hash text PRIMARY KEY, session_id text NOT NULL REFERENCES classroom.sessions(id),
 code text NOT NULL, condition text NOT NULL CHECK(condition IN ('tell','ask')),
 consent boolean NOT NULL, state jsonb, UNIQUE(session_id, code),
 CHECK(consent OR state IS NULL)
);
CREATE TABLE IF NOT EXISTS classroom.notes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, session_id text NOT NULL REFERENCES classroom.sessions(id),
 note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);

-- Additive: existing records are retained; old links collect name on next visit.
ALTER TABLE classroom.participants ADD COLUMN IF NOT EXISTS name text;
