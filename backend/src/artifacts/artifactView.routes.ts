import { createReadStream } from 'node:fs';
import { extname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../common/errors.js';
import { parseWith } from '../common/validation.js';
import { ARTIFACTS_DIR, type ArtifactStore, safePublishedPath } from './artifactStore.js';
import { viewRequestSchema } from './artifacts.schemas.js';
import { ARTIFACT_VIEW_PREFIX, VIEW_HEADERS, viewNotFound as notFound } from './artifactViewHeaders.js';
import type { ArtifactViewTokens } from './artifactViewTokens.js';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
};

export type ArtifactViewRoutesOptions = {
  artifactStore: ArtifactStore;
  tokens: ArtifactViewTokens;
  dataDir: string;
};

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/**
 * Seeing an artifact inside the app (ADR 0044 point 5). `POST /api/artifacts/view` (session) hands out a link with a
 * token; `GET /artifact-view/:token/*` — outside /api, so the auth guard lets it through: the token is the permission —
 * serves only the files of that one copy. Anything else is a bare 404, never the SPA.
 */
export async function artifactViewRoutes(app: FastifyInstance, { artifactStore, tokens, dataDir }: ArtifactViewRoutesOptions): Promise<void> {
  app.post('/api/artifacts/view', async (request) => {
    const target = parseWith(viewRequestSchema, request.body);
    const meta = artifactStore.readMeta(target.artifactId.toLowerCase());
    if (!meta) throw new AppError('ARTIFACT_001');
    if (!meta.viewable || !meta.page) throw new AppError('ARTIFACT_002');
    const token = tokens.issue({ kind: 'published', artifactId: meta.artifactId });
    return { url: `${ARTIFACT_VIEW_PREFIX}/${token}/${encodePath(meta.page)}` };
  });

  // Without them, these two would fall to the SPA's index.html (a navigation with no dot in it).
  app.get(ARTIFACT_VIEW_PREFIX, async (_request, reply) => notFound(reply));
  app.get(`${ARTIFACT_VIEW_PREFIX}/:token`, async (_request, reply) => notFound(reply));

  app.get(`${ARTIFACT_VIEW_PREFIX}/:token/*`, async (request, reply) => {
    const { token, '*': rest } = request.params as { token: string; '*': string };
    const target = tokens.resolve(token);
    if (!target) return notFound(reply);
    const meta = artifactStore.readMeta(target.artifactId);
    if (!meta) return notFound(reply);
    const published = rest === '' ? meta.page : safePublishedPath(rest);
    // Only a file the copy lists: no `..`, no folder, nothing that was not copied.
    if (!published || !meta.files.some((file) => file.path === published)) return notFound(reply);
    const file = join(dataDir, ARTIFACTS_DIR, meta.artifactId, 'files', ...published.split('/'));
    return reply
      .headers(VIEW_HEADERS)
      .type(TYPES[extname(published).toLowerCase()] ?? 'application/octet-stream')
      .send(createReadStream(file));
  });
}
