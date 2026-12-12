CREATE TABLE growth_preferences (
  student text PRIMARY KEY REFERENCES profiles(id), knowledge boolean NOT NULL DEFAULT false
);
CREATE TABLE growth_entries (
  id text PRIMARY KEY, author text NOT NULL REFERENCES profiles(id),
  kind text NOT NULL CHECK(kind IN ('idea','resource','journal')),
  category text NOT NULL, title text NOT NULL, body text NOT NULL,
  tags text NOT NULL DEFAULT '', url text NOT NULL DEFAULT '',
  visibility text NOT NULL CHECK(visibility IN ('campus','private')),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','hidden','deleted')),
  team text UNIQUE REFERENCES teams(id), parent text REFERENCES growth_entries(id),
  progress integer CHECK(progress BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX growth_entries_browse ON growth_entries(kind,visibility,status,created_at DESC);
CREATE INDEX growth_entries_search ON growth_entries USING gin(to_tsvector('simple',title||' '||body||' '||tags));
CREATE TABLE growth_interactions (
  entry text NOT NULL REFERENCES growth_entries(id), student text NOT NULL REFERENCES profiles(id),
  kind text NOT NULL CHECK(kind IN ('interest','upvote')), PRIMARY KEY(entry,student,kind)
);
CREATE TABLE growth_comments (
  id text PRIMARY KEY, entry text NOT NULL REFERENCES growth_entries(id), author text NOT NULL REFERENCES profiles(id),
  body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE mentor_profiles (
  student text PRIMARY KEY REFERENCES profiles(id), enabled boolean NOT NULL,
  skills text NOT NULL, availability text NOT NULL
);
CREATE TABLE mentorship_requests (
  id text PRIMARY KEY, mentor text NOT NULL REFERENCES profiles(id), mentee text NOT NULL REFERENCES profiles(id),
  objective text NOT NULL, category text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','completed')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CHECK(mentor<>mentee)
);
CREATE UNIQUE INDEX mentorship_open ON mentorship_requests(mentor,mentee) WHERE status IN ('pending','accepted');
CREATE TABLE mentorship_sessions (
  id text PRIMARY KEY, request text NOT NULL REFERENCES mentorship_requests(id),
  author text NOT NULL REFERENCES profiles(id), note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE student_goals (
  id text PRIMARY KEY, student text NOT NULL REFERENCES profiles(id), title text NOT NULL,
  done boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE growth_blocks (
  student text NOT NULL REFERENCES profiles(id), blocked text NOT NULL REFERENCES profiles(id),
  PRIMARY KEY(student,blocked), CHECK(student<>blocked)
);
CREATE TABLE moderation_cases (
  id text PRIMARY KEY, entry text NOT NULL REFERENCES growth_entries(id),
  reporter text NOT NULL REFERENCES profiles(id), reason text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','dismissed','hidden','appealed','restored')),
  appeal text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(entry,reporter)
);
CREATE TABLE campus_answer_feedback (
  id text PRIMARY KEY, student text NOT NULL REFERENCES profiles(id), helpful boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
