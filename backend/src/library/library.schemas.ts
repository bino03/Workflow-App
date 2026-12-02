import { z } from 'zod';

/**
 * The three chips of the Library screen. Each kind has its own vocabulary in the Workflow:
 * stacks proven/partial/planned, themes proven/adapted/draft, skills proven/adapted/prospective.
 */
export type Maturity = 'proven' | 'partial' | 'draft';

const MATURITY_OF: Record<string, Maturity> = {
  proven: 'proven',
  partial: 'partial',
  adapted: 'partial',
  planned: 'draft',
  draft: 'draft',
  prospective: 'draft',
};

const text = z.string().trim().min(1);
const list = z.array(z.string()).default([]);
// YAML's core schema keeps dates as strings; a bare number or a missing value is tolerated.
const updated = z.union([z.string(), z.number()]).transform(String).optional();

export const stackManifestSchema = z.object({
  kind: z.literal('stack-doc'),
  id: text,
  name: text,
  layer: text,
  maturity: z.enum(['proven', 'partial', 'planned']),
  versions: z.record(z.string(), z.unknown()).default({}),
  'pairs-with': list,
  'provides-skills': list,
  updated,
});

export const themeManifestSchema = z.object({
  kind: z.literal('theme'),
  id: text,
  name: text,
  mode: z.string().optional(),
  density: z.string().optional(),
  status: z.enum(['proven', 'adapted', 'draft']),
  suits: list,
  'frontend-stacks': list,
  fonts: list,
  updated,
});

export const skillManifestSchema = z.object({
  kind: z.literal('skill'),
  name: text,
  category: text,
  status: z.enum(['proven', 'adapted', 'prospective']),
  'applies-when': z.string().optional(),
  description: z.string().default(''),
  updated,
});

/** `library/frontend/structures/<part>/AXIS.md` — one part of the interface structure (catalog README). */
export const structureAxisManifestSchema = z.object({
  kind: z.literal('structure-axis'),
  id: text,
  name: text,
  header: text,
  question: text,
  order: z.coerce.number().int(),
  updated,
});

/** `library/frontend/structures/<part>/<option>.md` — one option of a part. */
export const structureOptionManifestSchema = z.object({
  kind: z.literal('structure-option'),
  axis: text,
  id: text,
  name: text,
  summary: z.string().default(''),
  status: z.enum(['proven', 'adapted', 'prospective']),
  suits: list,
  'not-suits': list,
  updated,
});

type Common = {
  maturity: Maturity;
  /** The value written in the manifest, shown in the tag. */
  maturityRaw: string;
  updated: string | null;
  /** Absolute path of the manifest (the drawer's "Copiar caminho"). */
  path: string;
};

export type StackEntry = Common & {
  id: string;
  name: string;
  layer: string;
  technologies: string[];
  pairsWith: string[];
  providesSkills: string[];
};

/**
 * A design's visual values, read from its `tokens.md` (ADR 0040). Every value is a validated CSS string or
 * `null` when the design does not define it — never derived. Mirrored in `frontend/src/types/library.ts`.
 */
export type ThemeTokens = {
  /** The variable prefix found on `--<prefix>-color-bg` (`ind`, `tk`…). */
  prefix: string;
  base: {
    bg: string | null;
    surface: string | null;
    text: string | null;
    text2: string | null;
    divider: string | null;
    accent: string | null;
    accent2: string | null;
  };
  /** Steps 100…900, in order (9 items). */
  neutral: (string | null)[];
  /** Steps 100…900, in order (9 items). */
  accent: (string | null)[];
  semantic: { success: string | null; warning: string | null; error: string | null; info: string | null };
  fonts: { heading: string | null; body: string | null; mono: string | null };
  /** A Google Fonts stylesheet URL from the file's `@import`, only when the host is `fonts.googleapis.com`. */
  fontImport: string | null;
  radius: { sm: string | null; md: string | null; lg: string | null };
  shadow: { sm: string | null; md: string | null; lg: string | null };
};

export type ThemeEntry = Common & {
  id: string;
  name: string;
  mode: string | null;
  density: string | null;
  suits: string[];
  frontendStacks: string[];
  fonts: string[];
  /** `null` when there is no `tokens.md` or no `--<prefix>-color-bg` in it (ADR 0040). */
  tokens: ThemeTokens | null;
};

export type SkillEntry = Common & {
  name: string;
  category: string;
  appliesWhen: string | null;
  description: string;
  /** Set for skills that live inside a stack (`stacks/<id>/skills/`). */
  stack: string | null;
};

/**
 * One option of an interface-structure part, with the sections of its body read by title (catalog README → "Forma
 * de cada parte"). A missing section is `null` / `[]`, never an invalid option. Mirrored in `frontend/src/types/library.ts`.
 */
export type StructureOption = Common & {
  id: string;
  axis: string;
  name: string;
  summary: string;
  suits: string[];
  notSuits: string[];
  /** `## Esboço`, the ```text block: what `/create` sends as the question's `preview`. */
  sketch: string | null;
  /** `## Maqueta`, the ```html block. Drawn only inside a sandboxed iframe (ADR 0043), never in the app's DOM. */
  mockup: string | null;
  whenToChoose: string[];
  whenNot: string[];
  /** `## No projeto`, as Markdown: what `/create` writes into the project's references. */
  inProject: string | null;
};

export type StructureAxis = {
  id: string;
  name: string;
  header: string;
  question: string;
  order: number;
  updated: string | null;
  path: string;
  options: StructureOption[];
};

/** The catalog: the parts in their `/create` order, and the shared neutral `_maqueta.css` (`null` if missing). */
export type StructureCatalog = LibraryList<StructureAxis> & { mockupCss: string | null };

/** A manifest that could not be read — listed, never fatal (ADR 0005). */
export type InvalidEntry = { path: string; message: string };

export type LibraryList<T> = { entries: T[]; invalid: InvalidEntry[] };

export function maturityOf(raw: string): Maturity {
  return MATURITY_OF[raw] ?? 'draft';
}
