import { existsSync, statSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { ZodError } from 'zod';
import { AppError } from '../common/errors.js';
import {
  type InvalidEntry,
  type LibraryList,
  type SkillEntry,
  type StackEntry,
  type StructureAxis,
  type StructureCatalog,
  type StructureOption,
  type ThemeEntry,
  maturityOf,
  skillManifestSchema,
  stackManifestSchema,
  structureAxisManifestSchema,
  structureOptionManifestSchema,
  themeManifestSchema,
} from './library.schemas.js';
import { bodyOf, bulletsOf, fencedBlock, sectionOf } from './structureSections.js';
import { parseThemeTokens } from './themeTokens.js';

// `_TEMPLATE` and any other folder starting with `_` is not a module (ADR 0005).
const isHidden = (name: string) => name.startsWith('_') || name.startsWith('.');

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function frontmatterOf(text: string): unknown {
  const withoutBom = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const match = FRONTMATTER.exec(withoutBom);
  if (!match) throw new Error('no frontmatter block (--- … ---) at the top of the file');
  return parseYaml(match[1] ?? '');
}

async function subfolders(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const items = await readdir(dir, { withFileTypes: true });
  return items.filter((item) => item.isDirectory() && !isHidden(item.name)).map((item) => item.name);
}

/** `skill-*.md` files under `dir`, recursively, skipping hidden folders. */
async function skillFiles(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const found: string[] = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (isHidden(item.name)) continue;
    const path = join(dir, item.name);
    if (item.isDirectory()) found.push(...(await skillFiles(path)));
    else if (item.isFile() && /^skill-.+\.md$/.test(item.name)) found.push(path);
  }
  return found;
}

function describeError(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}

async function readAll<T>(
  libraryRoot: string,
  files: string[],
  toEntry: (manifest: unknown, file: string) => T,
): Promise<LibraryList<T>> {
  const entries: T[] = [];
  const invalid: InvalidEntry[] = [];
  for (const file of files) {
    try {
      entries.push(toEntry(frontmatterOf(await readFile(file, 'utf8')), file));
    } catch (error) {
      invalid.push({ path: file, message: `${relative(libraryRoot, file)}: ${describeError(error)}` });
    }
  }
  return { entries, invalid };
}

const byName = <T extends { name: string }>(list: LibraryList<T>): LibraryList<T> => ({
  ...list,
  entries: [...list.entries].sort((a, b) => a.name.localeCompare(b.name)),
});

function toSkillEntry(manifest: unknown, path: string, stacksDir: string): SkillEntry {
  const m = skillManifestSchema.parse(manifest);
  const inStack = relative(stacksDir, path).split(/[\\/]/);
  return {
    name: m.name,
    category: m.category,
    appliesWhen: m['applies-when'] ?? null,
    description: m.description,
    stack: inStack[0] && !inStack[0].startsWith('..') && inStack[1] === 'skills' ? inStack[0] : null,
    maturity: maturityOf(m.status),
    maturityRaw: m.status,
    updated: m.updated ?? null,
    path,
  };
}

/**
 * Reads the Workflow's library registry from disk on every call. Never writes: imports go through the
 * Workflow's own /import skill (ADR 0019, which replaced the direct upload of ADR 0014).
 */
export class LibraryService {
  readonly root: string;

  constructor(workflowPath: string) {
    this.root = join(workflowPath, 'library');
  }

  private assertRoot(): void {
    if (!existsSync(this.root) || !statSync(this.root).isDirectory()) throw new AppError('LIBRARY_001');
  }

  async stacks(): Promise<LibraryList<StackEntry>> {
    this.assertRoot();
    const dir = join(this.root, 'stacks');
    const files = (await subfolders(dir)).map((id) => join(dir, id, 'STACK.md')).filter((file) => existsSync(file));
    return byName(
      await readAll(this.root, files, (manifest, path) => {
        const m = stackManifestSchema.parse(manifest);
        return {
          id: m.id,
          name: m.name,
          layer: m.layer,
          maturity: maturityOf(m.maturity),
          maturityRaw: m.maturity,
          technologies: Object.keys(m.versions),
          pairsWith: m['pairs-with'],
          providesSkills: m['provides-skills'],
          updated: m.updated ?? null,
          path,
        };
      }),
    );
  }

