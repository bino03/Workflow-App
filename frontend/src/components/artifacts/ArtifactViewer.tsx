import { useEffect, useState } from 'react';
import { ArrowLeftOutlined, DeleteOutlined, ExportOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { shortSessionDate } from '@/components/terminals/terminalDisplay';
import { ErrorHandler } from '@/errors/errorHandler';
import { useConfirm } from '@/hooks/useConfirm';
import { deleteArtifact } from '@/services/artifactsService';
import type { ArtifactView } from '@/types/artifacts';
import { ArtifactFrame } from './ArtifactFrame';
import { openOnClaude } from './openOnClaude';

type ArtifactViewerProps = {
  artifact: ArtifactView;
  now: number;
  /** Volta à grelha dos terminais (botão "Terminais" ou `Esc` fora do iframe). */
  onClose: () => void;
};

/**
 * Um artefacto na área principal dos Terminais (ADR 0044, Fase 2): a grelha fica montada por baixo (`hidden`), por isso
 * voltar não refaz os terminais. Um artefacto de um tipo do claude.ai não tem cópia para ver: só o link.
 */
export function ArtifactViewer({ artifact, now, onClose }: ArtifactViewerProps) {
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
      title: 'Apagar a cópia deste artefacto?',
      actionLabel: 'Apagar cópia',
      danger: true,
      message: `"${artifact.title}" sai da lista deste projeto. O artefacto no claude.ai fica como está.`,
      onConfirm: async () => {
        try {
          await deleteArtifact(artifact.id);
          onClose();
        } catch (error) {
          ErrorHandler.handle(error);
        }
      },
    });

  return (
    <section aria-label={`Artefacto: ${artifact.title}`} data-artifact-viewer={artifact.id} className="flex-1 min-h-0 flex flex-col bg-bg">
      <div className="h-[var(--wfa-header-height)] flex-none flex items-center gap-2 px-[var(--wfa-page-gutter)] bg-surface-1 border-b border-border">
        <Button size="small" icon={<ArrowLeftOutlined />} onClick={onClose} title="Voltar aos terminais (Esc)" data-artifact-back>
          Terminais
        </Button>
        <span className="flex-1 min-w-0 truncate text-[13px] font-semibold text-text-1" title={artifact.title}>
          {artifact.title}
        </span>
        <span className="flex-none font-mono text-[10.5px] text-text-3">
          {artifact.format.toUpperCase()} · {shortSessionDate(artifact.updatedAt, now)}
        </span>
        {artifact.viewable && (
          <Button size="small" type="text" icon={<ReloadOutlined />} onClick={() => setReloadKey((key) => key + 1)} title="Recarregar" aria-label="Recarregar" />
        )}
        {artifact.url && (
          <Button size="small" type="text" icon={<ExportOutlined />} onClick={() => openOnClaude(artifact)}>
            Abrir no claude.ai
          </Button>
        )}
        {artifact.kind === 'published' && (
          <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={askDelete} title="Apagar cópia" aria-label="Apagar cópia" />
        )}
      </div>
      {artifact.viewable ? (
        <ArtifactFrame artifactId={artifact.id} title={artifact.title} reloadKey={`${artifact.updatedAt}:${reloadKey}`} />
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
