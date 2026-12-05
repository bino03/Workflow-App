import { useEffect } from 'react';
import { DeleteOutlined, ExportOutlined, FileMarkdownOutlined, FileTextOutlined, LinkOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { Dropdown } from 'antd';
import { SIDEBAR_ROW, SidebarGroup } from '@/components/terminals/SidebarGroup';
import { shortSessionDate } from '@/components/terminals/terminalDisplay';
import { useConfirm } from '@/hooks/useConfirm';
import { useProjectArtifacts } from '@/hooks/useProjectArtifacts';
import type { ArtifactView } from '@/types/artifacts';
import { deleteConfirmText, deleteLabel } from './artifactDelete';
import { openOnClaude } from './openOnClaude';

type ArtifactsGroupProps = {
  path: string;
  /** Muda quando o canal de eventos diz que a lista deste projeto mudou: relê. */
  refreshKey: string;
  now: number;
  /** O artefacto aberto no visualizador, realçado. */
  openId: string | null;
  onOpen: (artifact: ArtifactView) => void;
  onListChange: (path: string, artifacts: ArtifactView[]) => void;
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * ARTEFACTOS na lateral (ADR 0044): os publicados nos terminais deste projeto e os relatórios de `artifacts/`, mais
 * recentes primeiro. Clicar abre o visualizador na área principal (os de um tipo só têm o link). O menu de contexto tem
 * "Abrir no claude.ai" (publicados) e o apagar: a cópia de um publicado, o ficheiro de um relatório (ADR 0046).
 */
export function ArtifactsGroup({ path, refreshKey, now, openId, onOpen, onListChange }: ArtifactsGroupProps) {
  const { artifacts, remove } = useProjectArtifacts(path, refreshKey);
  const confirm = useConfirm();

  useEffect(() => {
    if (artifacts) onListChange(path, artifacts);
  }, [path, artifacts, onListChange]);

  if (artifacts === null) return null;

  const menuFor = (artifact: ArtifactView): MenuProps => ({
    items: [
      // Um relatório não tem link no claude.ai: o menu só tem o apagar.
      ...(artifact.kind === 'published' ? [{ key: 'open', icon: <ExportOutlined />, label: 'Abrir no claude.ai', disabled: !artifact.url }] : []),
      { key: 'delete', icon: <DeleteOutlined />, label: deleteLabel(artifact), danger: true },
    ],
    onClick: ({ key }) => {
      if (key === 'open') openOnClaude(artifact);
      if (key === 'delete') confirm({ ...deleteConfirmText(artifact), danger: true, onConfirm: () => remove(artifact) });
    },
  });

  return (
    <SidebarGroup id="artifacts" title="ARTEFACTOS" count={artifacts.length}>
      {artifacts.length === 0 && (
        <p className="m-0 pl-[22px] pr-2 py-1 text-[12.5px] text-text-3">
          Ainda sem artefactos. Pede ao Claude para publicar um, ou para escrever em <code>artifacts/</code>.
        </p>
      )}
      {artifacts.map((artifact) => {
        const open = artifact.id === openId;
        return (
          <Dropdown key={artifact.id} trigger={['contextMenu']} menu={menuFor(artifact)}>
            <button
              type="button"
              data-artifact-item={artifact.id}
              aria-current={open ? 'true' : undefined}
              title={`${artifact.kind === 'report' ? `artifacts/${artifact.name ?? ''}` : artifact.title} · ${formatSize(artifact.sizeBytes)}${artifact.viewable ? '' : ' · só no claude.ai'}`}
              onClick={() => onOpen(artifact)}
              className={`${SIDEBAR_ROW} !pl-2 cursor-pointer ${open ? 'bg-accent-subtle shadow-[inset_2px_0_0_var(--wfa-color-accent)]' : 'bg-transparent hover:bg-surface-2'}`}
            >
              <span className="w-3.5 flex-none flex justify-center text-text-3 text-[12px]" aria-hidden>
                {!artifact.viewable ? <LinkOutlined /> : artifact.format === 'md' ? <FileMarkdownOutlined /> : <FileTextOutlined />}
              </span>
              <span className="flex-1 min-w-0 truncate">{artifact.title}</span>
              <span className="flex-none font-mono text-[10.5px] text-text-3">{shortSessionDate(artifact.updatedAt, now)}</span>
            </button>
          </Dropdown>
        );
      })}
    </SidebarGroup>
  );
}
