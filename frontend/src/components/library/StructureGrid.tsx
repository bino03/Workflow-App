import type { KeyboardEvent, ReactNode } from 'react';
import type { StructureAxis, StructureOption } from '@/types/library';
import { MaturityTag } from './MaturityTag';
import { StructureMockup } from './StructureMockup';

type StructureCardProps = {
  option: StructureOption;
  mockupCss: string | null;
  selected: boolean;
  onOpen: () => void;
};

/** Uma opção em card: a maqueta manda; por baixo o nome, a frase e a maturidade. */
function StructureCard({ option, mockupCss, selected, onOpen }: StructureCardProps) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir a estrutura ${option.name}`}
      aria-pressed={selected}
      className="theme-card card flex flex-col"
      onClick={onOpen}
      onKeyDown={onKeyDown}
      data-structure-card={`${option.axis}/${option.id}`}
    >
      <div className="p-3 pb-0">
        {option.mockup ? (
          <StructureMockup html={option.mockup} css={mockupCss} title={`Maqueta: ${option.name}`} />
        ) : (
          <div className="aspect-[16/10] flex items-center justify-center rounded-md border border-dashed border-border text-[12.5px] text-text-3">
            Sem maqueta no catálogo
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 px-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="flex-1 min-w-0 text-[14px] leading-[20px] font-medium text-text-1 truncate">{option.name}</span>
          <MaturityTag maturity={option.maturity} raw={option.maturityRaw} />
        </div>
        {option.summary && <p className="m-0 text-[12.5px] leading-[18px] text-text-3">{option.summary}</p>}
      </div>
    </div>
  );
}

type StructureGridProps = {
  /** As partes já filtradas (as que ficaram sem opções não aparecem). */
  axes: StructureAxis[];
  mockupCss: string | null;
  selectedPath: string | null;
  onOpen: (option: StructureOption, axis: StructureAxis) => void;
  empty: ReactNode;
};

/**
 * Biblioteca → Designs → Estruturas: cada parte do catálogo (pela ordem do `/create`) com a pergunta e as opções
 * desenhadas lado a lado. Abre o mesmo drawer que as outras entradas da Biblioteca.
 */
export function StructureGrid({ axes, mockupCss, selectedPath, onOpen, empty }: StructureGridProps) {
  if (axes.length === 0) return <div className="py-10 text-center">{empty}</div>;
  return (
    <div className="flex flex-col gap-8 pt-1" data-structure-grid>
      {axes.map((axis) => (
        <section key={axis.id} className="flex flex-col gap-3" aria-labelledby={`structure-axis-${axis.id}`} data-structure-axis={axis.id}>
          <div className="flex flex-col gap-0.5">
            <h2 id={`structure-axis-${axis.id}`} className="m-0 text-[16px] leading-[24px] font-semibold text-text-1">
              {axis.name}
            </h2>
            <p className="m-0 text-[13px] leading-[18px] text-text-3">{axis.question}</p>
          </div>
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(300px,1fr))]">
            {axis.options.map((option) => (
              <StructureCard
                key={option.path}
                option={option}
                mockupCss={mockupCss}
                selected={option.path === selectedPath}
                onOpen={() => onOpen(option, axis)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
