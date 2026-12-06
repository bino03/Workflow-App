import { randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { AppError } from '../common/errors.js';
import { SUMMARY_READ_BYTES, summarizeCanvas, summarizeHtml } from './artifactSummary.js';
import { ARTIFACT_LIMITS, type ArtifactMeta, type ArtifactView, artifactMetaSchema, type HookRecord } from './artifacts.schemas.js';

export const ARTIFACTS_DIR = 'artifacts';
const META = 'meta.json';
const FILES = 'files';
const PAGE = 'index.html';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The index of a canvas of the Design type (ADR 0047): its boards are `project/<path>.dc.html`. */
export const CANVAS_INDEX = 'project/canvas.json';

/** A copy that holds a canvas index: seen board by board (ADR 0047). */
export const isCanvas = (meta: ArtifactMeta) => meta.files.some((file) => file.path === CANVAS_INDEX);

// Windows paths are case-insensitive: the terminal's cwd and the sidebar's project path may differ in case only.
const comparable = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);

/** A publication the store refuses (a limit, a bad path, a missing file): the ingest logs it and drops the record. */
export class ArtifactRejected extends Error {}

/**
 * A published path made safe to put under `files/`: relative, `/`-separated, no `..`, no drive, no NUL. Null = refuse.
 * The tools publish paths like `index.html`, `css/site.css`, `project/Main.html`.
 */
