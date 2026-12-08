-- Ceremonial opening of the wall: the event carries a show state the wall reads from /live.
--   off      no ceremony: the wall behaves as before (also the lobby's event)
--   waiting  the wall shows the dark rotating globe; the guests' lights gather but stay hidden until the show
--   started  the opening runs (show_started_at = its start, set by /admin); a reload shows the normal wall
-- Switched in /admin (PATCH /admin/events/:slug { show }).
--
-- Purely additive: two new columns on dbo.events. Existing rows keep every value; only the ball's event moves to
-- 'waiting' (the ball starts in the waiting state), the lobby's stays 'off'.

ALTER TABLE dbo.events ADD
  show_state      NVARCHAR(10) NOT NULL CONSTRAINT events_show_state_df DEFAULT 'off'
                  CONSTRAINT events_show_state_ck CHECK (show_state IN ('off', 'waiting', 'started')),
  show_started_at DATETIME2(3) NULL;
GO

UPDATE dbo.events SET show_state = 'waiting' WHERE slug = 'ples-2027';
GO
