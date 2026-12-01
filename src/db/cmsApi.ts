import { MediaAsset } from '../types';

// Browser client for the /api/cms/* Netlify Function backed by Netlify Database.
// Owner-only calls rely on the Netlify Identity `nf_jwt` cookie, which the browser sends automatically.

export type CmsCollection =
  | 'projects'
  | 'categories'
  | 'services'
  | 'brands'
  | 'testimonials'
  | 'inquiries'
  | 'media_library';

export type CmsContentKey =
  | 'hero_config'
  | 'studio_profile'
  | 'navigation'
  | 'sections'
  | 'site_settings'
  | 'cv_resume_config'
  | 'translation_overrides';

export interface CmsPayload {
  records: Partial<Record<CmsCollection, any[]>>;
  content: Partial<Record<CmsContentKey, any>>;
}

export const MAX_UPLOAD_BYTES = 5.5 * 1024 * 1024;

export class CmsApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/cms/${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init.body && typeof init.body === 'string' ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback =
      res.status === 401 || res.status === 403
        ? 'Your admin session has expired or lacks the admin role. Please sign in again.'
        : `Request failed (${res.status})`;
    throw new CmsApiError(body?.error || fallback, res.status);
  }
  return body as T;
}

const sendJson = (method: string, data: unknown): RequestInit => ({ method, body: JSON.stringify(data) });

export const fetchContent = () => request<CmsPayload>('content', { cache: 'no-store' });

export const fetchSession = () => request<{ isAdmin: boolean; email: string | null }>('session', { cache: 'no-store' });

export const loginSession = (email: string, password: string) =>
  request<{ isAdmin: boolean; email: string | null }>('login', sendJson('POST', { email, password }));

export const logoutSession = () => request<{ ok: true }>('logout', { method: 'POST' });

export const requestPasswordReset = (email: string) =>
  request<{ ok: true }>('password-reset', sendJson('POST', { email }));

export const updateSessionEmail = (email: string) =>
  request<{ ok: true; email: string }>('change-email', sendJson('POST', { email }));

export const putRecord = <T extends { id: string }>(collection: CmsCollection, item: T) =>
  request<{ ok: true }>(`records/${collection}/${encodeURIComponent(item.id)}`, sendJson('PUT', item));

export const putRecords = <T extends { id: string }>(collection: CmsCollection, items: T[]) =>
  request<{ ok: true }>(`records/${collection}`, sendJson('PUT', { items }));

export const deleteRecord = (collection: CmsCollection, id: string) =>
  request<{ ok: true }>(`records/${collection}/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const putContent = (key: CmsContentKey, data: unknown) => request<{ ok: true }>(`content/${key}`, sendJson('PUT', data));

export const submitInquiry = (data: object) =>
  request<{ ok: true; id: string }>('inquiries', sendJson('POST', data));

export const recordProjectLike = (id: string) =>
  request<{ id: string; likes: number }>(`projects/${encodeURIComponent(id)}/like`, { method: 'POST' });

export const recordProjectView = (id: string) =>
  request<{ id: string; views: number }>(`projects/${encodeURIComponent(id)}/view`, { method: 'POST' });

export async function exportDatabaseBackup(): Promise<string> {
  const backup = await request<unknown>('export', { cache: 'no-store' });
  return JSON.stringify(backup, null, 2);
}

export async function importDatabaseBackup(jsonString: string): Promise<void> {
  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Backup file is not valid JSON');
  }
  if (!parsed?.data) throw new Error('Invalid backup file format');
  await request('import', sendJson('POST', parsed));
}

// Uploads raw bytes to Netlify Blobs through the CMS function, reporting upload progress.
export function uploadFile(
  file: Blob,
  name: string,
  options: { library?: boolean; width?: number; height?: number; onProgress?: (p: number) => void } = {}
): Promise<MediaAsset> {
  if (file.size > MAX_UPLOAD_BYTES) {
    return Promise.reject(new CmsApiError('File is larger than the 5.5 MB upload limit', 413));
  }
  const params = new URLSearchParams();
  if (options.library === false) params.set('library', '0');
  if (options.width) params.set('width', String(options.width));
  if (options.height) params.set('height', String(options.height));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/cms/upload${params.size ? `?${params}` : ''}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
    xhr.setRequestHeader('x-file-name', encodeURIComponent(name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) options.onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: any = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as MediaAsset);
      else reject(new CmsApiError(body?.error || `Upload failed (${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => reject(new CmsApiError('Network error during upload', 0));
    xhr.send(file);
  });
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image for optimization'));
    };
    img.src = url;
  });
}

const canvasToBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

// Resizes and compresses images in the browser (WebP, JPEG fallback), then uploads them.
// Videos, GIFs and SVGs are uploaded as-is.
export async function optimizeAndStoreMedia(file: File, onProgress?: (progress: number) => void): Promise<MediaAsset> {
  const isPassthrough = !file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml';
  onProgress?.(10);

  if (isPassthrough) {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new CmsApiError(`"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB — the upload limit is 5.5 MB`, 413);
    }
    const asset = await uploadFile(file, file.name, { onProgress: (p) => onProgress?.(Math.round(10 + p * 85)) });
    onProgress?.(100);
    return asset;
  }

  const img = await loadImage(file);
  onProgress?.(30);

  const MAX_SIDE = 2200;
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  if (width > MAX_SIDE || height > MAX_SIDE) {
    const scale = MAX_SIDE / Math.max(width, height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get 2D canvas context');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  onProgress?.(45);

  let blob = await canvasToBlob(canvas, 'image/webp', 0.88);
  if (!blob || blob.type !== 'image/webp') blob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
  if (blob && blob.size > MAX_UPLOAD_BYTES) blob = await canvasToBlob(canvas, blob.type, 0.7);
  if (!blob) throw new Error('Failed to compress image');

  const baseName = file.name.replace(/\.[^.]+$/, '');
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const asset = await uploadFile(blob, `${baseName}.${ext}`, {
    width,
    height,
    onProgress: (p) => onProgress?.(Math.round(50 + p * 45))
  });
  onProgress?.(100);
  return asset;
}
