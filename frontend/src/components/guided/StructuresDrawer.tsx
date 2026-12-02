import { Button, Drawer } from 'antd';
import { DRAWER_WIDTH } from '@/config/drawer';
import { MaturityTag } from '@/components/library/MaturityTag';
import { StructureDetails } from '@/components/library/StructureDetails';
import type { StructureAxis } from '@/types/library';

type StructuresDrawerProps = {
  axis: StructureAxis | null;
  mockupCss: string | null;
  /** Os ids das opções que a pergunta oferece: vêm primeiro e marcadas; as outras do catálogo seguem por baixo. */
  offered: string[];
  onClose: () => void;
};

/**
 * Durante uma criação guiada, as opções de uma parte da estrutura desenhadas a sério (Biblioteca → Designs →
 * Estruturas), ao lado das perguntas. Só leitura: a escolha faz-se no cartão da pergunta.
 */
export function StructuresDrawer({ axis, mockupCss, offered, onClose }: StructuresDrawerProps) {
  const options = axis ? [...axis.options].sort((a, b) => Number(!offered.includes(a.id)) - Number(!offered.includes(b.id))) : [];
  return (
    <Drawer
      open={axis !== null}
      onClose={onClose}
      size={DRAWER_WIDTH.medium}
      mask={false}
      extra={<span className="kbd">Esc</span>}
      title={
        axis && (
          <div className="flex flex-col gap-1">
            <h6 className="kicker m-0">Estruturas · {axis.name}</h6>
            <h2 className="m-0 text-[18px] leading-[24px] font-semibold text-text-1">{axis.question}</h2>
          </div>
        )
      }
      footer={
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-text-3">Escolhe no cartão da pergunta</span>
          <span className="flex-1" />
          <Button type="primary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-8" data-structures-drawer={axis?.id}>
        {options.map((option) => (
          <section key={option.path} className="flex flex-col gap-3" aria-labelledby={`structure-${option.id}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 id={`structure-${option.id}`} className="m-0 text-[15px] leading-[22px] font-semibold text-text-1">
                {option.name}
              </h3>
              <MaturityTag maturity={option.maturity} raw={option.maturityRaw} />
              {!offered.includes(option.id) && <span className="tag">Fora desta pergunta</span>}
            </div>
            <StructureDetails option={option} mockupCss={mockupCss} />
          </section>
        ))}
      </div>
    </Drawer>
  );
}
