import type { ArtifactView } from '@/types/artifacts';

/** O rótulo de "apagar" de um artefacto: um publicado perde só a cópia, um relatório perde o ficheiro (ADR 0046). */
export const deleteLabel = (artifact: ArtifactView) => (artifact.kind === 'report' ? 'Apagar ficheiro' : 'Apagar cópia');

/** O que a confirmação diz antes de apagar — o mesmo na lateral e no visualizador. */
export function deleteConfirmText(artifact: ArtifactView) {
  if (artifact.kind === 'report') {
    return {
      title: 'Apagar este relatório?',
      actionLabel: deleteLabel(artifact),
      message: `Apaga artifacts/${artifact.name ?? ''} do disco do projeto. Não se desfaz na app (só pelo git do projeto, se lá estiver).`,
    };
  }
  return {
    title: 'Apagar a cópia deste artefacto?',
    actionLabel: deleteLabel(artifact),
    message: `"${artifact.title}" sai da lista deste projeto. O artefacto no claude.ai fica como está.`,
  };
}
