import { useEffect, useState } from 'react';
import { Markdown } from '@/components/common/Markdown';
import { ArtifactCanvas } from './ArtifactCanvas';
import { ErrorHandler } from '@/errors/errorHandler';
import { getArtifactViewUrl, getReportText } from '@/services/artifactsService';
import type { ArtifactView } from '@/types/artifacts';

/**
 * ADR 0044 ponto 6: scripts, formulários e rede, **nunca `allow-same-origin`** — a página tem origem opaca e não chega
 * ao cookie nem à API da app. A resposta do backend repete-o na CSP, para quando o link se abre sozinho.
 */
const SANDBOX = 'allow-scripts allow-popups allow-forms allow-modals allow-downloads';

type ArtifactFrameProps = {
  projectPath: string;
  artifact: ArtifactView;
  /** Muda (Recarregar, ou uma versão nova) para voltar a pedir e recarregar. */
  reloadKey: string;
};

/**
 * O conteúdo de um artefacto: uma página (cópia de um publicado ou relatório `.html`) num iframe isolado, servida por
 * um link com token (`/artifact-view/<token>/…`); um relatório `.md` com o `Markdown` da app; um canvas quadro a quadro
 * (`ArtifactCanvas`, ADR 0047).
 */
export function ArtifactFrame({ projectPath, artifact, reloadKey }: ArtifactFrameProps) {
  const [loaded, setLoaded] = useState<{ key: string; url?: string; text?: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const requestKey = `${artifact.id}:${reloadKey}`;
  const { kind, id, name, format } = artifact;

  useEffect(() => {
    let cancelled = false;
    const request =
      format === 'md'
        ? getReportText(projectPath, name ?? '').then((text) => ({ key: requestKey, text }))
        : getArtifactViewUrl(projectPath, { kind, id, name }).then((url) => ({ key: requestKey, url }));
    request
      .then((result) => !cancelled && setLoaded(result))
      .catch((error: unknown) => {
        if (cancelled) return;
        ErrorHandler.handle(error);
        setFailed(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, requestKey, kind, id, name, format]);

  if (failed === requestKey) return <p className="m-0 p-6 text-center text-text-3">Não foi possível abrir este artefacto.</p>;
  if (loaded?.key !== requestKey) return <p className="m-0 p-6 text-center text-text-3">A abrir…</p>;
  if (loaded.text !== undefined) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto" data-artifact-markdown>
        <Markdown className="max-w-[860px] mx-auto px-8 py-6 text-[14px]">{loaded.text}</Markdown>
      </div>
    );
  }
  if (artifact.canvas && loaded.url) return <ArtifactCanvas indexUrl={loaded.url} title={artifact.title} />;
  return <iframe key={loaded.url} src={loaded.url} title={artifact.title} sandbox={SANDBOX} data-artifact-frame className="flex-1 min-h-0 w-full border-0" />;
}
