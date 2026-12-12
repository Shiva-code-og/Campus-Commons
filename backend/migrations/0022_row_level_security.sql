-- Defence in depth for Supabase. The app connects as the table owner (postgres, BYPASSRLS), so it is unaffected.
-- Enabling RLS with no policies denies the Data API roles (anon, authenticated) everything, and their grants are
-- revoked as well. This also covers the empty leftover tables in the public schema from an earlier version.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('campus', 'campus_matching', 'public') LOOP
    BEGIN
      EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.schemaname, t.tablename);
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Skipped RLS on %.%: %', t.schemaname, t.tablename, SQLERRM;
    END;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      BEGIN
        EXECUTE format('REVOKE ALL ON TABLE %I.%I FROM anon, authenticated', t.schemaname, t.tablename);
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Could not revoke Data API grants on %.%: %', t.schemaname, t.tablename, SQLERRM;
      END;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    BEGIN
      REVOKE ALL ON SCHEMA campus FROM anon, authenticated;
      REVOKE ALL ON ALL SEQUENCES IN SCHEMA campus FROM anon, authenticated;
      REVOKE ALL ON ALL FUNCTIONS IN SCHEMA campus FROM anon, authenticated;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Could not revoke schema-level grants: %', SQLERRM;
    END;
  END IF;
END $$;
