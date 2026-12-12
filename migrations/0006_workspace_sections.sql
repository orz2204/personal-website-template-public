CREATE TABLE IF NOT EXISTS workspace_sections (
  id TEXT PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('todo','shopping','goals','notebook')),
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(feature, id)
);
CREATE INDEX IF NOT EXISTS workspace_sections_feature_idx ON workspace_sections(feature, position, name);

ALTER TABLE shopping_items ADD COLUMN section_id TEXT;
ALTER TABLE goals ADD COLUMN section_id TEXT;

INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at)
SELECT id,'todo',name,position,created_at,updated_at FROM todo_lists;
INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at)
VALUES ('shopping-default','shopping','General',0,strftime('%s','now'),strftime('%s','now'));
INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at)
VALUES ('goals-default','goals','General',0,strftime('%s','now'),strftime('%s','now'));
UPDATE shopping_items SET section_id='shopping-default' WHERE section_id IS NULL;
UPDATE goals SET section_id='goals-default' WHERE section_id IS NULL;

CREATE TABLE IF NOT EXISTS notebooks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO notebooks (id,name,created_at,updated_at)
SELECT id,name,created_at,updated_at FROM workspace_sections WHERE feature='notebook';
INSERT OR IGNORE INTO notebooks (id,name,created_at,updated_at)
VALUES ('notebook-default','Notebook',strftime('%s','now'),strftime('%s','now'));
UPDATE notebook_notes SET notebook_id='notebook-default' WHERE notebook_id='default';
INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at)
SELECT id,'notebook',name,0,created_at,updated_at FROM notebooks;
