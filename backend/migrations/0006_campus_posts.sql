ALTER TABLE posts ADD COLUMN institution text REFERENCES institutions(id);
CREATE INDEX posts_institution_feed ON posts(institution,created DESC);
CREATE UNIQUE INDEX posts_campus_image ON posts(attachment) WHERE institution IS NOT NULL AND attachment LIKE '/api/images/%';

ALTER TABLE images DROP CONSTRAINT images_purpose_check;
ALTER TABLE images ADD CONSTRAINT images_purpose_check CHECK(purpose IN ('community','opportunity','campus_post'));

CREATE FUNCTION can_read_post_campus(campus_id text, viewer_id text) RETURNS boolean
LANGUAGE sql STABLE SET search_path TO campus, pg_catalog AS $$
  SELECT campus_id IS NULL OR EXISTS (
    SELECT 1 FROM campus_memberships m JOIN institutions i ON i.id=m.institution
    WHERE m.institution=campus_id AND m.student=viewer_id AND m.state='verified' AND i.state='approved'
  );
$$;
