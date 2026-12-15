-- Git Rush daily challenge: each student's best verified score per day (India time). Streaks are counted from
-- the days played.
CREATE TABLE git_rush_daily (
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  day text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  walls integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student, day)
);
ALTER TABLE git_rush_daily ENABLE ROW LEVEL SECURITY;
CREATE INDEX git_rush_daily_board ON git_rush_daily(day, score DESC);
