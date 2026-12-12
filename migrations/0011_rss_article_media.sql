CREATE TABLE IF NOT EXISTS feed_article_media (
  article_id TEXT PRIMARY KEY,
  media_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
