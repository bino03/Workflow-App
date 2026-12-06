import type { QuotaStyle } from '@/hooks/useQuotaStyle';
import { paceOf, remainingText, whenText } from './quotaPace';
import { type QuotaCell, resetText } from './usageLimits';

/**
 * As 5 formas da quota na barra de título (canvas de 2026-12-06): `QuotaGlance` é o que se vê sempre, `QuotaDetails`
 * o painel ao passar o rato. Só tokens: as cores são `var(--wfa-…)`; a zona "perto do limite" é o `warning` com
 * transparência.
 */

const ACCENT = 'var(--wfa-color-accent)';
const WARNING = 'var(--wfa-color-warning)';
const MUTED = 'var(--wfa-color-text-3)';
const TRACK = 'var(--wfa-color-border)';
const WARNING_ZONE = 'color-mix(in srgb, var(--wfa-color-warning) 22%, transparent)';

const NAME: Record<QuotaCell['key'], string> = { fiveHour: 'Sessão (5 h)', weekly: 'Semana' };
const SHORT: Record<QuotaCell['key'], string> = { fiveHour: '5h', weekly: 'sem' };

/** A cor de uma janela: âmbar perto do limite, cinzento se o valor é velho, violeta no resto. */
const toneOf = (cell: QuotaCell, stale: boolean) => (cell.warn ? WARNING : stale ? MUTED : ACCENT);
const textTone = (cell: QuotaCell, stale: boolean) => (cell.warn ? 'text-warning' : stale ? 'text-text-3' : 'text-text-1');
const pctText = (cell: QuotaCell) => (cell.pct === null ? '—' : `${cell.pct}%`);

function Ring({ pct, size, stroke, color, children }: { pct: number | null; size: number; stroke: number; color: string; children?: React.ReactNode }) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <span className="relative flex-none inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={TRACK} strokeWidth={stroke} />
        {pct !== null && pct > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(length * Math.min(pct, 100)) / 100} ${length}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      {children && <span className="absolute inset-0 flex items-center justify-center">{children}</span>}
    </span>
  );
}

function Concentric({ cells, size, stroke, stale }: { cells: QuotaCell[]; size: number; stroke: number; stale: boolean }) {
  const [five, week] = cells;
  const ring = (cell: QuotaCell | undefined, r: number) => {
    if (!cell) return null;
    const length = 2 * Math.PI * r;
    const c = size / 2;
    return (
      <>
        <circle cx={c} cy={c} r={r} fill="none" stroke={TRACK} strokeWidth={stroke} />
        {cell.pct !== null && cell.pct > 0 && (
          <circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke={toneOf(cell, stale)}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(length * Math.min(cell.pct, 100)) / 100} ${length}`}
            transform={`rotate(-90 ${c} ${c})`}
          />
        )}
      </>
    );
  };
  const outer = (size - stroke) / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="flex-none">
      {ring(week, outer)}
      {ring(five, outer - stroke * 1.6)}
    </svg>
  );
}

function Arc({ pct, width, stroke, color, zone }: { pct: number | null; width: number; stroke: number; color: string; zone?: boolean }) {
  const r = (width - stroke) / 2;
  const height = r + stroke;
  const y = r + stroke / 2;
  const d = `M ${stroke / 2} ${y} A ${r} ${r} 0 0 1 ${width - stroke / 2} ${y}`;
  const length = Math.PI * r;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="flex-none">
      <path d={d} fill="none" stroke={TRACK} strokeWidth={stroke} strokeLinecap="round" />
      {zone && <path d={d} fill="none" stroke={WARNING_ZONE} strokeWidth={stroke} strokeDasharray={`0 ${length * 0.8} ${length * 0.2}`} />}
      {pct !== null && pct > 0 && (
        <path d={d} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${(length * Math.min(pct, 100)) / 100} ${length * 2}`} />
      )}
    </svg>
  );
}

