import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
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
} from './src/data/initialData.ts';

const COLLECTIONS = [
  'projects',
  'categories',
  'services',
  'brands',
  'testimonials',
  'inquiries',
  'media_library'
] as const;
type Collection = (typeof COLLECTIONS)[number];

const PUBLIC_COLLECTIONS: Collection[] = ['projects', 'categories', 'services', 'brands', 'testimonials'];

const CONTENT_KEYS = [
  'hero_config',
  'studio_profile',
  'navigation',
  'sections',
  'site_settings',
  'cv_resume_config',
  'translation_overrides'
] as const;
type ContentKey = (typeof CONTENT_KEYS)[number];

type Item = Record<string, unknown> & { id: string };

const MAX_UPLOAD_BYTES = 5.5 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = /^(image\/(jpeg|png|webp|gif|svg\+xml|avif)|video\/(mp4|webm|quicktime)|application\/pdf)$/;
const SESSION_COOKIE = 'cms_session';

const isCollection = (value: string): value is Collection => (COLLECTIONS as readonly string[]).includes(value);
const isContentKey = (value: string): value is ContentKey => (CONTENT_KEYS as readonly string[]).includes(value);
const isItem = (value: unknown): value is Item =>
  !!value && typeof value === 'object' && !Array.isArray(value) && typeof (value as Item).id === 'string' && (value as Item).id.length > 0;
const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const param = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

const normalizeAssetUrl = (value: string): string =>
  value.startsWith('/public/assets/') ? value.replace(/^\/public/, '') : value;

