CREATE TABLE notification_delivery (
  student text PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  mode text NOT NULL DEFAULT 'instant' CHECK (mode IN ('instant', 'daily', 'off')),
  quiet_start integer CHECK (quiet_start BETWEEN 0 AND 23),
  quiet_end integer CHECK (quiet_end BETWEEN 0 AND 23),
  last_digest date,
  CHECK ((quiet_start IS NULL AND quiet_end IS NULL) OR
    (quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_start <> quiet_end))
);

REVOKE ALL ON notification_delivery FROM PUBLIC;