export function safePublishedPath(input: string): string | null {
  if (!input || input.includes('\0') || input.length > 1000) return null;
  const slashed = input.replace(/\\/g, '/');
  if (slashed.startsWith('/') || /^[A-Za-z]:/.test(slashed) || isAbsolute(input)) return null;
  const parts = slashed.split('/');
  if (parts.some((part) => part === '..' || part === '')) return null;
  const normalized = posix.normalize(slashed).replace(/^\.\//, '');
  return normalized === '.' || normalized === '' ? null : normalized;
}

/** One file of a new copy: from a file on disk (`origin`) or from text read elsewhere (`content`). */
export type ArtifactWrite = { published: string; origin: string } | { published: string; content: string };

/** What one publication does to the copy (built by the ingest from the hook record — ADR 0044/0045). */
export type CopyPlan = {
  record: HookRecord;
  projectPath: string;
  terminalId: string;
  writes: ArtifactWrite[];
  /** Keep the previous copy's files that `writes` does not name (MCP `patch`, `publish_version`, `edit_version`). */
  keepPrevious: boolean;
  /** Published paths to drop from the kept files. */
  remove: string[];
  /** The page's published path; undefined = the previous one, else `index.html` if there is one. */
  page?: string | null;
};

/**
 * DATA_DIR/artifacts/<artifactId>/ (ADR 0044): the last copy of each artifact published in a normal terminal —
 * `meta.json` + `files/`. Written only here, atomically: a new copy goes to `<id>.tmp-<rand>/` and replaces the old.
 */
export class ArtifactStore {
  readonly root: string;

  constructor(dataDir: string) {
    this.root = join(dataDir, ARTIFACTS_DIR);
  }

  /** Applies one publication; a republication replaces the copy. Throws ArtifactRejected (nothing changes then). */
  save(plan: CopyPlan): ArtifactMeta {
    const { record } = plan;
    const id = record.artifactId.toLowerCase();
    if (!UUID.test(id)) throw new ArtifactRejected('bad artifact id');
    const previous = this.readMeta(id);

    // published path → where its bytes come from
    // An artifact made from a type keeps its files too (ADR 0047): a canvas is seen from them.
    const sources = new Map<string, { origin: string } | { content: string }>();
    if (plan.keepPrevious && previous) {
      for (const file of previous.files) sources.set(file.path, { origin: this.filePath(id, file.path) });
    }
    for (const published of plan.remove) {
      const safe = safePublishedPath(published);
      if (safe) sources.delete(safe);
    }
    for (const write of plan.writes) {
      const published = safePublishedPath(write.published);
      if (!published) throw new ArtifactRejected(`unsafe published path: ${write.published}`);
      sources.set(published, 'content' in write ? { content: write.content } : { origin: write.origin });
    }
    if (sources.size > ARTIFACT_LIMITS.files) throw new ArtifactRejected('too many files');

    let total = 0;
    const files: ArtifactMeta['files'] = [];
    for (const [published, from] of sources) {
      let size: number;
      if ('content' in from) {
        size = Buffer.byteLength(from.content, 'utf8');
      } else {
        let stat;
        try {
          stat = lstatSync(from.origin);
        } catch {
          throw new ArtifactRejected(`missing file: ${published}`);
        }
        if (!stat.isFile()) throw new ArtifactRejected(`not a regular file: ${published}`);
        size = stat.size;
      }
      if (size > ARTIFACT_LIMITS.fileBytes) throw new ArtifactRejected(`file too big: ${published}`);
      total += size;
      if (total > ARTIFACT_LIMITS.totalBytes) throw new ArtifactRejected('artifact too big');
      files.push({ path: published, size });
    }

    const wanted = plan.page === undefined ? (previous?.page ?? null) : plan.page;
    const page = record.typed ? null : wanted && sources.has(wanted) ? wanted : sources.has(PAGE) ? PAGE : null;
    const meta: ArtifactMeta = {
      version: 1,
      artifactId: id,
      url: record.url,
      title: record.title ?? previous?.title ?? (record.path ? basename(record.path) : 'Artefacto'),
      projectPath: plan.projectPath,
      terminalId: plan.terminalId,
      typed: record.typed,
      viewable: !record.typed && page !== null && /\.html?$/i.test(page),
      page,
      files: files.sort((a, b) => a.path.localeCompare(b.path)),
      sizeBytes: total,
      firstPublishedAt: previous?.firstPublishedAt ?? record.at,
      publishedAt: record.at,
      claudeVersion: null,
    };

    mkdirSync(this.root, { recursive: true });
    const tmp = join(this.root, `${id}.tmp-${randomBytes(4).toString('hex')}`);
    try {
      mkdirSync(tmp, { recursive: true });
      for (const [published, from] of sources) {
        const target = join(tmp, FILES, ...published.split('/'));
        mkdirSync(dirname(target), { recursive: true });
        if ('content' in from) writeFileSync(target, from.content);
        else copyFileSync(from.origin, target);
      }
      writeFileSync(join(tmp, META), JSON.stringify(meta, null, 2));
      this.replace(id, tmp);
    } catch (error) {
      rmSync(tmp, { recursive: true, force: true });
      throw error instanceof ArtifactRejected ? error : new ArtifactRejected(`copy failed: ${String(error)}`);
    }
    return meta;
  }

  /** The text of one file of a copy (`edit_version` edits it). Null = no such file. */
  readText(artifactId: string, published: string): string | null {
    const safe = safePublishedPath(published);
    const meta = this.readMeta(artifactId);
    if (!safe || !meta || !meta.files.some((file) => file.path === safe)) return null;
    try {
      return readFileSync(this.filePath(artifactId, safe), 'utf8');
    } catch {
      return null;
    }
  }

  /** The published artifacts of a project, newest first. */
  list(projectPath: string): ArtifactView[] {
    const target = comparable(projectPath);
    return this.all()
      .filter((meta) => comparable(meta.projectPath) === target)
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((meta) => this.toView(meta));
  }

  /** The summaries already read, by copy: a copy only changes with a new `publishedAt`. */
  private readonly summaries = new Map<string, { publishedAt: string; summary: string | null }>();

  private toView(meta: ArtifactMeta): ArtifactView {
    const canvas = isCanvas(meta);
    return {
      id: meta.artifactId,
      kind: 'published',
      title: meta.title,
      format: 'html',
      viewable: meta.viewable || canvas,
      canvas,
      summary: this.summaryOf(meta, canvas),
      url: meta.url,
      name: null,
      sizeBytes: meta.sizeBytes,
      updatedAt: meta.publishedAt,
    };
  }

  private summaryOf(meta: ArtifactMeta, canvas: boolean): string | null {
    const cached = this.summaries.get(meta.artifactId);
    if (cached?.publishedAt === meta.publishedAt) return cached.summary;
    let summary: string | null = null;
    const source = canvas ? CANVAS_INDEX : meta.viewable ? meta.page : null;
    if (source) {
      const text = readHead(this.filePath(meta.artifactId, source));
      if (text !== null) summary = canvas ? summarizeCanvas(text) : summarizeHtml(text);
    }
    this.summaries.set(meta.artifactId, { publishedAt: meta.publishedAt, summary });
    return summary;
  }

  /** Deletes the copy (never the claude.ai artifact). Returns what it was, for the event. */
  remove(artifactId: string): ArtifactMeta {
    const id = artifactId.toLowerCase();
    const meta = this.readMeta(id);
    if (!meta) throw new AppError('ARTIFACT_001');
    rmSync(join(this.root, id), { recursive: true, force: true });
    return meta;
  }

  readMeta(artifactId: string): ArtifactMeta | null {
    if (!UUID.test(artifactId)) return null;
    try {
      const parsed = artifactMetaSchema.safeParse(JSON.parse(readFileSync(join(this.root, artifactId, META), 'utf8')));
      return parsed.success && parsed.data.artifactId === artifactId ? parsed.data : null;
    } catch {
      return null;
    }
  }

  private filePath(artifactId: string, published: string): string {
    return join(this.root, artifactId, FILES, ...published.split('/'));
  }

  private all(): ArtifactMeta[] {
    let names: string[];
    try {
      names = readdirSync(this.root);
    } catch {
      return [];
    }
    return names.map((name) => this.readMeta(name)).filter((meta): meta is ArtifactMeta => meta !== null);
  }

  /** Puts `tmp` in place of `<root>/<id>`: Windows cannot rename over a folder, so the old one moves aside first. */
  private replace(id: string, tmp: string): void {
    const target = join(this.root, id);
    if (!existsSync(target)) {
      renameSync(tmp, target);
      return;
    }
    const old = join(this.root, `${id}.old-${randomBytes(4).toString('hex')}`);
    renameSync(target, old);
    try {
      renameSync(tmp, target);
    } catch (error) {
      renameSync(old, target);
      throw error;
    }
    rmSync(old, { recursive: true, force: true });
  }
}

/**
 * The Artifact tool (ADR 0044): the page and its supporting files. With `root`, the page keeps its path under it (its
 * relative links resolve from there); without, it is `index.html`. The `files` map's origins are relative to `root`
 * (or to the page's folder).
 */
export function artifactToolWrites(record: HookRecord): { writes: ArtifactWrite[]; page: string | null } {
  const base = record.root ?? (record.path ? dirname(record.path) : record.cwd);
  const writes: ArtifactWrite[] = [];
  let page: string | null = null;
  if (record.path && isAbsolute(record.path)) {
    const underRoot = record.root ? relative(record.root, record.path) : null;
    const inside = underRoot && !underRoot.startsWith('..') && !isAbsolute(underRoot);
    page = inside ? underRoot.split(sep).join('/') : PAGE;
    writes.push({ published: page, origin: record.path });
  }
  for (const [published, origin] of Object.entries(record.files)) {
    if (isAbsolute(origin)) writes.push({ published, origin });
    else if (base) writes.push({ published, origin: resolve(base, origin) });
    else throw new ArtifactRejected(`relative origin without a base: ${published}`);
  }
  // The page first: a later duplicate of its path must not replace it.
  const seen = new Set<string>();
  const unique = writes.filter((write) => {
    const key = safePublishedPath(write.published) ?? write.published;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { writes: unique, page: page ? safePublishedPath(page) : null };
}

/** The first SUMMARY_READ_BYTES of a file, as text; null when it cannot be read. */
export function readHead(file: string): string | null {
  let fd: number | null = null;
  try {
    fd = openSync(file, 'r');
    const buffer = Buffer.alloc(SUMMARY_READ_BYTES);
    const read = readSync(fd, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, read).toString('utf8');
  } catch {
    return null;
  } finally {
    if (fd !== null) closeSync(fd);
  }
}
