import { CodeOutlined, MobileOutlined } from '@ant-design/icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Input, Spin, Tooltip } from 'antd';
import { isAxiosError } from 'axios';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { FieldError } from '@/components/common/FieldError';
import { PageHeader as SharedPageHeader } from '@/components/common/PageHeader';
import { Markdown } from '@/components/common/Markdown';
import { ContinueInAppModal } from '@/components/guided/ContinueInAppModal';
import { FocusConversation } from '@/components/guided/FocusConversation';
import { IdeaAnimation } from '@/components/guided/IdeaAnimation';
import { GuidedModeSelect, GuidedStatusTag } from '@/components/guided/GuidedConversation';
import { ErrorHandler } from '@/errors/errorHandler';
import { useConfirm } from '@/hooks/useConfirm';
import { useGuidedAct } from '@/hooks/useGuidedAct';
import { useGuidedSession } from '@/hooks/useGuidedSession';
import { useTypedPlaceholder } from '@/hooks/useTypedPlaceholder';
import { getCurrentCreation, openCreatedProject, startCreation } from '@/services/creationService';
import { continueInClaudeApp, removeGuided, resumeGuided, revealGuided, sendGuidedMessage } from '@/services/guidedService';
import type { GuidedView } from '@/types/guided';

/**
 * A descrição é texto livre para o Claude (vai para o brief da entrevista): sem lista branca de caracteres,
 * como uma mensagem; o backend aceita até 8000.
 */
const briefSchema = z.object({ description: z.string().trim().min(1, 'Descreve a app que queres criar.').max(8000, 'Até 8000 caracteres.') });
type BriefValues = z.infer<typeof briefSchema>;

/** O terminal escondido arranca com este tamanho; ao ser revelado, a grelha ajusta-o. */
const RESUME_SIZE = { cols: 120, rows: 40 };
/** O nome da sessão no Claude app: o mesmo que o backend escreve em `/remote-control <nome>` (ADR 0033). */
const CLAUDE_APP_NAME = 'Novo projeto';

/**
 * Onde o cabeçalho é desenhado: uma faixa a toda a largura, por cima da coluna. O título e os
 * controlos dependem do estado de cada ecrã (formulário, sessão), por isso cada um envia o seu para lá.
 */
const HeaderSlot = createContext<HTMLElement | null>(null);

function PageHeader({ title, extra }: { title: ReactNode; extra?: ReactNode }) {
  const slot = useContext(HeaderSlot);
  return slot ? createPortal(<SharedPageHeader kicker="Novo projeto" title={title} actions={extra} />, slot) : null;
}

/** O que o campo vazio vai escrevendo, a seguir a "Uma app para": temas diferentes, para dar ideia do que cabe ali. */
const EXAMPLES = [
  'marcar aulas no ginásio',
  'gerir as encomendas da loja',
  'dividir despesas com amigos',
  'organizar os turnos do restaurante',
  'acompanhar as consultas do veterinário',
  'planear as refeições da semana',
  'mostrar ao cliente como vai a obra',
  'reservar as salas da escola',
];

