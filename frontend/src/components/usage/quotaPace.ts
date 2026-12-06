import type { QuotaCell } from './usageLimits';

const WINDOW_MS: Record<QuotaCell['key'], number> = { fiveHour: 5 * 3600_000, weekly: 7 * 24 * 3600_000 };
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const hhmm = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export type Pace = {
  /** Quanto da janela já passou, 0-100. */
  elapsedPct: number;
  /** Uso face ao tempo: abaixo, no ritmo (±5 pontos) ou acima. */
  verdict: 'under' | 'on' | 'over';
  /** Ao ritmo atual, quando chega a 100% — só se for antes de repor. */
  fullAt: Date | null;
};

/**
 * O ritmo de uso de uma janela, só a partir do % e da hora de reposição (a janela tem duração fixa: 5 h ou 7 dias).
 * `null` sem valor.
 */
export function paceOf(cell: QuotaCell, now: number): Pace | null {
  if (!cell.window || cell.pct === null) return null;
  const length = WINDOW_MS[cell.key];
  const resetsAt = Date.parse(cell.window.resetsAt);
  const elapsed = Math.min(1, Math.max(0, 1 - (resetsAt - now) / length));
  const elapsedPct = Math.round(elapsed * 100);
  const verdict = cell.pct > elapsedPct + 5 ? 'over' : cell.pct < elapsedPct - 5 ? 'under' : 'on';
  let fullAt: Date | null = null;
  if (cell.pct > 0 && cell.pct < 100 && elapsed > 0) {
    const fraction = (elapsed * 100) / cell.pct;
    if (fraction < 1) fullAt = new Date(resetsAt - length + fraction * length);
  }
  return { elapsedPct, verdict, fullAt };
}

/** "daqui a 2 h 10 min" · "daqui a 1 d 17 h" · "daqui a 5 min". */
export function remainingText(resetsAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((Date.parse(resetsAt) - now) / 60_000));
  if (minutes < 60) return `daqui a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `daqui a ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  return `daqui a ${Math.floor(hours / 24)} d${hours % 24 ? ` ${hours % 24} h` : ''}`;
}

/** "hoje às 22:40" · "domingo às 22:40". */
export function whenText(date: Date, now: number): string {
  return date.toDateString() === new Date(now).toDateString() ? `hoje às ${hhmm(date)}` : `${WEEKDAYS[date.getDay()]} às ${hhmm(date)}`;
}
