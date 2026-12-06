import { Button } from 'antd';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Markdown } from '@/components/common/Markdown';
import { type GuidedAct, InAppBanner, InAppNotice, JumpToEndButton } from '@/components/guided/GuidedConversation';
import { GuidedFeed } from '@/components/guided/GuidedFeed';
import { entryElement, ownerMessages } from '@/components/guided/ownerMessages';
import { PermissionCard } from '@/components/guided/PermissionCard';
import { QuestionCard } from '@/components/guided/QuestionCard';
import { displayLabel } from '@/components/guided/questionLabels';
import { ReplyBox } from '@/components/guided/ReplyBox';
import { useStickToBottom } from '@/components/guided/useStickToBottom';
import { answerQuestion, decidePermission, setGuidedDisplay } from '@/services/guidedService';
import type { Answers, FeedEntry, GuidedView } from '@/types/guided';

/**
 * A conversa do Novo projeto em "uma pergunta de cada vez" (ADR 0048, direção D): ao centro só o que precisa do dono
 * agora — o que o Claude acabou de dizer e o cartão do estado, em letra grande —, e a conversa inteira recolhida numa
 * linha do tempo à direita. **Ver a conversa toda** (ou um clique num passo) mostra o feed completo por cima.
 */

/** A última atividade, quando é a última coisa no feed (o que o Claude está a fazer agora). */
function lastActivity(entries: FeedEntry[]): string | null {
  const entry = entries.at(-1);
  return entry?.type === 'activity' ? entry.summary : null;
}

type TimelineStep = { id: string; label: string; detail: string | null };

const clip = (text: string, max = 48) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** Os passos já dados: o pedido, cada pergunta respondida (o tema e a escolha) e cada texto do dono. */
function timelineOf(entries: FeedEntry[]): TimelineStep[] {
  const steps: TimelineStep[] = [];
  for (const entry of entries) {
    if (entry.type === 'user-text') {
      steps.push(steps.length === 0 ? { id: entry.id, label: 'O teu pedido', detail: null } : { id: entry.id, label: 'Tu', detail: clip(entry.text) });
    } else if (entry.type === 'question' && entry.answers) {
      const answers = entry.answers;
      const first = entry.questions[0];
      const answer = entry.questions
        .map((q) => answers[q.question])
        .filter((value): value is string => Boolean(value))
        .map(displayLabel)
        .join(' · ');
      steps.push({ id: entry.id, label: first?.header || 'Pergunta', detail: answer ? clip(answer) : null });
    }
  }
  return steps;
}

/** O passo em curso, no fim da linha do tempo. */
function currentStep(view: GuidedView): string {
  switch (view.status) {
    case 'question':
      return view.pending?.type === 'question' ? view.pending.questions[0]?.header || 'Pergunta' : 'Pergunta';
    case 'permission':
      return 'Permissão';
    case 'waiting-text':
      return 'À tua espera';
    case 'needs-you':
      return 'Precisa de ti';
    case 'stopped':
      return 'Parada';
    case 'done':
      return 'Projeto criado';
    case 'failed':
      return 'Não terminou';
    default:
      return 'A trabalhar';
  }
}

type FocusConversationProps = {
  view: GuidedView;
  entries: FeedEntry[];
  busy: boolean;
  act: GuidedAct;
  onReveal: () => void;
  onSend: (text: string) => Promise<boolean>;
  /** O painel de `stopped`, `done` e `failed`. */
  endPanel?: ReactNode;
};

