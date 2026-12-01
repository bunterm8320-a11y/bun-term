import { pgTable, text, integer, jsonb, timestamp, primaryKey, index } from 'drizzle-orm/pg-core';

// Collection records: projects, categories, services, brands, testimonials, inquiries, media_library.
// Each row stores the full item as JSON so the frontend types stay the source of truth.
export const cmsRecords = pgTable(
  'cms_records',
  {
    collection: text().notNull(),
    id: text().notNull(),
    data: jsonb().notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [primaryKey({ columns: [t.collection, t.id] }), index('cms_records_collection_order_idx').on(t.collection, t.sortOrder)]
);

// Single content blocks: hero_config, studio_profile, navigation, sections, site_settings, cv_resume_config.
export const cmsContent = pgTable('cms_content', {
  key: text().primaryKey(),
  data: jsonb().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});
