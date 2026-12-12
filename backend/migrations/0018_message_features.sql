-- WhatsApp-style message features: edit, delete for everyone, replies, photos/GIFs and reactions.
ALTER TABLE messages ADD COLUMN edited_at timestamptz;
ALTER TABLE messages ADD COLUMN deleted_at timestamptz;
ALTER TABLE messages ADD COLUMN reply_to integer REFERENCES messages(id) ON DELETE SET NULL;
ALTER TABLE messages ADD COLUMN attachment text;
ALTER TABLE messages ADD COLUMN attachment_kind text CHECK (attachment_kind IN ('image', 'gif'));
ALTER TABLE messages ADD CONSTRAINT messages_attachment_pair CHECK ((attachment IS NULL) = (attachment_kind IS NULL));
CREATE INDEX messages_attachment ON messages(attachment) WHERE attachment IS NOT NULL;

CREATE TABLE message_reactions (
  message integer NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  student text NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  PRIMARY KEY (message, student)
);

-- Photos sent in chat are only readable by people who can read the conversation they were sent in.
ALTER TABLE images DROP CONSTRAINT images_purpose_check;
ALTER TABLE images ADD CONSTRAINT images_purpose_check CHECK(purpose IN ('community','opportunity','campus_post','message'));

CREATE FUNCTION can_read_thread(thread_id text, viewer_id text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO campus, pg_catalog AS $$
  SELECT CASE split_part(thread_id, ':', 1)
    WHEN 'direct' THEN viewer_id IN (split_part(thread_id, ':', 2), split_part(thread_id, ':', 3))
    WHEN 'team' THEN EXISTS (SELECT 1 FROM team_members WHERE team = split_part(thread_id, ':', 2) AND student = viewer_id)
    WHEN 'channel' THEN EXISTS (SELECT 1 FROM workspace_channel_readers WHERE channel = split_part(thread_id, ':', 2) AND student = viewer_id)
    ELSE false
  END;
$$;
