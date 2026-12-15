-- Connection notifications about accounts that were deleted before cleanup was added: remove them, so nobody
-- sees "Connection request from Deleted student".
DELETE FROM notifications n
WHERE n.kind LIKE 'connection_%' AND EXISTS (SELECT 1 FROM accounts a WHERE a.id=n.subject AND a.deleted_at IS NOT NULL);