function normalizeAssetUrls<T>(input: T): T {
  if (typeof input === 'string') {
    return normalizeAssetUrl(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => normalizeAssetUrls(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      out[k] = normalizeAssetUrls(v);
    }
    return out as T;
  }
  return input;
}

// In-memory CMS database and blob store (replaces Netlify DB & Blobs in AI Studio)
const clone = <T>(val: T): T => normalizeAssetUrls(JSON.parse(JSON.stringify(val)));

const recordsStore = new Map<Collection, Item[]>([
  ['projects', clone(INITIAL_PROJECTS) as unknown as Item[]],
  ['categories', clone(INITIAL_CATEGORIES) as unknown as Item[]],
  ['services', clone(SERVICES_LIST) as unknown as Item[]],
  ['brands', clone(INITIAL_BRANDS) as unknown as Item[]],
  ['testimonials', clone(INITIAL_TESTIMONIALS) as unknown as Item[]],
  ['inquiries', []],
  ['media_library', clone(INITIAL_MEDIA) as unknown as Item[]]
]);

const contentStore = new Map<ContentKey, unknown>([
  ['hero_config', clone(INITIAL_HERO_CONFIG)],
  ['studio_profile', clone(INITIAL_STUDIO_PROFILE)],
  ['navigation', clone(INITIAL_NAVIGATION)],
  ['sections', clone(INITIAL_SECTIONS)],
  ['site_settings', clone(INITIAL_SITE_SETTINGS)],
  ['cv_resume_config', clone(INITIAL_CV_CONFIG)],
  ['translation_overrides', { en: {}, km: {} }]
]);

const mediaBlobs = new Map<string, { data: Buffer; contentType: string; name: string }>();
const sessions = new Map<string, { email: string }>();

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function getSession(req: Request): { token: string; email: string } | null {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  return { token, email: session.email };
}

function readAll(isAdmin: boolean) {
  const collections = isAdmin ? [...COLLECTIONS] : PUBLIC_COLLECTIONS;
  const records: Partial<Record<Collection, Item[]>> = {};
  for (const collection of collections) {
    const items = clone(recordsStore.get(collection) ?? []);
    records[collection] = isAdmin ? items : items.filter((item) => item.visible !== false);
  }
  if (records.inquiries) {
    records.inquiries.sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  }
  const content: Partial<Record<ContentKey, unknown>> = {};
  for (const key of CONTENT_KEYS) {
    if (contentStore.has(key)) {
      content[key] = clone(contentStore.get(key));
    }
  }
  return { records, content };
}

function upsertRecords(collection: Collection, items: Item[]) {
  if (items.length === 0) return;
  const existing = recordsStore.get(collection) ?? [];
  const byId = new Map<string, Item>(existing.map((it) => [it.id, it]));
  for (const item of items) {
    byId.set(item.id, clone(item));
  }
  const merged = Array.from(byId.values()).sort((a, b) => {
    const ao = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
    return ao - bo;
  });
  recordsStore.set(collection, merged);
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Media delivery route (replaces Netlify Blobs endpoint)
  app.get('/api/media/:id', (req: Request, res: Response) => {
    const id = param(req.params.id);
    if (!id || !/^media-[\w-]+$/.test(id)) {
      res.status(404).send('Not found');
      return;
    }
    const blob = mediaBlobs.get(id);
    if (!blob) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('content-type', blob.contentType || 'application/octet-stream');
    res.setHeader('cache-control', 'public, max-age=31536000, immutable');
    res.setHeader('x-content-type-options', 'nosniff');
    if (blob.contentType === 'application/pdf' && blob.name) {
      res.setHeader('content-disposition', `inline; filename="${blob.name.replace(/"/g, '')}"`);
    }
    if (blob.contentType === 'image/svg+xml') {
      res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'");
    }
    res.send(blob.data);
  });

  // Upload endpoint handles raw binary payload
  app.post(
    '/api/cms/upload',
    express.raw({ type: '*/*', limit: '6mb' }),
    (req: Request, res: Response) => {
      const session = getSession(req);
      if (!session) {
        res.status(401).json({ error: 'Sign in required' });
        return;
      }

      const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_UPLOAD_TYPES.test(contentType)) {
        res.status(415).json({ error: 'Unsupported file type' });
        return;
      }

      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (body.byteLength === 0) {
        res.status(400).json({ error: 'Empty upload' });
        return;
      }
      if (body.byteLength > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'File is larger than the 5.5 MB upload limit' });
        return;
      }

      const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'upload'));
      const name = rawName.replace(/[^\w.\- ]+/g, '_').slice(0, 160) || 'upload';
      const id = `media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      mediaBlobs.set(id, { data: body, contentType, name });

      const width = Number(req.query.width) || undefined;
      const height = Number(req.query.height) || undefined;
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

      if (req.query.library !== '0') {
        const list = recordsStore.get('media_library') ?? [];
        recordsStore.set('media_library', [asset, ...list]);
      }

      res.status(201).json(asset);
    }
  );

  // JSON parser for all remaining /api/cms/* routes
  app.use('/api/cms', express.json({ limit: '10mb' }));

  // Session & auth routes
  app.get('/api/cms/session', (req: Request, res: Response) => {
    const session = getSession(req);
    res.json({ isAdmin: !!session, email: session ? session.email : null });
  });

  app.post('/api/cms/login', (req: Request, res: Response) => {
    const email = str(req.body?.email, 200);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    const configuredEmail = process.env.ADMIN_EMAIL?.trim();
    const configuredPassword = process.env.ADMIN_PASSWORD;
    if (configuredEmail && configuredPassword) {
      if (email.toLowerCase() !== configuredEmail.toLowerCase() || password !== configuredPassword) {
        res.status(401).json({ error: 'Incorrect email or password.' });
        return;
      }
    }

    const token = crypto.randomUUID();
    sessions.set(token, { email });
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`);
    res.json({ isAdmin: true, email });
  });

  app.post('/api/cms/logout', (req: Request, res: Response) => {
    const session = getSession(req);
    if (session) sessions.delete(session.token);
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.json({ ok: true });
  });

  app.post('/api/cms/password-reset', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/cms/change-email', (req: Request, res: Response) => {
    const session = getSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    const email = str(req.body?.email, 200);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    sessions.set(session.token, { email });
    res.json({ ok: true, email });
  });

  // Public content endpoints
  app.get('/api/cms/content', (req: Request, res: Response) => {
    const session = getSession(req);
    res.setHeader('cache-control', 'private, no-store');
    res.json(readAll(!!session));
  });

  app.post('/api/cms/inquiries', (req: Request, res: Response) => {
    const body = req.body;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Invalid request body' });
      return;
    }
    if (str(body.website, 200)) {
      res.status(201).json({ ok: true });
      return;
    }
    const clientName = str(body.clientName, 120);
    const email = str(body.email, 200);
    if (!clientName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide your name and a valid email address' });
      return;
    }
    const inquiry: Item = {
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
    const list = recordsStore.get('inquiries') ?? [];
    recordsStore.set('inquiries', [inquiry, ...list]);
    res.status(201).json({ ok: true, id: inquiry.id });
  });

  app.post('/api/cms/projects/:id/:action', (req: Request, res: Response) => {
    const id = param(req.params.id);
    const action = param(req.params.action);
    if (action !== 'like' && action !== 'view') {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    const field = action === 'like' ? 'likes' : 'views';
    const projects = recordsStore.get('projects') ?? [];
    const target = projects.find((p) => p.id === id);
    if (!target) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const nextValue = (typeof target[field] === 'number' ? (target[field] as number) : 0) + 1;
    target[field] = nextValue;
    res.json({ id, [field]: nextValue });
  });

  // Owner-only CMS endpoints
  app.use('/api/cms', (req: Request, res: Response, next) => {
    const session = getSession(req);
    if (!session) {
      res.status(401).json({ error: 'Sign in required' });
      return;
    }
    next();
  });

  app.get('/api/cms/export', (_req: Request, res: Response) => {
    const { records, content } = readAll(true);
    res.json({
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
  });

  app.post('/api/cms/import', (req: Request, res: Response) => {
    const data = req.body?.data;
    if (!data || typeof data !== 'object') {
      res.status(400).json({ error: 'Invalid backup file format' });
      return;
    }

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

    for (const [collection, key] of collectionKeys) {
      const items = data[key];
      if (!Array.isArray(items)) continue;
      recordsStore.set(collection, clone(items.filter(isItem)));
    }
    for (const [key, backupKey] of contentKeys) {
      const value = data[backupKey];
      if (value !== undefined && value !== null) {
        contentStore.set(key, clone(value));
      }
    }
    res.json({ ok: true });
  });

  app.put('/api/cms/content/:key', (req: Request, res: Response) => {
    const key = param(req.params.key);
    if (!isContentKey(key)) {
      res.status(400).json({ error: 'Unknown content key' });
      return;
    }
    if (req.body === undefined || req.body === null) {
      res.status(400).json({ error: 'Invalid content body' });
      return;
    }
    contentStore.set(key, clone(req.body));
    res.json({ ok: true });
  });

  app.put('/api/cms/records/:collection', (req: Request, res: Response) => {
    const collection = param(req.params.collection);
    if (!isCollection(collection)) {
      res.status(400).json({ error: 'Unknown collection' });
      return;
    }
    const items = Array.isArray(req.body?.items) ? req.body.items.filter(isItem) : null;
    if (!items) {
      res.status(400).json({ error: 'Expected { items: [...] }' });
      return;
    }
    upsertRecords(collection, items);
    res.json({ ok: true });
  });

  app.put('/api/cms/records/:collection/:id', (req: Request, res: Response) => {
    const collection = param(req.params.collection);
    const id = param(req.params.id);
    if (!isCollection(collection)) {
      res.status(400).json({ error: 'Unknown collection' });
      return;
    }
    if (!isItem(req.body) || req.body.id !== id) {
      res.status(400).json({ error: 'Record id mismatch' });
      return;
    }
    upsertRecords(collection, [req.body]);
    res.json({ ok: true });
  });

  app.delete('/api/cms/records/:collection/:id', (req: Request, res: Response) => {
    const collection = param(req.params.collection);
    const id = param(req.params.id);
    if (!isCollection(collection)) {
      res.status(400).json({ error: 'Unknown collection' });
      return;
    }
    const existing = recordsStore.get(collection) ?? [];
    const removed = existing.find((it) => it.id === id);
    recordsStore.set(
      collection,
      existing.filter((it) => it.id !== id)
    );
    const url = removed?.dataUrl;
    if (collection === 'media_library' && typeof url === 'string' && url.startsWith('/api/media/')) {
      mediaBlobs.delete(id);
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Not found' });
  });

  const injectInitialCmsHtml = (html: string, req: Request): string => {
    const session = getSession(req);
    const initialDataJson = JSON.stringify(readAll(!!session)).replace(/</g, '\\u003c');
    const initialSessionJson = JSON.stringify({
      isAdmin: !!session,
      email: session ? session.email : null
    }).replace(/</g, '\\u003c');
    const injection = `<script>window.__INITIAL_CMS_DATA__=${initialDataJson};window.__INITIAL_CMS_SESSION__=${initialSessionJson};</script>`;
    return html.includes('</head>') ? html.replace('</head>', `${injection}</head>`) : `${injection}${html}`;
  };

  const isHtmlPageRequest = (req: Request): boolean => {
    if (req.method !== 'GET') return false;
    const reqPath = req.path || '/';
    if (
      reqPath.startsWith('/api') ||
      reqPath.startsWith('/@') ||
      reqPath.startsWith('/src/') ||
      reqPath.startsWith('/node_modules/') ||
      reqPath.startsWith('/assets/')
    ) {
      return false;
    }
    if (/\.[a-z0-9]+$/i.test(reqPath) && !reqPath.endsWith('.html')) {
      return false;
    }
    const accept = req.headers.accept || '';
    return accept.includes('text/html') || reqPath === '/' || reqPath.endsWith('.html');
  };

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });

    app.use(async (req: Request, res: Response, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve('index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const withCms = injectInitialCmsHtml(template, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withCms);
        res.status(200).setHeader('Content-Type', 'text/html').setHeader('Cache-Control', 'private, no-store').send(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir, { index: false }));
    app.use((req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const template = fs.readFileSync(indexFile, 'utf-8');
        const html = injectInitialCmsHtml(template, req);
        res.status(200).setHeader('Content-Type', 'text/html').setHeader('Cache-Control', 'private, no-store').send(html);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
