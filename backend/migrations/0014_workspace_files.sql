CREATE TABLE workspace_files (
  id text PRIMARY KEY,
  team text NOT NULL REFERENCES teams(id),
  uploader text NOT NULL REFERENCES profiles(id),
  filename text NOT NULL,
  size integer NOT NULL CHECK (size BETWEEN 1 AND 5242880),
  ready boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX workspace_files_recent ON workspace_files(team,created_at DESC);
