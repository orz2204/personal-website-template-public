INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-cpp','C++','Systems and performance-focused programming','Systems Programming','Learning','public',1,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-cpp');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-rust','Rust','Safe systems programming','Systems Programming','Learning','public',2,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-rust');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-dsa','Data Structures & Algorithms','Core problem-solving foundations','Algorithms','Learning','public',3,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-dsa');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-cp','Competitive Programming','Practice and reasoning','Algorithms','Learning','public',4,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-cp');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-math','Mathematics','Discrete and technical foundations','Mathematics','Learning','public',5,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-math');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-arch','Computer Architecture','Processor and memory systems','Hardware','Learning','public',6,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-arch');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-os','Operating Systems','Kernel and systems concepts','Systems','Learning','public',7,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-os');
INSERT INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at)
SELECT 'learn-net','Computer Networks','Protocols and network architecture','Networking','Learning','public',8,strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM learning_entries WHERE id='learn-net');

INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-arch','Computer Architecture','CPU architecture, processor microarchitecture, out-of-order execution, cache hierarchies, RISC-V, OpenPOWER, x86, ARM, and hardware-software interaction.',1,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-arch');
INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-os','Operating Systems','Operating system architecture, kernel concepts, memory management, filesystems, security, Linux, OpenBSD, and NixOS.',2,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-os');
INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-sys','Systems Programming','C++, Rust, low-level programming, performance optimization, compilers, and programming language concepts.',3,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-sys');
INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-net','Computer Networks','IPv6, DNS, routing, network architecture, WireGuard, and network security.',4,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-net');
INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-math','Algorithms & Mathematics','Competitive programming, data structures, algorithms, dynamic programming, graph theory, number theory, and discrete mathematics.',5,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-math');
INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at)
SELECT 'interest-hw','Hardware Design','Digital logic, RISC-V processor exploration, FPGA, EDA tools, and computer hardware experimentation.',6,'public',strftime('%s','now'),strftime('%s','now')
WHERE NOT EXISTS (SELECT 1 FROM interest_categories WHERE id='interest-hw');
