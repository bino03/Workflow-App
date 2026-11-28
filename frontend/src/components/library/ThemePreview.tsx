import type { ThemeTokens } from '@/types/library';
import { familyName, previewVars, useDesignFont } from './themePreviewStyle';

type ThemePreviewProps = { name: string; tokens: ThemeTokens };

const STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

/** A amostra de um token em falta: tracejado com os neutros da app, nunca uma cor inventada. */
const MISSING = 'repeating-linear-gradient(135deg, var(--wfa-color-surface-2) 0 4px, var(--wfa-color-surface-3) 4px 8px)';

function Swatch({ label, value, size = 'md' }: { label: string; value: string | null; size?: 'md' | 'sm' }) {
  const box = size === 'md' ? 'h-9' : 'h-6';
  return (
    <div className="min-w-0 flex flex-col gap-1" data-swatch={label} data-defined={value !== null}>
      <div className={`${box} rounded-sm border border-border`} style={{ background: value ?? MISSING }} title={value ?? 'não definido'} />
      <span className="text-[11px] leading-[14px] text-text-2 truncate">{label}</span>
      {size === 'md' && <span className="font-mono text-[10.5px] leading-[14px] text-text-3 truncate">{value ?? 'não definido'}</span>}
    </div>
  );
}

function Scale({ label, values }: { label: string; values: (string | null)[] }) {
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-3">
      <span className="text-[12px] text-text-3">{label}</span>
      <div className="grid grid-cols-9 gap-1">
        {values.map((value, index) => (
          <Swatch key={STEPS[index]} label={String(STEPS[index])} value={value} size="sm" />
        ))}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="kicker m-0">{title}</h3>
      {children}
    </section>
  );
}

/**
 * O mini-ecrã: lateral, cabeçalho com botões, card e tabela curta — tudo pintado só com `var(--pv-*)`, por isso
 * precisa de um contentor com `previewVars`. Usado no drawer e nos cards da vista em grelha.
 */
