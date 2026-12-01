import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { getUser } from '@netlify/identity';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { cmsContent, cmsRecords } from '../../db/schema.js';
import {
  INITIAL_PROJECTS,
  INITIAL_CATEGORIES,
  INITIAL_HERO_CONFIG,
  SERVICES_LIST,
  INITIAL_BRANDS,
  INITIAL_TESTIMONIALS,
  INITIAL_STUDIO_PROFILE,
  INITIAL_NAVIGATION,
  INITIAL_SECTIONS,
  INITIAL_SITE_SETTINGS,
  INITIAL_CV_CONFIG,
  INITIAL_MEDIA
} from '../../src/data/initialData.js';

const COLLECTIONS = ['projects', 'categories', 'services', 'brands', 'testimonials', 'inquiries', 'media_library'] as const;
type Collection = (typeof COLLECTIONS)[number];

// Collections visitors can read. Inquiries and the media library are owner-only.
const PUBLIC_COLLECTIONS: Collection[] = ['projects', 'categories', 'services', 'brands', 'testimonials'];

const CONTENT_KEYS = ['hero_config', 'studio_profile', 'navigation', 'sections', 'site_settings', 'cv_resume_config', 'translation_overrides'] as const;
type ContentKey = (typeof CONTENT_KEYS)[number];

const SEED_FLAG = 'is_db_seeded';
const MAX_UPLOAD_BYTES = 5.5 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = /^(image\/(jpeg|png|webp|gif|svg\+xml|avif)|video\/(mp4|webm|quicktime)|application\/pdf)$/;

const mediaStore = () => getStore('media');

type Item = Record<string, unknown> & { id: string };

const json = (data: unknown, status = 200) => Response.json(data, { status });
const error = (message: string, status: number) => json({ error: message }, status);

const isCollection = (value: string): value is Collection => (COLLECTIONS as readonly string[]).includes(value);
const isContentKey = (value: string): value is ContentKey => (CONTENT_KEYS as readonly string[]).includes(value);

const isItem = (value: unknown): value is Item =>
  !!value && typeof value === 'object' && !Array.isArray(value) && typeof (value as Item).id === 'string' && (value as Item).id.length > 0;

const toRow = (collection: Collection, item: Item, index = 0) => ({
  collection,
  id: item.id,
  data: item,
  sortOrder: typeof item.order === 'number' ? item.order : index
});

async function upsertRecords(collection: Collection, items: Item[]) {
  if (items.length === 0) return;
  await db
    .insert(cmsRecords)
    .values(items.map((item, idx) => toRow(collection, item, idx)))
    .onConflictDoUpdate({
      target: [cmsRecords.collection, cmsRecords.id],
      set: { data: sql`excluded.data`, sortOrder: sql`excluded.sort_order`, updatedAt: sql`now()` }
    });
}

async function setContent(key: string, data: unknown) {
  await db
    .insert(cmsContent)
    .values({ key, data })
    .onConflictDoUpdate({ target: cmsContent.key, set: { data, updatedAt: sql`now()` } });
}

// Fills an empty database with the bundled starter content. Safe to run concurrently.
async function ensureSeeded() {
  const [flag] = await db.select({ key: cmsContent.key }).from(cmsContent).where(eq(cmsContent.key, SEED_FLAG));
  if (flag) return;

  const seedCollections: [Collection, Item[]][] = [
    ['projects', INITIAL_PROJECTS as unknown as Item[]],
    ['categories', INITIAL_CATEGORIES as unknown as Item[]],
    ['services', SERVICES_LIST as unknown as Item[]],
    ['brands', INITIAL_BRANDS as unknown as Item[]],
    ['testimonials', INITIAL_TESTIMONIALS as unknown as Item[]],
    ['media_library', INITIAL_MEDIA as unknown as Item[]]
  ];
  const seedContent: [ContentKey, unknown][] = [
    ['hero_config', INITIAL_HERO_CONFIG],
    ['studio_profile', INITIAL_STUDIO_PROFILE],
    ['navigation', INITIAL_NAVIGATION],
    ['sections', INITIAL_SECTIONS],
    ['site_settings', INITIAL_SITE_SETTINGS],
    ['cv_resume_config', INITIAL_CV_CONFIG],
    ['translation_overrides', { en: {}, km: {} }]
  ];

  for (const [collection, items] of seedCollections) {
    await db.insert(cmsRecords).values(items.map((item, idx) => toRow(collection, item, idx))).onConflictDoNothing();
  }
  await db.insert(cmsContent).values(seedContent.map(([key, data]) => ({ key, data }))).onConflictDoNothing();
  await db.insert(cmsContent).values({ key: SEED_FLAG, data: true }).onConflictDoNothing();
}

async function readCollection(collection: Collection): Promise<Item[]> {
  const rows = await db
    .select({ data: cmsRecords.data })
    .from(cmsRecords)
    .where(eq(cmsRecords.collection, collection))
    .orderBy(asc(cmsRecords.sortOrder), asc(cmsRecords.createdAt));
  return rows.map((r) => r.data as Item);
}