function Bar({ pct, color, height, tick }: { pct: number | null; color: string; height: number; tick?: number }) {
  return (
    <span className="relative block w-full rounded-full bg-border" style={{ height }}>
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(pct ?? 0, 100)}%`, background: color }} />
      {tick !== undefined && <span className="absolute -top-1 -bottom-1 w-0.5 bg-text-1" style={{ left: `${tick}%` }} data-quota-tick />}
    </span>
  );
}

function Segments({ pct, color }: { pct: number | null; color: string }) {
  const filled = Math.round(((pct ?? 0) / 100) * 20);
  return (
    <span className="grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px]" aria-hidden>
      {Array.from({ length: 20 }, (_, i) => (
        <span key={i} className="h-3 rounded-sm" style={{ background: i < filled ? color : TRACK }} />
      ))}
    </span>
  );
}

/** A janela mais perto do limite (a pílula mostra só essa). */
const mostUrgent = (cells: QuotaCell[]) => cells.reduce((best, cell) => ((cell.pct ?? -1) > (best.pct ?? -1) ? cell : best), cells[0]!);

/** O que se vê sempre na barra de título. */
export function QuotaGlance({ style, cells, stale }: { style: QuotaStyle; cells: QuotaCell[]; stale: boolean }) {
  if (style === 'concentric') {
    return (
      <span className="flex items-center gap-[7px]">
        <Concentric cells={cells} size={22} stroke={2} stale={stale} />
        <span className="font-mono text-[11px]">
          {cells.map((cell, i) => (
            <span key={cell.key}>
              {i > 0 && <span className="text-text-3"> · </span>}
              <span className={textTone(cell, stale)} data-quota-cell={cell.key} data-pct={cell.pct ?? ''}>
                {cell.pct ?? '—'}
              </span>
            </span>
          ))}
        </span>
      </span>
    );
  }
  if (style === 'bars') {
    return (
      <span className="flex flex-col justify-center gap-1 font-mono text-[9.5px] leading-[10px]">
        {cells.map((cell) => (
          <span key={cell.key} className="flex items-center gap-1.5" data-quota-cell={cell.key} data-pct={cell.pct ?? ''}>
            <span className="w-5 text-text-3">{SHORT[cell.key]}</span>
            <span className="w-14">
              <Bar pct={cell.pct} color={toneOf(cell, stale)} height={5} />
            </span>
            <span className={`w-6 text-right ${textTone(cell, stale)}`}>{pctText(cell)}</span>
          </span>
        ))}
      </span>
    );
  }
  if (style === 'gauge') {
    return (
      <span className="flex items-center gap-3">
        {cells.map((cell) => (
          <span key={cell.key} className="flex flex-col items-center" data-quota-cell={cell.key} data-pct={cell.pct ?? ''}>
            <Arc pct={cell.pct} width={28} stroke={3} color={toneOf(cell, stale)} />
            <span className={`font-mono text-[9px] leading-[10px] ${textTone(cell, stale)}`}>{cell.pct ?? '—'}</span>
          </span>
        ))}
      </span>
    );
  }
  if (style === 'pill') {
    const cell = mostUrgent(cells);
    return (
      <span
        className={`relative w-[104px] h-5 rounded-full border overflow-hidden bg-surface-1 ${cell.warn ? 'border-[color-mix(in_srgb,var(--wfa-color-warning)_45%,transparent)]' : 'border-accent-border'}`}
        data-quota-cell={cell.key}
        data-pct={cell.pct ?? ''}
      >
        <span
          className="absolute inset-y-0 left-0"
          style={{ width: `${Math.min(cell.pct ?? 0, 100)}%`, background: cell.warn ? WARNING_ZONE : 'var(--wfa-color-accent-subtle)' }}
        />
        <span className="absolute inset-0 flex items-center justify-center gap-1.5 font-mono text-[10.5px]">
          <span className="text-text-3">{SHORT[cell.key]}</span>
          <span className={textTone(cell, stale)}>{pctText(cell)}</span>
        </span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-3">
      {cells.map((cell) => (
        <span key={cell.key} className="flex items-center gap-[5px]" data-quota-cell={cell.key} data-pct={cell.pct ?? ''}>
          <Ring pct={cell.pct} size={20} stroke={2.5} color={toneOf(cell, stale)} />
          <span className={`font-mono text-[11px] ${textTone(cell, stale)}`}>{pctText(cell)}</span>
        </span>
      ))}
    </span>
  );
}

function ResetLine({ cell, now, className = '' }: { cell: QuotaCell; now: number; className?: string }) {
  return (
    <span className={`text-[11.5px] text-text-3 ${className}`}>
      {cell.window ? `${resetText(cell.window.resetsAt, now)} · ${remainingText(cell.window.resetsAt, now)}` : 'já repôs'}
    </span>
  );
}

const VERDICT = {
  under: { text: 'abaixo do ritmo', className: 'text-success' },
  on: { text: 'no ritmo', className: 'text-text-2' },
  over: { text: 'acima do ritmo', className: 'text-warning' },
};

/** O painel ao passar o rato. */
export function QuotaDetails({ style, cells, stale, now, footer }: { style: QuotaStyle; cells: QuotaCell[]; stale: boolean; now: number; footer: string }) {
  let body: React.ReactNode;
  if (style === 'concentric') {
    body = (
      <div className="flex items-center gap-5">
        <Concentric cells={cells} size={128} stroke={9} stale={stale} />
        <div className="flex-1 flex flex-col gap-3.5">
          {cells.map((cell) => (
            <div key={cell.key} className="flex flex-col gap-0.5">
              <div className="flex items-center gap-[7px]">
                <span className="w-2 h-2 rounded-full" style={{ background: toneOf(cell, stale) }} />
                <span className="text-[13px] font-semibold text-text-1">{NAME[cell.key]}</span>
                <span className="flex-1" />
                <span className={`font-mono text-[14px] ${textTone(cell, stale)}`}>{pctText(cell)}</span>
              </div>
              <ResetLine cell={cell} now={now} className="pl-[15px]" />
            </div>
          ))}
          <span className="text-[11px] text-text-3">dentro: a sessão · fora: a semana</span>
        </div>
      </div>
    );
  } else if (style === 'bars') {
    body = (
      <div className="flex flex-col gap-4">
        {cells.map((cell) => {
          const pace = paceOf(cell, now);
          return (
            <div key={cell.key} className="flex flex-col gap-[7px]">
              <div className="flex items-baseline">
                <span className="text-[13px] font-semibold text-text-1">{NAME[cell.key]}</span>
                <span className="flex-1" />
                <span className={`font-mono text-[16px] ${textTone(cell, stale)}`}>{pctText(cell)}</span>
              </div>
              <Bar pct={cell.pct} color={toneOf(cell, stale)} height={10} tick={pace?.elapsedPct} />
              <div className="flex gap-2 text-[11.5px] text-text-3">
                {pace && (
                  <span>
                    {pace.elapsedPct}% do tempo passou · <span className={VERDICT[pace.verdict].className}>{VERDICT[pace.verdict].text}</span>
                  </span>
                )}
                <span className="flex-1" />
                <ResetLine cell={cell} now={now} />
              </div>
            </div>
          );
        })}
        <span className="flex items-center gap-1.5 text-[11px] text-text-3">
          <span className="w-0.5 h-2.5 bg-text-1" />o traço = o tempo já passado da janela
        </span>
      </div>
    );
  } else if (style === 'gauge') {
    const urgent = mostUrgent(cells);
    const pace = paceOf(urgent, now);
    body = (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          {cells.map((cell) => (
            <div key={cell.key} className="flex flex-col items-center gap-1">
              <span className="relative">
                <Arc pct={cell.pct} width={150} stroke={11} color={toneOf(cell, stale)} zone />
                <span className={`absolute inset-x-0 bottom-0 text-center font-mono text-[20px] font-medium ${textTone(cell, stale)}`}>{pctText(cell)}</span>
              </span>
              <span className="text-[13px] font-semibold text-text-1">{NAME[cell.key]}</span>
              <ResetLine cell={cell} now={now} className="text-center" />
            </div>
          ))}
        </div>
        {pace && urgent.window && (
          <div className={`px-2.5 py-2 rounded-md border text-[12px] ${pace.fullAt ? 'text-warning border-[color-mix(in_srgb,var(--wfa-color-warning)_45%,transparent)] bg-[color-mix(in_srgb,var(--wfa-color-warning)_10%,transparent)]' : 'text-text-2 border-border bg-surface-1'}`} data-quota-projection>
            {pace.fullAt
              ? `${NAME[urgent.key]}: ao ritmo atual chega a 100% ${whenText(pace.fullAt, now)}.`
              : `${NAME[urgent.key]}: ao ritmo atual não chega a 100% antes de repor.`}
          </div>
        )}
      </div>
    );
  } else if (style === 'pill') {
    const ordered = [...cells].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));
    body = (
      <div className="flex flex-col gap-4">
        {ordered.map((cell) => (
          <div key={cell.key} className="flex flex-col gap-[7px]">
            <div className="flex items-baseline">
              <span className="text-[13px] font-semibold text-text-1">{NAME[cell.key]}</span>
              <span className="flex-1" />
              <span className={`font-mono text-[16px] ${textTone(cell, stale)}`}>{pctText(cell)}</span>
            </div>
            <Segments pct={cell.pct} color={toneOf(cell, stale)} />
            <ResetLine cell={cell} now={now} />
          </div>
        ))}
        <span className="text-[11px] text-text-3">A pílula mostra a janela mais perto do limite.</span>
      </div>
    );
  } else {
    body = (
      <div className="grid grid-cols-2 gap-3">
        {cells.map((cell) => (
          <div key={cell.key} className="flex flex-col items-center gap-1.5 px-2 py-3 rounded-md bg-surface-1">
            <Ring pct={cell.pct} size={72} stroke={7} color={toneOf(cell, stale)}>
              <span className={`font-mono text-[15px] font-medium ${textTone(cell, stale)}`}>{pctText(cell)}</span>
            </Ring>
            <span className="text-[13px] font-semibold text-text-1">{NAME[cell.key]}</span>
            <span className="text-[11.5px] text-text-3 text-center">
              {cell.window ? (
                <>
                  {resetText(cell.window.resetsAt, now)}
                  <br />
                  {remainingText(cell.window.resetsAt, now)}
                </>
              ) : (
                'já repôs'
              )}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="w-[380px] flex flex-col gap-3.5" data-quota-details={style}>
      <div className="flex items-center gap-2">
        <span className="kicker">Quota</span>
        <span className="flex-1" />
        <span className="text-[11px] text-text-3">{footer}</span>
      </div>
      {body}
    </div>
  );
}
