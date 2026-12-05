import type { FastifyReply } from 'fastify';

export const ARTIFACT_VIEW_PREFIX = '/artifact-view';

/**
 * On every answer of `/artifact-view/` (ADR 0044 point 5): an opaque origin even when the page is opened alone in a
 * tab (CSP `sandbox` without `allow-same-origin`), the token never sent to a CDN, no sniffing, no cache.
 */
export const VIEW_HEADERS = {
  'Content-Security-Policy': 'sandbox allow-scripts allow-popups allow-forms allow-modals allow-downloads',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
} as const;

export function isArtifactViewPath(url: string): boolean {
  const path = url.split('?', 1)[0] ?? '';
  return path === ARTIFACT_VIEW_PREFIX || path.startsWith(`${ARTIFACT_VIEW_PREFIX}/`);
}

/** The only error `/artifact-view/` ever gives: a bare 404, never JSON nor the SPA. */
export function viewNotFound(reply: FastifyReply): FastifyReply {
  return reply.status(404).headers(VIEW_HEADERS).type('text/plain; charset=utf-8').send('Not found');
}