/** Estado 1 (spec §4.4): a descrição livre e **Começar**. */
function StartForm({ onStarted, onConflict }: { onStarted: (view: GuidedView) => void; onConflict: () => void }) {
  const form = useForm<BriefValues>({ resolver: zodResolver(briefSchema), defaultValues: { description: '' } });
  const description = useWatch({ control: form.control, name: 'description' });
  const formRef = useRef<HTMLFormElement>(null);
  useTypedPlaceholder(formRef, description === '', 'Uma app para', EXAMPLES);
  // O campo já nasce com foco, por isso o foco não diz que se vai escrever: diz o clique.
  const [clicked, setClicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = form.handleSubmit(async ({ description }) => {
    setBusy(true);
    try {
      onStarted(await startCreation(description));
    } catch (e) {
      const fieldErrors = isAxiosError(e) ? e.response?.data?.fieldErrors : undefined;
      fieldErrors?.forEach(({ field }: { field: string }) => {
        if (field === 'description') form.setError('description', { message: 'Descrição inválida (vazia ou longa demais).' });
      });
      ErrorHandler.handle(e);
      // Outra criação começou entretanto (noutro separador): mostra-se essa.
      if (isAxiosError(e) && e.response?.data?.errorCode === 'CREATE_001') onConflict();
    } finally {
      setBusy(false);
    }
  });

  return (
    <form ref={formRef} className="mx-auto max-w-[680px] pt-[clamp(40px,calc(100vh_-_520px),400px)] flex flex-col gap-5" onSubmit={(event) => void submit(event)} noValidate data-start-form>
      <IdeaAnimation writing={clicked || description !== ''} length={description.trim().length} />
      <PageHeader title="Descrever a ideia" />
      <span className="focus-up font-mono text-[12px] text-accent" aria-hidden>
        01 →
      </span>
      <h2 className="focus-up m-0 text-[32px] leading-[38px] font-medium tracking-[-.02em] text-text-1 [animation-delay:60ms]">Conta-me a ideia.</h2>
      <div className="focus-up flex flex-col gap-1 [animation-delay:120ms]">
        <Controller
          name="description"
          control={form.control}
          render={({ field }) => (
            <Input.TextArea
              {...field}
              id="new-project-description"
              aria-label="Descrição da app"
              variant="borderless"
              className="idea-input"
              autoFocus
              onPointerDown={() => setClicked(true)}
              onBlur={() => {
                field.onBlur();
                setClicked(false);
              }}
              autoSize={{ minRows: 3, maxRows: 16 }}
              maxLength={8000}
              showCount
              disabled={busy}
              placeholder="Uma app para…"
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  void submit();
                }
              }}
            />
          )}
        />
        <FieldError id="new-project-description-error" name="description" errors={form.formState.errors} />
      </div>
      <p className="focus-up m-0 text-text-3 text-[13px] leading-[20px] [animation-delay:180ms]">
        O nome (provisório serve), que problema resolve, quem a usa, que papéis há, o mínimo que já te serve, as coisas principais e os
        ecrãs mais importantes — o que souberes. O resto, pergunto eu.
      </p>
      <div className="focus-up flex items-center gap-3 [animation-delay:240ms]">
        <Button type="primary" size="large" htmlType="submit" loading={busy}>
          Começar
        </Button>
        <span className="text-[12.5px] text-text-3">ou Ctrl+Enter</span>
      </div>
    </form>
  );
}

