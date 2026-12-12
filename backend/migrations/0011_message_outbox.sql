CREATE TABLE message_outbox (
  message integer PRIMARY KEY REFERENCES messages(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
