CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, college TEXT NOT NULL, branch TEXT NOT NULL,
  year TEXT NOT NULL, details TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id), category TEXT NOT NULL,
  body TEXT NOT NULL, attachment TEXT NOT NULL, created TEXT NOT NULL DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS posts_feed ON posts(category, created DESC);
CREATE TABLE IF NOT EXISTS reactions (
  post TEXT NOT NULL REFERENCES posts(id), student TEXT NOT NULL REFERENCES profiles(id),
  kind TEXT NOT NULL CHECK (kind IN ('like', 'save')), PRIMARY KEY(post, student, kind)
);
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY, post TEXT NOT NULL REFERENCES posts(id), author TEXT NOT NULL REFERENCES profiles(id),
  body TEXT NOT NULL, created TEXT NOT NULL DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS comments_post ON comments(post, created);
CREATE TABLE IF NOT EXISTS connections (
  first TEXT NOT NULL REFERENCES profiles(id), second TEXT NOT NULL REFERENCES profiles(id),
  sender TEXT NOT NULL REFERENCES profiles(id), status TEXT NOT NULL,
  PRIMARY KEY(first, second), CHECK(first COLLATE "C" < second COLLATE "C"), CHECK(sender IN (first, second)),
  CHECK(status IN ('pending', 'accepted', 'declined'))
);
CREATE INDEX IF NOT EXISTS connections_second ON connections(second);
CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, type TEXT NOT NULL, content TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS hackathons (
  id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES profiles(id), title TEXT NOT NULL,
  description TEXT NOT NULL, event_date TEXT NOT NULL, url TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES profiles(id), hackathon TEXT REFERENCES hackathons(id),
  title TEXT NOT NULL, description TEXT NOT NULL, roles TEXT NOT NULL, repository TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK(capacity BETWEEN 2 AND 25),
  created TEXT NOT NULL DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE TABLE IF NOT EXISTS team_members (
  team TEXT NOT NULL REFERENCES teams(id), student TEXT NOT NULL REFERENCES profiles(id),
  role TEXT NOT NULL, PRIMARY KEY(team, student)
);
CREATE TABLE IF NOT EXISTS team_requests (
  team TEXT NOT NULL REFERENCES teams(id), student TEXT NOT NULL REFERENCES profiles(id),
  direction TEXT NOT NULL CHECK(direction IN ('join', 'invite')), role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined')),
  PRIMARY KEY(team, student)
);
CREATE TABLE IF NOT EXISTS team_tasks (
  id TEXT PRIMARY KEY, team TEXT NOT NULL REFERENCES teams(id), author TEXT NOT NULL REFERENCES profiles(id),
  title TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)),
  sequence BIGINT GENERATED ALWAYS AS IDENTITY
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, thread TEXT NOT NULL, sender TEXT NOT NULL REFERENCES profiles(id),
  body TEXT NOT NULL, sent TEXT NOT NULL DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS message_thread ON messages(thread, id);
CREATE TABLE IF NOT EXISTS message_reads (
  thread TEXT NOT NULL, student TEXT NOT NULL REFERENCES profiles(id), last_seen INTEGER NOT NULL,
  PRIMARY KEY(thread, student)
);
CREATE TABLE IF NOT EXISTS message_blocks (
  owner TEXT NOT NULL REFERENCES profiles(id), blocked TEXT NOT NULL REFERENCES profiles(id),
  PRIMARY KEY(owner, blocked), CHECK(owner <> blocked)
);
CREATE TABLE IF NOT EXISTS message_reports (
  message INTEGER NOT NULL REFERENCES messages(id), reporter TEXT NOT NULL REFERENCES profiles(id),
  reason TEXT NOT NULL, PRIMARY KEY(message, reporter)
);

CREATE TABLE IF NOT EXISTS recommendation_feedback (
  student TEXT NOT NULL REFERENCES profiles(id), candidate TEXT NOT NULL REFERENCES profiles(id),
  helpful INTEGER NOT NULL CHECK(helpful IN (0,1)), PRIMARY KEY(student, candidate),
  CHECK(student <> candidate)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student TEXT NOT NULL REFERENCES profiles(id),
  kind TEXT NOT NULL, subject TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL DEFAULT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')
);
CREATE INDEX IF NOT EXISTS notifications_inbox ON notifications(student, id DESC);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
  recovery_hash TEXT NOT NULL, version TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS account_sessions (
  token_hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id),
  version TEXT NOT NULL, expires BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS account_session_expiry ON account_sessions(expires);
CREATE TABLE IF NOT EXISTS auth_limits (
  scope TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL
);
