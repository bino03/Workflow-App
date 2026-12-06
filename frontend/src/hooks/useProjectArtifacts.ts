import { useCallback, useEffect, useState } from 'react';
import { ErrorHandler } from '@/errors/errorHandler';
import { getArtifacts, removeArtifact } from '@/services/artifactsService';
import type { ArtifactView } from '@/types/artifacts';

/**
 * Os artefactos de um projeto (ADR 0044), relidos quando o projeto muda ou quando `refreshKey` muda (o canal de
 * eventos diz que a lista desse projeto mudou). `null` enquanto a primeira leitura não chega, ou sem projeto.
 */
export function useProjectArtifacts(projectPath: string | null, refreshKey: string) {
  const [loaded, setLoaded] = useState<{ path: string; list: ArtifactView[] } | null>(null);

  useEffect(() => {
    if (!projectPath) return;
    let cancelled = false;
    getArtifacts(projectPath)
      .then((list) => !cancelled && setLoaded({ path: projectPath, list }))
      .catch((e: unknown) => {
        ErrorHandler.handle(e, { showNotification: false });
        if (!cancelled) setLoaded({ path: projectPath, list: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, refreshKey]);

  /** Apaga (a cópia de um publicado, o ficheiro de um relatório — ADR 0046) e tira-o da lista; um erro notifica. */
  const remove = useCallback(
    async (target: ArtifactView) => {
      if (!projectPath) return;
      try {
        await removeArtifact(projectPath, target);
        setLoaded((current) =>
          current && current.path === projectPath ? { ...current, list: current.list.filter((artifact) => artifact.id !== target.id) } : current,
        );
      } catch (e) {
        ErrorHandler.handle(e);
      }
    },
    [projectPath],
  );

  // A lista de outro projeto (a mudar de projeto, antes da leitura nova) não se mostra.
  const artifacts = loaded && loaded.path === projectPath ? loaded.list : null;
  return { artifacts, remove };
}
