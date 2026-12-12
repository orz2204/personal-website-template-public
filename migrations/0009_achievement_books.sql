CREATE TABLE IF NOT EXISTS achievement_books (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS achievement_books_order_idx
  ON achievement_books(is_archived,is_pinned,position,title);

ALTER TABLE achievements ADD COLUMN book_id TEXT;
ALTER TABLE achievements ADD COLUMN is_completed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE achievements ADD COLUMN completed_at INTEGER;
ALTER TABLE achievements ADD COLUMN icon TEXT;
ALTER TABLE achievements ADD COLUMN external_url TEXT;

INSERT OR IGNORE INTO achievement_books (id,title,description,created_at,updated_at)
SELECT 'achievements-default','Achievements','Existing achievements',strftime('%s','now'),strftime('%s','now')
WHERE EXISTS (SELECT 1 FROM achievements);

UPDATE achievements
SET book_id='achievements-default',
    is_completed=CASE WHEN achieved_at IS NOT NULL THEN 1 ELSE 0 END,
    completed_at=achieved_at
WHERE book_id IS NULL;
