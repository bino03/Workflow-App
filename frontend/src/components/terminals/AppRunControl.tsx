import { useEffect, useState, type ReactNode } from 'react';
import { Tooltip } from 'antd';
import { BorderOutlined, CaretRightOutlined, CodeOutlined, ExportOutlined } from '@ant-design/icons';
import { ErrorHandler } from '@/errors/errorHandler';
import { useAppRun } from '@/hooks/useAppRun';
import { useConfirm } from '@/hooks/useConfirm';
import type { AppRunError, AppRunView } from '@/types/appRun';

type AppRunControlProps = {
  /** O projeto ativo. Usar com `key={path}`. */
  path: string;
  /** "Ver terminal": o terminal do `/run` já está na lista do backend; a página mostra-o na grelha. */
  onReveal: (terminalId: string) => void;
  /** Lateral escondida: só os botões, em coluna, com o estado no tooltip. */
  compact?: boolean;
};

const ERROR_LABELS: Record<AppRunError, string> = { 'no-port': 'Não arrancou', exited: 'Não arrancou', 'ports-gone': 'Parou sozinha' };

/** "0 min", "12 min", "1 h 05 min" — desde a primeira porta. */
function formatRunningFor(sinceIso: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(sinceIso).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

/** O minuto corrente, para o "há quanto tempo" subir sem nova sondagem. */
function useMinuteClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [active]);
  // Parado fora de "a correr": ao voltar, mostra no máximo 15 s de atraso (o formatRunningFor nunca dá negativo).
  return now;
}

/** O estado por palavras, com o ícone de estado (cor e forma). */
function statusOf(view: AppRunView, now: number): { icon: string; text: string; tone: string } {
  switch (view.phase) {
    case 'starting':
      return { icon: 'is-work', text: 'a arrancar…', tone: 'text-text-2' };
    case 'running': {
      const time = view.runningSince ? formatRunningFor(view.runningSince, now) : null;
      // Já estava a correr fora da app (ADR 0041): diz-se, porque o Parar aí mata os processos em vez de escrever /stop.
      if (view.external) return { icon: 'is-run', text: time ? `fora · ${time}` : 'fora da app', tone: 'text-text-1' };
      return { icon: 'is-run', text: time ?? '0 min', tone: 'text-text-1' };
    }
    case 'stopping':
      return { icon: 'is-work', text: 'a parar…', tone: 'text-text-2' };
    case 'failed':
      return { icon: 'is-err', text: (view.error ? ERROR_LABELS[view.error] : 'Não arrancou').toLowerCase(), tone: 'text-[var(--wfa-state-err)]' };
    default:
      return { icon: 'is-stop', text: 'parada', tone: 'text-text-3' };
  }
}

type ActionProps = {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  /** `on`: a ação que está a acontecer (Parar com a app a correr); `bad`: o caminho depois de uma falha. */
  tone?: 'on' | 'bad';
  compact: boolean;
  /** Só no modo compacto, onde o rótulo não se vê. */
  tooltip?: string;
  data?: Record<string, string | number>;
};

/** Uma ação rápida: um mosaico (ícone por cima do rótulo) na lateral, um botão quadrado na lateral escondida. */
function QuickAction({ label, icon, onClick, href, disabled, tone, compact, tooltip, data }: ActionProps) {
  const toneClass =
    tone === 'on'
      ? 'bg-accent-subtle border-accent-border text-text-1'
      : tone === 'bad'
        ? 'bg-surface-2 border-[var(--wfa-state-err-border)] text-text-1'
        : 'bg-surface-2 border-border text-text-2 hover:text-text-1 hover:border-border-strong';
  const shape = compact ? 'w-7 h-7 text-[12px]' : 'flex-1 min-w-0 h-[52px] flex-col gap-[5px] text-[11.5px]';
  const className = `${shape} flex items-center justify-center p-0 rounded-md border no-underline cursor-pointer disabled:opacity-40 disabled:cursor-default ${toneClass}`;
  const content = (
    <>
      {icon}
      {!compact && <span className="max-w-full truncate px-1">{label}</span>}
    </>
  );
  const element = href ? (
    <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={className} {...data}>
      {content}
    </a>
  ) : (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={className} {...data}>
      {content}
    </button>
  );
  return compact ? (
    <Tooltip title={tooltip ?? label} placement="right" mouseEnterDelay={0.3}>
      {element}
    </Tooltip>
  ) : (
    element
  );
}

