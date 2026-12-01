import type { Config, Context } from '@netlify/functions';
import { getStore } from '@netlify/blobs';

// Serves uploaded images, videos and the CV PDF stored in Netlify Blobs.
export default async (req: Request, context: Context) => {
  const id = context.params.id;
  if (!id || !/^media-[\w-]+$/.test(id)) return new Response('Not found', { status: 404 });

  const result = await getStore('media').getWithMetadata(id, { type: 'arrayBuffer' });
  if (!result) return new Response('Not found', { status: 404 });

  const metadata = result.metadata as { contentType?: string; name?: string };
  const headers: Record<string, string> = {
    'content-type': metadata.contentType || 'application/octet-stream',
    // Uploads are immutable: every new file gets a new id.
    'cache-control': 'public, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff'
  };
  if (metadata.contentType === 'application/pdf' && metadata.name) {
    headers['content-disposition'] = `inline; filename="${metadata.name.replace(/"/g, '')}"`;
  }
  if (metadata.contentType === 'image/svg+xml') {
    headers['content-security-policy'] = "default-src 'none'; style-src 'unsafe-inline'";
  }
  return new Response(result.data, { headers });
};

export const config: Config = {
  path: '/api/media/:id'
};
