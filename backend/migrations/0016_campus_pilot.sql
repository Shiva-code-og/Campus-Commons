ALTER TABLE accounts ADD COLUMN registered_at timestamptz;
ALTER TABLE accounts ALTER COLUMN registered_at SET DEFAULT now();

CREATE TABLE product_events (
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  feature text NOT NULL,
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  PRIMARY KEY (student, feature, day)
);
CREATE INDEX product_events_day ON product_events(day);

CREATE TABLE pilot_goals (
  student text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  goals text[] NOT NULL
);

CREATE TABLE student_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE ambassador_applications (
  student text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  statement text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined'))
);

CREATE TABLE community_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  details text NOT NULL,
  ends_on date NOT NULL
);
CREATE TABLE challenge_participants (
  challenge uuid NOT NULL REFERENCES community_challenges(id) ON DELETE CASCADE,
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (challenge, student)
);
CREATE TABLE recognition_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  details text NOT NULL,
  evidence text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now()
);
