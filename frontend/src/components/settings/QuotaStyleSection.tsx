import { QuotaGlance } from '@/components/usage/QuotaIndicators';
import type { QuotaCell } from '@/components/usage/usageLimits';
import { QUOTA_STYLES, useQuotaStyle } from '@/hooks/useQuotaStyle';

/** Valores de exemplo para a pré-visualização de cada estilo: 5 h a 42% e a semana a 81% (já âmbar). */
const SAMPLE: QuotaCell[] = [
  { key: 'fiveHour', label: 'Janela de 5 h', short: '5 h', window: null, pct: 42, warn: false },
  { key: 'weekly', label: 'Semanal', short: 'Semana', window: null, pct: 81, warn: true },
];

/** Secção "Quota na barra de título" das Definições: o estilo vive no localStorage, por isso é deste browser. */
export function QuotaStyleSection() {
  const [style, setStyle] = useQuotaStyle();

  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[12.5px] text-text-3">Como a quota aparece no canto superior direito. Fica guardado neste browser.</span>
      <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Estilo da quota">
        {QUOTA_STYLES.map((option) => {
          const selected = option.value === style;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              data-quota-style-option={option.value}
              onClick={() => setStyle(option.value)}
              className={`w-full text-left flex items-center gap-3 px-3 py-[9px] rounded-md border cursor-pointer bg-transparent ${
                selected ? 'border-accent-border bg-accent-subtle' : 'border-border hover:bg-surface-2'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full flex-none flex items-center justify-center border-[1.5px] ${selected ? 'border-accent' : 'border-border-strong'}`}
                aria-hidden
              >
                <span className={`w-2 h-2 rounded-full ${selected ? 'bg-accent' : ''}`} />
              </span>
              <span className="flex-1 flex flex-col gap-px">
                <span className="text-[13.5px] font-medium text-text-1">{option.title}</span>
                <span className="text-[12.5px] text-text-3">{option.detail}</span>
              </span>
              <span className="flex-none h-8 px-3 flex items-center rounded-sm border border-border bg-bg" aria-hidden>
                <QuotaGlance style={option.value} cells={SAMPLE} stale={false} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
