-- Upload timestamps let the API cap uploads per student per day, protecting the free-plan database size.
-- Existing images receive the migration time, which only affects today's quota.
ALTER TABLE images ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX images_owner_created ON images(owner, created_at);
