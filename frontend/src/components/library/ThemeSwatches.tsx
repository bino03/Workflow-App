import type { ThemeTokens } from '@/types/library';

/** A faixa de cores na linha de um design: fundo, superfície, texto, acento, acento 2 (ADR 0040). */
export function ThemeSwatches({ tokens }: { tokens: ThemeTokens | null }) {
  if (!tokens) return <span className="text-[12px] text-text-3">—</span>;
  const colors: [string, string | null][] = [
    ['Fundo', tokens.base.bg],
    ['Superfície', tokens.base.surface],
    ['Texto', tokens.base.text],
    ['Acento', tokens.base.accent],
    ['Acento 2', tokens.base.accent2],
  ];
  return (
    <span className="inline-flex overflow-hidden rounded-sm border border-border-strong" data-theme-swatches>
      {colors.map(([label, value]) => (
        <span
          key={label}
          title={`${label}: ${value ?? 'não definido'}`}
          className="w-3.5 h-3.5"
          style={{ background: value ?? 'var(--wfa-color-surface-3)' }}
        />
      ))}
    </span>
  );
}
