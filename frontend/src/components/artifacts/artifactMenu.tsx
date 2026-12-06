import { DeleteOutlined, ExportOutlined } from '@ant-design/icons';
import type { MenuProps } from 'antd';
import type { useConfirm } from '@/hooks/useConfirm';
import type { ArtifactView } from '@/types/artifacts';
import { deleteConfirmText, deleteLabel } from './artifactDelete';
import { openOnClaude } from './openOnClaude';

/**
 * O menu de um artefacto na galeria (botão "⋯" e clique direito): "Abrir no claude.ai" (só publicados) e o apagar —
 * a cópia de um publicado, o ficheiro de um relatório (ADR 0046), sempre com confirmação.
 */
export function artifactMenu(artifact: ArtifactView, confirm: ReturnType<typeof useConfirm>, remove: (artifact: ArtifactView) => Promise<void>): MenuProps {
  return {
    items: [
      ...(artifact.kind === 'published' ? [{ key: 'open', icon: <ExportOutlined />, label: 'Abrir no claude.ai', disabled: !artifact.url }] : []),
      { key: 'delete', icon: <DeleteOutlined />, label: deleteLabel(artifact), danger: true },
    ],
    onClick: ({ key, domEvent }) => {
      domEvent.stopPropagation();
      if (key === 'open') openOnClaude(artifact);
      if (key === 'delete') confirm({ ...deleteConfirmText(artifact), danger: true, onConfirm: () => remove(artifact) });
    },
  };
}
