CREATE FUNCTION add_team_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO team_members(team, student, role) VALUES (NEW.id, NEW.owner, 'Lead');
  RETURN NEW;
END;
$$;

CREATE TRIGGER team_owner AFTER INSERT ON teams
FOR EACH ROW EXECUTE FUNCTION add_team_owner();

CREATE FUNCTION admit_team_member() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  slots integer;
BEGIN
  SELECT capacity INTO slots FROM teams WHERE id=NEW.team FOR UPDATE;
  IF (SELECT COUNT(*) FROM team_members WHERE team=NEW.team) >= slots THEN
    RAISE EXCEPTION 'TEAM_FULL';
  END IF;
  INSERT INTO team_members(team, student, role) VALUES (NEW.team, NEW.student, NEW.role);
  RETURN NEW;
END;
$$;

CREATE TRIGGER team_admission AFTER UPDATE OF status ON team_requests
FOR EACH ROW WHEN (NEW.status = 'accepted' AND OLD.status = 'pending')
EXECUTE FUNCTION admit_team_member();

CREATE FUNCTION notify_team_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications(student, kind, subject)
  SELECT CASE
      WHEN NEW.status='pending' AND NEW.direction='join' THEN owner
      WHEN NEW.status='pending' THEN NEW.student
      WHEN NEW.direction='invite' THEN owner ELSE NEW.student END,
    CASE WHEN NEW.status='pending' AND NEW.direction='join' THEN 'team_join'
      WHEN NEW.status='pending' THEN 'team_invite'
      WHEN NEW.status='accepted' THEN 'team_accepted' ELSE 'team_declined' END,
    NEW.team FROM teams WHERE id=NEW.team;
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_team_request_insert AFTER INSERT ON team_requests
FOR EACH ROW EXECUTE FUNCTION notify_team_request();

CREATE TRIGGER notify_team_request_update AFTER UPDATE OF status ON team_requests
FOR EACH ROW WHEN (NEW.status <> OLD.status) EXECUTE FUNCTION notify_team_request();

CREATE FUNCTION notify_connection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO notifications(student,kind,subject)
  VALUES (
    CASE WHEN TG_OP='INSERT' THEN CASE WHEN NEW.sender=NEW.first THEN NEW.second ELSE NEW.first END ELSE NEW.sender END,
    CASE WHEN TG_OP='INSERT' THEN 'connection_request' ELSE 'connection_accepted' END,
    CASE WHEN TG_OP='INSERT' THEN NEW.sender WHEN NEW.sender=NEW.first THEN NEW.second ELSE NEW.first END
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_connection_insert AFTER INSERT ON connections
FOR EACH ROW EXECUTE FUNCTION notify_connection();

CREATE TRIGGER notify_connection_accept AFTER UPDATE OF status ON connections
FOR EACH ROW WHEN (NEW.status='accepted' AND OLD.status<>'accepted') EXECUTE FUNCTION notify_connection();

CREATE FUNCTION notify_member_removal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM team_requests WHERE team=OLD.team AND student=OLD.student;
  INSERT INTO notifications(student,kind,subject) VALUES(OLD.student,'team_removed',OLD.team);
  RETURN OLD;
END;
$$;

CREATE TRIGGER notify_member_removal AFTER DELETE ON team_members
FOR EACH ROW EXECUTE FUNCTION notify_member_removal();
