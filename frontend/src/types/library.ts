/** Espelho das respostas de GET /api/library/* (backend/src/library/library.schemas.ts). */

/** Os três chips do ecrã; `maturityRaw` guarda o valor escrito no manifesto. */
export type Maturity = 'proven' | 'partial' | 'draft';

type LibraryEntryBase = {
  maturity: Maturity;
  maturityRaw: string;
  updated: string | null;
  path: string;
};

export type StackEntry = LibraryEntryBase & {
  id: string;
  name: string;
  layer: string;
  technologies: string[];
  pairsWith: string[];
  providesSkills: string[];
};

/** Valores do `tokens.md` de um design (ADR 0040): string CSS validada, ou `null` quando o design não a define. */
export type ThemeTokens = {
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
  /** Passos 100…900, por ordem (9). */
  neutral: (string | null)[];
  /** Passos 100…900, por ordem (9). */
  accent: (string | null)[];
  semantic: { success: string | null; warning: string | null; error: string | null; info: string | null };
  fonts: { heading: string | null; body: string | null; mono: string | null };
  /** Folha do Google Fonts do `@import` do design — só `https://fonts.googleapis.com/…`. */
  fontImport: string | null;
  radius: { sm: string | null; md: string | null; lg: string | null };
  shadow: { sm: string | null; md: string | null; lg: string | null };
};

export type ThemeEntry = LibraryEntryBase & {
  id: string;
  name: string;
  mode: string | null;
  density: string | null;
  suits: string[];
  frontendStacks: string[];
  fonts: string[];
  /** `null` sem `tokens.md` ou sem `--<prefixo>-color-bg` nele. */
  tokens: ThemeTokens | null;
};

export type SkillEntry = LibraryEntryBase & {
  name: string;
  category: string;
  appliesWhen: string | null;
  description: string;
  stack: string | null;
};

/** Uma opção de uma parte da estrutura da interface (catálogo `library/frontend/structures/` do Workflow). */
export type StructureOption = LibraryEntryBase & {
  id: string;
  axis: string;
  name: string;
  summary: string;
  suits: string[];
  notSuits: string[];
  /** O esboço em texto — o mesmo que o `/create` manda como `preview` da pergunta. */
  sketch: string | null;
  /** O HTML da maqueta: só se desenha dentro de um iframe isolado (`StructureMockup`, ADR 0043). */
  mockup: string | null;
  whenToChoose: string[];
  whenNot: string[];
  /** Markdown: o que o `/create` escreve no projeto quando esta opção é escolhida. */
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

/** GET /api/library/structures: as partes pela ordem do `/create`, e o `_maqueta.css` partilhado. */
export type StructureCatalog = LibraryList<StructureAxis> & { mockupCss: string | null };

export type InvalidEntry = { path: string; message: string };

export type LibraryList<T> = { entries: T[]; invalid: InvalidEntry[] };

export type LibraryKind = 'stacks' | 'themes' | 'skills';

export type LibraryEntry =
  | { kind: 'stacks'; entry: StackEntry }
  | { kind: 'themes'; entry: ThemeEntry }
  | { kind: 'skills'; entry: SkillEntry }
  | { kind: 'structures'; entry: StructureOption; axis: StructureAxis };
