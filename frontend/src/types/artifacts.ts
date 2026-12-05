/** Espelho de /api/artifacts (backend/src/artifacts/artifacts.schemas.ts, ADR 0044). */

export type ArtifactView = {
  /** Publicado: o artifactId · relatório (Fase 3): 'report:' + nome. */
  id: string;
  kind: 'published' | 'report';
  title: string;
  format: 'html' | 'md';
  /** false = só "Abrir no claude.ai" (feito a partir de um tipo, ou sem página local). */
  viewable: boolean;
  /** O link do claude.ai (só publicados). */
  url: string | null;
  /** Relatório: o nome do ficheiro. */
  name: string | null;
  sizeBytes: number;
  /** ISO — publicado: a última publicação · relatório: a data do ficheiro. */
  updatedAt: string;
};
