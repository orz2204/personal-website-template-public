import { sqliteTable, text, integer, index, uniqueIndex, blob } from 'drizzle-orm/sqlite-core'

export const adminSessions = sqliteTable('admin_sessions', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at').notNull(),
  createdAt: integer('created_at').notNull(),
}, (table) => [index('admin_sessions_expires_idx').on(table.expiresAt)])

export const pinAttempts = sqliteTable('pin_attempts', {
  ip: text('ip').primaryKey(),
  failedCount: integer('failed_count').notNull().default(0),
  blockedUntil: integer('blocked_until').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
})

export const blogPosts = sqliteTable('blog_posts', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  excerpt: text('excerpt').notNull().default(''),
  markdown: text('markdown').notNull().default(''),
  categories: text('categories').notNull().default('[]'),
  tags: text('tags').notNull().default('[]'),
  status: text('status').notNull().default('draft'),
  visibility: text('visibility').notNull().default('private'),
  featured: integer('featured').notNull().default(0),
  coverImage: text('cover_image'),
  publishedAt: integer('published_at'),
  updatedAt: integer('updated_at').notNull(),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  uniqueIndex('blog_posts_slug_idx').on(table.slug),
  index('blog_posts_public_idx').on(table.status, table.visibility, table.publishedAt),
])

export const todoLists = sqliteTable('todo_lists', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const todoTasks = sqliteTable('todo_tasks', {
  id: text('id').primaryKey(),
  listId: text('list_id').notNull(),
  parentId: text('parent_id'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  priority: text('priority').notNull().default('normal'),
  dueAt: integer('due_at'),
  status: text('status').notNull().default('pending'),
  position: integer('position').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  index('todo_tasks_list_idx').on(table.listId),
  index('todo_tasks_parent_idx').on(table.parentId),
])

export const shoppingItems = sqliteTable('shopping_items', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  price: integer('price'),
  currency: text('currency').notNull().default('USD'),
  url: text('url'),
  category: text('category').notNull().default(''),
  priority: text('priority').notNull().default('normal'),
  plannedAt: integer('planned_at'),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('wishlist'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const goals = sqliteTable('goals', {
  id: text('id').primaryKey(),
  parentId: text('parent_id'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  targetAt: integer('target_at'),
  progress: integer('progress').notNull().default(0),
  status: text('status').notNull().default('active'),
  position: integer('position').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const achievements = sqliteTable('achievements', {
  id: text('id').primaryKey(),
  bookId: text('book_id'),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  achievedAt: integer('achieved_at'),
  isCompleted: integer('is_completed').notNull().default(0),
  completedAt: integer('completed_at'),
  icon: text('icon'),
  externalUrl: text('external_url'),
  imageUrl: text('image_url'),
  visibility: text('visibility').notNull().default('private'),
  position: integer('position').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const achievementBooks = sqliteTable('achievement_books', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  isPinned: integer('is_pinned').notNull().default(0),
  isArchived: integer('is_archived').notNull().default(0),
  position: integer('position').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const notebooks = sqliteTable('notebooks', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const notebookFolders = sqliteTable('notebook_folders', {
  id: text('id').primaryKey(),
  notebookId: text('notebook_id').notNull(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const notebookNotes = sqliteTable('notebook_notes', {
  id: text('id').primaryKey(),
  notebookId: text('notebook_id').notNull(),
  folderId: text('folder_id'),
  title: text('title').notNull(),
  markdown: text('markdown').notNull().default(''),
  tags: text('tags').notNull().default('[]'),
  pinned: integer('pinned').notNull().default(0),
  archived: integer('archived').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const files = sqliteTable('files', {
  id: text('id').primaryKey(),
  folderId: text('folder_id'),
  name: text('name').notNull(),
  objectKey: text('object_key').notNull().default(''),
  mimeType: text('mime_type').notNull(),
  size: integer('size').notNull(),
  visibility: text('visibility').notNull().default('private'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const fileContents = sqliteTable('file_contents', {
  fileId: text('file_id').primaryKey().references(() => files.id, { onDelete: 'cascade' }),
  content: blob('content', { mode: 'buffer' }).notNull(),
})

export const fileFolders = sqliteTable('file_folders', {
  id: text('id').primaryKey(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
})

export const ownerProfile = sqliteTable('owner_profile', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  country: text('country').notNull().default('Vietnam'),
  primaryField: text('primary_field').notNull().default('Computer Science'),
  introduction: text('introduction').notNull(),
  longTermDirection: text('long_term_direction').notNull().default(''),
  updatedAt: integer('updated_at').notNull(),
})

export const learningEntries = sqliteTable('learning_entries', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  status: text('status').notNull().default('Learning'),
  progress: integer('progress'),
  visibility: text('visibility').notNull().default('public'),
  position: integer('position').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
  createdAt: integer('created_at').notNull(),
})

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default(''),
  technologies: text('technologies').notNull().default('[]'),
  status: text('status').notNull().default('Idea'),
  startAt: integer('start_at'),
  githubUrl: text('github_url'),
  documentationUrl: text('documentation_url'),
  visibility: text('visibility').notNull().default('private'),
  position: integer('position').notNull().default(0),
  updatedAt: integer('updated_at').notNull(),
  createdAt: integer('created_at').notNull(),
})
