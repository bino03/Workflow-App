import { useEffect, useState } from 'react';
import { ArrowLeftOutlined, DeleteOutlined, ExportOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { shortSessionDate } from '@/components/terminals/terminalDisplay';
import { ErrorHandler } from '@/errors/errorHandler';
import { useConfirm } from '@/hooks/useConfirm';
import { removeArtifact } from '@/services/artifactsService';
import type { ArtifactView } from '@/types/artifacts';
import { ArtifactFrame } from './ArtifactFrame';
import { deleteConfirmText, deleteLabel } from './artifactDelete';
import { openOnClaude } from './openOnClaude';

type ArtifactViewerProps = {
  /** O projeto ativo — o de um relatório. */
  projectPath: string;
  artifact: ArtifactView;
  now: number;
  /** Volta à galeria dos artefactos (botão "Artefactos" ou `Esc` fora do iframe). */
  onClose: () => void;
};

/**
 * Um artefacto na área principal dos Terminais (ADR 0044): a grelha fica montada por baixo (`hidden`), por isso voltar
 * não refaz os terminais. Um relatório `.md` vê-se com o `Markdown` da app (Fase 3). Um artefacto de um tipo do
 * claude.ai só se vê aqui se for um canvas (ADR 0047): os outros têm só o link. Apagar é a cópia de um publicado, ou o ficheiro de um relatório (ADR 0046).
 */
export function ArtifactViewer({ projectPath, artifact, now, onClose }: ArtifactViewerProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const confirm = useConfirm();

  // Esc fora do iframe volta aos terminais (dentro dele, as teclas são da página).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('.ant-modal-wrap')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const askDelete = () =>
    confirm({
      ...deleteConfirmText(artifact),
      danger: true,
      onConfirm: async () => {
        try {
          await removeArtifact(projectPath, artifact);
          onClose();
        } catch (error) {
          ErrorHandler.handle(error);
        }
      },
    });

  return (
    <section aria-label={`Artefacto: ${artifact.title}`} data-artifact-viewer={artifact.id} className="flex-1 min-h-0 flex flex-col bg-bg">
      <div className="h-[var(--wfa-header-height)] flex-none flex items-center gap-2 px-[var(--wfa-page-gutter)] bg-surface-1 border-b border-border">
        <Button size="small" icon={<ArrowLeftOutlined />} onClick={onClose} title="Voltar aos artefactos (Esc)" data-artifact-back>
          Artefactos
        </Button>
        <span className="flex-1 min-w-0 truncate text-[13px] font-semibold text-text-1" title={artifact.title}>
          {artifact.title}
        </span>
        <span className="flex-none font-mono text-[10.5px] text-text-3">
          {artifact.kind === 'report' ? `artifacts/${artifact.name ?? ''}` : artifact.canvas ? 'CANVAS' : artifact.format.toUpperCase()} · {shortSessionDate(artifact.updatedAt, now)}
        </span>
        {artifact.viewable && (
          <Button size="small" type="text" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)} title="Recarregar" aria-label="Recarregar" />
        )}
        {artifact.url && (
          <Button size="small" type="text" icon={<ExportOutlined />} onClick={() => openOnClaude(artifact)}>
            Abrir no claude.ai
          </Button>
        )}
        <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={askDelete} title={deleteLabel(artifact)} aria-label={deleteLabel(artifact)} />
      </div>
      {artifact.summary && (
        <p className="m-0 flex-none px-[var(--wfa-page-gutter)] py-2 bg-surface-1 border-b border-border text-[12.5px] leading-[18px] text-text-2" data-artifact-summary>
          {artifact.summary}
        </p>
      )}
      {artifact.viewable ? (
        <ArtifactFrame projectPath={projectPath} artifact={artifact} reloadKey={`${artifact.updatedAt}:${reloadKey}`} />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center text-text-2">
          <p className="m-0">Este artefacto vem de um tipo do claude.ai: não há cópia para ver aqui.</p>
          {artifact.url && (
            <Button type="primary" icon={<ExportOutlined />} onClick={() => openOnClaude(artifact)}>
              Abrir no claude.ai
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
