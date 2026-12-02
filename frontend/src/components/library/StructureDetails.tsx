import { Markdown } from '@/components/common/Markdown';
import { SketchText } from '@/components/common/SketchText';
import type { StructureOption } from '@/types/library';
import { StructureMockup } from './StructureMockup';

function Bullets({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h3 className="m-0 text-[13px] leading-[18px] font-semibold text-text-1">{title}</h3>
      <Markdown className="text-[13px]">{items.map((item) => `- ${item}`).join('\n')}</Markdown>
    </section>
  );
}

type StructureDetailsProps = {
  option: StructureOption;
  mockupCss: string | null;
  /** Mostrar também o esboço em texto e o que se escreve no projeto (o drawer da Biblioteca). */
  full?: boolean;
};

/**
 * Uma opção de estrutura por extenso: a maqueta, a frase, quando escolher e quando não — e, no drawer da Biblioteca,
 * o esboço (o que o `/create` mostra na pergunta) e o texto que o projeto recebe.
 */
export function StructureDetails({ option, mockupCss, full = false }: StructureDetailsProps) {
  return (
    <div className="flex flex-col gap-4" data-structure-details={option.id}>
      {option.mockup ? (
        <div className="rounded-md border border-border overflow-hidden">
          <StructureMockup html={option.mockup} css={mockupCss} title={`Maqueta: ${option.name}`} />
        </div>
      ) : (
        <p className="m-0 text-[12.5px] text-text-3">Esta opção ainda não tem maqueta no catálogo.</p>
      )}
      {option.summary && <p className="m-0 text-text-2 text-[14px] leading-[22px]">{option.summary}</p>}
      <Bullets title="Quando escolher" items={option.whenToChoose} />
      <Bullets title="Quando não" items={option.whenNot} />
      {full && option.sketch && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-[13px] leading-[18px] font-semibold text-text-1">Esboço na pergunta</h3>
          <pre className="option-preview" aria-label={`Esboço de ${option.name}`}>
            <SketchText text={option.sketch} />
          </pre>
        </section>
      )}
      {full && option.inProject && (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-[13px] leading-[18px] font-semibold text-text-1">No projeto</h3>
          <Markdown className="text-[13px]">{option.inProject}</Markdown>
        </section>
      )}
    </div>
  );
}
