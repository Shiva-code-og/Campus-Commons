-- Git Rush: best score and stars per level, best Endless run, and per-command mastery. Scores are recomputed
-- by the server from the passages a student chose (frontend/rush/levels.js), never taken from the browser.
CREATE TABLE git_rush_progress (
  student text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  levels jsonb NOT NULL DEFAULT '{}',
  endless integer NOT NULL DEFAULT 0,
  mastery jsonb NOT NULL DEFAULT '{}',
  total integer NOT NULL DEFAULT 0,
  runs integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE git_rush_progress ENABLE ROW LEVEL SECURITY;
CREATE INDEX git_rush_progress_board ON git_rush_progress(total DESC) WHERE total > 0;