  async themes(): Promise<LibraryList<ThemeEntry>> {
    this.assertRoot();
    const dir = join(this.root, 'frontend', 'themes');
    const files = (await subfolders(dir)).map((id) => join(dir, id, 'THEME.md')).filter((file) => existsSync(file));
    const list = byName(
      await readAll(this.root, files, (manifest, path): Omit<ThemeEntry, 'tokens'> => {
        const m = themeManifestSchema.parse(manifest);
        return {
          id: m.id,
          name: m.name,
          mode: m.mode ?? null,
          density: m.density ?? null,
          suits: m.suits,
          frontendStacks: m['frontend-stacks'],
          fonts: m.fonts,
          maturity: maturityOf(m.status),
          maturityRaw: m.status,
          updated: m.updated ?? null,
          path,
        };
      }),
    );
    // Tokens never make a design invalid: a missing or unreadable tokens.md is just `tokens: null` (ADR 0040).
    const entries = await Promise.all(
      list.entries.map(async (entry): Promise<ThemeEntry> => {
        const tokensFile = join(dirname(entry.path), 'tokens.md');
        const text = await readFile(tokensFile, 'utf8').catch(() => null);
        return { ...entry, tokens: text === null ? null : parseThemeTokens(text) };
      }),
    );
    return { entries, invalid: list.invalid };
  }

  /**
   * The interface-structure catalog (`frontend/structures/`): each part (`AXIS.md`) with its options, in the
   * `/create` order. A part whose AXIS.md is broken takes its options with it into `invalid`; a broken option, or one
   * whose `axis` is not its folder, goes alone. Options: proven/adapted first, then by name.
   */
  async structures(): Promise<StructureCatalog> {
    this.assertRoot();
    const dir = join(this.root, 'frontend', 'structures');
    const entries: StructureAxis[] = [];
    const invalid: InvalidEntry[] = [];
    const fail = (path: string, error: unknown) => invalid.push({ path, message: `${relative(this.root, path)}: ${describeError(error)}` });

    for (const folder of await subfolders(dir)) {
      const axisFile = join(dir, folder, 'AXIS.md');
      if (!existsSync(axisFile)) continue;
      let axis: StructureAxis;
      try {
        const m = structureAxisManifestSchema.parse(frontmatterOf(await readFile(axisFile, 'utf8')));
        if (m.id !== folder) throw new Error(`id "${m.id}" is not the folder name "${folder}"`);
        axis = { id: m.id, name: m.name, header: m.header, question: m.question, order: m.order, updated: m.updated ?? null, path: axisFile, options: [] };
      } catch (error) {
        fail(axisFile, error);
        continue;
      }
      const optionFiles = (await readdir(join(dir, folder))).filter((name) => name.endsWith('.md') && name !== 'AXIS.md' && !isHidden(name));
      for (const name of optionFiles) {
        const file = join(dir, folder, name);
        try {
          const text = await readFile(file, 'utf8');
          const m = structureOptionManifestSchema.parse(frontmatterOf(text));
          if (m.axis !== folder) throw new Error(`axis "${m.axis}" is not the folder name "${folder}"`);
          const body = bodyOf(text);
          axis.options.push({
            id: m.id,
            axis: m.axis,
            name: m.name,
            summary: m.summary,
            suits: m.suits,
            notSuits: m['not-suits'],
            sketch: fencedBlock(sectionOf(body, 'Esboço'), 'text'),
            mockup: fencedBlock(sectionOf(body, 'Maqueta'), 'html'),
            whenToChoose: bulletsOf(sectionOf(body, 'Quando escolher')),
            whenNot: bulletsOf(sectionOf(body, 'Quando não')),
            inProject: sectionOf(body, 'No projeto'),
            maturity: maturityOf(m.status),
            maturityRaw: m.status,
            updated: m.updated ?? null,
            path: file,
          });
        } catch (error) {
          fail(file, error);
        }
      }
      const rank = (option: StructureOption) => (option.maturity === 'draft' ? 1 : 0);
      axis.options.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      entries.push(axis);
    }

    entries.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    const mockupCss = await readFile(join(dir, '_maqueta.css'), 'utf8').catch(() => null);
    return { entries, invalid, mockupCss };
  }

  async skills(): Promise<LibraryList<SkillEntry>> {
    this.assertRoot();
    const stacksDir = join(this.root, 'stacks');
    const files = [
      ...(await skillFiles(join(this.root, 'skills'))),
      ...(await Promise.all((await subfolders(stacksDir)).map((id) => skillFiles(join(stacksDir, id, 'skills'))))).flat(),
    ];
    return byName(await readAll(this.root, files, (manifest, path) => toSkillEntry(manifest, path, stacksDir)));
  }

}
