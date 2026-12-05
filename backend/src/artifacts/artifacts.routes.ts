import type { FastifyInstance } from 'fastify';
import { parseWith } from '../common/validation.js';
import { resolveAllowedPath } from '../folders/cwdPolicy.js';
import type { ArtifactStore } from './artifactStore.js';
import { artifactParamsSchema, listArtifactsQuerySchema } from './artifacts.schemas.js';

export type ArtifactsRoutesOptions = {
  artifactStore: ArtifactStore;
  allowedRoots: readonly string[];
  /** A project's list changed (the events channel tells the open pages). */
  onChange: (projectPath: string) => void;
};

/** A project's artifacts (ADR 0044). Session required, like every /api route. */
export async function artifactsRoutes(app: FastifyInstance, { artifactStore, allowedRoots, onChange }: ArtifactsRoutesOptions): Promise<void> {
  app.get('/api/artifacts', async (request) => {
    const { projectPath } = parseWith(listArtifactsQuerySchema, request.query);
    return artifactStore.list(resolveAllowedPath(projectPath, allowedRoots));
  });

  // Only the local copy: the artifact on claude.ai is never touched.
  app.delete('/api/artifacts/:artifactId', async (request, reply) => {
    const { artifactId } = parseWith(artifactParamsSchema, request.params);
    const removed = artifactStore.remove(artifactId);
    onChange(removed.projectPath);
    return reply.status(204).send();
  });
}
