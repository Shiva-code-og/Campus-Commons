-- Web push: one row per browser/device a student enabled notifications on.
CREATE TABLE push_subscriptions (
  endpoint text PRIMARY KEY,
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_student ON push_subscriptions(student);

-- Server-generated secrets that must stay stable across restarts (the VAPID key pair for web push).
CREATE TABLE app_secrets (name text PRIMARY KEY, value text NOT NULL);
