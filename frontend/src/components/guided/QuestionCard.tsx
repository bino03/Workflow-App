import { Button, Input } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { SketchText } from '@/components/common/SketchText';
import { useStructureCatalog } from '@/hooks/useStructureCatalog';
import type { Answers, Question } from '@/types/guided';
import type { StructureAxis } from '@/types/library';
import { StructuresDrawer } from './StructuresDrawer';
import { OTHER_OPTION, type QuestionChoice, answersOf, displayLabel, isRecommended } from './questionLabels';

/** O backend aceita até 4000 por resposta; o "Outro" é texto livre para o Claude (ADR 0020 ponto 7). */
const OTHER_MAX = 4000;

type OptionCardProps = {
  label: string;
  /** Modo foco (Novo projeto): o número da tecla que a escolhe, 1-9. */
  shortcut?: number | undefined;
  description?: string;
  multi: boolean;
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
  /** Rato ou teclado em cima (true) ou fora (false): o esboço segue a opção em foco, como no terminal. */
  onFocusChange?: (focused: boolean) => void;
};

function OptionCard({ label, shortcut, description, multi, selected, disabled, onClick, onFocusChange }: OptionCardProps) {
  return (
    <button
      type="button"
      role={multi ? 'checkbox' : 'radio'}
      aria-checked={selected}
      className={`option-card${selected ? ' is-selected' : ''}`}
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => onFocusChange?.(true)}
      onMouseLeave={() => onFocusChange?.(false)}
      onFocus={() => onFocusChange?.(true)}
      onBlur={() => onFocusChange?.(false)}
    >
      {shortcut !== undefined ? (
        <span className="option-key" aria-hidden>
          {shortcut}
        </span>
      ) : (
        <span className={`option-mark${multi ? ' is-multi' : ''}`} aria-hidden />
      )}
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="text-[14px] leading-[20px] font-medium">{displayLabel(label)}</span>
          {isRecommended(label) && <span className="tag-ok">Recomendado</span>}
        </span>
        {description && <span className="block mt-0.5 text-[13px] leading-[18px] text-text-3">{description}</span>}
      </span>
    </button>
  );
}

/**
 * O esboço a mostrar numa pergunta: o da opção em foco; sem foco, o da última escolhida que o tenha; sem escolha,
 * o da primeira opção com esboço (o terminal também abre com a primeira em foco). Nenhuma opção com esboço → nada.
 */
function previewOf(question: Question, focusedLabel: string | null, chosen: string[]) {
  const withPreview = question.options.filter((option) => option.preview);
  if (withPreview.length === 0) return null;
  const byLabel = (label: string | null) => withPreview.find((option) => option.label === label);
  const option = byLabel(focusedLabel) ?? [...chosen].reverse().map(byLabel).find(Boolean) ?? withPreview[0]!;
  return { label: option.label, preview: option.preview! };
}

