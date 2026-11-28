import type { CSSProperties, ReactNode } from 'react';
import { PlusOutlined } from '@ant-design/icons';
import { type GridStyle, slotCount, slotPlacement } from './gridStyle';

type TerminalGridProps = {
  /** Um terminal ampliado ocupa a área toda; os outros ficam escondidos mas ligados. */
  enlarged: boolean;
  /** Clique fora de qualquer mosaico (o fundo da grelha) — larga o teclado do que estava em edição. */
  onBackgroundMouseDown: () => void;
  /** Os mosaicos, já na ordem da lateral (a página é que sabe montá-los). */
  children: ReactNode;
  /** Estilo ativo (spec docs/features/estilos-de-grelha.md). */
  style: GridStyle;
  /** Só usado fora de `classic` — um id por lugar, pela ordem dos lugares; `null` = lugar vazio. */
  slotIds: (string | null)[];
  /** Clique num lugar vazio: abre um terminal novo e ocupa esse lugar. */
  onSlotNew: (index: number) => void;
};

function containerClasses(style: GridStyle, enlarged: boolean): string {
  if (enlarged) return 'relative flex-1 min-h-0 flex';
  switch (style.kind) {
    case 'classic':
      return 'relative flex-1 min-h-0 grid grid-cols-3 gap-px bg-bg overflow-y-auto';
    case 'columns':
      return 'relative flex-1 min-h-0 flex gap-px bg-bg';
    case 'quad':
      return 'relative flex-1 min-h-0 grid grid-cols-2 grid-rows-2 gap-px bg-bg';
    case 'spotlight':
      return 'relative flex-1 min-h-0 grid gap-px bg-bg';
  }
}

function containerStyle(style: GridStyle, enlarged: boolean): CSSProperties | undefined {
  if (enlarged) return undefined;
  // Duas linhas à vista; a partir de 6 mosaicos a grelha clássica faz scroll.
  if (style.kind === 'classic') return { gridAutoRows: 'calc((100% - 1px) / 2)' };
  if (style.kind === 'spotlight') return { gridTemplateColumns: '2fr 1fr', gridTemplateRows: '1fr 1fr' };
  return undefined;
}

function EmptySlot({ index, style, onClick }: { index: number; style: GridStyle; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Abrir terminal aqui"
      onClick={onClick}
      style={slotPlacement(style, index)}
      className="min-h-0 min-w-0 flex items-center justify-center border border-dashed border-border-strong bg-bg text-text-3 cursor-pointer hover:bg-surface-2 hover:text-text-1"
    >
      <PlusOutlined style={{ fontSize: 20 }} />
    </button>
  );
}

/**
 * Grelha (protótipo 1i, mais os estilos da spec estilos-de-grelha): `classic` continua 3 colunas, duas
 * linhas à vista, scroll depois de 6 — sem noção de "lugares", nunca tem excesso. `columns`/`quad`/
 * `spotlight` têm lugares fixos (`slotIds`); um lugar `null` mostra o "+" tracejado (`onSlotNew`); um
 * terminal do projeto que não está em nenhum lugar (excesso) continua "a correr", só não aparece aqui —
 * a página é que decide `slotIds`/quem fica visível. O cabeçalho por cima é o `TerminalsHeader`, da página.
 */
export function TerminalGrid({ enlarged, onBackgroundMouseDown, children, style, slotIds, onSlotNew }: TerminalGridProps) {
  const showEmptySlots = !enlarged && slotCount(style) !== null;

  return (
    <div
      className={containerClasses(style, enlarged)}
      style={containerStyle(style, enlarged)}
      data-terminal-grid
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onBackgroundMouseDown();
      }}
    >
      {children}
      {showEmptySlots &&
        slotIds.map((id, index) => id === null && <EmptySlot key={index} index={index} style={style} onClick={() => onSlotNew(index)} />)}
    </div>
  );
}
