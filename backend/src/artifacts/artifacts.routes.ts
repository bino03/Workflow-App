import type { FastifyInstance } from 'fastify';
import { parseWith } from '../common/validation.js';
import { resolveAllowedPath } from '../folders/cwdPolicy.js';
import type { ArtifactStore } from './artifactStore.js';
import { artifactParamsSchema, listArtifactsQuerySchema, reportQuerySchema } from './artifacts.schemas.js';
import { deleteReport, listReports, readReportText } from './projectReports.js';

export type ArtifactsRoutesOptions = {
  artifactStore: ArtifactStore;
  allowedRoots: readonly string[];
  /** A project's list changed (the events channel tells the open pages). */
  onChange: (projectPath: string) => void;
};

/** A project's artifacts: published copies + reports of `<project>/artifacts/` (ADR 0044, 0046). Session required. */
export async function artifactsRoutes(app: FastifyInstance, { artifactStore, allowedRoots, onChange }: ArtifactsRoutesOptions): Promise<void> {
  app.get('/api/artifacts', async (request) => {
    const { projectPath } = parseWith(listArtifactsQuerySchema, request.query);
    const project = resolveAllowedPath(projectPath, allowedRoots);
    return [...artifactStore.list(project), ...listReports(project)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  });

  // A Markdown report's text, for the app's own Markdown view.
  app.get('/api/artifacts/report', async (request, reply) => {
    const { projectPath, name } = parseWith(reportQuerySchema, request.query);
    const text = readReportText(resolveAllowedPath(projectPath, allowedRoots), name);
    return reply.header('Cache-Control', 'no-store').type('text/plain; charset=utf-8').send(text);
  });

  // ADR 0046: deletes the report file itself (one .html/.md of the first level of artifacts/).
  app.delete('/api/artifacts/report', async (request, reply) => {
    const { projectPath, name } = parseWith(reportQuerySchema, request.query);
    const project = resolveAllowedPath(projectPath, allowedRoots);
    deleteReport(project, name);
    onChange(project);
    return reply.status(204).send();
  });

  // Only the local copy: the artifact on claude.ai is never touched.
  app.delete('/api/artifacts/:artifactId', async (request, reply) => {
    const { artifactId } = parseWith(artifactParamsSchema, request.params);
    const removed = artifactStore.remove(artifactId);
    onChange(removed.projectPath);
    return reply.status(204).send();
  });
}
