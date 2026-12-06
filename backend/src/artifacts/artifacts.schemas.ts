import { z } from 'zod';

/** The Artifact tool's own limits (ADR 0044): a copy never holds more than a publication could. */
export const ARTIFACT_LIMITS = {
  files: 255,
  fileBytes: 15 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
} as const;

const instant = z.iso.datetime();
const localPath = z.string().min(1).max(1000);

/**
 * What the session hook leaves in `session-state/<terminal>/artifacts/<ms>-<rand>.json` for one publication
 * (`sessionState.ts` → `recordArtifact`). Paths only — never the page's text.
 */
export const ARTIFACT_SOURCES = ['artifact', 'publish_files', 'publish_version', 'edit_version'] as const;
export type ArtifactSource = (typeof ARTIFACT_SOURCES)[number];

export const hookRecordSchema = z.object({
  at: instant,
  /** Which tool published (ADR 0045): the Artifact tool, or one of the claude-artifacts MCP server's. */
  source: z.enum(ARTIFACT_SOURCES).default('artifact'),
  url: z.string().startsWith('https://claude.ai/').max(300),
  artifactId: z.uuid(),
  title: z.string().max(300).nullable(),
  version: z.string().max(80).nullable(),
  /** The page published (`file_path`), absolute. Null when the tool was given none. */
  path: localPath.nullable(),
  /** Published path → origin path (absolute, or relative to `root`). */
  files: z.record(z.string().min(1).max(1000), localPath),
  root: localPath.nullable(),
  cwd: localPath.nullable(),
  typed: z.boolean(),
  /** The session's `.jsonl`: where `publish_version`'s content and `edit_version`'s edits are read (ADR 0045). */
  transcript: localPath.nullable().default(null),
  toolUseId: z.string().max(200).nullable().default(null),
  /** `publish_files`: `patch` keeps the files it does not name; `replace` keeps only the named ones. */
  mode: z.enum(['patch', 'replace']).nullable().default(null),
  remove: z.array(z.string().max(1000)).max(ARTIFACT_LIMITS.files).default([]),
  /** `edit_version`: the file edited, when not the page. */
  editPath: localPath.nullable().default(null),
});
export type HookRecord = z.infer<typeof hookRecordSchema>;

/** `DATA_DIR/artifacts/<artifactId>/meta.json` — see docs/database.md → "Artefacto publicado". */
export const artifactMetaSchema = z.object({
  version: z.literal(1),
  artifactId: z.uuid(),
  url: z.string(),
  title: z.string(),
  projectPath: z.string().min(1),
  terminalId: z.string(),
  typed: z.boolean(),
  viewable: z.boolean(),
  /** The page inside `files/` (`index.html`, or its path under the published `root`); null = no local page. */
  page: z.string().nullable(),
  files: z.array(z.object({ path: z.string(), size: z.number().int().nonnegative() })),
  sizeBytes: z.number().int().nonnegative(),
  firstPublishedAt: instant,
  publishedAt: instant,
  claudeVersion: z.string().nullable(),
});
export type ArtifactMeta = z.infer<typeof artifactMetaSchema>;

/* Request shapes of /api/artifacts — mirrored in `frontend/src/types/artifacts.ts`. */

export const listArtifactsQuerySchema = z.object({ projectPath: z.string().min(1).max(1000) });

export const artifactParamsSchema = z.object({ artifactId: z.uuid() });

/** One report of `<project>/artifacts/` (phase 3): the GET of its text, its DELETE (ADR 0046). */
export const reportQuerySchema = z.object({ projectPath: z.string().min(1).max(1000), name: z.string().min(1).max(250) });

/** `POST /api/artifacts/view` — a link to see one artifact inside the app: a published copy or a project report. */
export const viewRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('published'), artifactId: z.uuid() }),
  reportQuerySchema.extend({ kind: z.literal('report') }),
]);

/** One line of the sidebar's "Artefactos" group. Mirrored in `frontend/src/types/artifacts.ts`. */
export type ArtifactView = {
  /** Published: the artifactId · report (phase 3): 'report:' + name. */
  id: string;
  kind: 'published' | 'report';
  title: string;
  format: 'html' | 'md';
  /** False = only "Abrir no claude.ai" (an artifact made from a type that is not a canvas, or without a local page). */
  viewable: boolean;
  /** A canvas of the Design type (ADR 0047): seen board by board from its copied files, not as one page. */
  canvas: boolean;
  /** One line on what it holds, read from its content (ADR 0047). Null = nothing to say. */
  summary: string | null;
  url: string | null;
  name: string | null;
  sizeBytes: number;
  updatedAt: string;
};