type QuestionCardProps = {
  questions: Question[];
  /** A resposta está a ser enviada: tudo desativado. */
  busy: boolean;
  onSubmit: (answers: Answers) => void;
  /**
   * `focus` (Novo projeto, direção D): uma pergunta de cada vez, em letra grande, com o número de cada opção — as
   * teclas 1-9 escolhem e Enter responde, quando há uma só pergunta e o foco não está num campo de texto.
   */
  variant?: 'card' | 'focus';
  /** Modo foco: o número desta pergunta na conversa ("04 · Papéis"). */
  step?: number;
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * Uma AskUserQuestion em cartões (spec §4.4): uma ou várias perguntas juntas, cada opção um cartão clicável
 * (círculo = uma, quadrado = várias), "Recomendado" destacado, e "Outro" com campo de texto — o Claude Code junta-o
 * sempre, a UI também. Um botão **Responder** para todas, ativo quando cada pergunta tem resposta.
 */
export function QuestionCard({ questions, busy, onSubmit, variant = 'card', step }: QuestionCardProps) {
  const focus = variant === 'focus';
  const [choices, setChoices] = useState<Record<string, QuestionChoice>>({});
  /** Por pergunta, o label da opção em foco (rato ou teclado), ou nenhum. */
  const [focused, setFocused] = useState<Record<string, string | null>>({});
  const answers = answersOf(questions, choices);

  // Uma pergunta com esboços é (quase sempre) uma parte da estrutura do /create: o catálogo dá-lhe as maquetas.
  const catalog = useStructureCatalog(questions.some((question) => question.options.some((option) => option.preview)));
  const [structures, setStructures] = useState<{ axis: StructureAxis; offered: string[] } | null>(null);
  /** A parte do catálogo desta pergunta — pelo cabeçalho ou pela pergunta, como o /create as escreve. */
  const axisOf = (question: Question) =>
    catalog?.entries.find((axis) => axis.header === question.header || axis.question === question.question) ?? null;
  const openStructures = (question: Question) => {
    const axis = axisOf(question);
    if (!axis) return;
    const labels = question.options.map((option) => displayLabel(option.label));
    setStructures({ axis, offered: axis.options.filter((option) => labels.includes(option.name)).map((option) => option.id) });
  };

  const focusOption = (question: Question, label: string, on: boolean) =>
    setFocused((current) => {
      if (on) return { ...current, [question.question]: label };
      return current[question.question] === label ? { ...current, [question.question]: null } : current;
    });

  const toggle = (question: Question, label: string) =>
    setChoices((current) => {
      const choice = current[question.question] ?? { labels: [], other: null };
      const labels = question.multiSelect
        ? choice.labels.includes(label)
          ? choice.labels.filter((l) => l !== label)
          : [...choice.labels, label]
        : [label];
      return { ...current, [question.question]: { labels, other: question.multiSelect ? choice.other : null } };
    });

  const toggleOther = (question: Question) =>
    setChoices((current) => {
      const choice = current[question.question] ?? { labels: [], other: null };
      if (choice.other !== null) return { ...current, [question.question]: { ...choice, other: null } };
      return { ...current, [question.question]: { labels: question.multiSelect ? choice.labels : [], other: '' } };
    });

  const setOther = (question: Question, text: string) =>
    setChoices((current) => ({ ...current, [question.question]: { ...(current[question.question] ?? { labels: [] }), other: text } }));

  // Teclas no modo foco: 1-9 escolhem (o último número é o "Outro"), Enter responde. Só com uma pergunta, sem
  // modal aberto e fora de campos de texto — escrever no "Outro" nunca escolhe nada.
  const keys = useRef({ toggle, toggleOther, answers, busy, onSubmit });
  useEffect(() => {
    keys.current = { toggle, toggleOther, answers, busy, onSubmit };
  });
  const single = focus && questions.length === 1 ? questions[0]! : null;
  useEffect(() => {
    if (!single) return;
    const onKey = (event: KeyboardEvent) => {
      const { toggle: pick, toggleOther: other, answers: ready, busy: sending, onSubmit: submit } = keys.current;
      if (sending || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (document.querySelector('.ant-modal-wrap, .ant-drawer-open')) return;
      if (event.key === 'Enter') {
        if (ready) {
          event.preventDefault();
          submit(ready);
        }
        return;
      }
      const number = Number(event.key);
      if (!Number.isInteger(number) || number < 1) return;
      const options = single.options.slice(0, 8);
      if (number <= options.length) pick(single, options[number - 1]!.label);
      else if (number === options.length + 1) other(single);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [single]);

  return (
    <section className={focus ? 'question-focus flex flex-col gap-6' : 'card p-4 flex flex-col gap-5'} aria-label="Pergunta do Claude" data-question-variant={variant}>
      {questions.map((question, index) => {
        const choice = choices[question.question];
        const otherOn = choice?.other !== null && choice?.other !== undefined;
        const sketch = previewOf(question, focused[question.question] ?? null, choice?.labels ?? []);
        return (
          <fieldset key={question.question} className="flex flex-col gap-2 min-w-0" aria-describedby={`q-${index}-hint`}>
            {focus ? (
              <div className="font-mono text-[12px] tracking-[.08em] uppercase text-accent">
                {step !== undefined && `${String(step + index).padStart(2, '0')} · `}
                {question.header}
              </div>
            ) : (
              question.header && <div className="kicker">{question.header}</div>
            )}
            <legend className="contents">
              <span className={focus ? 'block text-[24px] leading-[31px] font-medium tracking-[-.01em] text-text-1' : 'block text-[16px] leading-[24px] font-semibold text-text-1'}>
                {question.question}
              </span>
            </legend>
            <span id={`q-${index}-hint`} className="text-[12px] leading-[16px] text-text-3">
              {question.multiSelect ? 'Podes escolher várias.' : 'Escolhe uma.'}
              {single && ` Teclas 1–${Math.min(question.options.length, 8) + 1} escolhem, Enter responde.`}
            </span>
            <div className={`flex flex-col gap-1.5${focus ? ' focus-stagger' : ''}`} role={question.multiSelect ? 'group' : 'radiogroup'}>
              {question.options.map((option, optionIndex) => (
                <OptionCard
                  key={option.label}
                  label={option.label}
                  shortcut={single && optionIndex < 8 ? optionIndex + 1 : undefined}
                  description={option.description}
                  multi={question.multiSelect}
                  selected={choice?.labels.includes(option.label) ?? false}
                  disabled={busy}
                  onClick={() => toggle(question, option.label)}
                  onFocusChange={option.preview ? (on) => focusOption(question, option.label, on) : undefined}
                />
              ))}
              <OptionCard
                label={OTHER_OPTION}
                shortcut={single ? Math.min(question.options.length, 8) + 1 : undefined}
                description="Escrever outra resposta."
                multi={question.multiSelect}
                selected={otherOn}
                disabled={busy}
                onClick={() => toggleOther(question)}
              />
              {otherOn && (
                <Input.TextArea
                  autoFocus
                  aria-label={`Outra resposta a: ${question.question}`}
                  value={choice?.other ?? ''}
                  maxLength={OTHER_MAX}
                  autoSize={{ minRows: 1, maxRows: 6 }}
                  disabled={busy}
                  placeholder="A tua resposta"
                  onChange={(event) => setOther(question, event.target.value)}
                />
              )}
            </div>
            {sketch && (
              <figure className="m-0 mt-1 flex flex-col gap-1 min-w-0">
                <figcaption className="flex items-center gap-3 text-[12px] leading-[16px] text-text-3">
                  <span className="flex-1 min-w-0">
                    Esboço: <span className="text-text-2">{displayLabel(sketch.label)}</span>
                  </span>
                  {axisOf(question) && (
                    <button
                      type="button"
                      className="bg-transparent border-0 p-0 cursor-pointer text-[12.5px] font-semibold text-accent hover:text-accent-hover"
                      onClick={() => openStructures(question)}
                    >
                      Ver desenhadas
                    </button>
                  )}
                </figcaption>
                <pre className="option-preview" aria-label={`Esboço de ${displayLabel(sketch.label)}`}>
                  <SketchText text={sketch.preview} />
                </pre>
              </figure>
            )}
          </fieldset>
        );
      })}
      <div className={focus ? 'flex items-center gap-3' : 'flex justify-end'}>
        <Button type="primary" size={focus ? 'large' : 'middle'} disabled={answers === null} loading={busy} onClick={() => answers && onSubmit(answers)}>
          Responder{single ? ' ↵' : ''}
        </Button>
      </div>
      <StructuresDrawer
        axis={structures?.axis ?? null}
        offered={structures?.offered ?? []}
        mockupCss={catalog?.mockupCss ?? null}
        onClose={() => setStructures(null)}
      />
    </section>
  );
}
