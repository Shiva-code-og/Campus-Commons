-- Moderation: report feed posts, track report review, and suspend accounts.
ALTER TABLE message_reports ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE message_reports ADD COLUMN reviewed_at timestamptz;

CREATE TABLE post_reports (
  post text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  PRIMARY KEY (post, reporter)
);
CREATE INDEX post_reports_open ON post_reports(post) WHERE reviewed_at IS NULL;
CREATE INDEX message_reports_open ON message_reports(message) WHERE reviewed_at IS NULL;

ALTER TABLE accounts ADD COLUMN suspended_at timestamptz;
ALTER TABLE accounts ADD COLUMN suspension_reason text;
