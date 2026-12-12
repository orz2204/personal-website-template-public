CREATE TABLE IF NOT EXISTS feed_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  parent_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS feed_sources (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  feed_url TEXT NOT NULL UNIQUE,
  site_url TEXT,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT,
  feed_type TEXT NOT NULL DEFAULT 'unknown',
  enabled INTEGER NOT NULL DEFAULT 1,
  refresh_interval INTEGER NOT NULL DEFAULT 3600,
  last_fetched_at INTEGER,
  last_successful_fetch_at INTEGER,
  last_error TEXT,
  article_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS feed_sources_category_idx ON feed_sources(category_id);

CREATE TABLE IF NOT EXISTS feed_articles (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  guid TEXT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  published_at INTEGER,
  updated_at INTEGER,
  fetched_at INTEGER NOT NULL,
  content_hash TEXT NOT NULL DEFAULT '',
  cve_id TEXT,
  cvss_score TEXT,
  severity TEXT,
  cwe TEXT,
  doi TEXT,
  arxiv_id TEXT,
  conference TEXT,
  keywords TEXT NOT NULL DEFAULT '[]',
  UNIQUE(source_id,guid)
);
CREATE INDEX IF NOT EXISTS feed_articles_published_idx ON feed_articles(published_at DESC);
CREATE INDEX IF NOT EXISTS feed_articles_source_idx ON feed_articles(source_id);

CREATE TABLE IF NOT EXISTS article_states (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL UNIQUE,
  is_read INTEGER NOT NULL DEFAULT 0,
  is_starred INTEGER NOT NULL DEFAULT 0,
  read_at INTEGER,
  starred_at INTEGER
);

CREATE TABLE IF NOT EXISTS research_collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS saved_research (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL UNIQUE,
  collection_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO feed_categories (id,name,description,sort_order,created_at,updated_at) VALUES
('security','Security & Vulnerabilities','CVEs, security advisories, and vulnerability updates.',1,strftime('%s','now'),strftime('%s','now')),
('cpu','CPU & Computer Architecture','Processor, cache, microarchitecture, and semiconductor developments.',2,strftime('%s','now'),strftime('%s','now')),
('riscv','RISC-V & Open Hardware','RISC-V, FPGA, RTL, EDA, and open hardware.',3,strftime('%s','now'),strftime('%s','now')),
('cs','Computer Science','Algorithms, AI, systems, languages, compilers, and theory.',4,strftime('%s','now'),strftime('%s','now')),
('ce','Computer Engineering','Digital logic, embedded systems, FPGA, VLSI, and hardware verification.',5,strftime('%s','now'),strftime('%s','now')),
('os','Operating Systems','Linux, OpenBSD, kernels, filesystems, memory, and OS research.',6,strftime('%s','now'),strftime('%s','now')),
('network','Computer Networks','IPv6, DNS, BGP, TCP/IP, QUIC, and network architecture.',7,strftime('%s','now'),strftime('%s','now')),
('systems','Systems Programming','C++, Rust, low-level programming, compilers, and performance.',8,strftime('%s','now'),strftime('%s','now')),
('papers','Scientific Papers & Publications','Computer science and engineering papers and conference publications.',9,strftime('%s','now'),strftime('%s','now'));