export function MiniScreen({ name }: { name: string }) {
  const rows: [string, string, string][] = [
    ['Encomenda 1042', 'Entregue', 'var(--pv-success)'],
    ['Encomenda 1043', 'Em atraso', 'var(--pv-warning)'],
    ['Encomenda 1044', 'Cancelada', 'var(--pv-error)'],
  ];
  return (
    <div
      className="flex overflow-hidden border"
      style={{
        background: 'var(--pv-bg)',
        color: 'var(--pv-text)',
        borderColor: 'var(--pv-divider)',
        borderRadius: 'var(--pv-radius-lg)',
        fontFamily: 'var(--pv-font-body)',
        height: 304,
      }}
      data-mini-screen
    >
      <aside className="w-[30%] flex-none flex flex-col gap-1 p-3 border-r" style={{ background: 'var(--pv-surface)', borderColor: 'var(--pv-divider)' }}>
        <div className="flex items-center gap-2 mb-2">
          <span className="w-3.5 h-3.5 flex-none" style={{ background: 'var(--pv-accent)', borderRadius: 'var(--pv-radius-sm)' }} />
          <span className="text-[13px] font-semibold truncate" style={{ fontFamily: 'var(--pv-font-heading)' }}>
            {name}
          </span>
        </div>
        {['Painel', 'Encomendas', 'Clientes', 'Definições'].map((item, index) => (
          <span
            key={item}
            className="text-[12px] px-2 py-1 truncate"
            style={
              index === 1
                ? { color: 'var(--pv-accent)', background: 'color-mix(in srgb, var(--pv-accent) 14%, transparent)', borderRadius: 'var(--pv-radius-sm)', fontWeight: 600 }
                : { color: 'var(--pv-text-2)' }
            }
          >
            {item}
          </span>
        ))}
      </aside>

      <div className="flex-1 min-w-0 flex flex-col gap-3 p-3.5">
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-[9.5px] font-semibold uppercase tracking-[.12em]" style={{ color: 'var(--pv-accent)' }}>
              Vendas
            </div>
            <div className="text-[18px] leading-[22px] font-semibold truncate" style={{ fontFamily: 'var(--pv-font-heading)' }}>
              Encomendas
            </div>
          </div>
          <span className="text-[11.5px] px-2.5 py-1 border" style={{ borderColor: 'var(--pv-divider)', borderRadius: 'var(--pv-radius-md)', color: 'var(--pv-text)' }}>
            Exportar
          </span>
          <span className="text-[11.5px] px-2.5 py-1 font-medium" style={{ background: 'var(--pv-accent)', color: 'var(--pv-bg)', borderRadius: 'var(--pv-radius-md)' }}>
            Nova
          </span>
        </div>

        <div
          className="flex flex-col gap-1 p-2.5 border"
          style={{ background: 'var(--pv-surface)', borderColor: 'var(--pv-divider)', borderRadius: 'var(--pv-radius-md)', boxShadow: 'var(--pv-shadow)' }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[9.5px] font-semibold uppercase tracking-[.1em]" style={{ color: 'var(--pv-accent)' }}>
              Esta semana
            </span>
            <span className="text-[10px] px-1.5 border" style={{ color: 'var(--pv-accent-2)', borderColor: 'var(--pv-accent-2)', borderRadius: 'var(--pv-radius-sm)' }}>
              +12%
            </span>
          </div>
          <div className="text-[14px] font-semibold" style={{ fontFamily: 'var(--pv-font-heading)' }}>
            38 encomendas
          </div>
          <div className="text-[11.5px]" style={{ color: 'var(--pv-text-2)' }}>
            Faturação de 4 210 € · 3 por expedir
          </div>
        </div>

        <div className="flex flex-col text-[11.5px]">
          <div className="grid grid-cols-[1fr_auto] pb-1 text-[9.5px] uppercase tracking-[.08em]" style={{ color: 'var(--pv-text-2)' }}>
            <span>Encomenda</span>
            <span>Estado</span>
          </div>
          {rows.map(([label, state, color]) => (
            <div key={label} className="grid grid-cols-[1fr_auto] py-1 border-t" style={{ borderColor: 'var(--pv-divider)' }}>
              <span className="truncate" style={{ fontFamily: 'var(--pv-font-mono)', fontSize: 11 }}>
                {label}
              </span>
              <span className="flex items-center gap-1.5" style={{ color }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
                {state}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Pré-visualização de um design da Biblioteca (ADR 0040): um mini-ecrã pintado com os tokens do design e a paleta
 * por baixo. Cada token em falta aparece tracejado, "não definido".
 */
export function ThemePreview({ name, tokens }: ThemePreviewProps) {
  useDesignFont(tokens.fontImport);
  const { base, semantic, fonts, radius, shadow } = tokens;
  const fontRows: [string, string | null][] = [
    ['Títulos', fonts.heading],
    ['Corpo', fonts.body],
    ['Mono', fonts.mono],
  ];

  return (
    <div className="flex flex-col gap-5" style={previewVars(tokens)} data-theme-preview>
      <MiniScreen name={name} />

      <Section title="Cores base">
        <div className="grid grid-cols-4 gap-2">
          <Swatch label="Fundo" value={base.bg} />
          <Swatch label="Superfície" value={base.surface} />
          <Swatch label="Texto" value={base.text} />
          <Swatch label="Texto 2" value={base.text2} />
          <Swatch label="Divisória" value={base.divider} />
          <Swatch label="Acento" value={base.accent} />
          <Swatch label="Acento 2" value={base.accent2} />
        </div>
      </Section>

      <Section title="Escalas">
        <div className="flex flex-col gap-2">
          <Scale label="Neutros" values={tokens.neutral} />
          <Scale label="Acento" values={tokens.accent} />
        </div>
      </Section>

      <Section title="Semânticas">
        <div className="grid grid-cols-4 gap-2">
          <Swatch label="Sucesso" value={semantic.success} />
          <Swatch label="Aviso" value={semantic.warning} />
          <Swatch label="Erro" value={semantic.error} />
          <Swatch label="Info" value={semantic.info} />
        </div>
      </Section>

      <Section title="Tipografia">
        <div className="flex flex-col gap-1.5">
          {fontRows.map(([label, stack]) => (
            <div key={label} className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-3">
              <span className="text-[12px] text-text-3">{label}</span>
              {stack ? (
                <span className="text-[18px] leading-[24px] text-text-1 truncate" style={{ fontFamily: stack }}>
                  {familyName(stack)} — Aa Bb 0123
                </span>
              ) : (
                <span className="text-[12px] text-text-3">não definido</span>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Raios e sombras">
        <div className="grid grid-cols-6 gap-2">
          {(['sm', 'md', 'lg'] as const).map((step) => (
            <div key={`r-${step}`} className="flex flex-col gap-1 min-w-0">
              <div className="h-9 border border-text-3 bg-surface-2" style={{ borderRadius: radius[step] ?? 0, opacity: radius[step] ? 1 : 0.4 }} />
              <span className="text-[11px] text-text-2">raio {step}</span>
              <span className="font-mono text-[10.5px] text-text-3 truncate">{radius[step] ?? 'não definido'}</span>
            </div>
          ))}
          {(['sm', 'md', 'lg'] as const).map((step) => (
            <div key={`s-${step}`} className="flex flex-col gap-1 min-w-0">
              <div className="h-9 rounded-sm" style={{ background: 'var(--pv-surface)', boxShadow: shadow[step] ?? 'none' }} />
              <span className="text-[11px] text-text-2">sombra {step}</span>
              <span className="font-mono text-[10.5px] text-text-3 truncate">{shadow[step] ? 'definida' : 'não definido'}</span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