async function readAll(isAdmin: boolean) {
  const collections = isAdmin ? [...COLLECTIONS] : PUBLIC_COLLECTIONS;
  const records: Partial<Record<Collection, Item[]>> = {};
  for (const collection of collections) {
    const items = await readCollection(collection);
    // Hidden items stay private until the owner publishes them.
    records[collection] = isAdmin ? items : items.filter((item) => item.visible !== false);
  }
  if (records.inquiries) {
    records.inquiries.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  }

  const contentRows = await db.select().from(cmsContent);
  const content: Partial<Record<ContentKey, unknown>> = {};
  for (const row of contentRows) {
    if (isContentKey(row.key)) content[row.key] = row.data;
  }
  return { records, content };
}

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

async function createInquiry(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return error('Invalid request body', 400);

  // Honeypot field: bots fill it, people never see it.
  if (str(body.website, 200)) return json({ ok: true }, 201);

  const clientName = str(body.clientName, 120);
  const email = str(body.email, 200);
  if (!clientName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return error('Please provide your name and a valid email address', 400);
  }

  const inquiry = {
    id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    clientName,
    email,
    company: str(body.company, 160),
    service: str(body.service, 120) || 'General',
    timeline: str(body.timeline, 80),
    budget: str(body.budget, 80),
    message: str(body.message, 5000) || 'Interested in starting a new design engagement.',
    date: new Date().toISOString().split('T')[0],
    status: 'New'
  };
  await db.insert(cmsRecords).values({ collection: 'inquiries', id: inquiry.id, data: inquiry, sortOrder: 0 });
  return json({ ok: true, id: inquiry.id }, 201);
}

async function bumpProjectCounter(id: string, field: 'likes' | 'views') {
  const [row] = await db
    .update(cmsRecords)
    .set({
      data: sql`jsonb_set(${cmsRecords.data}, ${`{${field}}`}::text[], to_jsonb(coalesce((${cmsRecords.data}->>${field})::int, 0) + 1))`
    })
    .where(and(eq(cmsRecords.collection, 'projects'), eq(cmsRecords.id, id)))
    .returning({ data: cmsRecords.data });
  if (!row) return error('Project not found', 404);
  return json({ id, [field]: (row.data as Item)[field] });
}

async function uploadMedia(req: Request) {
  const contentType = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_UPLOAD_TYPES.test(contentType)) return error('Unsupported file type', 415);

  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_UPLOAD_BYTES) return error('File is larger than the 5.5 MB upload limit', 413);

  const body = await req.arrayBuffer();
  if (body.byteLength === 0) return error('Empty upload', 400);
  if (body.byteLength > MAX_UPLOAD_BYTES) return error('File is larger than the 5.5 MB upload limit', 413);

  const url = new URL(req.url);
  const rawName = decodeURIComponent(req.headers.get('x-file-name') || 'upload');
  const name = rawName.replace(/[^\w.\- ]+/g, '_').slice(0, 160) || 'upload';
  const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  await mediaStore().set(id, body, { metadata: { contentType, name } });

  const width = Number(url.searchParams.get('width')) || undefined;
  const height = Number(url.searchParams.get('height')) || undefined;
  const asset: Item = {
    id,
    name,
    type: contentType.startsWith('video/') ? 'video' : contentType === 'application/pdf' ? 'document' : 'image',
    mimeType: contentType,
    size: body.byteLength,
    dataUrl: `/api/media/${id}`,
    uploadDate: new Date().toISOString().split('T')[0],
    ...(width ? { width } : {}),
    ...(height ? { height } : {})
  };

  // PDFs (the CV) are stored as files but are not shown in the image/video library.
  if (url.searchParams.get('library') !== '0') {
    await db.insert(cmsRecords).values({ collection: 'media_library', id, data: asset, sortOrder: 0 });
  }
  return json(asset, 201);
}

async function deleteRecord(collection: Collection, id: string) {
  const [removed] = await db
    .delete(cmsRecords)
    .where(and(eq(cmsRecords.collection, collection), eq(cmsRecords.id, id)))
    .returning({ data: cmsRecords.data });
  const url = removed && (removed.data as Item).dataUrl;
  if (collection === 'media_library' && typeof url === 'string' && url.startsWith('/api/media/')) {
    await mediaStore().delete(id);
  }
  return json({ ok: true });
}

