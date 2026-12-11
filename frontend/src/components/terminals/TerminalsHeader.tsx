import type { ReactNode } from 'react';
import { DownOutlined } from '@ant-design/icons';
import { ConfigProvider } from 'antd';
import { CONTROL_HEIGHT } from '@/theme';
import type { TerminalView } from '@/types/terminal';
import { StateIcon } from './StateIcon';
import { summarizeActivity } from './terminalDisplay';

type TerminalsHeaderProps = {
  /** Os terminais do projeto ativo. */
  terminals: TerminalView[];
  /** O nome do projeto ativo, ou `null` quando não se mostra: sem projeto, ou com a lateral aberta (já lá está). */
  projectName: string | null;
  /** Abre o seletor de projeto (o mesmo do atalho `projectSwitch` e do nome na lateral). */
  onOpenSwitcher: () => void;
  switcherOpen: boolean;
  /** A combinação do `projectSwitch` ("Alt+B"), ou `null` sem bind. */
  switcherHint: string | null;
  /** Controlos à direita (o `GridStylePicker`, só na grelha). */
  children?: ReactNode;
};

/**
 * A barra dos Terminais: à esquerda o nome do projeto ▾, só com a lateral fechada; à direita os controlos. Sem
 * contagens — os terminais estão à vista e cada um tem o seu ícone de estado. Fica sempre montada, na grelha e no foco
 * dividido, para que trocar de modo ou abrir a lateral não mude a altura dos terminais. Uma linha de
 * `--wfa-header-height`, como o `PageHeader` dos outros ecrãs (ADR 0036, fase 3).
 */
export function TerminalsHeader({ terminals, projectName, onOpenSwitcher, switcherOpen, switcherHint, children }: TerminalsHeaderProps) {
  const activity = summarizeActivity(terminals);
  const switchLabel = `Mudar de projeto${switcherHint ? ` (${switcherHint})` : ''}`;

  return (
    <div
      className="h-[var(--wfa-header-height)] flex-none flex items-center gap-3 px-[var(--wfa-page-gutter)] bg-surface-1 border-b border-border"
      data-terminals-header
    >
      {projectName && (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={switcherOpen}
          aria-label={switchLabel}
          title={switchLabel}
          data-header-project
          onClick={onOpenSwitcher}
          className="min-w-0 max-w-[260px] flex items-center gap-1.5 p-0 bg-transparent border-0 cursor-pointer text-left text-text-1"
        >
          {activity && <StateIcon icon={activity.icon} title={activity.text} />}
          <span className="truncate text-[13px] leading-[18px] font-semibold">{projectName}</span>
          <DownOutlined className="flex-none text-text-2 text-[10px]" />
        </button>
      )}
      <div className="flex-1" />
      <ConfigProvider theme={{ token: { controlHeight: CONTROL_HEIGHT } }}>
        <div className="flex-none flex items-center gap-2">{children}</div>
      </ConfigProvider>
    </div>
  );
}
