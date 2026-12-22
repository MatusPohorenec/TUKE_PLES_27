-- The guest's e-mail address: a confirmed attendance is confirmed by e-mail too (guests from outside TUKE missed
-- something official, 2026-12-22). Personal data like the name, deleted with it after the ball.
--   email      where the confirmation goes; NULL for whoever confirmed before the form asked for it (/admin can add it)
--   mailed_at  when TUKE's e-mail service took the confirmation (UTC); NULL with an address = it still has to be sent
--
-- Purely additive: two empty columns. The API that ran before this migration does not name them and runs on.

ALTER TABLE dbo.attendees ADD
  email     NVARCHAR(254) NULL,
  mailed_at DATETIME2(3)  NULL;
GO