/** Estados 2 e 3 (spec §4.4): a conversa e, no fundo, o que o estado pede; ou o fim. */
function CreationSession({ id, onGone }: { id: string; onGone: () => void }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { view, entries, gone, refresh } = useGuidedSession(id);
  const { busy, act } = useGuidedAct(refresh);
  const [choosing, setChoosing] = useState(false);

  useEffect(() => {
    if (gone) onGone();
  }, [gone, onGone]);

  const reveal = () =>
    void act(async () => {
      const terminal = await revealGuided(id);
      void navigate('/terminals', { state: { focusTerminalId: terminal.id } });
    });

  const remove = (finished: boolean) =>
    confirm({
      title: finished ? 'Fechar esta criação?' : 'Cancelar a criação?',
      actionLabel: finished ? 'Fechar' : 'Cancelar criação',
      danger: !finished,
      message: finished
        ? 'O resumo deixa de aparecer aqui; a conversa fica no histórico dos terminais. O projeto não é tocado.'
        : 'A sessão do Claude termina. Se a geração já começou, a pasta do projeto pode ficar a meio — a app não a apaga; apaga-a à mão.',
      onConfirm: async () => {
        if (await act(() => removeGuided(id))) onGone();
      },
    });

  if (!view) {
    return (
      <div className="flex justify-center py-16">
        <Spin />
      </div>
    );
  }

  const finished = view.status === 'done' || view.status === 'failed';
  const title = view.status === 'done' ? (view.result?.projectName ?? 'Projeto criado') : view.status === 'failed' ? 'A criação não terminou' : 'A criar o projeto';

  let endPanel: ReactNode = null;
  switch (view.status) {
    case 'stopped':
      endPanel = (
        <div className="status-banner is-stop flex items-center gap-3 px-4 py-2.5" role="status">
          <span className="state-icon is-stop" aria-hidden />
          <span className="flex-1 text-[13.5px] leading-[20px]">A sessão parou (o backend reiniciou?). Retomar continua a conversa onde ficou.</span>
          <Button size="small" type="primary" loading={busy} onClick={() => void act(() => resumeGuided(id, RESUME_SIZE))}>
            Retomar
          </Button>
        </div>
      );
      break;
    case 'done':
      endPanel = view.result && (
        <section className="flex flex-col gap-4" aria-label="Projeto criado" data-created>
          <div className="flex items-center gap-2 font-mono text-[12px] tracking-[.08em] text-success">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path className="focus-check" d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            PRONTO
          </div>
          <span className="text-[32px] leading-[38px] font-medium tracking-[-.02em] text-text-1">{view.result.projectName ?? 'Projeto criado'}</span>
          {view.result.projectPath && <div className="font-mono text-[12px] text-text-3 break-all">{view.result.projectPath}</div>}
          {view.result.summary && <Markdown>{view.result.summary}</Markdown>}
          {view.result.openDecisions.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="kicker">Decisões em aberto</div>
              <ul className="m-0 pl-5 list-disc text-text-2 text-[14px] leading-[21px]">
                {view.result.openDecisions.map((decision) => (
                  <li key={decision}>{decision}</li>
                ))}
              </ul>
            </div>
          )}
          {view.result.nextStep && (
            <div className="text-text-2 text-[14px]">
              Próximo passo: <span className="font-mono text-text-1">{view.result.nextStep}</span>
            </div>
          )}
          <div className="flex gap-2">
            <Button
              type="primary"
              size="large"
              loading={busy}
              onClick={() =>
                void act(async () => {
                  const terminal = await openCreatedProject(id);
                  void navigate('/terminals', { state: { focusTerminalId: terminal.id } });
                })
              }
            >
              Abrir projeto
            </Button>
            <Button size="large" disabled={busy} onClick={() => remove(true)}>
              Fechar
            </Button>
          </div>
        </section>
      );
      break;
    case 'failed':
      endPanel = (
        <section className="status-banner is-err p-4 flex flex-col gap-3" aria-label="A criação falhou">
          <div className="flex items-center gap-2">
            <span className="state-icon is-err" aria-hidden />
            <span className="text-[14px] font-semibold">{view.result?.error ?? view.error ?? 'A criação terminou sem resultado.'}</span>
          </div>
          {view.result?.summary && <Markdown>{view.result.summary}</Markdown>}
          <div className="flex justify-end gap-2">
            <Button disabled={busy} onClick={reveal}>
              Ver terminal
            </Button>
            <Button type="primary" disabled={busy} onClick={() => remove(true)}>
              Fechar
            </Button>
          </div>
        </section>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={title}
        extra={
          <>
            <GuidedStatusTag status={view.status} />
            {!finished && <GuidedModeSelect view={view} busy={busy} act={act} />}
            {!finished && view.remote && (
              <span className="tag" data-in-app-tag>
                No Claude app
              </span>
            )}
            {!finished && !view.remote && view.status !== 'stopped' && (
              <Tooltip title={view.status === 'waiting-text' ? undefined : 'Só quando o Claude está à espera do teu texto — sem escolha por responder nem a trabalhar.'}>
                <Button size="small" icon={<MobileOutlined />} disabled={busy || view.status !== 'waiting-text'} onClick={() => setChoosing(true)}>
                  Continuar no Claude app
                </Button>
              </Tooltip>
            )}
            <Button size="small" icon={<CodeOutlined />} disabled={busy} onClick={reveal}>
              Ver terminal
            </Button>
            {!finished && (
              <Button size="small" type="text" danger disabled={busy} onClick={() => remove(false)}>
                Cancelar
              </Button>
            )}
          </>
        }
      />
      <FocusConversation
        view={view}
        entries={entries}
        busy={busy}
        act={act}
        onReveal={reveal}
        onSend={(text) => act(() => sendGuidedMessage(id, text))}
        endPanel={endPanel}
      />
      <ContinueInAppModal
        open={choosing}
        sessionName={CLAUDE_APP_NAME}
        busy={busy}
        onCancel={() => setChoosing(false)}
        onChoose={(display) =>
          void act(async () => {
            await continueInClaudeApp(id, display);
            setChoosing(false);
          })
        }
      />
    </div>
  );
}

/**
 * Ecrã "Novo projeto" (`/new-project`, spec novo-projeto-guiado §4.4): sem criação, a descrição e Começar; com uma
 * a decorrer (a sessão continua com o browser fechado — volta-se a ela aqui), a conversa e os cartões; terminada,
 * o resumo e **Abrir projeto**. Uma criação de cada vez.
 */
export function NewProjectPage() {
  const [current, setCurrent] = useState<GuidedView | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentCreation()
      .then((view) => !cancelled && setCurrent(view))
      .catch((e: unknown) => {
        ErrorHandler.handle(e);
        if (!cancelled) setCurrent(null);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <HeaderSlot.Provider value={headerSlot}>
      {/* relative + isolate: a animação da primeira etapa ocupa a página toda, por trás do conteúdo. */}
      <div className="relative isolate min-h-full overflow-x-clip">
      <div ref={setHeaderSlot} className="sticky top-0 z-20" />
      {/* Na primeira etapa centra-se na janela: a barra de scroll, que aparece a meio da escrita, não empurra o texto. */}
      <div className={current === null ? 'w-screen' : undefined}>
      <div className="mx-auto max-w-[1000px] px-6 pt-6 pb-10">
        {current === undefined ? (
          <div className="flex justify-center py-16">
            <Spin />
          </div>
        ) : current === null ? (
          <StartForm onStarted={setCurrent} onConflict={reload} />
        ) : (
          <CreationSession key={current.id} id={current.id} onGone={reload} />
        )}
      </div>
      </div>
      </div>
    </HeaderSlot.Provider>
  );
}
