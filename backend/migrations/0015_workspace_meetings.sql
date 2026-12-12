CREATE TABLE workspace_meetings (
  id text PRIMARY KEY,
  team text NOT NULL REFERENCES teams(id),
  title text NOT NULL,
  agenda text NOT NULL,
  url text NOT NULL,
  starts timestamptz NOT NULL,
  ends timestamptz NOT NULL CHECK (ends>starts),
  canceled boolean NOT NULL DEFAULT false
);
CREATE INDEX workspace_meetings_schedule ON workspace_meetings(team,starts) WHERE NOT canceled;
CREATE TABLE workspace_meeting_rsvps (
  meeting text NOT NULL REFERENCES workspace_meetings(id) ON DELETE CASCADE,
  student text NOT NULL REFERENCES profiles(id),
  status text NOT NULL CHECK(status IN ('going','maybe','declined')),
  PRIMARY KEY(meeting,student)
);
