import type { KeyboardEvent, ReactNode } from 'react';
import type { ThemeEntry } from '@/types/library';
import { MaturityTag } from './MaturityTag';
import { MiniScreen } from './ThemePreview';
import { previewVars, useDesignFont } from './themePreviewStyle';

type ThemeCardGridProps = {
  themes: ThemeEntry[];
  selectedPath: string | null;
  onOpen: (entry: ThemeEntry) => void;
  empty: ReactNode;
};

/** Um design em card: a pré-visualização manda; por baixo só o id, o modo e a maturidade. */
function ThemeCard({ entry, selected, onOpen }: { entry: ThemeEntry; selected: boolean; onOpen: () => void }) {
  useDesignFont(entry.tokens?.fontImport ?? null);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onOpen();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir o design ${entry.id}`}
      aria-pressed={selected}
      className="theme-card card"
      onClick={onOpen}
      onKeyDown={onKeyDown}
      data-theme-card={entry.id}
    >
      {entry.tokens ? (
        <div className="p-3 pb-0 pointer-events-none" style={previewVars(entry.tokens)}>
          <MiniScreen name={entry.name || entry.id} />
        </div>
      ) : (
        <div className="m-3 mb-0 h-[304px] flex items-center justify-center rounded-md border border-dashed border-border text-[12.5px] text-text-3">
          Sem pré-visualização — o design não tem tokens.md
        </div>
      )}
      <div className="flex items-center gap-2 px-3.5 h-11">
        <span className="font-mono text-[13px] font-medium text-text-1 truncate">{entry.id}</span>
        <span className="flex-1 min-w-0 text-[12px] text-text-3 truncate">
          {[entry.mode, entry.density].filter(Boolean).join(' · ')}
        </span>
        <MaturityTag maturity={entry.maturity} raw={entry.maturityRaw} />
      </div>
    </div>
  );
}

/** A vista em grelha dos designs da Biblioteca. Abre o mesmo drawer que a linha da tabela. */
export function ThemeCardGrid({ themes, selectedPath, onOpen, empty }: ThemeCardGridProps) {
  if (themes.length === 0) return <div className="py-10 text-center">{empty}</div>;
  return (
    <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(380px,1fr))] pt-1" data-theme-grid>
      {themes.map((entry) => (
        <ThemeCard key={entry.path} entry={entry} selected={entry.path === selectedPath} onOpen={() => onOpen(entry)} />
      ))}
    </div>
  );
}
