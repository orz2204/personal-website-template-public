UPDATE feed_sources SET category_id='papers' WHERE category_id='cs';
UPDATE feed_sources SET category_id='languages' WHERE category_id='systems';
DELETE FROM feed_categories WHERE id IN ('cs','systems');

INSERT OR IGNORE INTO feed_categories (id,name,description,sort_order,created_at,updated_at) VALUES
('security','Security & Vulnerabilities','Security advisories, CVEs, and vulnerability research.',1,strftime('%s','now'),strftime('%s','now')),
('cpu','CPU & Computer Architecture','Processor design, microarchitecture, and architecture research.',2,strftime('%s','now'),strftime('%s','now')),
('riscv','RISC-V & Open Hardware','RISC-V, open hardware, FPGA, RTL, and EDA.',3,strftime('%s','now'),strftime('%s','now')),
('os','Operating Systems','Kernels, filesystems, memory, virtualization, and operating-systems research.',4,strftime('%s','now'),strftime('%s','now')),
('network','Computer Networks','Protocols, routing, transport, distributed networking, and network architecture.',5,strftime('%s','now'),strftime('%s','now')),
('algorithms','Algorithms & Data Structures','Algorithm design, data structures, complexity, and formal analysis.',6,strftime('%s','now'),strftime('%s','now')),
('languages','Programming Languages','Language design, compilers, type systems, and programming language research.',7,strftime('%s','now'),strftime('%s','now')),
('ce','Computer Engineering','Digital logic, embedded systems, FPGA, VLSI, and hardware verification.',8,strftime('%s','now'),strftime('%s','now')),
('papers','Scientific Papers','Peer-reviewed and preprint research across computing and engineering.',9,strftime('%s','now'),strftime('%s','now'));

UPDATE feed_categories SET name='Security & Vulnerabilities',description='Security advisories, CVEs, and vulnerability research.',sort_order=1,updated_at=strftime('%s','now') WHERE id='security';
UPDATE feed_categories SET name='CPU & Computer Architecture',description='Processor design, microarchitecture, and architecture research.',sort_order=2,updated_at=strftime('%s','now') WHERE id='cpu';
UPDATE feed_categories SET name='RISC-V & Open Hardware',description='RISC-V, open hardware, FPGA, RTL, and EDA.',sort_order=3,updated_at=strftime('%s','now') WHERE id='riscv';
UPDATE feed_categories SET name='Operating Systems',description='Kernels, filesystems, memory, virtualization, and operating-systems research.',sort_order=4,updated_at=strftime('%s','now') WHERE id='os';
UPDATE feed_categories SET name='Computer Networks',description='Protocols, routing, transport, distributed networking, and network architecture.',sort_order=5,updated_at=strftime('%s','now') WHERE id='network';
UPDATE feed_categories SET name='Algorithms & Data Structures',description='Algorithm design, data structures, complexity, and formal analysis.',sort_order=6,updated_at=strftime('%s','now') WHERE id='algorithms';
UPDATE feed_categories SET name='Programming Languages',description='Language design, compilers, type systems, and programming language research.',sort_order=7,updated_at=strftime('%s','now') WHERE id='languages';
UPDATE feed_categories SET name='Computer Engineering',description='Digital logic, embedded systems, FPGA, VLSI, and hardware verification.',sort_order=8,updated_at=strftime('%s','now') WHERE id='ce';
UPDATE feed_categories SET name='Scientific Papers',description='Peer-reviewed and preprint research across computing and engineering.',sort_order=9,updated_at=strftime('%s','now') WHERE id='papers';

INSERT OR IGNORE INTO feed_sources (id,title,feed_url,site_url,description,category_id,feed_type,enabled,refresh_interval,created_at,updated_at) VALUES
('seed-rss-riscv','RISC-V International','https://riscv.org/feed/','https://riscv.org/','', 'riscv','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-linux-kernel','Linux Kernel Releases','https://www.kernel.org/feeds/kdist.xml','https://www.kernel.org/','', 'os','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-cs','arXiv: Computer Science','https://rss.arxiv.org/rss/cs','https://arxiv.org/','', 'papers','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csar','arXiv: Hardware Architecture','https://rss.arxiv.org/rss/cs.AR','https://arxiv.org/','', 'cpu','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csos','arXiv: Operating Systems','https://rss.arxiv.org/rss/cs.OS','https://arxiv.org/','', 'os','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csni','arXiv: Computer Networks','https://rss.arxiv.org/rss/cs.NI','https://arxiv.org/','', 'network','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csds','arXiv: Algorithms & Data Structures','https://rss.arxiv.org/rss/cs.DS','https://arxiv.org/','', 'algorithms','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-cspl','arXiv: Programming Languages','https://rss.arxiv.org/rss/cs.PL','https://arxiv.org/','', 'languages','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csse','arXiv: Software Engineering','https://rss.arxiv.org/rss/cs.SE','https://arxiv.org/','', 'papers','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csdc','arXiv: Distributed Systems','https://rss.arxiv.org/rss/cs.DC','https://arxiv.org/','', 'network','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-cscr','arXiv: Cryptography & Security','https://rss.arxiv.org/rss/cs.CR','https://arxiv.org/','', 'security','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now')),
('seed-rss-arxiv-csce','arXiv: Computational Engineering','https://rss.arxiv.org/rss/cs.CE','https://arxiv.org/','', 'ce','RSS 2.0',1,3600,strftime('%s','now'),strftime('%s','now'));