export function FocusConversation({ view, entries, busy, act, onReveal, onSend, endPanel = null }: FocusConversationProps) {
  const root = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);
  const ownerCount = useMemo(() => ownerMessages(entries).length, [entries]);
  const changeKey = `${entries.length}|${entries.at(-1)?.id}|${view.status}|${view.pending?.requestId}|${showAll}`;
  const { away, jumpToEnd } = useStickToBottom(root, changeKey, ownerCount);
  const steps = useMemo(() => timelineOf(entries), [entries]);
  const answered = useMemo(() => entries.filter((entry) => entry.type === 'question' && entry.answers).length, [entries]);
  const lastClaude = useMemo(() => [...entries].reverse().find((entry): entry is Extract<FeedEntry, { type: 'assistant-text' }> => entry.type === 'assistant-text') ?? null, [entries]);
  const live = view.status !== 'stopped' && view.status !== 'done' && view.status !== 'failed';
  const inApp = view.remote && live;
  const display = (next: 'hidden' | 'open') => void act(() => setGuidedDisplay(view.id, next));
  // Sem saber quantas perguntas faltam, a barra avança com cada resposta e nunca chega ao fim antes de acabar.
  const progress = view.status === 'done' ? 100 : Math.min(90, 10 + answered * 10);

  // Um clique num passo abre a conversa toda (já desenhada ao voltar do flushSync) e leva até ele.
  const goTo = (id: string) => {
    flushSync(() => setShowAll(true));
    entryElement(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  let panel: ReactNode = endPanel;
  let panelKey = view.status;
  switch (view.status) {
    case 'working': {
      const activity = lastActivity(entries);
      panel = (
        <div className="card flex items-center gap-3 px-4 py-3" role="status" data-focus-working>
          <span className="focus-breathe w-3 h-3 rounded-full bg-[var(--wfa-state-work)] flex-none" aria-hidden />
          <div className="flex flex-col min-w-0">
            <span className="text-[14px] text-text-1">O Claude está a trabalhar…</span>
            {activity && <span className="text-[12.5px] text-text-3 truncate">{activity}</span>}
          </div>
        </div>
      );
      break;
    }
    case 'question':
      if (view.pending?.type === 'question') {
        const { requestId: questionId, questions } = view.pending;
        panelKey = `question-${questionId}` as typeof panelKey;
        panel = (
          <QuestionCard
            variant="focus"
            step={answered + 2}
            questions={questions}
            busy={busy}
            onSubmit={(answers: Answers) => void act(() => answerQuestion(view.id, questionId, answers))}
          />
        );
      }
      break;
    case 'permission':
      if (view.pending?.type === 'permission') {
        const { requestId: permissionId, tool, summary } = view.pending;
        panelKey = `permission-${permissionId}` as typeof panelKey;
        panel = (
          <PermissionCard tool={tool} summary={summary} busy={busy} onDecide={(decision) => void act(() => decidePermission(view.id, permissionId, decision))} />
        );
      }
      break;
    case 'waiting-text':
      panel = (
        <div data-reply-dock>
          <ReplyBox busy={busy} onSend={onSend} maxRows={10} />
        </div>
      );
      break;
    case 'needs-you':
      panel = inApp ? null : (
        <div className="status-banner is-wait flex items-center gap-3 px-4 py-2.5" role="status">
          <span className="state-icon is-wait" aria-hidden />
          <span className="flex-1 text-[13.5px] leading-[20px]">A sessão precisa de algo que esta vista não mostra.</span>
          <Button size="small" type="primary" disabled={busy} onClick={onReveal}>
            Ver terminal
          </Button>
        </div>
      );
      break;
  }

  const hidden = inApp && view.display === 'hidden';

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_220px] gap-10 items-start" data-focus-conversation>
      <div ref={root} className="flex flex-col gap-6 min-w-0">
        <div className="h-[3px] rounded-full bg-border overflow-hidden" role="progressbar" aria-label="Progresso da criação" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
          <div className="focus-progress h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
        </div>
        {hidden ? (
          <InAppNotice busy={busy} onShow={() => display('open')} />
        ) : (
          <>
            {showAll ? (
              <GuidedFeed entries={entries} outsideLabel={view.remote ? 'no Claude app' : undefined} />
            ) : (
              lastClaude &&
              live && (
                <div key={lastClaude.id} className="focus-up text-text-2 text-[14.5px] leading-[23px]" data-focus-said>
                  <Markdown>{lastClaude.markdown}</Markdown>
                </div>
              )
            )}
            {inApp && <InAppBanner busy={busy} waiting={view.status === 'needs-you'} onHide={() => display('hidden')} />}
          </>
        )}
        {(!hidden || !live) && panel && (
          <div key={panelKey} className="focus-enter" data-focus-panel={view.status}>
            {panel}
          </div>
        )}
        {showAll && away && (
          <div className="sticky bottom-4 z-20 h-0 -mt-6 flex justify-center">
            <div className="absolute bottom-0">
              <JumpToEndButton onClick={jumpToEnd} />
            </div>
          </div>
        )}
      </div>

      <aside className="sticky top-[calc(var(--wfa-header-height)+20px)] flex flex-col gap-3 pl-4 border-l border-border" aria-label="Linha do tempo" data-focus-timeline>
        <span className="kicker">Conversa</span>
        <ol className="m-0 p-0 list-none flex flex-col gap-2.5">
          {steps.map((step) => (
            <li key={step.id}>
              <button
                type="button"
                className="w-full text-left bg-transparent border-0 p-0 cursor-pointer flex gap-2 text-[12.5px] leading-[17px] text-text-3 hover:text-text-1 transition-colors"
                onClick={() => goTo(step.id)}
                data-timeline-step={step.id}
              >
                <span className="mt-[5px] w-1.5 h-1.5 rounded-full bg-border-strong flex-none" aria-hidden />
                <span className="min-w-0">
                  <span className="text-text-2">{step.label}</span>
                  {step.detail && <span className="block truncate">{step.detail}</span>}
                </span>
              </button>
            </li>
          ))}
          <li className="flex gap-2 text-[12.5px] leading-[17px] font-semibold text-accent" data-timeline-current>
            <span className={`mt-[4px] w-2 h-2 flex-none ${view.status === 'done' ? 'rounded-full bg-success' : 'rotate-45 bg-accent'}`} aria-hidden />
            {currentStep(view)}
          </li>
        </ol>
        <button
          type="button"
          className="self-start mt-2 bg-transparent border-0 p-0 cursor-pointer text-[12.5px] text-accent hover:text-accent-hover"
          onClick={() => setShowAll((value) => !value)}
          aria-pressed={showAll}
          data-show-all
        >
          {showAll ? 'Só o que importa agora' : 'Ver a conversa toda'}
        </button>
      </aside>
    </div>
  );
}