async function importBackup(req: Request) {
  const parsed = await req.json().catch(() => null);
  const data = parsed?.data;
  if (!data || typeof data !== 'object') return error('Invalid backup file format', 400);

  const collectionKeys: [Collection, string][] = [
    ['projects', 'projects'],
    ['categories', 'categories'],
    ['services', 'services'],
    ['brands', 'brands'],
    ['testimonials', 'testimonials'],
    ['inquiries', 'inquiries'],
    ['media_library', 'mediaLibrary']
  ];
  const contentKeys: [ContentKey, string][] = [
    ['hero_config', 'heroConfig'],
    ['studio_profile', 'studioProfile'],
    ['navigation', 'navigation'],
    ['sections', 'sections'],
    ['site_settings', 'siteSettings'],
    ['cv_resume_config', 'cvResumeConfig'],
    ['translation_overrides', 'translationOverrides']
  ];

  await db.transaction(async (tx) => {
    for (const [collection, key] of collectionKeys) {
      const items = data[key];
      if (!Array.isArray(items)) continue;
      const valid = items.filter(isItem);
      await tx.delete(cmsRecords).where(eq(cmsRecords.collection, collection));
      if (valid.length > 0) {
        await tx
          .insert(cmsRecords)
          .values(valid.map((item, idx) => toRow(collection, item, idx)))
          .onConflictDoNothing();
      }
    }
    for (const [key, backupKey] of contentKeys) {
      const value = data[backupKey];
      if (value === undefined || value === null) continue;
      await tx
        .insert(cmsContent)
        .values({ key, data: value })
        .onConflictDoUpdate({ target: cmsContent.key, set: { data: value, updatedAt: sql`now()` } });
    }
  });
  return json({ ok: true });
}

async function exportBackup() {
  const { records, content } = await readAll(true);
  return json({
    exportedAt: new Date().toISOString(),
    version: 4,
    data: {
      projects: records.projects ?? [],
      categories: records.categories ?? [],
      services: records.services ?? [],
      brands: records.brands ?? [],
      testimonials: records.testimonials ?? [],
      inquiries: records.inquiries ?? [],
      mediaLibrary: records.media_library ?? [],
      heroConfig: content.hero_config,
      studioProfile: content.studio_profile,
      navigation: content.navigation,
      sections: content.sections,
      siteSettings: content.site_settings,
      cvResumeConfig: content.cv_resume_config,
      translationOverrides: content.translation_overrides
    }
  });
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const segments = url.pathname.replace(/^\/api\/cms\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const method = req.method.toUpperCase();

  try {
    await ensureSeeded();

    const user = await getUser();
    const isAdmin = !!user?.roles?.includes('admin');

    // --- Public endpoints ---
    if (method === 'GET' && segments[0] === 'session') {
      return json({ isAdmin, email: isAdmin ? user?.email ?? null : null });
    }

    if (method === 'GET' && segments[0] === 'content') {
      const payload = await readAll(isAdmin);
      return new Response(JSON.stringify(payload), {
        headers: { 'content-type': 'application/json', 'cache-control': 'private, no-store' }
      });
    }

    if (method === 'POST' && segments[0] === 'inquiries' && segments.length === 1) {
      return createInquiry(req);
    }

    if (method === 'POST' && segments[0] === 'projects' && segments.length === 3) {
      const action = segments[2];
      if (action === 'like') return bumpProjectCounter(segments[1], 'likes');
      if (action === 'view') return bumpProjectCounter(segments[1], 'views');
    }

    // --- Owner-only endpoints ---
    if (!user) return error('Sign in required', 401);
    if (!isAdmin) return error('Admin role required', 403);

    // Cookie-authenticated writes must come from this site.
    const origin = req.headers.get('origin');
    if (method !== 'GET' && origin && origin !== url.origin) return error('Cross-origin request rejected', 403);

    if (method === 'GET' && segments[0] === 'export') return exportBackup();
    if (method === 'POST' && segments[0] === 'import') return importBackup(req);
    if (method === 'POST' && segments[0] === 'upload') return uploadMedia(req);

    if (segments[0] === 'content' && segments.length === 2) {
      const key = segments[1];
      if (!isContentKey(key)) return error('Unknown content key', 400);
      if (method !== 'PUT') return error('Method not allowed', 405);
      const body = await req.json().catch(() => undefined);
      if (body === undefined || body === null) return error('Invalid content body', 400);
      await setContent(key, body);
      return json({ ok: true });
    }

    if (segments[0] === 'records' && segments.length >= 2) {
      const collection = segments[1];
      if (!isCollection(collection)) return error('Unknown collection', 400);

      // PUT /records/:collection  -> bulk upsert (used for reordering)
      if (method === 'PUT' && segments.length === 2) {
        const body = await req.json().catch(() => null);
        const items = Array.isArray(body?.items) ? body.items.filter(isItem) : null;
        if (!items) return error('Expected { items: [...] }', 400);
        await upsertRecords(collection, items);
        return json({ ok: true });
      }

      const id = segments[2];
      if (!id || segments.length !== 3) return error('Not found', 404);

      if (method === 'PUT') {
        const body = await req.json().catch(() => null);
        if (!isItem(body) || body.id !== id) return error('Record id mismatch', 400);
        await upsertRecords(collection, [body]);
        return json({ ok: true });
      }
      if (method === 'DELETE') return deleteRecord(collection, id);
      return error('Method not allowed', 405);
    }

    return error('Not found', 404);
  } catch (err) {
    console.error('CMS API error', err);
    return error('Something went wrong on the server', 500);
  }
};

export const config: Config = {
  path: '/api/cms/*'
};
