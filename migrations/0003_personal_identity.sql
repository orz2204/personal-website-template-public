CREATE TABLE IF NOT EXISTS owner_profile (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Vietnam',
  primary_field TEXT NOT NULL DEFAULT 'Computer Science',
  introduction TEXT NOT NULL,
  long_term_direction TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS interest_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'public',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS learning_entries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Learning',
  progress INTEGER,
  visibility TEXT NOT NULL DEFAULT 'public',
  position INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  technologies TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'Idea',
  start_at INTEGER,
  github_url TEXT,
  documentation_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'private',
  position INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS learning_visibility_idx ON learning_entries(visibility, position);
CREATE INDEX IF NOT EXISTS projects_visibility_idx ON projects(visibility, position);
