-- Git Lab: progress in the Git Quest game and the optional real GitHub setup.
CREATE TABLE git_lab_progress (
  student text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  levels text[] NOT NULL DEFAULT '{}',
  github_username text,
  github_verified_at timestamptz,
  verify_attempts integer NOT NULL DEFAULT 0,
  verify_window_start timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE git_lab_progress ENABLE ROW LEVEL SECURITY;
