CREATE TABLE institutions (
  id text PRIMARY KEY, name text NOT NULL, domain text NOT NULL UNIQUE,
  requested_by text NOT NULL REFERENCES accounts(id),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','declined')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE campus_memberships (
  institution text NOT NULL REFERENCES institutions(id), student text NOT NULL REFERENCES accounts(id),
  role text NOT NULL CHECK(role IN ('student','faculty','campus_admin')),
  state text NOT NULL CHECK(state IN ('pending','verified','declined','revoked')),
  discoverable boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(institution,student)
);
CREATE INDEX campus_memberships_student ON campus_memberships(student,state);
CREATE TABLE campus_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  institution text NOT NULL REFERENCES institutions(id), actor text NOT NULL REFERENCES accounts(id),
  subject text NOT NULL REFERENCES accounts(id), decision text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE campus_clubs (
  id text PRIMARY KEY, institution text NOT NULL REFERENCES institutions(id),
  owner text NOT NULL REFERENCES accounts(id), title text NOT NULL, description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE campus_club_members (
  club text NOT NULL REFERENCES campus_clubs(id), student text NOT NULL REFERENCES accounts(id),
  PRIMARY KEY(club,student)
);
CREATE TABLE campus_club_posts (
  id text PRIMARY KEY, club text NOT NULL REFERENCES campus_clubs(id), author text NOT NULL REFERENCES accounts(id),
  body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campus_club_posts_listing ON campus_club_posts(club,created_at DESC);
