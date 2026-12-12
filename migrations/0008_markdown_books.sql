CREATE TABLE IF NOT EXISTS workspace_books (
  id TEXT PRIMARY KEY,
  feature_type TEXT NOT NULL CHECK (feature_type IN ('todo','tobuy','tomit')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  icon TEXT,
  content_markdown TEXT NOT NULL DEFAULT '',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS workspace_books_feature_idx
  ON workspace_books(feature_type,is_archived,is_pinned,position,title);

INSERT OR IGNORE INTO workspace_books
  (id,feature_type,title,description,content_markdown,position,created_at,updated_at)
SELECT id,'todo',name,'','',position,created_at,updated_at
FROM workspace_sections WHERE feature='todo';

INSERT OR IGNORE INTO workspace_books
  (id,feature_type,title,description,content_markdown,position,created_at,updated_at)
SELECT id,'tobuy',name,'','',position,created_at,updated_at
FROM workspace_sections WHERE feature='shopping';

INSERT OR IGNORE INTO workspace_books
  (id,feature_type,title,description,content_markdown,position,created_at,updated_at)
SELECT id,'tomit',name,'','',position,created_at,updated_at
FROM workspace_sections WHERE feature='goals';

UPDATE workspace_books
SET content_markdown = '#' || title || char(10) || char(10) ||
  COALESCE((
    SELECT group_concat(
      CASE WHEN status='completed' THEN '- [x] ' ELSE '- [ ] ' END ||
      CASE WHEN parent_id IS NULL THEN '' ELSE '  ' END ||
      replace(title,char(10),' ') ||
      CASE WHEN status IN ('in_progress','archived') THEN ' (' || replace(status,'_',' ') || ')' ELSE '' END ||
      CASE WHEN due_at IS NOT NULL THEN ' (Due ' || date(due_at,'unixepoch') || ')' ELSE '' END ||
      CASE WHEN trim(description)<>'' THEN char(10) || '  ' || replace(description,char(10),char(10) || '  ') ELSE '' END,
      char(10)
    )
    FROM todo_tasks WHERE list_id=workspace_books.id
  ),'')
WHERE feature_type='todo';

UPDATE workspace_books
SET content_markdown = '#' || title || char(10) || char(10) ||
  COALESCE((
    SELECT group_concat(
      CASE WHEN lower(status) IN ('purchased','bought','completed') THEN '- [x] ' ELSE '- [ ] ' END ||
      replace(name,char(10),' ') ||
      CASE WHEN trim(category)<>'' THEN ' — ' || category ELSE '' END ||
      CASE WHEN price IS NOT NULL THEN ' (' || price || ' ' || currency || ')' ELSE '' END ||
      CASE WHEN trim(url)<>'' THEN char(10) || '  Link: ' || url ELSE '' END ||
      CASE WHEN trim(description)<>'' THEN char(10) || '  ' || replace(description,char(10),char(10) || '  ') ELSE '' END ||
      CASE WHEN trim(notes)<>'' THEN char(10) || '  Notes: ' || replace(notes,char(10),char(10) || '  ') ELSE '' END ||
      CASE WHEN planned_at IS NOT NULL THEN char(10) || '  Planned: ' || date(planned_at,'unixepoch') ELSE '' END ||
      CASE WHEN lower(status) NOT IN ('wishlist','purchased','bought','completed') THEN char(10) || '  Status: ' || status ELSE '' END,
      char(10)
    )
    FROM shopping_items WHERE section_id=workspace_books.id
  ),'')
WHERE feature_type='tobuy';

UPDATE workspace_books
SET content_markdown = '#' || title || char(10) || char(10) ||
  COALESCE((
    SELECT group_concat(
      CASE WHEN lower(status)='completed' OR progress>=100 THEN '- [x] ' ELSE '- [ ] ' END ||
      replace(title,char(10),' ') ||
      CASE WHEN trim(category)<>'' THEN ' — ' || category ELSE '' END ||
      CASE WHEN trim(description)<>'' THEN char(10) || '  ' || replace(description,char(10),char(10) || '  ') ELSE '' END ||
      CASE WHEN progress>0 AND progress<100 THEN char(10) || '  Progress: ' || progress || '%' ELSE '' END ||
      CASE WHEN target_at IS NOT NULL THEN char(10) || '  Target: ' || date(target_at,'unixepoch') ELSE '' END ||
      CASE WHEN lower(status) NOT IN ('active','completed') THEN char(10) || '  Status: ' || status ELSE '' END,
      char(10)
    )
    FROM goals WHERE section_id=workspace_books.id
  ),'')
WHERE feature_type='tomit';
