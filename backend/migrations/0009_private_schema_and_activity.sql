REVOKE ALL ON SCHEMA campus FROM PUBLIC;

DO $$
DECLARE
  api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA campus FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA campus FROM %I', api_role);
    EXECUTE format('REVOKE ALL ON SCHEMA campus FROM %I', api_role);
  END LOOP;
END
$$;

CREATE INDEX posts_public_activity ON posts(author, created)
  WHERE deleted_at IS NULL AND institution IS NULL;
CREATE INDEX comments_author_activity ON comments(author, created);
