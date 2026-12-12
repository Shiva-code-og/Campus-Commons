ALTER TABLE teams
  ADD COLUMN private_workspace BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN meeting_url TEXT NOT NULL DEFAULT '';
ALTER TABLE teams ADD CONSTRAINT private_workspaces_are_independent
  CHECK (NOT private_workspace OR hackathon IS NULL);
