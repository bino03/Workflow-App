import { useCallback, useEffect, useState } from 'react';
import { ErrorHandler } from '@/errors/errorHandler';
import { getArtifacts, removeArtifact } from '@/services/artifactsService';
import type { ArtifactView } from '@/types/artifacts';

/**
 * Os artefactos de um projeto (ADR 0044), relidos quando o projeto muda ou quando `refreshKey` muda (o canal de
 * eventos diz que a lista desse projeto mudou). `null` enquanto a primeira leitura não chega.
 */
export function useProjectArtifacts(projectPath: string, refreshKey: string) {
  const [artifacts, setArtifacts] = useState<ArtifactView[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getArtifacts(projectPath)
      .then((list) => !cancelled && setArtifacts(list))
      .catch((e: unknown) => {
        ErrorHandler.handle(e, { showNotification: false });
        if (!cancelled) setArtifacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, refreshKey]);

  /** Apaga (a cópia de um publicado, o ficheiro de um relatório — ADR 0046) e tira-o da lista; um erro notifica. */
  const remove = useCallback(async (target: ArtifactView) => {
    try {
      await removeArtifact(projectPath, target);
      setArtifacts((list) => (list ?? []).filter((artifact) => artifact.id !== target.id));
    } catch (e) {
      ErrorHandler.handle(e);
    }
  }, [projectPath]);

  return { artifacts, remove };
}
