import { lstatSync, readFileSync, readdirSync, realpathSync, unlinkSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { AppError } from '../common/errors.js';
import { readHead, safePublishedPath } from './artifactStore.js';
import { summarizeHtml, summarizeMarkdown } from './artifactSummary.js';
import type { ArtifactView } from './artifacts.schemas.js';

/** `<project>/artifacts/` — the reports the Claude writes for the project (ADR 0044, phase 3). */
export const REPORTS_DIR = 'artifacts';
export const REPORT_ID_PREFIX = 'report:';
/** `GET /api/artifacts/report` reads a Markdown report up to this size. */
export const MAX_REPORT_TEXT_BYTES = 2 * 1024 * 1024;

/** Only a plain name of the first level: no separators, no drive, no control characters, not hidden. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what a file name must not hold.
const REPORT_NAME = /^(?!\.)[^/\\:*?"<>|\x00-\x1f]{1,200}\.(html|md)$/i;

export const isReportName = (name: string) => REPORT_NAME.test(name) && !name.includes('..');

const inside = (parent: string, child: string) => {
  const rel = relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
};

/** The real `<project>/artifacts/` folder, or null when missing or when it leads out of the project (a link). */
function reportsFolder(projectPath: string): string | null {
  try {
    const project = realpathSync(projectPath);
    const folder = realpathSync(join(project, REPORTS_DIR));
    return inside(project, folder) && lstatSync(folder).isDirectory() ? folder : null;
  } catch {
    return null;
  }
}

/** The `.html`/`.md` files of the first level, newest first. Links, folders and other formats are left out. */
export function listReports(projectPath: string): ArtifactView[] {
  const folder = reportsFolder(projectPath);
  if (!folder) return [];
  let entries;
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  const reports: ArtifactView[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !isReportName(entry.name)) continue;
    try {
      const stats = lstatSync(join(folder, entry.name));
      const markdown = entry.name.toLowerCase().endsWith('.md');
      const head = readHead(join(folder, entry.name));
      reports.push({
        id: `${REPORT_ID_PREFIX}${entry.name}`,
        kind: 'report',
        title: entry.name.replace(/\.(html|md)$/i, ''),
        format: markdown ? 'md' : 'html',
        viewable: true,
        canvas: false,
        summary: head === null ? null : markdown ? summarizeMarkdown(head) : summarizeHtml(head),
        url: null,
        name: entry.name,
        sizeBytes: stats.size,
        updatedAt: stats.mtime.toISOString(),
      });
    } catch {
      // Gone between readdir and stat.
    }
  }
  return reports.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The absolute path of one report — a regular file of the first level — or `ARTIFACT_003`. */
export function resolveReport(projectPath: string, name: string): string {
  const folder = reportsFolder(projectPath);
  if (!folder || !isReportName(name)) throw new AppError('ARTIFACT_003');
  const file = join(folder, name);
  try {
    if (lstatSync(file).isFile()) return file;
  } catch {
    // Missing.
  }
  throw new AppError('ARTIFACT_003');
}

/** A Markdown report's text (up to MAX_REPORT_TEXT_BYTES). */
export function readReportText(projectPath: string, name: string): string {
  const file = resolveReport(projectPath, name);
  if (!name.toLowerCase().endsWith('.md') || lstatSync(file).size > MAX_REPORT_TEXT_BYTES) throw new AppError('ARTIFACT_003');
  return readFileSync(file, 'utf8');
}

/** ADR 0046: deletes one report file, never anything else. */
export function deleteReport(projectPath: string, name: string): void {
  unlinkSync(resolveReport(projectPath, name));
}

/**
 * A file the view link of a report may serve: the report itself or a supporting file under `artifacts/` (subfolders
 * allowed — a report's css/images), regular, its real path inside the folder. Null otherwise.
 */
export function reportViewFile(projectPath: string, requested: string): string | null {
  const folder = reportsFolder(projectPath);
  const published = safePublishedPath(requested);
  if (!folder || !published) return null;
  try {
    const file = realpathSync(join(folder, ...published.split('/')));
    return inside(folder, file) && lstatSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}
