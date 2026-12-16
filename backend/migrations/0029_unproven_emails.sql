-- email_verified_at now means the student really proved they own the address (Google or an emailed code).
-- Earlier password accounts were marked verified without proof: clear those, so a first Google sign-in with the
-- same email replaces the old password (see accounts.mjs). Password sign-in keeps working while no mailer is set up.
UPDATE accounts SET email_verified_at = NULL
WHERE password NOT LIKE 'google$%' AND deleted_at IS NULL AND (registered_at IS NULL OR email_verified_at = registered_at);
