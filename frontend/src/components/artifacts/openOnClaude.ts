import type { ArtifactView } from '@/types/artifacts';

/** O artefacto no claude.ai, num separador novo (sem opener nem referrer). */
export function openOnClaude(artifact: ArtifactView) {
  if (artifact.url) window.open(artifact.url, '_blank', 'noopener,noreferrer');
}
