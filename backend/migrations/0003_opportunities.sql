ALTER TABLE images ADD COLUMN purpose text NOT NULL DEFAULT 'community' CHECK(purpose IN ('community','opportunity'));

CREATE TABLE opportunities (
  id text PRIMARY KEY, submitted_by text REFERENCES profiles(id), title text NOT NULL,
  organization text NOT NULL, category text NOT NULL CHECK (category IN
    ('Internships','Hackathons','Open source','Scholarships','Coding contests','Fellowships','Workshops','Campus events','Research','Freelancing')),
  description text NOT NULL, location text NOT NULL DEFAULT '', work_mode text,
  deadline date, event_date date, stipend integer CHECK(stipend >= 0), currency text,
  duration_months numeric CHECK(duration_months > 0), eligible_years integer[],
  experience_required boolean, fingerprint text NOT NULL UNIQUE, content_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected','withdrawn')),
  risk_flags text[] NOT NULL DEFAULT '{}', review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), published_at timestamptz,
  CHECK(work_mode IS NULL OR work_mode IN ('remote','hybrid','onsite')),
  CHECK((stipend IS NULL AND currency IS NULL) OR (stipend IS NOT NULL AND currency ~ '^[A-Z]{3}$'))
);
CREATE INDEX opportunities_status ON opportunities(status, category, published_at DESC);
CREATE INDEX opportunities_content ON opportunities(content_hash, category, organization);

CREATE TABLE opportunity_sources (
  url text PRIMARY KEY, opportunity text NOT NULL REFERENCES opportunities(id), label text NOT NULL
);
CREATE INDEX opportunity_sources_listing ON opportunity_sources(opportunity);

CREATE TABLE opportunity_skills (
  opportunity text NOT NULL REFERENCES opportunities(id), skill text NOT NULL,
  required boolean NOT NULL DEFAULT true, PRIMARY KEY(opportunity, skill)
);

CREATE TABLE opportunity_submissions (
  id text PRIMARY KEY, student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  source_url text NOT NULL, screenshot text REFERENCES images(id), submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE saved_opportunities (
  student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  saved_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(student, opportunity)
);

CREATE TABLE applications (
  student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  status text NOT NULL CHECK(status IN ('saved','applied','interview','selected','rejected','withdrawn')),
  notes text NOT NULL DEFAULT '', updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(student, opportunity)
);

CREATE TABLE application_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student text NOT NULL,
  opportunity text NOT NULL, status text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(student, opportunity) REFERENCES applications(student, opportunity)
);

CREATE FUNCTION track_application_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO application_history(student, opportunity, status) VALUES (NEW.student, NEW.opportunity, NEW.status);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER application_status AFTER INSERT OR UPDATE ON applications
FOR EACH ROW EXECUTE FUNCTION track_application_status();

CREATE TABLE notification_preferences (
  student text PRIMARY KEY REFERENCES profiles(id), categories text[] NOT NULL DEFAULT '{}',
  work_mode text CHECK(work_mode IN ('remote','hybrid','onsite')),
  alerts text NOT NULL DEFAULT 'weekly' CHECK(alerts IN ('daily','weekly','off')),
  deadlines boolean NOT NULL DEFAULT true
);
CREATE TABLE opportunity_alerts (
  student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  kind text NOT NULL CHECK(kind IN ('deadline','expired','withdrawn','recommended')),
  created_at timestamptz NOT NULL DEFAULT now(), read_at timestamptz,
  PRIMARY KEY(student, opportunity, kind)
);
CREATE INDEX opportunity_alerts_student ON opportunity_alerts(student, created_at DESC);

CREATE TABLE ingestion_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, source text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz,
  status text NOT NULL CHECK(status IN ('running','succeeded','failed')), discovered integer NOT NULL DEFAULT 0,
  error text
);
CREATE INDEX ingestion_log_source ON ingestion_logs(source, started_at DESC);

CREATE TABLE opportunity_feedback (
  student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  helpful boolean NOT NULL, PRIMARY KEY(student, opportunity)
);
CREATE TABLE opportunity_reports (
  student text NOT NULL REFERENCES profiles(id), opportunity text NOT NULL REFERENCES opportunities(id),
  reason text NOT NULL, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(student, opportunity)
);
