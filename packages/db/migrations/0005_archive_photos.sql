-- Archive photos of TUKE for the wall's opening: when the timeline (1952 → today) reaches a year with photos, it holds
-- and shows them one after another (at most ARCHIVE.perYear per year). Uploaded by an admin in /admin, one set per
-- venue database. The JPEG bytes live in the database like the guests' photos (resized in the browser, checked and
-- stripped of metadata by the API).
--
-- Purely additive: a new table and a new column with a default. Existing rows (attendees, lights, guests' photos,
-- events) are not touched, so it runs safely on a database that already holds live data.

-- the whole archive in the opening on (1) or off (0), switched in /admin
ALTER TABLE dbo.events ADD archive_on BIT NOT NULL CONSTRAINT events_archive_on_df DEFAULT 1;
GO

CREATE TABLE dbo.archive_photos (
  id           UNIQUEIDENTIFIER NOT NULL CONSTRAINT archive_photos_pkey PRIMARY KEY CONSTRAINT archive_photos_id_df DEFAULT NEWID(),
  event_id     INT              NOT NULL CONSTRAINT archive_photos_event_id_fk REFERENCES dbo.events (id) ON DELETE CASCADE,
  -- the timeline year the photo belongs to (TUKE_FOUNDED … ARCHIVE.maxYear, checked by the API)
  year         SMALLINT         NOT NULL,
  caption      NVARCHAR(200)    NOT NULL,
  -- the author or source, shown in small type („foto: …")
  credit       NVARCHAR(200)    NULL,
  -- order within the year, lower first
  sort         INT              NOT NULL CONSTRAINT archive_photos_sort_df DEFAULT 0,
  -- off the wall, kept in /admin
  hidden       BIT              NOT NULL CONSTRAINT archive_photos_hidden_df DEFAULT 0,
  width        INT              NOT NULL,
  height       INT              NOT NULL,
  -- JPEG of the wall (long side up to LIMITS.photoSide) and a small one for the admin's list
  image        VARBINARY(MAX)   NOT NULL,
  thumb        VARBINARY(MAX)   NOT NULL,
  created_at   DATETIME2(3)     NOT NULL CONSTRAINT archive_photos_created_at_df DEFAULT SYSUTCDATETIME(),
  -- bumped on every change: the wall's image URLs carry it, so a replaced photo is fetched again
  updated_at   DATETIME2(3)     NOT NULL CONSTRAINT archive_photos_updated_at_df DEFAULT SYSUTCDATETIME()
);
GO
CREATE INDEX archive_photos_wall ON dbo.archive_photos (event_id, hidden, year, sort);
GO
