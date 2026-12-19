-- F03: tickets already exist from 001_init.sql. Add lookup indexes used by
-- "Meus ingressos", the gateway resolver and partner ticket queries.
CREATE INDEX IF NOT EXISTS tickets_user_id_idx ON tickets (user_id);
CREATE INDEX IF NOT EXISTS tickets_event_id_idx ON tickets (event_id);
CREATE INDEX IF NOT EXISTS tickets_pending_due_idx
  ON tickets (gateway_due_at)
  WHERE status = 'pending';
