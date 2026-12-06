import { useEffect, useState } from 'react';
import { AppstoreOutlined, ArrowLeftOutlined, EllipsisOutlined, FileMarkdownOutlined, FileTextOutlined, LinkOutlined } from '@ant-design/icons';
import { Button, Dropdown } from 'antd';
import { useConfirm } from '@/hooks/useConfirm';
import type { ArtifactView } from '@/types/artifacts';
import { groupByDay, timeOf } from './artifactDays';
import { artifactMenu } from './artifactMenu';

type Filter = 'all' | 'published' | 'report';

type ArtifactsGalleryProps = {
  projectName: string;
  /** `null` enquanto a primeira leitura não chega. */
  artifacts: ArtifactView[] | null;
  /** A data do mais recente já visto: os mais recentes do que isto levam "novo". */
  seenAt: string | undefined;
  now: number;
  onOpen: (artifact: ArtifactView) => void;
  /** Volta à grelha dos terminais (botão "Terminais" ou `Esc`). */
  onClose: () => void;
  remove: (artifact: ArtifactView) => Promise<void>;
};

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'published', label: 'Publicados' },
  { key: 'report', label: 'Relatórios' },
];

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ArtifactIcon({ artifact }: { artifact: ArtifactView }) {
  if (!artifact.viewable) return <LinkOutlined />;
  if (artifact.canvas) return <AppstoreOutlined />;
  return artifact.format === 'md' ? <FileMarkdownOutlined /> : <FileTextOutlined />;
}

/**
 * Os artefactos do projeto ativo em cartões, no lugar da grelha dos terminais (que fica montada por baixo). Abre-se
 * pelo botão da linha do projeto na lateral; clicar num cartão abre o visualizador, e o "voltar" dele regressa aqui.
 */
export function ArtifactsGallery({ projectName, artifacts, seenAt, now, onOpen, onClose, remove }: ArtifactsGalleryProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const confirm = useConfirm();

  // Esc volta aos terminais (com um modal aberto, o Esc é dele).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('.ant-modal-wrap, .ant-dropdown:not(.ant-dropdown-hidden)')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const list = artifacts ?? [];
  const count = (key: Filter) => (key === 'all' ? list.length : list.filter((a) => a.kind === key).length);
  const shown = filter === 'all' ? list : list.filter((a) => a.kind === filter);

  return (
    <section aria-label={`Artefactos de ${projectName}`} data-artifacts-gallery className="flex-1 min-h-0 flex flex-col bg-bg">
      <div className="h-[var(--wfa-header-height)] flex-none flex items-center gap-3 px-[var(--wfa-page-gutter)] bg-surface-1 border-b border-border">
        <Button size="small" icon={<ArrowLeftOutlined />} onClick={onClose} title="Voltar aos terminais (Esc)" data-artifacts-close>
          Terminais
        </Button>
        <span className="kicker flex-none">Artefactos</span>
        <span className="min-w-0 truncate text-[13px] leading-[18px] font-semibold text-text-1">{projectName}</span>
        <div className="flex-1" />
        <div className="flex gap-1.5" role="group" aria-label="Filtrar artefactos">
          {FILTERS.map(({ key, label }) => (
            <button key={key} type="button" className="filter-chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label} <span className="font-mono text-[11px] text-text-3">{count(key)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-[var(--wfa-page-gutter)]">
        {artifacts !== null && shown.length === 0 && (
          <p className="m-0 py-10 text-center text-[13px] text-text-3">
            {list.length === 0 ? (
              <>
                Ainda sem artefactos. Pede ao Claude para publicar um, ou para escrever em <code>artifacts/</code>.
              </>
            ) : (
              'Nenhum artefacto deste tipo.'
            )}
          </p>
        )}
        {groupByDay(shown, now).map((day) => (
        <section key={day.key} data-artifact-day={day.label} aria-label={`${day.label}: ${day.count}`} className="mb-6 last:mb-0">
          <h2 className="m-0 mb-2.5 flex items-baseline gap-2 pb-1.5 border-b border-border">
            <span className="text-[13px] leading-[18px] font-semibold text-text-1 first-letter:uppercase">{day.label}</span>
            <span className="font-mono text-[11px] text-text-3" data-artifact-day-count>
              {day.count}
            </span>
          </h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
          {day.artifacts.map((artifact) => {
            const fresh = seenAt !== undefined && artifact.updatedAt > seenAt;
            const menu = artifactMenu(artifact, confirm, remove);
            return (
              <Dropdown key={artifact.id} trigger={['contextMenu']} menu={menu}>
                <div
                  className={`group relative flex flex-col rounded-md border bg-surface-1 overflow-hidden hover:bg-surface-2 ${
                    fresh ? 'border-accent-border' : 'border-border hover:border-border-strong'
                  }`}
                >
                  <button
                    type="button"
                    data-artifact-item={artifact.id}
                    title={`${artifact.kind === 'report' ? `artifacts/${artifact.name ?? ''}` : artifact.title} · ${formatSize(artifact.sizeBytes)}${artifact.viewable ? '' : ' · só no claude.ai'}`}
                    onClick={() => onOpen(artifact)}
                    className="flex flex-col p-0 bg-transparent border-0 text-left cursor-pointer"
                  >
                    <span className="h-[88px] flex items-center justify-center bg-surface-2 text-[26px] text-text-3" aria-hidden>
                      <ArtifactIcon artifact={artifact} />
                    </span>
                    <span className="flex flex-col gap-0.5 px-3 py-2">
                      <span className="truncate text-[13px] font-medium text-text-1">{artifact.title}</span>
                      {artifact.summary && (
                        <span className="line-clamp-2 text-[12px] leading-[17px] text-text-2" data-artifact-card-summary>
                          {artifact.summary}
                        </span>
                      )}
                      <span className="flex items-center gap-1.5 text-[11.5px] text-text-3">
                        {fresh && <span className="font-semibold text-accent">● novo ·</span>}
                        <span className="truncate">
                          {artifact.kind === 'report' ? 'Relatório' : 'Publicado'} · {artifact.canvas ? 'CANVAS' : artifact.format.toUpperCase()} · {timeOf(artifact.updatedAt)}
                        </span>
                      </span>
                    </span>
                  </button>
                  <Dropdown trigger={['click']} menu={menu}>
                    <button
                      type="button"
                      aria-label={`Mais ações: ${artifact.title}`}
                      data-artifact-more={artifact.id}
                      className="absolute top-1.5 right-1.5 w-6 h-6 flex items-center justify-center rounded-sm border border-border bg-surface-1 text-text-2 cursor-pointer opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <EllipsisOutlined />
                    </button>
                  </Dropdown>
                </div>
              </Dropdown>
            );
          })}
        </div>
        </section>
        ))}
      </div>
    </section>
  );
}
