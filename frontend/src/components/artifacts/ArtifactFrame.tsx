import { useEffect, useState } from 'react';
import { ErrorHandler } from '@/errors/errorHandler';
import { getArtifactViewUrl } from '@/services/artifactsService';

/**
 * ADR 0044 ponto 6: scripts, formulários e rede, **nunca `allow-same-origin`** — a página tem origem opaca e não chega
 * ao cookie nem à API da app. A resposta do backend repete-o na CSP, para quando o link se abre sozinho.
 */
const SANDBOX = 'allow-scripts allow-popups allow-forms allow-modals allow-downloads';

type ArtifactFrameProps = {
  artifactId: string;
  title: string;
  /** Muda (Recarregar, ou uma republicação) para pedir um link novo e recarregar a página. */
  reloadKey: string;
};

/** A cópia local de um artefacto num iframe isolado, servida por um link com token (`/artifact-view/<token>/…`). */
export function ArtifactFrame({ artifactId, title, reloadKey }: ArtifactFrameProps) {
  const [src, setSrc] = useState<{ key: string; url: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const requestKey = `${artifactId}:${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    getArtifactViewUrl(artifactId)
      .then((url) => !cancelled && setSrc({ key: requestKey, url }))
      .catch((error: unknown) => {
        if (cancelled) return;
        ErrorHandler.handle(error);
        setFailed(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [artifactId, requestKey]);

  if (failed === requestKey) return <p className="m-0 p-6 text-center text-text-3">Não foi possível abrir a cópia deste artefacto.</p>;
  if (src?.key !== requestKey) return <p className="m-0 p-6 text-center text-text-3">A abrir…</p>;
  return <iframe key={src.url} src={src.url} title={title} sandbox={SANDBOX} data-artifact-frame className="flex-1 min-h-0 w-full border-0" />;
}
