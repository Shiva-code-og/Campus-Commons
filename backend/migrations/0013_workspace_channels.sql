CREATE TABLE workspace_channels (
  id text PRIMARY KEY,
  team text NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('text','announcement','resource','private')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(team, id),
  UNIQUE(team, name),
  CHECK (name ~ '^[a-z0-9][a-z0-9-]{0,39}$' AND name <> 'general')
);

CREATE TABLE workspace_channel_members (
  team text NOT NULL,
  channel text NOT NULL,
  student text NOT NULL,
  PRIMARY KEY(channel, student),
  FOREIGN KEY(team, channel) REFERENCES workspace_channels(team, id) ON DELETE CASCADE,
  FOREIGN KEY(team, student) REFERENCES team_members(team, student) ON DELETE CASCADE
);

CREATE VIEW workspace_channel_readers AS
SELECT c.id AS channel, c.team, tm.student, c.kind, (t.owner=tm.student) AS lead
FROM workspace_channels c
JOIN teams t ON t.id=c.team
JOIN team_members tm ON tm.team=c.team
LEFT JOIN workspace_channel_members cm ON cm.channel=c.id AND cm.student=tm.student
WHERE c.kind<>'private' OR t.owner=tm.student OR cm.student IS NOT NULL;
