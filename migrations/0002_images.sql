-- Thumbnails and other images uploaded in the CMS, kept in D1 so no file storage
-- (R2) is needed. The admin page shrinks each image before upload (WebP, at most
-- 1600 px wide), so rows stay well under D1's 2 MB limit. Served at /uploads/<key>.
CREATE TABLE IF NOT EXISTS images (
  key        TEXT PRIMARY KEY,   -- e.g. 2026/a1b2c3d4-hero.webp
  type       TEXT NOT NULL,      -- image/webp, image/jpeg, ...
  size       INTEGER NOT NULL,
  data       BLOB NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT
);
