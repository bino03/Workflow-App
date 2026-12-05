import { DeleteOutlined, ExportOutlined, FileTextOutlined, LinkOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { Dropdown } from 'antd';
import { SIDEBAR_ROW, SidebarGroup } from '@/components/terminals/SidebarGroup';
import { shortSessionDate } from '@/components/terminals/terminalDisplay';
import { useConfirm } from '@/hooks/useConfirm';
import { useProjectArtifacts } from '@/hooks/useProjectArtifacts';
import type { ArtifactView } from '@/types/artifacts';

type ArtifactsGroupProps = {
  path: string;
  /** Muda quando o canal de eventos diz que a lista deste projeto mudou: relê. */
  refreshKey: string;
  now: number;
};

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function openOnClaude(artifact: ArtifactView) {
  if (artifact.url) window.open(artifact.url, '_blank', 'noopener,noreferrer');
}

/**
 * ARTEFACTOS na lateral (ADR 0044): os artefactos publicados nos terminais deste projeto, mais recentes primeiro. Na
 * Fase 1 clicar abre o claude.ai num separador novo (a Fase 2 troca-o pelo visualizador dentro da app). O menu de
 * contexto tem "Abrir no claude.ai" e "Apagar cópia" (só a cópia local).
 */
export function ArtifactsGroup({ path, refreshKey, now }: ArtifactsGroupProps) {
  const { artifacts, remove } = useProjectArtifacts(path, refreshKey);
  const confirm = useConfirm();

  if (artifacts === null) return null;

  const menuFor = (artifact: ArtifactView): MenuProps => ({
    items: [
      { key: 'open', icon: <ExportOutlined />, label: 'Abrir no claude.ai', disabled: !artifact.url },
      ...(artifact.kind === 'published' ? [{ key: 'delete', icon: <DeleteOutlined />, label: 'Apagar cópia', danger: true }] : []),
    ],
    onClick: ({ key }) => {
      if (key === 'open') openOnClaude(artifact);
      if (key === 'delete')
        confirm({
          title: 'Apagar a cópia deste artefacto?',
          actionLabel: 'Apagar cópia',
          danger: true,
          message: `"${artifact.title}" sai da lista deste projeto. O artefacto no claude.ai fica como está.`,
          onConfirm: () => remove(artifact.id),
        });
    },
  });

  return (
    <SidebarGroup id="artifacts" title="ARTEFACTOS" count={artifacts.length}>
      {artifacts.length === 0 && (
        <p className="m-0 pl-[22px] pr-2 py-1 text-[12.5px] text-text-3">
          Ainda sem artefactos. Pede ao Claude para publicar um, ou para escrever em <code>artifacts/</code>.
        </p>
      )}
      {artifacts.map((artifact) => (
        <Dropdown key={artifact.id} trigger={['contextMenu']} menu={menuFor(artifact)}>
          <button
            type="button"
            data-artifact-item={artifact.id}
            title={`${artifact.title} · ${formatSize(artifact.sizeBytes)}${artifact.viewable ? '' : ' · só no claude.ai'}`}
            onClick={() => openOnClaude(artifact)}
            className={`${SIDEBAR_ROW} !pl-2 bg-transparent cursor-pointer hover:bg-surface-2`}
          >
            <span className="w-3.5 flex-none flex justify-center text-text-3 text-[12px]" aria-hidden>
              {artifact.viewable ? <FileTextOutlined /> : <LinkOutlined />}
            </span>
            <span className="flex-1 min-w-0 truncate">{artifact.title}</span>
            <span className="flex-none font-mono text-[10.5px] text-text-3">{shortSessionDate(artifact.updatedAt, now)}</span>
          </button>
        </Dropdown>
      ))}
    </SidebarGroup>
  );
}
