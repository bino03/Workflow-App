import { useCallback, useEffect, useState } from 'react';
import { ErrorHandler } from '@/errors/errorHandler';
import { deleteArtifact, getArtifacts } from '@/services/artifactsService';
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

  /** Apaga a cópia e tira-a da lista; um erro notifica. */
  const remove = useCallback(async (id: string) => {
    try {
      await deleteArtifact(id);
      setArtifacts((list) => (list ?? []).filter((artifact) => artifact.id !== id));
    } catch (e) {
      ErrorHandler.handle(e);
    }
  }, []);

  return { artifacts, remove };
}