/**
 * Ações rápidas da app do projeto na lateral, por cima do "Novo terminal" (spec correr-a-app §4.4, ADR 0030):
 * Correr/Parar e Abrir no browser, com o estado e o tempo no título. Sem as skills `/run` + `/stop` (ou na própria
 * Workflow App) não aparece.
 */
export function AppRunControl({ path, onReveal, compact = false }: AppRunControlProps) {
  const { view, start, stop, reveal } = useAppRun(path);
  const [busy, setBusy] = useState(false);
  const now = useMinuteClock(view?.phase === 'running');
  const confirm = useConfirm();

  if (!view || view.phase === 'unavailable') return null;

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      ErrorHandler.handle(e);
    } finally {
      setBusy(false);
    }
  };

  const { phase, ports, frontendPort } = view;
  const status = statusOf(view, now);
  const portList = frontendPort ? ` · :${frontendPort}` : '';
  const askStop = () =>
    confirm({
      title: 'Parar a app?',
      actionLabel: 'Parar',
      message: view.external
        ? `Foi arrancada fora da Workflow App: os processos do projeto que escutam em ${ports.map((p) => `:${p}`).join(', ')} são terminados.`
        : 'Escreve /stop no terminal do /run. Se as portas não fecharem em 20 s, os processos do projeto são terminados.',
      onConfirm: () => act(stop),
    });
  const statusLine = phase === 'running' ? `A correr${view.external ? ' (arrancada fora da app)' : ''} · ${status.text}${portList}` : `App ${status.text}`;
  const canStart = phase === 'idle' || phase === 'failed';

  const actions: ReactNode[] = [];
  if (canStart) {
    actions.push(
      <QuickAction key="start" label="Correr" icon={<CaretRightOutlined />} disabled={busy} onClick={() => void act(start)} compact={compact} tooltip={`${statusLine} — Correr`} data={{ 'data-app-run': 'start' }} />,
    );
  } else {
    actions.push(
      <QuickAction
        key="stop"
        label="Parar"
        icon={<BorderOutlined />}
        tone={phase === 'running' ? 'on' : undefined}
        disabled={busy || phase === 'stopping'}
        onClick={askStop}
        compact={compact}
        tooltip={`${statusLine} — Parar`}
        data={{ 'data-app-run': 'stop' }}
      />,
    );
  }
  if (phase === 'failed') {
    actions.push(
      <QuickAction
        key="reveal"
        label="Ver terminal"
        icon={<CodeOutlined />}
        tone="bad"
        disabled={busy}
        onClick={() => void act(async () => onReveal(await reveal()))}
        compact={compact}
        data={{ 'data-app-run': 'reveal' }}
      />,
    );
  } else if (phase === 'running' && frontendPort) {
    // Só o frontend: o backend e outras portas estão em `ports`, mas não há nada para abrir lá (ADR 0042).
    actions.push(
      <QuickAction
        key="open"
        label={`:${frontendPort}`}
        icon={<ExportOutlined />}
        href={`http://localhost:${frontendPort}`}
        compact={compact}
        tooltip={`Abrir :${frontendPort} no browser`}
        data={{ 'data-app-run-port': frontendPort }}
      />,
    );
  } else if (!compact) {
    // Fica o lugar do Abrir, desligado, para os botões não saltarem quando a app arranca.
    actions.push(<QuickAction key="open" label="Abrir" icon={<ExportOutlined />} disabled compact={compact} />);
  }

  if (compact) {
    return (
      <div className="flex flex-col items-center gap-1" data-app-run-phase={phase} aria-label="Ações rápidas da app">
        {actions}
      </div>
    );
  }

  return (
    <section className="p-2 flex flex-col gap-1.5 border-t border-border" data-app-run-phase={phase} data-app-run-external={view.external || undefined} aria-label="Ações rápidas da app">
      <div className="h-[18px] px-1 flex items-center justify-between gap-2">
        <span className="kicker !text-text-3">Ações rápidas</span>
        <span
          className={`flex items-center gap-1.5 font-mono text-[11px] ${status.tone}`}
          title={view.external ? 'Arrancada fora da Workflow App — o Parar mata os processos do projeto que escutam nas portas' : undefined}
          data-app-run-status
        >
          <span className={`state-icon ${status.icon}`} aria-hidden />
          {status.text}
        </span>
      </div>
      <div className="flex gap-1">{actions}</div>
    </section>
  );
}
