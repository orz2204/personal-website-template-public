ALTER TABLE owner_profile ADD COLUMN profile_markdown TEXT NOT NULL DEFAULT '';
ALTER TABLE owner_profile ADD COLUMN avatar_url TEXT;

UPDATE owner_profile
SET profile_markdown =
  CASE
    WHEN trim(profile_markdown) <> '' THEN profile_markdown
    ELSE '# Introduction' || char(10) || char(10) || introduction ||
      CASE WHEN trim(long_term_direction) <> ''
        THEN char(10) || char(10) || '## Long-term Direction' || char(10) || char(10) || long_term_direction
        ELSE '' END
  END;

UPDATE owner_profile
SET profile_markdown = profile_markdown ||
  CASE WHEN EXISTS (SELECT 1 FROM interest_categories WHERE visibility='public')
    THEN char(10) || char(10) || '## Areas of Interest' || char(10) || char(10) ||
      (SELECT group_concat('- **' || name || '**' || CASE WHEN trim(description)<>'' THEN ': ' || description ELSE '' END, char(10) || char(10))
       FROM (SELECT name,description FROM interest_categories WHERE visibility='public' ORDER BY position))
    ELSE '' END ||
  CASE WHEN EXISTS (SELECT 1 FROM learning_entries WHERE visibility='public')
    THEN char(10) || char(10) || '## Currently Learning' || char(10) || char(10) ||
      (SELECT group_concat('- **' || name || '**' || CASE WHEN trim(description)<>'' THEN ': ' || description ELSE '' END, char(10))
       FROM (SELECT name,description FROM learning_entries WHERE visibility='public' ORDER BY position))
    ELSE '' END ||
  CASE WHEN EXISTS (SELECT 1 FROM projects WHERE visibility='public')
    THEN char(10) || char(10) || '## Projects & Experiments' || char(10) || char(10) ||
      (SELECT group_concat('- **' || name || '** (' || status || ')' || CASE WHEN trim(description)<>'' THEN ': ' || description ELSE '' END, char(10))
       FROM (SELECT name,status,description FROM projects WHERE visibility='public' ORDER BY position))
    ELSE '' END
WHERE id='owner';

ALTER TABLE blog_posts ADD COLUMN categories TEXT NOT NULL DEFAULT '[]';
ALTER TABLE blog_posts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
