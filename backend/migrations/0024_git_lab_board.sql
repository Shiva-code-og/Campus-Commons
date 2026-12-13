-- Git Lab leaderboard: XP is computed by the server from verified levels; students can leave the board.
ALTER TABLE git_lab_progress ADD COLUMN xp integer NOT NULL DEFAULT 0;
ALTER TABLE git_lab_progress ADD COLUMN on_board boolean NOT NULL DEFAULT true;
UPDATE git_lab_progress SET xp = (SELECT COALESCE(SUM(CASE WHEN level LIKE 'c-%' THEN 100 ELSE 50 END), 0) FROM unnest(levels) AS level);
CREATE INDEX git_lab_progress_board ON git_lab_progress(xp DESC) WHERE on_board AND xp > 0;
