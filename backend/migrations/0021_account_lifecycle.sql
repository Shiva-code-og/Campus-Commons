-- Account deletion (tombstoned accounts) and email verification for password sign-ups.
ALTER TABLE accounts ADD COLUMN deleted_at timestamptz;
ALTER TABLE accounts ADD COLUMN email_verified_at timestamptz;
-- Accounts that existed before verification was introduced are treated as verified.
UPDATE accounts SET email_verified_at = now();

CREATE TABLE email_codes (
  account text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now()
);
