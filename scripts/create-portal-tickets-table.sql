-- One-time sign-in tickets from Trust Coat. A ticket's id can be inserted once.
-- Run in the Supabase SQL editor. Safe to run more than once.
CREATE TABLE IF NOT EXISTS family_memories.portal_tickets (
  jti UUID PRIMARY KEY,
  used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE family_memories.portal_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON family_memories.portal_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON family_memories.portal_tickets TO service_role;
